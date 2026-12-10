-- ============================================================================
-- Migración: Tablero de producción — Botón "Ya salió" y "Ver salidos"
-- Fecha: 2026-12-10
-- Descripción:
--   1. Agrega columnas aditivas ordenes_trabajo.salio_el TIMESTAMPTZ NULL
--      y ordenes_trabajo.salio_por UUID NULL (sin convertir datos existentes).
--   2. Índice parcial para consultar equipos salidos por línea ordenados por salio_el DESC.
--   3. RPC atómica marcar_salida_orden(p_org, p_orden, p_usuario) SECURITY DEFINER
--      (solo service_role): valida organización, estado, etapa en_produccion, no cancelada
--      y que todas las fases activas de la línea estén terminadas (incluye "No aplica" y tina).
--      Marca estado = 'Liberado', salio_el = now(), salio_por = p_usuario y deja historial.
--   4. RPC atómica deshacer_salida_orden(p_org, p_orden, p_usuario) SECURITY DEFINER
--      (solo service_role): solo revierte equipos en 'Liberado' con salio_el IS NOT NULL,
--      regresando estado = 'Terminado' y limpiando salio_el / salio_por.
-- Transaccional e idempotente (puede correrse 2+ veces sin error).
-- ============================================================================

BEGIN;

-- 1. Columnas aditivas en ordenes_trabajo (sin tocar datos existentes)
ALTER TABLE public.ordenes_trabajo
    ADD COLUMN IF NOT EXISTS salio_el TIMESTAMPTZ NULL;

ALTER TABLE public.ordenes_trabajo
    ADD COLUMN IF NOT EXISTS salio_por UUID NULL;

-- 2. Índice parcial para vista "Ver salidos"
CREATE INDEX IF NOT EXISTS idx_ordenes_trabajo_salidos_linea
    ON public.ordenes_trabajo (organizacion_id, linea_producto_id, salio_el DESC)
    WHERE estado = 'Liberado' AND salio_el IS NOT NULL AND cancelada_el IS NULL;

-- 3. RPC atómica: marcar_salida_orden
CREATE OR REPLACE FUNCTION public.marcar_salida_orden(
    p_org UUID,
    p_orden UUID,
    p_usuario UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r_orden RECORD;
    v_total_fases INTEGER := 0;
    v_pendientes INTEGER := 0;
    v_ahora TIMESTAMPTZ := timezone('utc', now());
    v_orden_actualizada RECORD;
BEGIN
    IF p_org IS NULL OR p_orden IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: Organización y orden son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, organizacion_id, linea_producto_id, nomenclatura_id, etiqueta,
           proyecto_id, estado, etapa, cancelada_el, salio_el, salio_por
    INTO r_orden
    FROM public.ordenes_trabajo
    WHERE id = p_orden
      AND organizacion_id = p_org
    FOR UPDATE;

    IF r_orden.id IS NULL THEN
        RAISE EXCEPTION 'orden_no_encontrada: El equipo no existe o no pertenece a esta organización.'
            USING ERRCODE = 'P0002';
    END IF;

    IF r_orden.estado = 'Liberado' THEN
        RAISE EXCEPTION 'ya_salio: Este equipo ya fue marcado como entregado.';
    END IF;

    IF r_orden.cancelada_el IS NOT NULL
       OR r_orden.etapa IS DISTINCT FROM 'en_produccion'
       OR r_orden.linea_producto_id IS NULL THEN
        RAISE EXCEPTION 'salida_no_permitida: Solo se puede marcar la salida de equipos activos en producción.';
    END IF;

    -- Todas las fases activas de la línea (principal + tina si la línea tiene tina)
    -- Las fases "No aplica" tienen estado = 'terminada' (y no_aplica = true), así que cuentan como terminadas.
    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE COALESCE(ofs.estado, 'pendiente') <> 'terminada')
    INTO v_total_fases, v_pendientes
    FROM public.fases_produccion fp
    LEFT JOIN public.orden_fases ofs
           ON ofs.orden_trabajo_id = p_orden
          AND ofs.fase_id = fp.id
    WHERE fp.linea_producto_id = r_orden.linea_producto_id
      AND fp.organizacion_id = p_org
      AND fp.activo = true;

    IF v_total_fases = 0 THEN
        RAISE EXCEPTION 'salida_no_permitida: La línea del equipo no tiene fases activas configuradas.';
    END IF;

    IF v_pendientes > 0 THEN
        RAISE EXCEPTION 'fases_pendientes: Faltan % fase(s) por terminar antes de marcar la salida.', v_pendientes
            USING DETAIL = jsonb_build_object('fases_pendientes', v_pendientes)::text;
    END IF;

    UPDATE public.ordenes_trabajo
    SET estado = 'Liberado',
        salio_el = v_ahora,
        salio_por = p_usuario
    WHERE id = p_orden
      AND organizacion_id = p_org
    RETURNING id, nomenclatura_id, etiqueta, proyecto_id, estado, etapa, salio_el, salio_por
    INTO v_orden_actualizada;

    INSERT INTO public.historial_fases (
        organizacion_id,
        orden_trabajo_id,
        fase_id,
        estado,
        estado_anterior,
        fecha_propuesta,
        nota,
        usuario_id,
        fecha_cambio
    ) VALUES (
        p_org,
        p_orden,
        NULL,
        'Liberado',
        r_orden.estado,
        NULL,
        'Marcado como entregado (Ya salió)',
        p_usuario,
        v_ahora
    );

    RETURN jsonb_build_object(
        'ok', true,
        'orden', jsonb_build_object(
            'id', v_orden_actualizada.id,
            'nomenclatura_id', v_orden_actualizada.nomenclatura_id,
            'etiqueta', v_orden_actualizada.etiqueta,
            'proyecto_id', v_orden_actualizada.proyecto_id,
            'estado', v_orden_actualizada.estado,
            'etapa', v_orden_actualizada.etapa,
            'salio_el', v_orden_actualizada.salio_el,
            'salio_por', v_orden_actualizada.salio_por
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.marcar_salida_orden(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_salida_orden(UUID, UUID, UUID) TO service_role;

-- 4. RPC atómica: deshacer_salida_orden
CREATE OR REPLACE FUNCTION public.deshacer_salida_orden(
    p_org UUID,
    p_orden UUID,
    p_usuario UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r_orden RECORD;
    v_ahora TIMESTAMPTZ := timezone('utc', now());
    v_orden_actualizada RECORD;
BEGIN
    IF p_org IS NULL OR p_orden IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: Organización y orden son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, organizacion_id, nomenclatura_id, etiqueta, proyecto_id,
           estado, etapa, cancelada_el, salio_el, salio_por
    INTO r_orden
    FROM public.ordenes_trabajo
    WHERE id = p_orden
      AND organizacion_id = p_org
    FOR UPDATE;

    IF r_orden.id IS NULL THEN
        RAISE EXCEPTION 'orden_no_encontrada: El equipo no existe o no pertenece a esta organización.'
            USING ERRCODE = 'P0002';
    END IF;

    IF r_orden.cancelada_el IS NOT NULL
       OR r_orden.estado IS DISTINCT FROM 'Liberado'
       OR r_orden.salio_el IS NULL THEN
        RAISE EXCEPTION 'deshacer_no_permitido: Solo se puede deshacer la salida de equipos entregados desde el tablero.';
    END IF;

    UPDATE public.ordenes_trabajo
    SET estado = 'Terminado',
        salio_el = NULL,
        salio_por = NULL
    WHERE id = p_orden
      AND organizacion_id = p_org
    RETURNING id, nomenclatura_id, etiqueta, proyecto_id, estado, etapa, salio_el, salio_por
    INTO v_orden_actualizada;

    INSERT INTO public.historial_fases (
        organizacion_id,
        orden_trabajo_id,
        fase_id,
        estado,
        estado_anterior,
        fecha_propuesta,
        nota,
        usuario_id,
        fecha_cambio
    ) VALUES (
        p_org,
        p_orden,
        NULL,
        'Terminado',
        'Liberado',
        NULL,
        'Salida deshecha (regresado al tablero)',
        p_usuario,
        v_ahora
    );

    RETURN jsonb_build_object(
        'ok', true,
        'orden', jsonb_build_object(
            'id', v_orden_actualizada.id,
            'nomenclatura_id', v_orden_actualizada.nomenclatura_id,
            'etiqueta', v_orden_actualizada.etiqueta,
            'proyecto_id', v_orden_actualizada.proyecto_id,
            'estado', v_orden_actualizada.estado,
            'etapa', v_orden_actualizada.etapa,
            'salio_el', v_orden_actualizada.salio_el,
            'salio_por', v_orden_actualizada.salio_por
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.deshacer_salida_orden(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deshacer_salida_orden(UUID, UUID, UUID) TO service_role;

COMMIT;

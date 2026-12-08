-- ============================================================================
-- Migración: Bloque P — Tablero de producción ("Por entrar" / "En producción")
-- Fecha: 2026-12-08
-- Descripción:
--   1. Agrega ordenes_trabajo.etapa ('por_entrar' | 'en_produccion'),
--      ingresada_el TIMESTAMPTZ NULL e ingresada_por UUID NULL.
--   2. Respaldo inicial: las órdenes existentes quedan en 'en_produccion'
--      para no desaparecer del tablero hasta la depuración operativa.
--      Luego fija DEFAULT 'por_entrar' para toda orden nueva.
--   3. Crea índice (organizacion_id, linea_producto_id, etapa).
--   4. Crea RPC cambiar_etapa_orden(p_org, p_orden, p_etapa, p_usuario)
--      SECURITY DEFINER (exclusiva service_role) con FOR UPDATE, validación
--      de org, rechazo de canceladas/liberadas, idempotencia (sin_cambios),
--      regla orden_con_avance al regresar a por_entrar y rastro en historial_fases.
--   5. Ajuste mínimo a actualizar_fase_orden: si la orden está en 'por_entrar'
--      y se marca una fase con estado distinto de 'pendiente', la ingresa
--      automáticamente a 'en_produccion'.
-- ============================================================================

BEGIN;

-- 1. Columnas aditivas en ordenes_trabajo
DO $$
DECLARE
    v_columna_nueva BOOLEAN := FALSE;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'ordenes_trabajo'
          AND column_name = 'etapa'
    ) THEN
        ALTER TABLE public.ordenes_trabajo ADD COLUMN etapa TEXT;
        v_columna_nueva := TRUE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'ordenes_trabajo'
          AND column_name = 'ingresada_el'
    ) THEN
        ALTER TABLE public.ordenes_trabajo ADD COLUMN ingresada_el TIMESTAMPTZ NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'ordenes_trabajo'
          AND column_name = 'ingresada_por'
    ) THEN
        ALTER TABLE public.ordenes_trabajo ADD COLUMN ingresada_por UUID NULL;
    END IF;

    -- Respaldo: las órdenes existentes quedan en 'en_produccion'
    IF v_columna_nueva THEN
        UPDATE public.ordenes_trabajo
        SET etapa = 'en_produccion',
            ingresada_el = COALESCE(ingresada_el, fecha_inicio, created_at)
        WHERE etapa IS NULL;
    ELSE
        UPDATE public.ordenes_trabajo
        SET etapa = 'en_produccion',
            ingresada_el = COALESCE(ingresada_el, fecha_inicio, created_at)
        WHERE etapa IS NULL;
    END IF;

    ALTER TABLE public.ordenes_trabajo
        ALTER COLUMN etapa SET NOT NULL,
        ALTER COLUMN etapa SET DEFAULT 'por_entrar';

    ALTER TABLE public.ordenes_trabajo
        DROP CONSTRAINT IF EXISTS ordenes_trabajo_etapa_check;

    ALTER TABLE public.ordenes_trabajo
        ADD CONSTRAINT ordenes_trabajo_etapa_check
        CHECK (etapa IN ('por_entrar', 'en_produccion'));
END $$;

-- 2. Índice para consultas del tablero y "Por entrar" por línea
CREATE INDEX IF NOT EXISTS idx_ordenes_trabajo_org_linea_etapa
    ON public.ordenes_trabajo (organizacion_id, linea_producto_id, etapa);

-- 3. RPC cambiar_etapa_orden
CREATE OR REPLACE FUNCTION public.cambiar_etapa_orden(
    p_org UUID,
    p_orden UUID,
    p_etapa TEXT,
    p_usuario UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r_orden RECORD;
    v_tiene_avance BOOLEAN := FALSE;
    v_nota TEXT;
    v_ahora TIMESTAMPTZ := timezone('utc', now());
    v_orden_actualizada RECORD;
BEGIN
    IF p_org IS NULL OR p_orden IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: Organización y orden son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    IF p_etapa IS NULL OR p_etapa NOT IN ('por_entrar', 'en_produccion') THEN
        RAISE EXCEPTION 'etapa_invalida: La etapa "%" no es válida. Usa por_entrar o en_produccion.', COALESCE(p_etapa, '<null>')
            USING ERRCODE = '22023';
    END IF;

    SELECT id, organizacion_id, nomenclatura_id, etiqueta, proyecto_id, estado, cancelada_el, etapa, ingresada_el, ingresada_por
    INTO r_orden
    FROM public.ordenes_trabajo
    WHERE id = p_orden
      AND organizacion_id = p_org
    FOR UPDATE;

    IF r_orden.id IS NULL THEN
        RAISE EXCEPTION 'orden_no_encontrada: La orden no existe o no pertenece a la organización.'
            USING ERRCODE = 'P0002';
    END IF;

    IF r_orden.cancelada_el IS NOT NULL THEN
        RAISE EXCEPTION 'orden_cancelada: No se puede cambiar la etapa de un equipo cancelado.';
    END IF;

    IF r_orden.estado = 'Liberado' THEN
        RAISE EXCEPTION 'orden_liberada: No se puede cambiar la etapa de un equipo ya liberado.';
    END IF;

    -- Idempotencia
    IF r_orden.etapa = p_etapa THEN
        RETURN jsonb_build_object(
            'ok', true,
            'sin_cambios', true,
            'orden', jsonb_build_object(
                'id', r_orden.id,
                'nomenclatura_id', r_orden.nomenclatura_id,
                'etiqueta', r_orden.etiqueta,
                'proyecto_id', r_orden.proyecto_id,
                'estado', r_orden.estado,
                'etapa', r_orden.etapa,
                'ingresada_el', r_orden.ingresada_el,
                'ingresada_por', r_orden.ingresada_por
            )
        );
    END IF;

    -- Regresar a por_entrar solo si ninguna fase empezó (todas en 'pendiente')
    IF p_etapa = 'por_entrar' THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.orden_fases
            WHERE orden_trabajo_id = p_orden
              AND estado <> 'pendiente'
        ) INTO v_tiene_avance;

        IF v_tiene_avance THEN
            RAISE EXCEPTION 'orden_con_avance: No se puede regresar a Por entrar porque el equipo ya tiene fases iniciadas o terminadas.';
        END IF;
    END IF;

    IF p_etapa = 'en_produccion' THEN
        UPDATE public.ordenes_trabajo
        SET etapa = 'en_produccion',
            ingresada_el = v_ahora,
            ingresada_por = p_usuario
        WHERE id = p_orden
          AND organizacion_id = p_org
        RETURNING id, nomenclatura_id, etiqueta, proyecto_id, estado, etapa, ingresada_el, ingresada_por
        INTO v_orden_actualizada;

        v_nota := 'Ingresado a producción';
    ELSE
        UPDATE public.ordenes_trabajo
        SET etapa = 'por_entrar',
            ingresada_el = NULL,
            ingresada_por = NULL
        WHERE id = p_orden
          AND organizacion_id = p_org
        RETURNING id, nomenclatura_id, etiqueta, proyecto_id, estado, etapa, ingresada_el, ingresada_por
        INTO v_orden_actualizada;

        v_nota := 'Regresado a Por entrar';
    END IF;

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
        p_etapa,
        r_orden.etapa,
        NULL,
        v_nota,
        p_usuario,
        v_ahora
    );

    RETURN jsonb_build_object(
        'ok', true,
        'sin_cambios', false,
        'orden', jsonb_build_object(
            'id', v_orden_actualizada.id,
            'nomenclatura_id', v_orden_actualizada.nomenclatura_id,
            'etiqueta', v_orden_actualizada.etiqueta,
            'proyecto_id', v_orden_actualizada.proyecto_id,
            'estado', v_orden_actualizada.estado,
            'etapa', v_orden_actualizada.etapa,
            'ingresada_el', v_orden_actualizada.ingresada_el,
            'ingresada_por', v_orden_actualizada.ingresada_por
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cambiar_etapa_orden(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cambiar_etapa_orden(UUID, UUID, TEXT, UUID) TO service_role;

-- 4. Cambio mínimo en actualizar_fase_orden:
--    si la orden está en 'por_entrar' y se inicia/marca una fase (<> 'pendiente'),
--    la ingresa automáticamente a 'en_produccion' y deja rastro en historial_fases.
CREATE OR REPLACE FUNCTION public.actualizar_fase_orden(
    p_org UUID,
    p_orden UUID,
    p_fase UUID,
    p_estado TEXT,
    p_fecha_propuesta DATE DEFAULT NULL,
    p_nota TEXT DEFAULT NULL,
    p_usuario UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r_orden RECORD;
    r_fase RECORD;
    r_ord_fase RECORD;
    v_calc_fecha_propuesta DATE;
    v_fecha_inicio TIMESTAMPTZ;
    v_fecha_fin TIMESTAMPTZ;
    v_nota TEXT;
    v_avisos TEXT[] := ARRAY[]::TEXT[];
    v_req_terminadas INTEGER;
    v_req_total INTEGER;
    v_resultado_fase RECORD;
    v_resultado_orden RECORD;
    v_ahora TIMESTAMPTZ := timezone('utc', now());
BEGIN
    IF p_estado NOT IN ('pendiente', 'en_proceso', 'incompleta', 'pausada', 'terminada') THEN
        RAISE EXCEPTION 'estado_invalido: El estado % no es válido', p_estado
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO r_orden
    FROM ordenes_trabajo
    WHERE id = p_orden AND organizacion_id = p_org
    FOR UPDATE;

    IF r_orden.id IS NULL THEN
        RAISE EXCEPTION 'orden_no_encontrada: La orden no existe o no pertenece a la organización'
            USING ERRCODE = 'P0002';
    END IF;

    IF r_orden.cancelada_el IS NOT NULL THEN
        RAISE EXCEPTION 'orden_cancelada: No se pueden modificar fases de un equipo cancelado';
    END IF;

    SELECT * INTO r_fase
    FROM fases_produccion
    WHERE id = p_fase
      AND linea_producto_id = r_orden.linea_producto_id
      AND organizacion_id = p_org;

    IF r_fase.id IS NULL THEN
        RAISE EXCEPTION 'fase_no_pertenece_a_linea: La fase no pertenece a la línea de producción de esta orden'
            USING ERRCODE = '23503';
    END IF;

    -- Auto-ingreso: empezar cualquier fase sobre una orden 'por_entrar' la pasa a 'en_produccion'
    IF r_orden.etapa = 'por_entrar' AND p_estado <> 'pendiente' THEN
        UPDATE ordenes_trabajo
        SET etapa = 'en_produccion',
            ingresada_el = COALESCE(ingresada_el, v_ahora),
            ingresada_por = COALESCE(ingresada_por, p_usuario)
        WHERE id = p_orden
          AND organizacion_id = p_org;

        INSERT INTO historial_fases (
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
            'en_produccion',
            'por_entrar',
            NULL,
            'Ingresado automáticamente al iniciar fase',
            p_usuario,
            v_ahora
        );
    END IF;

    SELECT * INTO r_ord_fase
    FROM orden_fases
    WHERE orden_trabajo_id = p_orden AND fase_id = p_fase;

    v_fecha_inicio := r_ord_fase.fecha_inicio;
    v_fecha_fin := r_ord_fase.fecha_fin;
    v_calc_fecha_propuesta := COALESCE(p_fecha_propuesta, r_ord_fase.fecha_propuesta);
    v_nota := COALESCE(p_nota, r_ord_fase.nota);

    IF p_estado = 'en_proceso' THEN
        v_fecha_inicio := COALESCE(r_ord_fase.fecha_inicio, v_ahora);
        v_fecha_fin := NULL;
        IF p_fecha_propuesta IS NULL AND (r_ord_fase.estado = 'terminada' OR v_calc_fecha_propuesta IS NULL) THEN
            v_calc_fecha_propuesta := (timezone('America/Mexico_City', now())::date + r_fase.duracion_dias);
        END IF;
    ELSIF p_estado = 'terminada' THEN
        v_fecha_fin := v_ahora;
        IF v_fecha_inicio IS NULL THEN
            v_fecha_inicio := v_ahora;
        END IF;
    ELSIF p_estado IN ('incompleta', 'pausada') THEN
        v_fecha_fin := NULL;
    ELSIF p_estado = 'pendiente' THEN
        v_fecha_inicio := NULL;
        v_fecha_fin := NULL;
        v_calc_fecha_propuesta := NULL;
    END IF;

    INSERT INTO orden_fases (
        organizacion_id,
        orden_trabajo_id,
        fase_id,
        estado,
        fecha_propuesta,
        fecha_inicio,
        fecha_fin,
        nota,
        actualizado_por,
        updated_at
    ) VALUES (
        p_org,
        p_orden,
        p_fase,
        p_estado,
        v_calc_fecha_propuesta,
        v_fecha_inicio,
        v_fecha_fin,
        v_nota,
        p_usuario,
        v_ahora
    )
    ON CONFLICT (orden_trabajo_id, fase_id)
    DO UPDATE SET
        estado = EXCLUDED.estado,
        fecha_propuesta = EXCLUDED.fecha_propuesta,
        fecha_inicio = EXCLUDED.fecha_inicio,
        fecha_fin = EXCLUDED.fecha_fin,
        nota = EXCLUDED.nota,
        actualizado_por = EXCLUDED.actualizado_por,
        updated_at = v_ahora;

    IF r_ord_fase.id IS NULL
       OR r_ord_fase.estado IS DISTINCT FROM p_estado
       OR r_ord_fase.fecha_propuesta IS DISTINCT FROM v_calc_fecha_propuesta THEN
        INSERT INTO historial_fases (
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
            p_fase,
            p_estado,
            r_ord_fase.estado,
            v_calc_fecha_propuesta,
            p_nota,
            p_usuario,
            v_ahora
        );
    END IF;

    IF r_fase.requiere_grupo IS NOT NULL AND p_estado = 'terminada' THEN
        SELECT
            COUNT(*) FILTER (WHERE ofs.estado = 'terminada'),
            COUNT(*)
        INTO v_req_terminadas, v_req_total
        FROM orden_fases ofs
        JOIN fases_produccion fp ON fp.id = ofs.fase_id
        WHERE ofs.orden_trabajo_id = p_orden
          AND fp.grupo = r_fase.requiere_grupo
          AND fp.activo = true;

        IF v_req_terminadas < v_req_total THEN
            v_avisos := array_append(
                v_avisos,
                format('La %s va %s/%s', r_fase.requiere_grupo, v_req_terminadas, v_req_total)
            );
        END IF;
    END IF;

    SELECT * INTO v_resultado_fase
    FROM orden_fases
    WHERE orden_trabajo_id = p_orden AND fase_id = p_fase;

    SELECT id, estado, estado_kanban, fase_actual_id, fecha_inicio, fecha_fin, etapa, ingresada_el
    INTO v_resultado_orden
    FROM ordenes_trabajo
    WHERE id = p_orden;

    RETURN jsonb_build_object(
        'ok', true,
        'fase', row_to_json(v_resultado_fase),
        'orden', jsonb_build_object(
            'id', v_resultado_orden.id,
            'estado', v_resultado_orden.estado,
            'estado_kanban', v_resultado_orden.estado_kanban,
            'fase_actual_id', v_resultado_orden.fase_actual_id,
            'fecha_inicio', v_resultado_orden.fecha_inicio,
            'fecha_fin', v_resultado_orden.fecha_fin,
            'etapa', v_resultado_orden.etapa,
            'ingresada_el', v_resultado_orden.ingresada_el
        ),
        'avisos', v_avisos
    );
END;
$$;

REVOKE ALL ON FUNCTION public.actualizar_fase_orden(UUID, UUID, UUID, TEXT, DATE, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.actualizar_fase_orden(UUID, UUID, UUID, TEXT, DATE, TEXT, UUID) TO service_role;

COMMIT;

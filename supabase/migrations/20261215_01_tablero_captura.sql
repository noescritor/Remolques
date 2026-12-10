-- =============================================================================
-- Tablero de producción: fecha real de término y "No aplica" (N/A)
--
-- Transaccional, aditiva e idempotente (puede correrse 2+ veces sin error).
-- No modifica ni migra datos existentes de producción.
-- =============================================================================

BEGIN;

-- 1. Columna no_aplica en orden_fases + CHECK (NOT no_aplica OR estado = 'terminada')
ALTER TABLE public.orden_fases
  ADD COLUMN IF NOT EXISTS no_aplica BOOLEAN NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_orden_fases_no_aplica_terminada'
      AND conrelid = 'public.orden_fases'::regclass
  ) THEN
    ALTER TABLE public.orden_fases
      ADD CONSTRAINT chk_orden_fases_no_aplica_terminada
      CHECK (NOT no_aplica OR estado = 'terminada');
  END IF;
END $$;

-- 2. Rastro estructurado de no_aplica en historial_fases
ALTER TABLE public.historial_fases
  ADD COLUMN IF NOT EXISTS no_aplica BOOLEAN NOT NULL DEFAULT false;

-- 3. Reemplazar actualizar_fase_orden (firma vieja de 7 args -> firma nueva de 9 args)
DROP FUNCTION IF EXISTS public.actualizar_fase_orden(UUID, UUID, UUID, TEXT, DATE, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.actualizar_fase_orden(
    p_org UUID,
    p_orden UUID,
    p_fase UUID,
    p_estado TEXT,
    p_fecha_propuesta DATE DEFAULT NULL,
    p_nota TEXT DEFAULT NULL,
    p_usuario UUID DEFAULT NULL,
    p_fecha_fin DATE DEFAULT NULL,
    p_no_aplica BOOLEAN DEFAULT false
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
    v_estado_final TEXT;
    v_no_aplica BOOLEAN := COALESCE(p_no_aplica, false);
    v_hoy_mx DATE := timezone('America/Mexico_City', now())::date;
    v_calc_fecha_propuesta DATE;
    v_fecha_inicio TIMESTAMPTZ;
    v_fecha_fin TIMESTAMPTZ;
    v_nota TEXT;
    v_nota_historial TEXT;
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

    -- Validaciones de fecha real de término y "No aplica"
    IF v_no_aplica THEN
        IF p_fecha_fin IS NOT NULL THEN
            RAISE EXCEPTION 'fecha_fin_no_aplica: No se puede indicar fecha de término cuando la fase no aplica'
                USING ERRCODE = '22023';
        END IF;
        v_estado_final := 'terminada';
    ELSE
        v_estado_final := p_estado;
        IF p_fecha_fin IS NOT NULL AND v_estado_final <> 'terminada' THEN
            RAISE EXCEPTION 'fecha_fin_sin_terminar: Solo se puede indicar fecha de término cuando el estado es terminada'
                USING ERRCODE = '22023';
        END IF;
        IF p_fecha_fin IS NOT NULL AND p_fecha_fin > v_hoy_mx THEN
            RAISE EXCEPTION 'fecha_fin_futura: La fecha de término (%) no puede ser posterior a hoy (%)', p_fecha_fin, v_hoy_mx
                USING ERRCODE = '22023';
        END IF;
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
    IF r_orden.etapa = 'por_entrar' AND v_estado_final <> 'pendiente' THEN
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

    IF v_estado_final = 'en_proceso' THEN
        v_no_aplica := false;
        v_fecha_inicio := COALESCE(r_ord_fase.fecha_inicio, v_ahora);
        v_fecha_fin := NULL;
        IF p_fecha_propuesta IS NULL AND (r_ord_fase.estado = 'terminada' OR v_calc_fecha_propuesta IS NULL) THEN
            v_calc_fecha_propuesta := (v_hoy_mx + r_fase.duracion_dias);
        END IF;
    ELSIF v_estado_final = 'terminada' THEN
        IF v_no_aplica THEN
            v_fecha_fin := NULL;
            v_fecha_inicio := NULL;
            v_calc_fecha_propuesta := NULL;
        ELSIF p_fecha_fin IS NOT NULL THEN
            v_fecha_fin := (p_fecha_fin + time '12:00') AT TIME ZONE 'America/Mexico_City';
            v_fecha_inicio := LEAST(COALESCE(r_ord_fase.fecha_inicio, v_fecha_fin), v_fecha_fin);
        ELSE
            v_fecha_fin := v_ahora;
            IF v_fecha_inicio IS NULL THEN
                v_fecha_inicio := v_ahora;
            END IF;
        END IF;
    ELSIF v_estado_final IN ('incompleta', 'pausada') THEN
        v_no_aplica := false;
        v_fecha_fin := NULL;
    ELSIF v_estado_final = 'pendiente' THEN
        v_no_aplica := false;
        v_fecha_inicio := NULL;
        v_fecha_fin := NULL;
        v_calc_fecha_propuesta := NULL;
    END IF;

    INSERT INTO orden_fases (
        organizacion_id,
        orden_trabajo_id,
        fase_id,
        estado,
        no_aplica,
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
        v_estado_final,
        v_no_aplica,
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
        no_aplica = EXCLUDED.no_aplica,
        fecha_propuesta = EXCLUDED.fecha_propuesta,
        fecha_inicio = EXCLUDED.fecha_inicio,
        fecha_fin = EXCLUDED.fecha_fin,
        nota = EXCLUDED.nota,
        actualizado_por = EXCLUDED.actualizado_por,
        updated_at = v_ahora;

    IF v_no_aplica THEN
        v_nota_historial := CASE
            WHEN p_nota IS NOT NULL AND length(trim(p_nota)) > 0 THEN 'No aplica — ' || trim(p_nota)
            ELSE 'No aplica'
        END;
    ELSE
        v_nota_historial := p_nota;
    END IF;

    IF r_ord_fase.id IS NULL
       OR r_ord_fase.estado IS DISTINCT FROM v_estado_final
       OR COALESCE(r_ord_fase.no_aplica, false) IS DISTINCT FROM v_no_aplica
       OR r_ord_fase.fecha_propuesta IS DISTINCT FROM v_calc_fecha_propuesta
       OR r_ord_fase.fecha_fin IS DISTINCT FROM v_fecha_fin THEN
        INSERT INTO historial_fases (
            organizacion_id,
            orden_trabajo_id,
            fase_id,
            estado,
            estado_anterior,
            no_aplica,
            fecha_propuesta,
            nota,
            usuario_id,
            fecha_cambio
        ) VALUES (
            p_org,
            p_orden,
            p_fase,
            v_estado_final,
            r_ord_fase.estado,
            v_no_aplica,
            v_calc_fecha_propuesta,
            v_nota_historial,
            p_usuario,
            v_ahora
        );
    END IF;

    IF r_fase.requiere_grupo IS NOT NULL AND v_estado_final = 'terminada' THEN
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

REVOKE ALL ON FUNCTION public.actualizar_fase_orden(UUID, UUID, UUID, TEXT, DATE, TEXT, UUID, DATE, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.actualizar_fase_orden(UUID, UUID, UUID, TEXT, DATE, TEXT, UUID, DATE, BOOLEAN) TO service_role;

COMMIT;

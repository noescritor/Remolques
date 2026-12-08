-- ============================================================================
-- Migración: 20261211_01_proyecto_tareas.sql
-- Proyectos B1 (Parte 2): Tareas administrativas por proyecto (Kanban),
-- RPC atómica de reordenamiento y actualización de fusionar_proyectos_pedido.
-- Idempotente y transaccional.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.proyecto_tareas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    proyecto_id UUID NOT NULL REFERENCES public.proyectos_pedido(id) ON DELETE CASCADE,
    orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE SET NULL,
    titulo TEXT NOT NULL CHECK (length(btrim(titulo)) >= 1 AND length(btrim(titulo)) <= 200),
    descripcion TEXT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_proceso', 'bloqueada', 'hecha')),
    responsable_id UUID NULL,
    fecha_limite DATE NULL,
    posicion INTEGER NOT NULL DEFAULT 0,
    creado_por UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completada_en TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_proyecto_tareas_proy_estado_pos
    ON public.proyecto_tareas (organizacion_id, proyecto_id, estado, posicion);

CREATE INDEX IF NOT EXISTS idx_proyecto_tareas_resp_estado
    ON public.proyecto_tareas (organizacion_id, responsable_id, estado);

-- Trigger updated_at
CREATE OR REPLACE FUNCTION public.touch_proyecto_tareas_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_proyecto_tareas_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_proyecto_tareas_updated_at ON public.proyecto_tareas;
CREATE TRIGGER trg_proyecto_tareas_updated_at
    BEFORE UPDATE ON public.proyecto_tareas
    FOR EACH ROW
    EXECUTE FUNCTION public.touch_proyecto_tareas_updated_at();

-- RLS activado y SIN políticas para authenticated (todo pasa por el API con service_role)
ALTER TABLE public.proyecto_tareas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.proyecto_tareas FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.proyecto_tareas TO service_role;

-- RPC atómica: mover tarea entre columnas y reordenar posiciones en una sola operación
CREATE OR REPLACE FUNCTION public.mover_proyecto_tarea(
    p_org UUID,
    p_tarea_id UUID,
    p_nuevo_estado TEXT,
    p_nueva_posicion INTEGER DEFAULT 0
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tarea RECORD;
    v_proyecto RECORD;
    v_estado TEXT;
    v_pos INTEGER;
    v_completada TIMESTAMPTZ;
    v_otras UUID[];
    v_ordenadas UUID[];
    v_total INTEGER;
    v_idx INTEGER;
    v_id UUID;
    v_res RECORD;
BEGIN
    v_estado := LOWER(TRIM(COALESCE(p_nuevo_estado, '')));
    IF v_estado NOT IN ('pendiente', 'en_proceso', 'bloqueada', 'hecha') THEN
        RAISE EXCEPTION 'estado_invalido: Estado de tarea no válido.';
    END IF;

    SELECT * INTO v_tarea
    FROM public.proyecto_tareas
    WHERE id = p_tarea_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_tarea.id IS NULL THEN
        RAISE EXCEPTION 'tarea_no_encontrada: La tarea no existe o pertenece a otra organización.';
    END IF;

    SELECT id, estado INTO v_proyecto
    FROM public.proyectos_pedido
    WHERE id = v_tarea.proyecto_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_proyecto.id IS NULL THEN
        RAISE EXCEPTION 'proyecto_no_encontrado: El proyecto no existe o pertenece a otra organización.';
    END IF;

    IF v_proyecto.estado IN ('cancelado', 'fusionado') THEN
        RAISE EXCEPTION 'proyecto_no_editable: No se pueden mover tareas en un proyecto %.', v_proyecto.estado;
    END IF;

    IF v_proyecto.estado = 'cerrado' AND v_estado <> 'hecha' THEN
        RAISE EXCEPTION 'proyecto_no_editable: En un proyecto cerrado solo se permite marcar tareas como hechas.';
    END IF;

    IF v_estado = 'hecha' THEN
        v_completada := COALESCE(v_tarea.completada_en, now());
    ELSE
        v_completada := NULL;
    END IF;

    -- Obtener el resto de tareas en la columna destino ordenadas por posición actual
    SELECT COALESCE(array_agg(id ORDER BY posicion ASC, created_at ASC, id ASC), ARRAY[]::UUID[])
    INTO v_otras
    FROM public.proyecto_tareas
    WHERE organizacion_id = p_org
      AND proyecto_id = v_tarea.proyecto_id
      AND estado = v_estado
      AND id <> p_tarea_id;

    v_total := COALESCE(array_length(v_otras, 1), 0);
    v_pos := GREATEST(0, LEAST(COALESCE(p_nueva_posicion, v_total), v_total));

    v_ordenadas := ARRAY[]::UUID[];
    IF v_total = 0 THEN
        v_ordenadas := ARRAY[p_tarea_id];
    ELSE
        FOR v_idx IN 1..v_total LOOP
            IF v_idx - 1 = v_pos THEN
                v_ordenadas := array_append(v_ordenadas, p_tarea_id);
            END IF;
            v_ordenadas := array_append(v_ordenadas, v_otras[v_idx]);
        END LOOP;
        IF v_pos >= v_total THEN
            v_ordenadas := array_append(v_ordenadas, p_tarea_id);
        END IF;
    END IF;

    -- Actualizar la tarea movida (estado + completada_en)
    UPDATE public.proyecto_tareas
    SET estado = v_estado,
        completada_en = v_completada,
        posicion = v_pos,
        updated_at = now()
    WHERE id = p_tarea_id AND organizacion_id = p_org;

    -- Reasignar posiciones contiguas (0..N-1) en la columna destino
    v_idx := 0;
    FOREACH v_id IN ARRAY v_ordenadas LOOP
        UPDATE public.proyecto_tareas
        SET posicion = v_idx
        WHERE id = v_id AND organizacion_id = p_org;
        v_idx := v_idx + 1;
    END LOOP;

    -- Si cambió de columna, compactar posiciones en la columna origen
    IF v_tarea.estado <> v_estado THEN
        WITH orig AS (
            SELECT id, ROW_NUMBER() OVER (ORDER BY posicion ASC, created_at ASC, id ASC) - 1 AS nueva_pos
            FROM public.proyecto_tareas
            WHERE organizacion_id = p_org
              AND proyecto_id = v_tarea.proyecto_id
              AND estado = v_tarea.estado
        )
        UPDATE public.proyecto_tareas t
        SET posicion = orig.nueva_pos
        FROM orig
        WHERE t.id = orig.id AND t.organizacion_id = p_org;
    END IF;

    SELECT * INTO v_res
    FROM public.proyecto_tareas
    WHERE id = p_tarea_id AND organizacion_id = p_org;

    RETURN to_jsonb(v_res);
END;
$$;

REVOKE ALL ON FUNCTION public.mover_proyecto_tarea(UUID, UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mover_proyecto_tarea(UUID, UUID, TEXT, INTEGER) TO service_role;

-- Actualizar fusionar_proyectos_pedido (versión vigente 20261203_01 + mover proyecto_tareas)
CREATE OR REPLACE FUNCTION fusionar_proyectos_pedido(
    p_org UUID,
    p_destino_id UUID,
    p_origen_id UUID,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_destino RECORD;
    v_origen RECORD;
    v_eq_count INTEGER := 0;
    v_cot_count INTEGER := 0;
    v_comp_count INTEGER := 0;
    v_fp_count INTEGER := 0;
    v_fc_count INTEGER := 0;
    v_ev_count INTEGER := 0;
    v_tar_count INTEGER := 0;
    v_err_parts TEXT[];
BEGIN
    IF p_destino_id IS NULL OR p_origen_id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'parametros_invalidos', 'mensaje', 'Proyecto destino y origen son obligatorios');
    END IF;
    IF p_destino_id = p_origen_id THEN
        RETURN jsonb_build_object('exito', false, 'error', 'mismo_proyecto', 'mensaje', 'No puedes fusionar un proyecto consigo mismo');
    END IF;

    BEGIN
        -- Bloquear ambos proyectos en orden determinista para evitar deadlocks
        IF p_destino_id < p_origen_id THEN
            SELECT * INTO v_destino FROM proyectos_pedido WHERE id = p_destino_id AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_origen  FROM proyectos_pedido WHERE id = p_origen_id  AND organizacion_id = p_org FOR UPDATE;
        ELSE
            SELECT * INTO v_origen  FROM proyectos_pedido WHERE id = p_origen_id  AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_destino FROM proyectos_pedido WHERE id = p_destino_id AND organizacion_id = p_org FOR UPDATE;
        END IF;

        IF v_destino.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Proyecto destino no encontrado';
        END IF;
        IF v_origen.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Proyecto origen no encontrado';
        END IF;
        IF v_destino.estado IN ('fusionado', 'cancelado') THEN
            RAISE EXCEPTION 'CXP_ERR|estado_invalido|El proyecto destino está % y no puede recibir fusiones', v_destino.estado;
        END IF;
        IF v_origen.estado IN ('fusionado', 'cancelado') THEN
            RAISE EXCEPTION 'CXP_ERR|estado_invalido|El proyecto origen está % y no puede fusionarse', v_origen.estado;
        END IF;
        IF v_destino.cliente_id IS NOT NULL AND v_origen.cliente_id IS NOT NULL AND v_destino.cliente_id <> v_origen.cliente_id THEN
            RAISE EXCEPTION 'CXP_ERR|clientes_distintos|No se pueden fusionar proyectos de clientes distintos';
        END IF;

        -- Si el destino no tenía cliente y el origen sí, heredarlo
        IF v_destino.cliente_id IS NULL AND v_origen.cliente_id IS NOT NULL THEN
            UPDATE proyectos_pedido
            SET cliente_id = v_origen.cliente_id, updated_at = now()
            WHERE id = p_destino_id AND organizacion_id = p_org;
        END IF;

        -- Mover equipos
        UPDATE ordenes_trabajo
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_eq_count = ROW_COUNT;

        -- Mover cotizaciones
        UPDATE cotizaciones
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id;
        GET DIAGNOSTICS v_cot_count = ROW_COUNT;

        -- Mover compras a proveedor
        UPDATE compras_proveedor
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_comp_count = ROW_COUNT;

        -- Mover facturas de proveedor ligadas directo
        UPDATE facturas_proveedor
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_fp_count = ROW_COUNT;

        -- Mover facturas al cliente
        UPDATE proyecto_facturas_cliente
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_fc_count = ROW_COUNT;

        -- Mover tareas administrativas del proyecto origen al destino (Proyectos B1)
        UPDATE proyecto_tareas
        SET proyecto_id = p_destino_id,
            updated_at = now()
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_tar_count = ROW_COUNT;

        -- Mover eventos históricos del origen al destino
        UPDATE proyecto_eventos
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_ev_count = ROW_COUNT;

        -- Marcar proyecto origen como fusionado
        UPDATE proyectos_pedido
        SET estado = 'fusionado',
            fusionado_en = p_destino_id,
            updated_at = now()
        WHERE id = p_origen_id AND organizacion_id = p_org;

        UPDATE proyectos_pedido
        SET updated_at = now()
        WHERE id = p_destino_id AND organizacion_id = p_org;

        -- Registrar evento de fusión en el destino
        INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle, usuario_id)
        VALUES (
            p_org,
            p_destino_id,
            'fusionado',
            jsonb_build_object(
                'proyecto_origen_id', p_origen_id,
                'folio_origen', v_origen.folio,
                'nombre_origen', v_origen.nombre,
                'equipos_movidos', v_eq_count,
                'cotizaciones_movidas', v_cot_count,
                'compras_movidas', v_comp_count,
                'facturas_proveedor_movidas', v_fp_count,
                'facturas_cliente_movidas', v_fc_count,
                'tareas_movidas', v_tar_count,
                'eventos_movidos', v_ev_count
            ),
            p_usuario_id
        );

        RETURN jsonb_build_object(
            'exito', true,
            'proyecto_destino_id', p_destino_id,
            'proyecto_origen_id', p_origen_id,
            'equipos_movidos', v_eq_count,
            'cotizaciones_movidas', v_cot_count,
            'compras_movidas', v_comp_count,
            'facturas_proveedor_movidas', v_fp_count,
            'facturas_cliente_movidas', v_fc_count,
            'tareas_movidas', v_tar_count
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object(
                    'exito', false,
                    'error', COALESCE(v_err_parts[2], 'error_validacion'),
                    'mensaje', COALESCE(v_err_parts[3], SQLERRM)
                );
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

REVOKE ALL ON FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) TO service_role;
ALTER FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) SET search_path = public;

COMMIT;

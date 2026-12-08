-- B2 Proyectos: costo real contra cotizado (2026-12-11, _02; B1 usa la _01).
-- Idempotente: se puede correr más de una vez.
--  1. orden_despiece_entregas.costo_unitario + trigger trg_costo_entrega
--  2. operario_costos_hora (solo service_role)
--  3. plan_tarea_operarios.horas + evento 'horas_capturadas' + guardar_plan_tarea conserva horas
--  4. proyecto_gastos (solo service_role)

BEGIN;

-- 1. Costo del material al momento de entregar ------------------------------
ALTER TABLE public.orden_despiece_entregas
    ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(14,4) NULL;

CREATE OR REPLACE FUNCTION public.trg_fn_costo_entrega()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_costo NUMERIC;
BEGIN
    IF NEW.costo_unitario IS NOT NULL THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(p.costo, p.ultimo_costo_compra)
      INTO v_costo
      FROM public.orden_despiece_lineas l
      JOIN public.productos p
        ON p.id = l.material_id
       AND p.organizacion_id = l.organizacion_id
     WHERE l.id = NEW.linea_id
       AND l.organizacion_id = NEW.organizacion_id;

    NEW.costo_unitario := v_costo;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_costo_entrega() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_fn_costo_entrega() TO service_role;

DROP TRIGGER IF EXISTS trg_costo_entrega ON public.orden_despiece_entregas;
CREATE TRIGGER trg_costo_entrega
    BEFORE INSERT ON public.orden_despiece_entregas
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_costo_entrega();

-- 2. Costo por hora de los operarios ----------------------------------------
CREATE TABLE IF NOT EXISTS public.operario_costos_hora (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id  UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    operario_id      UUID NOT NULL REFERENCES public.operarios(id) ON DELETE CASCADE,
    costo_hora       NUMERIC(12,2) NOT NULL CHECK (costo_hora > 0),
    vigente_desde    DATE NOT NULL,
    creado_por       UUID NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_operario_costos_hora UNIQUE (organizacion_id, operario_id, vigente_desde)
);
CREATE INDEX IF NOT EXISTS idx_operario_costos_hora_operario
    ON public.operario_costos_hora (organizacion_id, operario_id, vigente_desde DESC);

ALTER TABLE public.operario_costos_hora ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.operario_costos_hora FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.operario_costos_hora TO service_role;

-- 3. Horas reales por operario ----------------------------------------------
ALTER TABLE public.plan_tarea_operarios
    ADD COLUMN IF NOT EXISTS horas NUMERIC(5,2) NULL
    CONSTRAINT chk_plan_tarea_operarios_horas CHECK (horas > 0 AND horas <= 24);

ALTER TABLE public.plan_tareas_historial
    DROP CONSTRAINT IF EXISTS plan_tareas_historial_evento_check;
ALTER TABLE public.plan_tareas_historial
    ADD CONSTRAINT plan_tareas_historial_evento_check
    CHECK (evento = ANY (ARRAY['creada','editada','estado','operario_agregado','operario_quitado','material_agregado','material_quitado','eliminada','horas_capturadas']));

-- guardar_plan_tarea borraba y reinsertaba plan_tarea_operarios: ahora conserva las horas.
CREATE OR REPLACE FUNCTION public.guardar_plan_tarea(p_org uuid, p_usuario uuid, p_tarea_id uuid, p_fecha date, p_frente_id uuid, p_orden_trabajo_id uuid, p_descripcion text, p_movilidad text, p_observaciones text, p_material_faltante boolean, p_estado text, p_operarios uuid[], p_materiales jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_tarea_id UUID;
    v_frente_org UUID;
    v_orden_org UUID;
    v_orden_cancelada TIMESTAMPTZ;
    v_op_id UUID;
    v_mat_item JSONB;
    v_desc_mat TEXT;
    v_cant_mat NUMERIC;
    v_unid_mat TEXT;
    v_prod_id TEXT;
    v_evento TEXT;
    v_es_nuevo BOOLEAN := false;
    v_tarea_ant RECORD;
    v_estado_hist TEXT := 'planeada';
    v_horas_previas JSONB := '{}'::jsonb;
BEGIN
    SELECT organizacion_id INTO v_frente_org
    FROM produccion_frentes
    WHERE id = p_frente_id AND activo = true;

    IF v_frente_org IS NULL OR v_frente_org <> p_org THEN
        RETURN jsonb_build_object('exito', false, 'error', 'frente_invalido', 'mensaje', 'El frente de producción no existe, está inactivo o pertenece a otra organización');
    END IF;

    IF p_orden_trabajo_id IS NOT NULL THEN
        SELECT organizacion_id, cancelada_el INTO v_orden_org, v_orden_cancelada
        FROM ordenes_trabajo
        WHERE id = p_orden_trabajo_id
        FOR UPDATE;

        IF v_orden_org IS NULL OR v_orden_org <> p_org THEN
            RETURN jsonb_build_object('exito', false, 'error', 'orden_invalida', 'mensaje', 'La orden de trabajo no existe o pertenece a otra organización');
        END IF;

        IF v_orden_cancelada IS NOT NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'orden_cancelada', 'mensaje', 'No se pueden asignar tareas a un equipo cancelado');
        END IF;
    END IF;

    IF p_operarios IS NOT NULL AND array_length(p_operarios, 1) > 0 THEN
        FOREACH v_op_id IN ARRAY p_operarios LOOP
            IF NOT EXISTS (SELECT 1 FROM operarios WHERE id = v_op_id AND organizacion_id = p_org AND activo = true) THEN
                RETURN jsonb_build_object('exito', false, 'error', 'operario_invalido', 'mensaje', 'Uno o más operarios no existen, están inactivos o no pertenecen a la organización');
            END IF;
        END LOOP;
    END IF;

    IF p_tarea_id IS NOT NULL THEN
        SELECT * INTO v_tarea_ant FROM plan_tareas WHERE id = p_tarea_id AND organizacion_id = p_org;
        IF v_tarea_ant.id IS NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'no_encontrada', 'mensaje', 'Tarea no encontrada');
        END IF;
        IF v_tarea_ant.orden_trabajo_id IS NOT NULL AND v_tarea_ant.orden_trabajo_id IS DISTINCT FROM p_orden_trabajo_id THEN
            SELECT cancelada_el INTO v_orden_cancelada
            FROM ordenes_trabajo
            WHERE id = v_tarea_ant.orden_trabajo_id AND organizacion_id = p_org;
            IF v_orden_cancelada IS NOT NULL THEN
                RETURN jsonb_build_object('exito', false, 'error', 'orden_cancelada', 'mensaje', 'No se puede modificar una tarea ligada a un equipo cancelado');
            END IF;
        END IF;
        v_es_nuevo := false;
        v_estado_hist := v_tarea_ant.estado;
        v_tarea_id := p_tarea_id;
    ELSE
        v_es_nuevo := true;
        v_tarea_id := gen_random_uuid();
    END IF;

    IF v_es_nuevo THEN
        INSERT INTO plan_tareas (
            id, organizacion_id, fecha, frente_id, orden_trabajo_id,
            descripcion, movilidad, observaciones, material_faltante,
            estado, creado_por, notas
        ) VALUES (
            v_tarea_id, p_org, p_fecha, p_frente_id, p_orden_trabajo_id,
            p_descripcion, p_movilidad, p_observaciones, coalesce(p_material_faltante, false),
            'planeada', p_usuario, 'import-2r15'
        );
        v_evento := 'creada';
    ELSE
        UPDATE plan_tareas
        SET fecha = p_fecha,
            frente_id = p_frente_id,
            orden_trabajo_id = p_orden_trabajo_id,
            descripcion = p_descripcion,
            movilidad = p_movilidad,
            observaciones = p_observaciones,
            material_faltante = coalesce(p_material_faltante, false),
            updated_at = now()
        WHERE id = v_tarea_id AND organizacion_id = p_org;
        v_evento := 'editada';
    END IF;

    -- B2: conservar las horas ya capturadas de los operarios que siguen asignados.
    SELECT coalesce(jsonb_object_agg(operario_id::text, horas), '{}'::jsonb)
      INTO v_horas_previas
      FROM plan_tarea_operarios
     WHERE tarea_id = v_tarea_id AND organizacion_id = p_org AND horas IS NOT NULL;

    DELETE FROM plan_tarea_operarios WHERE tarea_id = v_tarea_id AND organizacion_id = p_org;
    IF p_operarios IS NOT NULL AND array_length(p_operarios, 1) > 0 THEN
        FOREACH v_op_id IN ARRAY p_operarios LOOP
            INSERT INTO plan_tarea_operarios (tarea_id, operario_id, organizacion_id, horas)
            VALUES (v_tarea_id, v_op_id, p_org, (v_horas_previas ->> v_op_id::text)::numeric)
            ON CONFLICT (tarea_id, operario_id) DO NOTHING;
        END LOOP;
    END IF;

    DELETE FROM plan_tarea_materiales WHERE tarea_id = v_tarea_id AND organizacion_id = p_org;
    IF p_materiales IS NOT NULL AND jsonb_array_length(p_materiales) > 0 THEN
        FOR v_mat_item IN SELECT * FROM jsonb_array_elements(p_materiales) LOOP
            v_desc_mat := trim(coalesce(v_mat_item->>'descripcion', ''));
            v_cant_mat := (v_mat_item->>'cantidad')::numeric;
            v_unid_mat := trim(coalesce(v_mat_item->>'unidad', 'PZA'));
            v_prod_id := NULLIF(trim(coalesce(v_mat_item->>'producto_id', '')), '');

            IF v_desc_mat = '' THEN
                RETURN jsonb_build_object('exito', false, 'error', 'material_invalido', 'mensaje', 'La descripción del material es obligatoria');
            END IF;

            IF v_cant_mat IS NULL OR v_cant_mat <= 0 THEN
                RETURN jsonb_build_object('exito', false, 'error', 'cantidad_invalida', 'mensaje', 'La cantidad de cada material debe ser mayor a 0');
            END IF;

            IF v_prod_id IS NOT NULL THEN
                IF NOT EXISTS (SELECT 1 FROM productos WHERE id = v_prod_id AND organizacion_id = p_org) THEN
                    RETURN jsonb_build_object('exito', false, 'error', 'producto_invalido', 'mensaje', 'El producto asociado al material no pertenece a la organización');
                END IF;
            END IF;

            INSERT INTO plan_tarea_materiales (
                tarea_id, organizacion_id, producto_id, descripcion,
                cantidad, unidad, notas
            ) VALUES (
                v_tarea_id, p_org, v_prod_id, v_desc_mat,
                v_cant_mat, v_unid_mat, 'import-2r15'
            );
        END LOOP;
    END IF;

    INSERT INTO plan_tareas_historial (
        organizacion_id, tarea_id, descripcion_tarea, fecha_tarea,
        evento, detalle, usuario_id
    ) VALUES (
        p_org, v_tarea_id, p_descripcion, p_fecha,
        v_evento,
        jsonb_build_object(
            'fecha', p_fecha,
            'frente_id', p_frente_id,
            'orden_trabajo_id', p_orden_trabajo_id,
            'descripcion', p_descripcion,
            'movilidad', p_movilidad,
            'material_faltante', p_material_faltante,
            'estado', v_estado_hist,
            'total_operarios', coalesce(array_length(p_operarios, 1), 0),
            'total_materiales', coalesce(jsonb_array_length(p_materiales), 0)
        ),
        p_usuario
    );

    RETURN jsonb_build_object('exito', true, 'tarea_id', v_tarea_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.guardar_plan_tarea(uuid, uuid, uuid, date, uuid, uuid, text, text, text, boolean, text, uuid[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_plan_tarea(uuid, uuid, uuid, date, uuid, uuid, text, text, text, boolean, text, uuid[], jsonb) TO service_role;

-- 4. Otros gastos del proyecto ----------------------------------------------
CREATE TABLE IF NOT EXISTS public.proyecto_gastos (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id       UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    proyecto_id           UUID NOT NULL REFERENCES public.proyectos_pedido(id) ON DELETE CASCADE,
    orden_trabajo_id      UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE SET NULL,
    categoria             TEXT NOT NULL CHECK (categoria IN ('servicio_externo','flete','tramite','viaticos','otro')),
    concepto              TEXT NOT NULL CHECK (char_length(btrim(concepto)) BETWEEN 1 AND 200),
    monto                 NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    fecha                 DATE NOT NULL,
    factura_proveedor_id  UUID NULL REFERENCES public.facturas_proveedor(id) ON DELETE SET NULL,
    partida_id            UUID NULL REFERENCES public.factura_proveedor_partidas(id) ON DELETE SET NULL,
    anulado               BOOLEAN NOT NULL DEFAULT false,
    motivo_anulacion      TEXT NULL,
    anulado_por           UUID NULL,
    anulado_en            TIMESTAMPTZ NULL,
    creado_por            UUID NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_proyecto_gastos_proyecto
    ON public.proyecto_gastos (organizacion_id, proyecto_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_proyecto_gastos_partida_activa
    ON public.proyecto_gastos (partida_id)
    WHERE NOT anulado AND partida_id IS NOT NULL;

ALTER TABLE public.proyecto_gastos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.proyecto_gastos FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.proyecto_gastos TO service_role;

COMMIT;

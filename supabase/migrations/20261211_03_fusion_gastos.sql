-- ============================================================================
-- Migración: 20261211_03_fusion_gastos.sql  (integración B1 + B2, Claude)
-- fusionar_proyectos_pedido = versión de 20261211_01 (B1, mueve tareas) + mueve proyecto_gastos (B2).
-- Requiere 20261211_01 y 20261211_02. Idempotente.
-- ============================================================================

BEGIN;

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
    v_gas_count INTEGER := 0;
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

        -- Mover otros gastos del proyecto (Proyectos B2), anulados incluidos para conservar el historial
        UPDATE proyecto_gastos
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_gas_count = ROW_COUNT;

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
                'gastos_movidos', v_gas_count,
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
            'tareas_movidas', v_tar_count,
            'gastos_movidos', v_gas_count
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

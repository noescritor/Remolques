-- Pruebas B2 SOLO PARA BASE LOCAL DE REVISIÓN (clon de rev_limp_claude). Nunca correr en producción:
-- crea datos de prueba y termina con ROLLBACK. Cada resultado es una fila OK/ERROR.
BEGIN;

CREATE TEMP TABLE _res (prueba text, ok boolean, detalle text);

DO $$
DECLARE
    v_org UUID := '00000000-0000-0000-0000-000000000001';
    v_ot UUID;
    v_fase UUID;
    v_prod_costo TEXT := 'b2-prod-costo';
    v_prod_ult TEXT := 'b2-prod-ultimo';
    v_prod_none TEXT := 'b2-prod-ninguno';
    v_l1 UUID; v_l2 UUID; v_l3 UUID;
    v_e UUID;
    v_cu NUMERIC;
    v_fase_e UUID;
    v_op UUID; v_f UUID; v_part UUID; v_part_dup UUID;
    v_proy UUID;
    v_ok BOOLEAN;
    v_op2 UUID; v_frente UUID; v_res JSONB; v_tarea UUID; v_h1 NUMERIC; v_h2 NUMERIC;
BEGIN
    SELECT id, proyecto_id INTO v_ot, v_proy FROM ordenes_trabajo WHERE organizacion_id = v_org LIMIT 1;
    SELECT id INTO v_fase FROM fases_produccion LIMIT 1;
    UPDATE ordenes_trabajo SET fase_actual_id = v_fase WHERE id = v_ot;

    INSERT INTO productos (id, nombre, unidad, organizacion_id, costo, ultimo_costo_compra) VALUES
        (v_prod_costo, 'B2 con costo', 'kg', v_org, 12.5, 99),
        (v_prod_ult, 'B2 solo ultimo', 'kg', v_org, NULL, 7.25),
        (v_prod_none, 'B2 sin costo', 'kg', v_org, NULL, NULL);
    INSERT INTO orden_despiece_lineas (orden_trabajo_id, organizacion_id, fase_clave, material_id, descripcion, unidad, cantidad_requerida, clave_origen)
        VALUES (v_ot, v_org, 'x', v_prod_costo, 'l1', 'kg', 10, 'b2-l1') RETURNING id INTO v_l1;
    INSERT INTO orden_despiece_lineas (orden_trabajo_id, organizacion_id, fase_clave, material_id, descripcion, unidad, cantidad_requerida, clave_origen)
        VALUES (v_ot, v_org, 'x', v_prod_ult, 'l2', 'kg', 10, 'b2-l2') RETURNING id INTO v_l2;
    INSERT INTO orden_despiece_lineas (orden_trabajo_id, organizacion_id, fase_clave, material_id, descripcion, unidad, cantidad_requerida, clave_origen)
        VALUES (v_ot, v_org, 'x', v_prod_none, 'l3', 'kg', 10, 'b2-l3') RETURNING id INTO v_l3;

    -- 1. toma productos.costo (y convive con trg_llenar_fase_entrega)
    INSERT INTO orden_despiece_entregas (organizacion_id, orden_trabajo_id, linea_id, cantidad) VALUES (v_org, v_ot, v_l1, 1) RETURNING id, costo_unitario, fase_produccion_id INTO v_e, v_cu, v_fase_e;
    INSERT INTO _res VALUES ('trigger: toma productos.costo', v_cu = 12.5, v_cu::text);
    INSERT INTO _res VALUES ('trigger: convive con trg_llenar_fase_entrega (trae fase y costo)', v_fase_e = v_fase AND v_cu IS NOT NULL, coalesce(v_fase_e::text, 'sin fase'));

    -- 2. cae a ultimo_costo_compra
    INSERT INTO orden_despiece_entregas (organizacion_id, orden_trabajo_id, linea_id, cantidad) VALUES (v_org, v_ot, v_l2, 1) RETURNING costo_unitario INTO v_cu;
    INSERT INTO _res VALUES ('trigger: cae a ultimo_costo_compra', v_cu = 7.25, v_cu::text);

    -- 3. sin ningún costo queda NULL
    INSERT INTO orden_despiece_entregas (organizacion_id, orden_trabajo_id, linea_id, cantidad) VALUES (v_org, v_ot, v_l3, 1) RETURNING costo_unitario INTO v_cu;
    INSERT INTO _res VALUES ('trigger: sin costo queda NULL', v_cu IS NULL, coalesce(v_cu::text, 'NULL'));

    -- 4. respeta valor explícito
    INSERT INTO orden_despiece_entregas (organizacion_id, orden_trabajo_id, linea_id, cantidad, costo_unitario) VALUES (v_org, v_ot, v_l1, 1, 3.3333) RETURNING costo_unitario INTO v_cu;
    INSERT INTO _res VALUES ('trigger: respeta valor explícito', v_cu = 3.3333, v_cu::text);

    -- 5. índice único parcial de partida
    SELECT id INTO v_op FROM operarios LIMIT 1;
    INSERT INTO proveedores (id, organizacion_id, nombre) VALUES ('c0c0c0c0-0000-4000-8000-0000000000b2', v_org, 'B2 prov') ON CONFLICT DO NOTHING;
    INSERT INTO facturas_proveedor (id, organizacion_id, proveedor_id, folio, fecha_emision, fecha_vencimiento, moneda, importe)
        VALUES ('c0c0c0c0-0000-4000-8000-0000000000f2', v_org, 'c0c0c0c0-0000-4000-8000-0000000000b2', 'B2-F', current_date, current_date, 'MXN', 100) RETURNING id INTO v_f;
    INSERT INTO factura_proveedor_partidas (organizacion_id, factura_id, tipo, descripcion, importe) VALUES (v_org, v_f, 'concepto', 'flete', 100) RETURNING id INTO v_part;
    INSERT INTO proyecto_gastos (organizacion_id, proyecto_id, categoria, concepto, monto, fecha, partida_id) VALUES (v_org, v_proy, 'flete', 'a', 10, current_date, v_part);
    BEGIN
        INSERT INTO proyecto_gastos (organizacion_id, proyecto_id, categoria, concepto, monto, fecha, partida_id) VALUES (v_org, v_proy, 'flete', 'b', 10, current_date, v_part);
        v_ok := false;
    EXCEPTION WHEN unique_violation THEN v_ok := true;
    END;
    INSERT INTO _res VALUES ('índice parcial: partida en dos gastos activos falla', v_ok, '');
    UPDATE proyecto_gastos SET anulado = true WHERE partida_id = v_part;
    BEGIN
        INSERT INTO proyecto_gastos (organizacion_id, proyecto_id, categoria, concepto, monto, fecha, partida_id) VALUES (v_org, v_proy, 'flete', 'c', 10, current_date, v_part);
        v_ok := true;
    EXCEPTION WHEN unique_violation THEN v_ok := false;
    END;
    INSERT INTO _res VALUES ('índice parcial: tras anular, la partida se puede reusar', v_ok, '');

    -- 6. horas por operario: check, y guardar_plan_tarea las conserva al reasignar
    INSERT INTO operarios (organizacion_id, nombre) VALUES (v_org, 'B2 op uno') RETURNING id INTO v_op;
    INSERT INTO operarios (organizacion_id, nombre) VALUES (v_org, 'B2 op dos') RETURNING id INTO v_op2;
    SELECT id INTO v_frente FROM produccion_frentes WHERE organizacion_id = v_org AND activo LIMIT 1;
    v_res := guardar_plan_tarea(v_org, NULL, NULL, current_date, v_frente, v_ot, 'b2 tarea', NULL, NULL, false, NULL, ARRAY[v_op], '[]'::jsonb);
    v_tarea := (v_res ->> 'tarea_id')::uuid;
    UPDATE plan_tarea_operarios SET horas = 5.5 WHERE tarea_id = v_tarea AND operario_id = v_op;
    BEGIN
        UPDATE plan_tarea_operarios SET horas = 25 WHERE tarea_id = v_tarea;
        v_ok := true;
    EXCEPTION WHEN check_violation THEN v_ok := false;
    END;
    INSERT INTO _res VALUES ('horas > 24 rechazadas', NOT v_ok, '');
    BEGIN
        UPDATE plan_tarea_operarios SET horas = 0 WHERE tarea_id = v_tarea;
        v_ok := true;
    EXCEPTION WHEN check_violation THEN v_ok := false;
    END;
    INSERT INTO _res VALUES ('horas = 0 rechazadas', NOT v_ok, '');
    PERFORM guardar_plan_tarea(v_org, NULL, v_tarea, current_date, v_frente, v_ot, 'b2 tarea editada', NULL, NULL, false, NULL, ARRAY[v_op, v_op2], '[]'::jsonb);
    SELECT horas INTO v_h1 FROM plan_tarea_operarios WHERE tarea_id = v_tarea AND operario_id = v_op;
    SELECT horas INTO v_h2 FROM plan_tarea_operarios WHERE tarea_id = v_tarea AND operario_id = v_op2;
    INSERT INTO _res VALUES ('guardar_plan_tarea conserva horas del operario que sigue', v_h1 = 5.5, coalesce(v_h1::text, 'NULL'));
    INSERT INTO _res VALUES ('guardar_plan_tarea deja NULL al operario nuevo', v_h2 IS NULL, coalesce(v_h2::text, 'NULL'));
    PERFORM guardar_plan_tarea(v_org, NULL, v_tarea, current_date, v_frente, v_ot, 'b2 tarea editada', NULL, NULL, false, NULL, ARRAY[v_op2], '[]'::jsonb);
    PERFORM guardar_plan_tarea(v_org, NULL, v_tarea, current_date, v_frente, v_ot, 'b2 tarea editada', NULL, NULL, false, NULL, ARRAY[v_op, v_op2], '[]'::jsonb);
    SELECT horas INTO v_h1 FROM plan_tarea_operarios WHERE tarea_id = v_tarea AND operario_id = v_op;
    INSERT INTO _res VALUES ('quitar y reponer un operario reinicia sus horas', v_h1 IS NULL, coalesce(v_h1::text, 'NULL'));
    INSERT INTO plan_tareas_historial (organizacion_id, tarea_id, evento) VALUES (v_org, v_tarea, 'horas_capturadas');
    INSERT INTO _res VALUES ('evento horas_capturadas admitido en historial', true, '');
END $$;

SELECT CASE WHEN ok THEN 'OK' ELSE 'ERROR' END AS resultado, prueba, detalle FROM _res ORDER BY 1, 2;
ROLLBACK;

-- Verificación integral de Bloque D1 (Reparaciones de equipos de clientes)
-- Todo dentro de una transacción con ROLLBACK al final.
\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  v_org_a UUID := '00000000-0000-0000-0000-000000000001';
  v_org_b UUID := gen_random_uuid();
  v_user_a UUID := gen_random_uuid();
  v_cli_a1 TEXT := gen_random_uuid()::text;
  v_cli_a2 TEXT := gen_random_uuid()::text;
  v_cli_b TEXT := gen_random_uuid()::text;
  v_eq_a1 UUID;
  v_eq_a2 UUID;
  v_res1 JSONB;
  v_res2 JSONB;
  v_rep_id UUID;
  v_cot_id UUID;
  v_cnt INTEGER;
BEGIN
  INSERT INTO organizaciones (id, nombre) VALUES (v_org_b, 'Org Rep B') ON CONFLICT DO NOTHING;
  PERFORM sembrar_reparacion_tipos(v_org_a);
  PERFORM sembrar_reparacion_tipos(v_org_b);

  SELECT COUNT(*) INTO v_cnt FROM reparacion_tipos WHERE organizacion_id = v_org_a;
  IF v_cnt < 7 THEN RAISE EXCEPTION 'Faltan tipos semilla en Org A: %', v_cnt; END IF;

  INSERT INTO clientes (id, organizacion_id, nombre_razon_social) VALUES
    (v_cli_a1, v_org_a, 'Cliente Rep A1'),
    (v_cli_a2, v_org_a, 'Cliente Rep A2'),
    (v_cli_b, v_org_b, 'Cliente Rep B');

  -- Equipos: placas duplicadas permitidas; NIV duplicado rechazado; NIV vacio o S/N permitido repetido
  INSERT INTO equipos_cliente (organizacion_id, cliente_id, tipo, placas, niv)
  VALUES (v_org_a, v_cli_a1, 'Remolque', 'ABC-123', 'NIV-UNICO-001') RETURNING id INTO v_eq_a1;

  INSERT INTO equipos_cliente (organizacion_id, cliente_id, tipo, placas, niv)
  VALUES (v_org_a, v_cli_a2, 'Dolly', 'ABC-123', 'S/N') RETURNING id INTO v_eq_a2;

  INSERT INTO equipos_cliente (organizacion_id, cliente_id, tipo, placas, niv)
  VALUES (v_org_a, v_cli_a2, 'Termo', NULL, 'S/N');

  BEGIN
    INSERT INTO equipos_cliente (organizacion_id, cliente_id, tipo, niv)
    VALUES (v_org_a, v_cli_a2, 'Remolque', 'niv-unico-001');
    RAISE EXCEPTION 'Debio fallar NIV duplicado case-insensitive';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- Crear reparacion atomica con 1 equipo existente + 1 equipo nuevo y 3 trabajos
  v_res1 := crear_reparacion(
    v_org_a, v_cli_a1, CURRENT_DATE, NULL, false, false, NULL, NULL, 'Obs inicial', 'Juan', '5550000000', v_user_a,
    jsonb_build_array(
      jsonb_build_object(
        'equipo_cliente_id', v_eq_a1,
        'trabajos', jsonb_build_array(
          jsonb_build_object('trabajo', 'Alineación'),
          jsonb_build_object('trabajo', 'Resoldar piernas')
        )
      ),
      jsonb_build_object(
        'nuevo_equipo', jsonb_build_object('tipo', 'Dolly', 'placas', 'XYZ-999'),
        'trabajos', jsonb_build_array(
          jsonb_build_object('trabajo', 'Pintura general')
        )
      )
    )
  );
  v_rep_id := (v_res1->'reparacion'->>'id')::UUID;
  IF (v_res1->>'trabajos_creados')::INT <> 3 THEN
    RAISE EXCEPTION 'Debio crear 3 trabajos, creo %', v_res1->>'trabajos_creados';
  END IF;
  IF (v_res1->'reparacion'->>'folio') NOT LIKE 'REP-%' THEN
    RAISE EXCEPTION 'Folio invalido: %', v_res1->'reparacion'->>'folio';
  END IF;

  -- Equipo de otro cliente debe ser rechazado por trigger
  BEGIN
    INSERT INTO reparacion_equipos (organizacion_id, reparacion_id, equipo_cliente_id, trabajo)
    VALUES (v_org_a, v_rep_id, v_eq_a2, 'Trabajo cruzado');
    RAISE EXCEPTION 'Debio fallar equipo_otro_cliente';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%equipo_otro_cliente%' THEN RAISE; END IF;
  END;

  -- Garantia ligada a reparacion de otro cliente debe fallar
  BEGIN
    PERFORM crear_reparacion(
      v_org_a, v_cli_a2, CURRENT_DATE, NULL, true, true, 'Garantia', v_rep_id, NULL, NULL, NULL, v_user_a,
      jsonb_build_array(jsonb_build_object('equipo_cliente_id', v_eq_a2, 'trabajos', jsonb_build_array(jsonb_build_object('trabajo', 'Revision'))))
    );
    RAISE EXCEPTION 'Debio fallar reparacion_origen_otro_cliente';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%reparacion_origen_otro_cliente%' THEN RAISE; END IF;
  END;

  -- sin_cobro sin motivo debe fallar
  BEGIN
    PERFORM crear_reparacion(
      v_org_a, v_cli_a1, CURRENT_DATE, NULL, false, true, '', NULL, NULL, NULL, NULL, v_user_a,
      jsonb_build_array(jsonb_build_object('equipo_cliente_id', v_eq_a1, 'trabajos', jsonb_build_array(jsonb_build_object('trabajo', 'Cortesia'))))
    );
    RAISE EXCEPTION 'Debio fallar motivo_sin_cobro_requerido';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%motivo_sin_cobro_requerido%' THEN RAISE; END IF;
  END;

  -- D1 Ronda 2: guardar_cotizacion_reparacion atomica (al crear con renglon invalido no queda cabecera huerfana)
  BEGIN
    PERFORM guardar_cotizacion_reparacion(
      v_org_a, v_rep_id, NULL, 30, 16, 400, 0, 0, 120, 520, 83.2, 603.2, NULL, NULL,
      jsonb_build_array(jsonb_build_object('trabajador', 'Op X', 'horas', 0.004, 'tarifa_hora', 100000, 'importe', 400)),
      '[]'::jsonb
    );
    RAISE EXCEPTION 'Debio fallar rep_cot_mo_horas_check con 0.004 horas';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT COUNT(*) INTO v_cnt FROM reparacion_cotizaciones WHERE reparacion_id = v_rep_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Crear cotizacion fallida dejo cabecera huerfana (%)', v_cnt; END IF;

  -- Crear cotizacion valida via RPC (pasa reparacion a cotizada)
  v_res2 := guardar_cotizacion_reparacion(
    v_org_a, v_rep_id, NULL, 30, 16, 1000, 500, 0, 450, 1950, 312, 2262, 'Nota v1', NULL,
    jsonb_build_array(jsonb_build_object('trabajador', 'Operario 1', 'horas', 10, 'tarifa_hora', 100, 'importe', 1000)),
    jsonb_build_array(jsonb_build_object('tipo', 'pza', 'descripcion', 'Pieza 1', 'cantidad', 1, 'precio_unitario', 500, 'importe', 500))
  );
  v_cot_id := (v_res2->>'id')::UUID;

  -- Al editar con renglon invalido, cabecera y renglones anteriores quedan intactos (atomicidad)
  BEGIN
    PERFORM guardar_cotizacion_reparacion(
      v_org_a, v_rep_id, v_cot_id, 20, 16, 200, 0, 0, 40, 240, 38.4, 278.4, 'Nota fallida', NULL,
      jsonb_build_array(jsonb_build_object('trabajador', 'Operario 1', 'horas', 0, 'tarifa_hora', 100, 'importe', 0)),
      '[]'::jsonb
    );
    RAISE EXCEPTION 'Debio fallar edicion con horas=0';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  SELECT COUNT(*) INTO v_cnt FROM reparacion_cotizacion_mano_obra WHERE cotizacion_id = v_cot_id;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Edicion fallida borro renglones anteriores (%)', v_cnt; END IF;
  SELECT COUNT(*) INTO v_cnt FROM reparacion_cotizaciones WHERE id = v_cot_id AND notas = 'Nota v1';
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'Edicion fallida altero cabecera anterior'; END IF;

  -- Cotizacion aprobada NO se puede editar (ni por RPC ni por SQL directo)
  UPDATE reparacion_cotizaciones SET estado = 'aprobada' WHERE id = v_cot_id;

  BEGIN
    PERFORM guardar_cotizacion_reparacion(
      v_org_a, v_rep_id, v_cot_id, 10, 16, 100, 0, 0, 10, 110, 17.6, 127.6, 'Intento RPC', NULL, '[]'::jsonb, '[]'::jsonb
    );
    RAISE EXCEPTION 'Debio bloquear edicion de cotizacion aprobada via RPC';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cotizacion_aprobada_inmutable%' THEN RAISE; END IF;
  END;

  BEGIN
    UPDATE reparacion_cotizaciones SET notas = 'Intento de edicion' WHERE id = v_cot_id;
    RAISE EXCEPTION 'Debio bloquear edicion de cotizacion aprobada';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cotizacion_aprobada_inmutable%' THEN RAISE; END IF;
  END;

  BEGIN
    INSERT INTO reparacion_cotizacion_conceptos (organizacion_id, cotizacion_id, tipo, descripcion, cantidad, precio_unitario, importe)
    VALUES (v_org_a, v_cot_id, 'pza', 'Extra', 1, 100, 100);
    RAISE EXCEPTION 'Debio bloquear insercion de concepto en cotizacion aprobada';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cotizacion_aprobada_inmutable%' THEN RAISE; END IF;
  END;

  -- Cancelacion idempotente + reparacion cancelada rechaza nuevas cotizaciones
  v_res2 := cancelar_reparacion(v_org_a, v_rep_id, 'Cliente cancelo');
  IF (v_res2->>'ya_cancelada')::BOOLEAN <> false THEN RAISE EXCEPTION 'Primera cancelacion debio dar false'; END IF;
  v_res2 := cancelar_reparacion(v_org_a, v_rep_id, 'Otro motivo');
  IF (v_res2->>'ya_cancelada')::BOOLEAN <> true THEN RAISE EXCEPTION 'Segunda cancelacion debio ser idempotente'; END IF;

  BEGIN
    PERFORM guardar_cotizacion_reparacion(
      v_org_a, v_rep_id, NULL, 30, 16, 0, 0, 0, 0, 0, 0, 0, NULL, NULL, '[]'::jsonb, '[]'::jsonb
    );
    RAISE EXCEPTION 'Debio rechazar cotizacion en reparacion cancelada';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%reparacion_cerrada%' THEN RAISE; END IF;
  END;

  -- Aislamiento RLS + sin INSERT directo para authenticated
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'organizacion_id', v_org_b, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT COUNT(*) INTO v_cnt FROM reparaciones WHERE id = v_rep_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS reparaciones'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM equipos_cliente WHERE id = v_eq_a1;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS equipos_cliente'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM reparacion_cotizaciones WHERE id = v_cot_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS reparacion_cotizaciones'; END IF;

  BEGIN
    INSERT INTO reparaciones (organizacion_id, folio, cliente_id, fecha_entrada)
    VALUES (v_org_b, 'REP-9999', v_cli_b, CURRENT_DATE);
    RAISE EXCEPTION 'INSERT directo de authenticated debio fallar';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'VERIFICACION_D1_OK';
END $$;

ROLLBACK;

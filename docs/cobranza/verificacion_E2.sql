-- Verificación integral de Bloque E2 (Seguimiento de cobranza y cartera vencida)
-- Todo dentro de una transacción con ROLLBACK al final.
\set ON_ERROR_STOP on
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.cobranza_seguimientos') IS NULL THEN RAISE EXCEPTION 'Falta tabla cobranza_seguimientos'; END IF;
  IF to_regclass('public.v_cartera_parcialidades') IS NULL THEN RAISE EXCEPTION 'Falta vista v_cartera_parcialidades'; END IF;
  IF to_regclass('public.v_cartera_cotizacion') IS NULL THEN RAISE EXCEPTION 'Falta vista v_cartera_cotizacion'; END IF;
END $$;

DO $$
DECLARE
  v_org_a uuid := '00000000-0000-0000-0000-000000000001';
  v_org_b uuid := gen_random_uuid();
  v_user_a uuid := gen_random_uuid();
  v_cli_a text := gen_random_uuid()::text;
  v_cli_b text := gen_random_uuid()::text;
  v_cot_a text := gen_random_uuid()::text;
  v_cot_anom text := gen_random_uuid()::text;
  v_cot_b text := gen_random_uuid()::text;
  v_ord_1 uuid := gen_random_uuid();
  v_seg_res jsonb;
  v_seg_id uuid;
  v_anu_res jsonb;
  v_cartera RECORD;
  v_cnt integer;
BEGIN
  INSERT INTO organizaciones (id, nombre) VALUES (v_org_b, 'Org E2 B') ON CONFLICT DO NOTHING;
  INSERT INTO clientes (id, organizacion_id, nombre_razon_social) VALUES
    (v_cli_a, v_org_a, 'Cliente E2 A'),
    (v_cli_b, v_org_b, 'Cliente E2 B');

  INSERT INTO cotizaciones (id, organizacion_id, folio, cliente_id, total, estado, fecha) VALUES
    (v_cot_a, v_org_a, 'COT-E2-01', v_cli_a, 100000.00, 'Aprobada', CURRENT_DATE - 100),
    (v_cot_anom, v_org_a, 'COT-E2-ANOM', v_cli_a, 50000.00, 'Aprobada', CURRENT_DATE - 40),
    (v_cot_b, v_org_b, 'COT-E2-B1', v_cli_b, 80000.00, 'Aprobada', CURRENT_DATE - 10);

  INSERT INTO ordenes_trabajo (id, organizacion_id, cotizacion_id, cliente_id, nomenclatura_id, modelo, tipo_equipo, estado, origen) VALUES
    (v_ord_1, v_org_a, v_cot_anom, v_cli_a, 'E2-ORD-1', 'Plana', 'Plana', 'Pendiente', 'cotizacion');

  -- Plan en cotización A con parcialidades en 4 buckets + por vencer + sin fecha (suma 80k < 100k => 20k sin fecha)
  PERFORM guardar_plan_pago(
    v_org_a, v_cot_a, NULL, NULL, 'Plan 5 parcialidades', NULL,
    jsonb_build_array(
      jsonb_build_object('numero', 1, 'fecha_vencimiento', (CURRENT_DATE - 95)::text, 'monto', 10000),
      jsonb_build_object('numero', 2, 'fecha_vencimiento', (CURRENT_DATE - 65)::text, 'monto', 15000),
      jsonb_build_object('numero', 3, 'fecha_vencimiento', (CURRENT_DATE - 35)::text, 'monto', 20000),
      jsonb_build_object('numero', 4, 'fecha_vencimiento', (CURRENT_DATE - 5)::text, 'monto', 15000),
      jsonb_build_object('numero', 5, 'fecha_vencimiento', (CURRENT_DATE + 10)::text, 'monto', 20000)
    )
  );

  SELECT * INTO v_cartera FROM v_cartera_cotizacion WHERE cotizacion_id = v_cot_a;
  IF v_cartera.vencido <> 60000.00 OR v_cartera.por_vencer <> 20000.00 OR v_cartera.sin_fecha <> 20000.00 THEN
    RAISE EXCEPTION 'Invariante cartera A fallo: vencido=% por_vencer=% sin_fecha=%', v_cartera.vencido, v_cartera.por_vencer, v_cartera.sin_fecha;
  END IF;
  IF v_cartera.bucket_91_mas <> 10000.00 OR v_cartera.bucket_61_90 <> 15000.00 OR v_cartera.bucket_31_60 <> 20000.00 OR v_cartera.bucket_1_30 <> 15000.00 THEN
    RAISE EXCEPTION 'Buckets A incorrectos';
  END IF;
  IF v_cartera.origen <> 'cotizacion' OR v_cartera.anomalia_plan_excede_saldo <> false THEN
    RAISE EXCEPTION 'Origen o bandera anomalia incorrectos en A';
  END IF;

  -- Convivencia plan cotización (50k) + plan equipo (50k) sobre saldo 50k => recorte y anomalia=true
  PERFORM guardar_plan_pago(
    v_org_a, v_cot_anom, NULL, NULL, 'Plan Cot', NULL,
    jsonb_build_array(jsonb_build_object('numero', 1, 'fecha_vencimiento', (CURRENT_DATE - 10)::text, 'monto', 50000))
  );
  PERFORM guardar_plan_pago(
    v_org_a, v_cot_anom, NULL, v_ord_1, 'Plan Eq', NULL,
    jsonb_build_array(jsonb_build_object('numero', 1, 'fecha_vencimiento', (CURRENT_DATE + 20)::text, 'monto', 50000))
  );

  SELECT * INTO v_cartera FROM v_cartera_cotizacion WHERE cotizacion_id = v_cot_anom;
  IF v_cartera.anomalia_plan_excede_saldo <> true THEN
    RAISE EXCEPTION 'Debio marcar anomalia_plan_excede_saldo=true';
  END IF;
  IF (v_cartera.vencido + v_cartera.por_vencer + v_cartera.sin_fecha) <> v_cartera.saldo THEN
    RAISE EXCEPTION 'Invariante roto en cot_anom';
  END IF;
  IF v_cartera.vencido <> 50000.00 OR v_cartera.por_vencer <> 0.00 THEN
    RAISE EXCEPTION 'Debio recortar primero la parcialidad mas lejana (por_vencer)';
  END IF;

  -- Seguimientos: validaciones de negocio
  BEGIN
    PERFORM registrar_seguimiento_cobranza(v_org_a, v_cli_a, NOW(), 'llamada', 'Juan', 'promesa_pago', 'sin monto', NULL, NULL);
    RAISE EXCEPTION 'Debio fallar promesa_incompleta';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%promesa_incompleta%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM registrar_seguimiento_cobranza(v_org_a, v_cli_a, NOW() + INTERVAL '3 days', 'llamada', 'Juan', 'contactado');
    RAISE EXCEPTION 'Debio fallar fecha_contacto_futura';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%fecha_contacto_futura%' THEN RAISE; END IF;
  END;

  BEGIN
    PERFORM registrar_seguimiento_cobranza(v_org_a, v_cli_a, NOW(), 'whatsapp', 'Juan', 'contactado', 'nota', NULL, NULL, NULL, NULL, v_cot_b, NULL, v_user_a);
    RAISE EXCEPTION 'Debio fallar cotizacion_no_pertenece_cliente';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%cotizacion_no_pertenece_cliente%' THEN RAISE; END IF;
  END;

  -- Alta y anulación idempotente
  v_seg_res := registrar_seguimiento_cobranza(
    v_org_a, v_cli_a, NOW(), 'llamada', 'Sr. Perez', 'promesa_pago', 'Promete transferir el viernes',
    CURRENT_DATE + 3, 25000.00, 'Confirmar SPEI', CURRENT_DATE + 4, v_cot_a, NULL, v_user_a
  );
  v_seg_id := (v_seg_res->>'id')::uuid;

  v_anu_res := anular_seguimiento_cobranza(v_org_a, v_seg_id, 'Error de captura', v_user_a);
  IF (v_anu_res->>'ya_anulado')::boolean <> false THEN
    RAISE EXCEPTION 'Primera anulacion debio dar ya_anulado=false';
  END IF;

  v_anu_res := anular_seguimiento_cobranza(v_org_a, v_seg_id, 'Segundo intento', v_user_a);
  IF (v_anu_res->>'ya_anulado')::boolean <> true THEN
    RAISE EXCEPTION 'Segunda anulacion debio ser idempotente (ya_anulado=true)';
  END IF;

  -- O5: cotización Aprobada sin cliente_id excluida de v_cartera_cotizacion
  INSERT INTO cotizaciones (id, organizacion_id, folio, cliente_id, total, estado, fecha) VALUES
    (gen_random_uuid()::text, v_org_a, 'COT-E2-SINCLI', NULL, 12000.00, 'Aprobada', CURRENT_DATE - 5);
  SELECT COUNT(*) INTO v_cnt FROM v_cartera_cotizacion WHERE folio = 'COT-E2-SINCLI';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'Cotización sin cliente_id no debió entrar en v_cartera_cotizacion';
  END IF;

  -- Aislamiento RLS con rol authenticated de Org B (permisos de lectura locales equivalentes a Supabase)
  EXECUTE 'GRANT SELECT ON cotizaciones, pagos, ordenes_trabajo TO authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a, 'organizacion_id', v_org_b, 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  SELECT COUNT(*) INTO v_cnt FROM cobranza_seguimientos WHERE id = v_seg_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS cobranza_seguimientos'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM v_cartera_cotizacion WHERE cotizacion_id = v_cot_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS v_cartera_cotizacion'; END IF;
  SELECT COUNT(*) INTO v_cnt FROM v_cartera_parcialidades WHERE cotizacion_id = v_cot_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'Fallo RLS v_cartera_parcialidades'; END IF;
  -- O4: INSERT directo de authenticated debe ser rechazado
  BEGIN
    INSERT INTO cobranza_seguimientos (organizacion_id, cliente_id, medio, resultado)
    VALUES (v_org_b, v_cli_b, 'llamada', 'contactado');
    RAISE EXCEPTION 'INSERT directo de authenticated debió fallar';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  EXECUTE 'RESET ROLE';

  RAISE NOTICE 'VERIFICACION_E2_OK';
END $$;

ROLLBACK;

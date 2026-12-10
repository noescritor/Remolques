-- Prueba de escritura con roles reales (PG local, todo se deshace con ROLLBACK).
-- Un usuario authenticated no puede cambiar su propio rol, activo ni debe_cambiar_password,
-- ni por la capa de privilegios (REVOKE) ni por el trigger (aunque se le otorgue UPDATE y política).
-- Uso: psql -v ON_ERROR_STOP=1 -f docs/cuentas/verificacion_alta_cuentas_rls.sql
\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  v_org UUID := '11111111-aaaa-4aaa-8aaa-111111111111';
  v_uid UUID := 'aaaaaaaa-9999-4aaa-8aaa-aaaaaaaaaaaa';
  v_rol TEXT; v_act BOOLEAN; v_dcp BOOLEAN;
  v_col TEXT;
  v_sql TEXT;
  v_filas INT;
BEGIN
  INSERT INTO organizaciones (id, nombre) VALUES (v_org, 'Org RLS alta') ON CONFLICT (id) DO NOTHING;
  INSERT INTO invitaciones_equipo (organizacion_id, email, rol) VALUES (v_org, 'rls_alta@test.local', 'usuario');
  INSERT INTO auth.users (id, email) VALUES (v_uid, 'rls_alta@test.local');
  -- El trigger on_auth_user_created creó el perfil con defaults
  SELECT rol, activo, debe_cambiar_password INTO v_rol, v_act, v_dcp
  FROM perfiles_organizacion WHERE usuario_id = v_uid;
  IF v_rol <> 'usuario' OR v_act IS NOT TRUE OR v_dcp IS NOT FALSE THEN
    RAISE EXCEPTION 'Defaults incorrectos del perfil nuevo: % % %', v_rol, v_act, v_dcp;
  END IF;

  EXECUTE 'GRANT USAGE ON SCHEMA public TO authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);

  -- Capa 1: sin privilegio UPDATE
  EXECUTE 'SET LOCAL ROLE authenticated';
  FOREACH v_col IN ARRAY ARRAY['rol = ''admin''', 'activo = false', 'debe_cambiar_password = true', 'area_operativa = ''Dirección'''] LOOP
    BEGIN
      v_sql := format('UPDATE perfiles_organizacion SET %s WHERE usuario_id = %L', v_col, v_uid);
      EXECUTE v_sql;
      RAISE EXCEPTION 'Capa 1: el UPDATE (%) debió ser rechazado', v_col;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  BEGIN
    INSERT INTO perfiles_organizacion (organizacion_id, usuario_id, rol) VALUES (v_org, gen_random_uuid(), 'admin');
    RAISE EXCEPTION 'Capa 1: INSERT debió ser rechazado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM perfiles_organizacion WHERE usuario_id = v_uid;
    RAISE EXCEPTION 'Capa 1: DELETE debió ser rechazado';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  EXECUTE 'RESET ROLE';

  -- Capa 2: aunque se le otorgue UPDATE y política permisiva, el trigger frena las columnas sensibles
  EXECUTE 'GRANT UPDATE ON public.perfiles_organizacion TO authenticated';
  EXECUTE 'CREATE POLICY po_prueba_update ON public.perfiles_organizacion FOR UPDATE TO authenticated USING (usuario_id = auth.uid()) WITH CHECK (usuario_id = auth.uid())';
  EXECUTE 'SET LOCAL ROLE authenticated';
  FOREACH v_col IN ARRAY ARRAY['rol = ''admin''', 'activo = false', 'debe_cambiar_password = true'] LOOP
    BEGIN
      v_sql := format('UPDATE perfiles_organizacion SET %s WHERE usuario_id = %L', v_col, v_uid);
      EXECUTE v_sql;
      RAISE EXCEPTION 'Capa 2: el UPDATE (%) debió ser rechazado por el trigger', v_col;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  -- Una columna no sensible sí puede cambiar (el trigger no estorba lo demás)
  UPDATE perfiles_organizacion SET area_operativa = 'Ventas' WHERE usuario_id = v_uid;
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  IF v_filas <> 1 THEN RAISE EXCEPTION 'Capa 2: area_operativa debía poder cambiar en esta prueba'; END IF;
  EXECUTE 'RESET ROLE';

  -- service_role (el API) sí cambia las banderas
  EXECUTE 'SET LOCAL ROLE service_role';
  UPDATE perfiles_organizacion SET activo = false, debe_cambiar_password = true WHERE usuario_id = v_uid;
  EXECUTE 'RESET ROLE';
  SELECT activo, debe_cambiar_password INTO v_act, v_dcp FROM perfiles_organizacion WHERE usuario_id = v_uid;
  IF v_act IS NOT FALSE OR v_dcp IS NOT TRUE THEN RAISE EXCEPTION 'service_role debía poder cambiar las banderas'; END IF;

  RAISE NOTICE 'VERIFICACION_ALTA_CUENTAS_RLS_OK';
END $$;

ROLLBACK;

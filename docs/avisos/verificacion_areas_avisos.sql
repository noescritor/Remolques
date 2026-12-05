-- ============================================================================
-- Verificación SQL en Postgres 17 local: Áreas operativas y avisos entre áreas
-- Ejecutar tras aplicar 20261207_01_areas_avisos.sql (x2) sobre la cadena main
-- ============================================================================

DO $$
DECLARE
    v_org_a UUID := '11111111-1111-4111-8111-111111111111';
    v_org_b UUID := '22222222-2222-4222-8222-222222222222';
    v_u_admin_a UUID := 'aaaa0001-0000-4000-8000-000000000001';
    v_u_prod_a  UUID := 'aaaa0002-0000-4000-8000-000000000002';
    v_u_alm_a   UUID := 'aaaa0003-0000-4000-8000-000000000003';
    v_u_sin_a   UUID := 'aaaa0004-0000-4000-8000-000000000004';
    v_u_admin_b UUID := 'bbbb0001-0000-4000-8000-000000000001';
    v_av_prod UUID;
    v_av_alm  UUID;
    v_av_tod  UUID;
    v_av_b    UUID;
    v_res JSONB;
    v_cnt INT;
    v_blocked BOOLEAN;
BEGIN
    -- Sembrar 2 organizaciones y usuarios de prueba
    INSERT INTO public.organizaciones (id, nombre) VALUES (v_org_a, 'Org Prueba A') ON CONFLICT (id) DO NOTHING;
    INSERT INTO public.organizaciones (id, nombre) VALUES (v_org_b, 'Org Prueba B') ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.perfiles_organizacion (organizacion_id, usuario_id, rol, area_operativa)
    VALUES
        (v_org_a, v_u_admin_a, 'propietario', 'Dirección'),
        (v_org_a, v_u_prod_a,  'usuario',     'Producción'),
        (v_org_a, v_u_alm_a,   'usuario',     'Almacén'),
        (v_org_a, v_u_sin_a,   'usuario',     NULL),
        (v_org_b, v_u_admin_b, 'propietario', 'Dirección')
    ON CONFLICT (organizacion_id, usuario_id) DO UPDATE
        SET rol = EXCLUDED.rol, area_operativa = EXCLUDED.area_operativa;

    -- 1. Probar actualizar_area_miembro: usuario normal debe fallar
    v_blocked := FALSE;
    BEGIN
        PERFORM public.actualizar_area_miembro(v_org_a, v_u_prod_a, v_u_sin_a, 'Ventas');
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM LIKE '%permiso_denegado%' THEN
            v_blocked := TRUE;
        ELSE
            RAISE;
        END IF;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: usuario normal pudo cambiar área de otro miembro';
    END IF;

    -- Admin sí puede cambiar área y luego dejarla en NULL
    v_res := public.actualizar_area_miembro(v_org_a, v_u_admin_a, v_u_sin_a, 'Ventas');
    IF v_res->>'area_operativa' <> 'Ventas' THEN
        RAISE EXCEPTION 'FALLO: admin no pudo asignar Ventas';
    END IF;
    v_res := public.actualizar_area_miembro(v_org_a, v_u_admin_a, v_u_sin_a, NULL);
    IF v_res->>'area_operativa' IS NOT NULL THEN
        RAISE EXCEPTION 'FALLO: admin no pudo dejar área en NULL';
    END IF;

    -- 2. Crear avisos con RPC + dedup
    v_res := public.crear_aviso_area(
        v_org_a, v_u_admin_a, 'admin@a.test', 'automatico', 'Producción',
        'Material recibido', 'Llegó acero para EQ-01', NULL, NULL, 'material_recibido', 'dedup:test:1'
    );
    IF NOT (v_res->>'insertado')::BOOLEAN THEN
        RAISE EXCEPTION 'FALLO: primer aviso debió insertarse';
    END IF;
    v_av_prod := (v_res->'aviso'->>'id')::UUID;

    -- Reintento con misma clave_dedup NO duplica
    v_res := public.crear_aviso_area(
        v_org_a, v_u_admin_a, 'admin@a.test', 'automatico', 'Producción',
        'Material recibido', 'Llegó acero para EQ-01', NULL, NULL, 'material_recibido', 'dedup:test:1'
    );
    IF (v_res->>'insertado')::BOOLEAN OR NOT (v_res->>'duplicado')::BOOLEAN THEN
        RAISE EXCEPTION 'FALLO: reintento con misma clave_dedup duplicó o no reportó duplicado';
    END IF;

    v_res := public.crear_aviso_area(
        v_org_a, v_u_admin_a, 'admin@a.test', 'manual', 'Almacén',
        'Revisar stock', 'Confirmar ejes', NULL, NULL, NULL, NULL
    );
    v_av_alm := (v_res->'aviso'->>'id')::UUID;

    v_res := public.crear_aviso_area(
        v_org_a, v_u_admin_a, 'admin@a.test', 'manual', 'Todos',
        'Junta general', 'Mañana 9am', NULL, NULL, NULL, NULL
    );
    v_av_tod := (v_res->'aviso'->>'id')::UUID;

    v_res := public.crear_aviso_area(
        v_org_b, v_u_admin_b, 'admin@b.test', 'manual', 'Todos',
        'Aviso Org B', 'Solo Org B', NULL, NULL, NULL, NULL
    );
    v_av_b := (v_res->'aviso'->>'id')::UUID;

    -- 3. Verificar conteo no leídos por perfil
    IF public.contar_avisos_no_leidos(v_org_a, v_u_admin_a) <> 3 THEN
        RAISE EXCEPTION 'FALLO: admin Org A debió ver 3 no leídos, vio %', public.contar_avisos_no_leidos(v_org_a, v_u_admin_a);
    END IF;
    IF public.contar_avisos_no_leidos(v_org_a, v_u_prod_a) <> 2 THEN
        RAISE EXCEPTION 'FALLO: Producción Org A debió ver 2 no leídos (Producción+Todos), vio %', public.contar_avisos_no_leidos(v_org_a, v_u_prod_a);
    END IF;
    IF public.contar_avisos_no_leidos(v_org_a, v_u_sin_a) <> 1 THEN
        RAISE EXCEPTION 'FALLO: Sin área Org A debió ver 1 no leído (Todos), vio %', public.contar_avisos_no_leidos(v_org_a, v_u_sin_a);
    END IF;
    IF public.contar_avisos_no_leidos(v_org_b, v_u_admin_b) <> 1 THEN
        RAISE EXCEPTION 'FALLO: admin Org B debió ver 1 no leído, vio %', public.contar_avisos_no_leidos(v_org_b, v_u_admin_b);
    END IF;

    -- Marcar leído un aviso y verificar conteo
    PERFORM public.marcar_aviso_leido(v_org_a, v_u_prod_a, v_av_prod);
    IF public.contar_avisos_no_leidos(v_org_a, v_u_prod_a) <> 1 THEN
        RAISE EXCEPTION 'FALLO: tras marcar 1 leído, Producción debió tener 1 no leído';
    END IF;
    -- Producción NO puede marcar leído un aviso de Almacén (N4: mensaje claro de área, no de otra org)
    v_blocked := FALSE;
    BEGIN
        PERFORM public.marcar_aviso_leido(v_org_a, v_u_prod_a, v_av_alm);
    EXCEPTION WHEN OTHERS THEN
        IF SQLERRM LIKE '%aviso_otra_area%' THEN v_blocked := TRUE; ELSE RAISE; END IF;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: Producción pudo marcar leído un aviso de Almacén';
    END IF;

    -- 4. Pruebas de RLS como rol anon
    EXECUTE 'SET LOCAL ROLE anon';
    v_blocked := FALSE;
    BEGIN
        SELECT COUNT(*) INTO v_cnt FROM public.avisos_area;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: anon pudo leer avisos_area';
    END IF;

    v_blocked := FALSE;
    BEGIN
        PERFORM public.crear_aviso_area(v_org_a, NULL, NULL, 'manual', 'Todos', 'x', 'x');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: anon pudo invocar crear_aviso_area';
    END IF;
    EXECUTE 'RESET ROLE';

    -- 5. Pruebas de RLS como authenticated (Producción Org A)
    PERFORM set_config('request.jwt.claim.sub', v_u_prod_a::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';

    SELECT COUNT(*) INTO v_cnt FROM public.avisos_area;
    IF v_cnt <> 2 THEN
        RAISE EXCEPTION 'FALLO RLS: Producción Org A vio % avisos (esperados 2)', v_cnt;
    END IF;

    -- No puede insertar directamente en avisos_area
    v_blocked := FALSE;
    BEGIN
        INSERT INTO public.avisos_area (organizacion_id, tipo, area_destino, titulo, mensaje)
        VALUES (v_org_a, 'manual', 'Todos', 'hack', 'hack');
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: authenticated pudo insertar directo en avisos_area';
    END IF;

    -- No puede modificar perfiles_organizacion directamente
    v_blocked := FALSE;
    BEGIN
        UPDATE public.perfiles_organizacion SET area_operativa = 'Dirección', rol = 'propietario' WHERE usuario_id = v_u_prod_a;
    EXCEPTION WHEN insufficient_privilege THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: authenticated pudo modificar perfiles_organizacion directamente';
    END IF;

    -- No puede marcar lectura a nombre de otro usuario
    v_blocked := FALSE;
    BEGIN
        INSERT INTO public.avisos_lecturas (aviso_id, usuario_id, organizacion_id)
        VALUES (v_av_tod, v_u_admin_a, v_org_a);
    EXCEPTION WHEN insufficient_privilege OR check_violation OR others THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: authenticated pudo marcar lectura a nombre de otro usuario';
    END IF;

    -- No puede marcar lectura de un aviso de otra área
    v_blocked := FALSE;
    BEGIN
        INSERT INTO public.avisos_lecturas (aviso_id, usuario_id, organizacion_id)
        VALUES (v_av_alm, v_u_prod_a, v_org_a);
    EXCEPTION WHEN OTHERS THEN
        v_blocked := TRUE;
    END;
    IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALLO: authenticated pudo marcar lectura de un aviso de otra área';
    END IF;

    -- Sí puede marcar lectura de un aviso visible propio
    INSERT INTO public.avisos_lecturas (aviso_id, usuario_id, organizacion_id)
    VALUES (v_av_tod, v_u_prod_a, v_org_a)
    ON CONFLICT DO NOTHING;

    EXECUTE 'RESET ROLE';

    -- 6. Pruebas de RLS como authenticated (Admin Org A ve los 3 de Org A, 0 de Org B)
    PERFORM set_config('request.jwt.claim.sub', v_u_admin_a::TEXT, true);
    EXECUTE 'SET LOCAL ROLE authenticated';
    SELECT COUNT(*) INTO v_cnt FROM public.avisos_area;
    IF v_cnt <> 3 THEN
        RAISE EXCEPTION 'FALLO RLS: Admin Org A vio % avisos (esperados 3)', v_cnt;
    END IF;
    EXECUTE 'RESET ROLE';

    -- Limpiar datos de prueba
    DELETE FROM public.avisos_lecturas WHERE organizacion_id IN (v_org_a, v_org_b);
    DELETE FROM public.avisos_area WHERE organizacion_id IN (v_org_a, v_org_b);
    DELETE FROM public.perfiles_organizacion WHERE organizacion_id IN (v_org_a, v_org_b);
    DELETE FROM public.organizaciones WHERE id IN (v_org_a, v_org_b);

    RAISE NOTICE 'VERIFICACION AREAS Y AVISOS OK: RLS, aislamiento org/area, dedup, privilegios y traduccion validados.';
END $$;

-- ============================================================================
-- Verificador B2 Proyectos (costo real contra cotizado). SOLO LECTURA.
-- Ejecutar tras 20261211_02_proyecto_costos.sql. Primera columna: OK / ERROR.
-- Esperado en producción: todas las filas en OK (24 filas).
-- ============================================================================
WITH comprobaciones(prueba, ok) AS (
    VALUES
    ('columna orden_despiece_entregas.costo_unitario numeric(14,4) nullable',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orden_despiece_entregas' AND column_name = 'costo_unitario' AND data_type = 'numeric' AND numeric_precision = 14 AND numeric_scale = 4 AND is_nullable = 'YES')),
    ('columna plan_tarea_operarios.horas numeric(5,2) nullable',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plan_tarea_operarios' AND column_name = 'horas' AND data_type = 'numeric' AND numeric_precision = 5 AND numeric_scale = 2 AND is_nullable = 'YES')),
    ('check chk_plan_tarea_operarios_horas (horas > 0 y <= 24)',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_plan_tarea_operarios_horas' AND conrelid = 'public.plan_tarea_operarios'::regclass AND pg_get_constraintdef(oid) ILIKE '%> (0)%' AND pg_get_constraintdef(oid) ILIKE '%24%')),
    ('historial de tareas admite el evento horas_capturadas',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'plan_tareas_historial_evento_check' AND pg_get_constraintdef(oid) LIKE '%horas_capturadas%')),
    ('tabla operario_costos_hora existe',
        to_regclass('public.operario_costos_hora') IS NOT NULL),
    ('tabla proyecto_gastos existe',
        to_regclass('public.proyecto_gastos') IS NOT NULL),
    ('operario_costos_hora: RLS activado',
        COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.operario_costos_hora')), false)),
    ('proyecto_gastos: RLS activado',
        COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.proyecto_gastos')), false)),
    ('operario_costos_hora: sin políticas',
        NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'operario_costos_hora')),
    ('proyecto_gastos: sin políticas',
        NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'proyecto_gastos')),
    ('operario_costos_hora: authenticated sin SELECT',
        NOT has_table_privilege('authenticated', 'public.operario_costos_hora', 'SELECT')),
    ('proyecto_gastos: authenticated sin SELECT',
        NOT has_table_privilege('authenticated', 'public.proyecto_gastos', 'SELECT')),
    ('operario_costos_hora: anon sin SELECT',
        NOT has_table_privilege('anon', 'public.operario_costos_hora', 'SELECT')),
    ('proyecto_gastos: anon sin SELECT',
        NOT has_table_privilege('anon', 'public.proyecto_gastos', 'SELECT')),
    ('operarios no trae columna de costo',
        NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'operarios' AND column_name ILIKE '%costo%')),
    ('operario_costos_hora: unique (organizacion, operario, vigente_desde)',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_operario_costos_hora' AND contype = 'u')),
    ('operario_costos_hora: costo_hora > 0',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.operario_costos_hora'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%costo_hora%')),
    ('proyecto_gastos: índice único parcial de partida activa',
        EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'uq_proyecto_gastos_partida_activa' AND indexdef ILIKE '%UNIQUE%' AND indexdef ILIKE '%partida_id IS NOT NULL%' AND indexdef ILIKE '%NOT anulado%')),
    ('proyecto_gastos: monto > 0',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.proyecto_gastos'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%monto%')),
    ('trigger trg_costo_entrega BEFORE INSERT en orden_despiece_entregas',
        EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgname = 'trg_costo_entrega' AND t.tgrelid = 'public.orden_despiece_entregas'::regclass AND NOT t.tgisinternal AND (t.tgtype & 2) = 2 AND (t.tgtype & 4) = 4)),
    ('trigger trg_llenar_fase_entrega sigue presente',
        EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgname = 'trg_llenar_fase_entrega' AND t.tgrelid = 'public.orden_despiece_entregas'::regclass AND NOT t.tgisinternal)),
    ('función trg_fn_costo_entrega: SECURITY DEFINER con search_path fijo',
        EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = 'public.trg_fn_costo_entrega()'::regprocedure AND p.prosecdef AND array_to_string(p.proconfig, ',') LIKE '%search_path=public, pg_temp%')),
    ('función trg_fn_costo_entrega: sin EXECUTE para anon ni authenticated',
        NOT has_function_privilege('anon', 'public.trg_fn_costo_entrega()', 'EXECUTE')
        AND NOT has_function_privilege('authenticated', 'public.trg_fn_costo_entrega()', 'EXECUTE')),
    ('guardar_plan_tarea conserva horas (v_horas_previas)',
        EXISTS (SELECT 1 FROM pg_proc p WHERE p.proname = 'guardar_plan_tarea' AND pg_get_functiondef(p.oid) LIKE '%v_horas_previas%'))
)
SELECT CASE WHEN ok THEN 'OK' ELSE 'ERROR' END AS resultado, prueba
FROM comprobaciones
ORDER BY 1, 2;

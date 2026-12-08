-- ============================================================================
-- Verificador de solo lectura — Proyectos B1 (20261211_01_proyecto_tareas.sql)
-- Primera columna: 'OK' o 'ERROR'
-- ============================================================================

WITH checks AS (
    SELECT
        to_regclass('public.proyecto_tareas') IS NOT NULL AS tabla_existe,
        (
            SELECT COUNT(*)
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'proyecto_tareas'
              AND column_name IN (
                  'id', 'organizacion_id', 'proyecto_id', 'orden_trabajo_id',
                  'titulo', 'descripcion', 'estado', 'responsable_id',
                  'fecha_limite', 'posicion', 'creado_por',
                  'created_at', 'updated_at', 'completada_en'
              )
        ) = 14 AS columnas_ok,
        EXISTS (
            SELECT 1
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'proyecto_tareas'
              AND c.contype = 'c'
              AND pg_get_constraintdef(c.oid) ILIKE '%pendiente%'
              AND pg_get_constraintdef(c.oid) ILIKE '%en_proceso%'
              AND pg_get_constraintdef(c.oid) ILIKE '%bloqueada%'
              AND pg_get_constraintdef(c.oid) ILIKE '%hecha%'
        ) AS check_estado_ok,
        (
            SELECT COUNT(*)
            FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename = 'proyecto_tareas'
              AND indexname IN (
                  'idx_proyecto_tareas_proy_estado_pos',
                  'idx_proyecto_tareas_resp_estado'
              )
        ) = 2 AS indices_ok,
        COALESCE((
            SELECT c.relrowsecurity
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = 'proyecto_tareas'
        ), false) AS rls_activo,
        NOT EXISTS (
            SELECT 1
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'proyecto_tareas'
              AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles))
        ) AS sin_politicas_authenticated,
        EXISTS (
            SELECT 1
            FROM pg_proc p
            WHERE p.oid = to_regprocedure('public.fusionar_proyectos_pedido(uuid,uuid,uuid,uuid)')
              AND p.prosecdef = true
              AND LOWER(p.prosrc) LIKE '%proyecto_tareas%'
              AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
        ) AS fusion_actualizada_ok,
        EXISTS (
            SELECT 1
            FROM pg_proc p
            WHERE p.oid = to_regprocedure('public.mover_proyecto_tarea(uuid,uuid,text,integer)')
              AND p.prosecdef = true
              AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
        ) AS mover_rpc_ok
)
SELECT
    CASE
        WHEN tabla_existe
         AND columnas_ok
         AND check_estado_ok
         AND indices_ok
         AND rls_activo
         AND sin_politicas_authenticated
         AND fusion_actualizada_ok
         AND mover_rpc_ok
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    tabla_existe,
    columnas_ok,
    check_estado_ok,
    indices_ok,
    rls_activo,
    sin_politicas_authenticated,
    fusion_actualizada_ok,
    mover_rpc_ok
FROM checks;

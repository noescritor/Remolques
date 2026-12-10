-- ============================================================================
-- Verificador de solo lectura: Tablero — Botón "Ya salió" y "Ver salidos"
-- Migración: supabase/migrations/20261218_01_tablero_salida.sql
-- Resultado esperado: una sola fila con resultado = 'OK'
-- ============================================================================

WITH checks AS (
    SELECT
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'ordenes_trabajo' AND column_name = 'salio_el'
        ) AS col_salio_el,
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'ordenes_trabajo' AND column_name = 'salio_por'
        ) AS col_salio_por,
        EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = 'public' AND indexname = 'idx_ordenes_trabajo_salidos_linea'
        ) AS idx_salidos,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'marcar_salida_orden'
              AND p.prosecdef = true
        ) AS fn_marcar_ok,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'deshacer_salida_orden'
              AND p.prosecdef = true
        ) AS fn_deshacer_ok,
        (
            NOT has_function_privilege('anon', 'public.marcar_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.marcar_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.marcar_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('anon', 'public.deshacer_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.deshacer_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.deshacer_salida_orden(uuid,uuid,uuid)', 'EXECUTE')
        ) AS permisos_solo_service_role
)
SELECT
    CASE
        WHEN col_salio_el AND col_salio_por AND idx_salidos
             AND fn_marcar_ok AND fn_deshacer_ok AND permisos_solo_service_role
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    col_salio_el,
    col_salio_por,
    idx_salidos,
    fn_marcar_ok,
    fn_deshacer_ok,
    permisos_solo_service_role
FROM checks;

-- ============================================================================
-- Verificador de solo lectura: Limpieza 2 (L1, L2, L5, L6)
-- Migración: supabase/migrations/20261219_01_limpieza_2.sql
-- Resultado esperado: una sola fila con resultado = 'OK'
-- Nota: folios_repetidos es solo informativo (no falla la verificación).
-- ============================================================================

WITH checks AS (
    SELECT
        EXISTS (
            SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'actualizar_fase_orden'
              AND pg_get_functiondef(p.oid) ILIKE '%AND NOT v_no_aplica%'
              AND pg_get_functiondef(p.oid) ILIKE '%r_ord_fase.fecha_fin%'
        ) AS fn_actualizar_fase_l1_l2,
        EXISTS (
            SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'trg_proteger_ordenes_trabajo_directo'
              AND pg_get_functiondef(p.oid) ILIKE '%salio_el%'
              AND pg_get_functiondef(p.oid) ILIKE '%salio_por%'
        ) AS trg_protege_salio,
        EXISTS (
            SELECT 1 FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relname = 'cotizaciones_folios'
              AND c.relrowsecurity = true
        ) AS tabla_cotizaciones_folios_rls,
        (
            NOT has_table_privilege('anon', 'public.cotizaciones_folios', 'SELECT')
            AND NOT has_table_privilege('authenticated', 'public.cotizaciones_folios', 'SELECT')
            AND NOT has_table_privilege('authenticated', 'public.cotizaciones_folios', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.cotizaciones_folios', 'UPDATE')
        ) AS tabla_folios_bloqueada,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'siguiente_folio_cotizacion'
              AND p.prosecdef = true
        ) AS fn_siguiente_folio_ok,
        (
            NOT has_function_privilege('anon', 'public.siguiente_folio_cotizacion(uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.siguiente_folio_cotizacion(uuid)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.siguiente_folio_cotizacion(uuid)', 'EXECUTE')
        ) AS fn_siguiente_folio_solo_service,
        (
            SELECT COUNT(*) FROM (
                SELECT organizacion_id, folio
                FROM public.cotizaciones
                WHERE folio IS NOT NULL
                GROUP BY organizacion_id, folio
                HAVING COUNT(*) > 1
            ) dup
        ) AS folios_repetidos
)
SELECT
    CASE
        WHEN fn_actualizar_fase_l1_l2
             AND trg_protege_salio
             AND tabla_cotizaciones_folios_rls
             AND tabla_folios_bloqueada
             AND fn_siguiente_folio_ok
             AND fn_siguiente_folio_solo_service
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    fn_actualizar_fase_l1_l2,
    trg_protege_salio,
    tabla_cotizaciones_folios_rls,
    tabla_folios_bloqueada,
    fn_siguiente_folio_ok,
    fn_siguiente_folio_solo_service,
    folios_repetidos
FROM checks;

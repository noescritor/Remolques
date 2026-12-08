-- ============================================================================
-- Verificador de solo lectura — Bloque N (Fase de producción en entregas)
-- Seguro para ejecutar en producción: NO escribe datos ni crea organizaciones.
-- Resultado esperado: una sola fila con resultado = 'OK'.
-- ============================================================================

WITH checks AS (
    SELECT
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'orden_despiece_entregas'
              AND column_name = 'fase_produccion_id'
              AND is_nullable = 'YES'
        ) AS col_fase_ok,
        EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.orden_despiece_entregas'::regclass
              AND contype = 'f'
              AND pg_get_constraintdef(oid) LIKE '%fase_produccion_id%fases_produccion%'
        ) AS fk_fase_ok,
        EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename = 'orden_despiece_entregas'
              AND indexname = 'idx_orden_despiece_entregas_fase_prod'
        ) AS idx_fase_ok,
        EXISTS (
            SELECT 1 FROM pg_trigger
            WHERE tgrelid = 'public.orden_despiece_entregas'::regclass
              AND tgname = 'trg_llenar_fase_entrega'
              AND NOT tgisinternal
        ) AS trigger_ok,
        EXISTS (
            SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public'
              AND p.proname = 'trg_fn_llenar_fase_entrega'
              AND p.prosecdef = TRUE
              AND has_function_privilege('service_role', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
        ) AS fn_segura_ok
)
SELECT
    CASE
        WHEN col_fase_ok AND fk_fase_ok AND idx_fase_ok AND trigger_ok AND fn_segura_ok
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    col_fase_ok,
    fk_fase_ok,
    idx_fase_ok,
    trigger_ok,
    fn_segura_ok
FROM checks;

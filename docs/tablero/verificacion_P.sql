-- ============================================================================
-- Verificador de solo lectura — Bloque P (Tablero: Por entrar / En producción)
-- Seguro para ejecutar en producción: NO escribe datos ni crea organizaciones.
-- Resultado esperado: una sola fila con estado = 'OK'.
-- ============================================================================

WITH checks AS (
    SELECT
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'ordenes_trabajo'
              AND column_name = 'etapa' AND is_nullable = 'NO'
              AND column_default LIKE '%por_entrar%'
        ) AS col_etapa_ok,
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'ordenes_trabajo'
              AND column_name = 'ingresada_el'
        ) AS col_ingresada_el_ok,
        EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'ordenes_trabajo'
              AND column_name = 'ingresada_por'
        ) AS col_ingresada_por_ok,
        EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'public.ordenes_trabajo'::regclass
              AND conname = 'ordenes_trabajo_etapa_check'
        ) AS check_etapa_ok,
        EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = 'public' AND tablename = 'ordenes_trabajo'
              AND indexname = 'idx_ordenes_trabajo_org_linea_etapa'
        ) AS idx_etapa_ok,
        EXISTS (
            SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'cambiar_etapa_orden'
              AND p.prosecdef = TRUE
              AND has_function_privilege('service_role', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
        ) AS rpc_cambiar_etapa_ok,
        EXISTS (
            SELECT 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'actualizar_fase_orden'
              AND p.prosecdef = TRUE
              AND has_function_privilege('service_role', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
              AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
        ) AS rpc_actualizar_fase_ok,
        (SELECT COUNT(*) FROM public.ordenes_trabajo WHERE etapa NOT IN ('por_entrar', 'en_produccion')) = 0 AS datos_validos_ok
)
SELECT
    CASE
        WHEN col_etapa_ok AND col_ingresada_el_ok AND col_ingresada_por_ok
         AND check_etapa_ok AND idx_etapa_ok
         AND rpc_cambiar_etapa_ok AND rpc_actualizar_fase_ok
         AND datos_validos_ok
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    col_etapa_ok,
    col_ingresada_el_ok,
    col_ingresada_por_ok,
    check_etapa_ok,
    idx_etapa_ok,
    rpc_cambiar_etapa_ok,
    rpc_actualizar_fase_ok,
    datos_validos_ok
FROM checks;

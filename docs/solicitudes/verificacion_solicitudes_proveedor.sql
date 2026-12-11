-- ============================================================================
-- Verificador de solo lectura: Solicitudes de cotización a proveedores
-- Migración: supabase/migrations/20261220_01_solicitudes_proveedor.sql
-- Resultado esperado: una sola fila con resultado = 'OK'
-- ============================================================================

WITH checks AS (
    SELECT
        (
            SELECT COUNT(*) = 4
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'productos'
              AND column_name IN ('clave_contpaqi', 'id_contpaqi', 'clave_sat', 'clave_unidad_sat')
        ) AS cols_productos_contpaqi,
        (
            EXISTS (
                SELECT 1 FROM pg_indexes
                WHERE schemaname = 'public' AND indexname = 'idx_productos_org_id_contpaqi_uniq'
            )
            AND EXISTS (
                SELECT 1 FROM pg_indexes
                WHERE schemaname = 'public' AND indexname = 'idx_productos_org_clave_contpaqi'
            )
        ) AS indices_productos_ok,
        (
            SELECT COUNT(*) = 6
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname IN (
                  'solicitudes_proveedor',
                  'solicitud_proveedor_invitados',
                  'solicitud_proveedor_partidas',
                  'solicitud_proveedor_precios',
                  'producto_proveedor',
                  'solicitudes_proveedor_folios'
              )
              AND c.relrowsecurity = true
        ) AS tablas_con_rls,
        (
            NOT has_table_privilege('authenticated', 'public.solicitudes_proveedor', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.solicitudes_proveedor', 'UPDATE')
            AND NOT has_table_privilege('authenticated', 'public.solicitud_proveedor_partidas', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.solicitud_proveedor_invitados', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.solicitud_proveedor_precios', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.producto_proveedor', 'INSERT')
            AND NOT has_table_privilege('authenticated', 'public.solicitudes_proveedor_folios', 'SELECT')
        ) AS permisos_tablas_ok,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'siguiente_folio_solicitud_proveedor'
              AND p.prosecdef = true
        ) AS fn_folio_ok,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'generar_compras_desde_solicitud'
              AND p.prosecdef = true
        ) AS fn_generar_ok,
        (
            SELECT COUNT(*) = 1 FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'sugerir_proveedores_historial'
              AND p.prosecdef = true
        ) AS fn_sugerir_ok,
        (
            NOT has_function_privilege('anon', 'public.siguiente_folio_solicitud_proveedor(uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.siguiente_folio_solicitud_proveedor(uuid)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.siguiente_folio_solicitud_proveedor(uuid)', 'EXECUTE')
            AND NOT has_function_privilege('anon', 'public.generar_compras_desde_solicitud(uuid,uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.generar_compras_desde_solicitud(uuid,uuid,uuid)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.generar_compras_desde_solicitud(uuid,uuid,uuid)', 'EXECUTE')
            AND NOT has_function_privilege('anon', 'public.sugerir_proveedores_historial(uuid,text,text[],integer)', 'EXECUTE')
            AND NOT has_function_privilege('authenticated', 'public.sugerir_proveedores_historial(uuid,text,text[],integer)', 'EXECUTE')
            AND has_function_privilege('service_role', 'public.sugerir_proveedores_historial(uuid,text,text[],integer)', 'EXECUTE')
        ) AS permisos_rpc_solo_service
)
SELECT
    CASE
        WHEN cols_productos_contpaqi
             AND indices_productos_ok
             AND tablas_con_rls
             AND permisos_tablas_ok
             AND fn_folio_ok
             AND fn_generar_ok
             AND fn_sugerir_ok
             AND permisos_rpc_solo_service
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    cols_productos_contpaqi,
    indices_productos_ok,
    tablas_con_rls,
    permisos_tablas_ok,
    fn_folio_ok,
    fn_generar_ok,
    fn_sugerir_ok,
    permisos_rpc_solo_service
FROM checks;

-- Verificador de solo lectura para Bloque K2 (vales de almacén y descuento en despiece)
-- No escribe ni crea organizaciones de prueba; apto para correr en producción.
-- Resultado esperado: primera columna = 'OK' y todas las banderas = true.

WITH checks AS (
  SELECT
    EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'vales_almacen'
    ) AS tabla_vales,
    EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'vales_almacen_lineas'
    ) AS tabla_lineas,
    EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'vales_almacen_folios'
    ) AS tabla_folios,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'orden_despiece_entregas'
        AND column_name = 'vale_id'
    ) AS entrega_tiene_vale_id,
    (
      SELECT relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'vales_almacen'
    ) AS rls_vales,
    (
      SELECT relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'vales_almacen_lineas'
    ) AS rls_lineas,
    NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename IN ('vales_almacen', 'vales_almacen_lineas')
        AND cmd IN ('INSERT', 'UPDATE', 'DELETE')
    ) AS vales_sin_escritura_auth,
    EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'registrar_vale_almacen'
        AND p.prosecdef = true
    ) AS rpc_registrar_vale,
    EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'cancelar_vale_almacen'
        AND p.prosecdef = true
    ) AS rpc_cancelar_vale,
    NOT has_function_privilege('authenticated', 'public.registrar_vale_almacen(uuid,uuid,jsonb)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.registrar_vale_almacen(uuid,uuid,jsonb)', 'EXECUTE')
      AND NOT has_function_privilege('authenticated', 'public.cancelar_vale_almacen(uuid,uuid,uuid,text)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.cancelar_vale_almacen(uuid,uuid,uuid,text)', 'EXECUTE')
      AS rpcs_solo_service_role,
    (
      SELECT COUNT(*) = 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'registrar_entrega_despiece'
    ) AS firma_unica_entrega_despiece,
    (
      SELECT COUNT(*) = 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = 'entregar_fase_despiece'
    ) AS firma_unica_entregar_fase,
    (
      SELECT COUNT(*)
      FROM public.productos p
      LEFT JOIN (
        SELECT organizacion_id, producto_id, SUM(cantidad) AS suma_ex
        FROM public.existencias
        GROUP BY organizacion_id, producto_id
      ) e ON e.organizacion_id = p.organizacion_id AND e.producto_id = p.id
      WHERE COALESCE(p.stock_actual, 0) <> COALESCE(e.suma_ex, 0)
    ) AS productos_descuadrados
)
SELECT
  CASE
    WHEN tabla_vales
     AND tabla_lineas
     AND tabla_folios
     AND entrega_tiene_vale_id
     AND rls_vales
     AND rls_lineas
     AND vales_sin_escritura_auth
     AND rpc_registrar_vale
     AND rpc_cancelar_vale
     AND rpcs_solo_service_role
     AND firma_unica_entrega_despiece
     AND firma_unica_entregar_fase
     AND productos_descuadrados = 0
    THEN 'OK'
    ELSE 'ERROR'
  END AS estado,
  tabla_vales,
  tabla_lineas,
  tabla_folios,
  entrega_tiene_vale_id,
  rls_vales,
  rls_lineas,
  vales_sin_escritura_auth,
  rpc_registrar_vale,
  rpc_cancelar_vale,
  rpcs_solo_service_role,
  firma_unica_entrega_despiece,
  firma_unica_entregar_fase,
  productos_descuadrados
FROM checks;

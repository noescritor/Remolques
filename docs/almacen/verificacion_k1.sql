-- Verificador de solo lectura para Bloque K1 (almacenes, existencias y mover_inventario)
-- No escribe ni crea organizaciones de prueba; apto para correr en producción.
-- Resultado esperado: primera columna = 'OK' y todas las banderas = true, descuadrados = 0.

WITH checks AS (
  SELECT
    EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'almacenes'
    ) AS tabla_almacenes,
    EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'existencias'
    ) AS tabla_existencias,
    (
      SELECT COUNT(*) = 3 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'movimientos_inventario'
        AND column_name IN ('almacen_id', 'orden_trabajo_id', 'costo_unitario')
    ) AS columnas_movimientos,
    (
      SELECT relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'almacenes'
    ) AS rls_almacenes,
    (
      SELECT relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'existencias'
    ) AS rls_existencias,
    NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'movimientos_inventario'
        AND cmd IN ('INSERT', 'UPDATE', 'DELETE')
    ) AS movs_sin_escritura_auth,
    EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'mover_inventario'
        AND p.prosecdef = true
    ) AS rpc_mover_inventario,
    NOT has_function_privilege('authenticated', 'public.mover_inventario(uuid,uuid,jsonb)', 'EXECUTE')
      AND NOT has_function_privilege('anon', 'public.mover_inventario(uuid,uuid,jsonb)', 'EXECUTE')
      AS mover_solo_service_role,
    EXISTS (
      SELECT 1 FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = 'productos'
        AND t.tgname = 'trg_proteger_stock_actual_productos'
        AND NOT t.tgisinternal
    ) AS trigger_protege_stock,
    NOT EXISTS (
      SELECT 1 FROM public.organizaciones o
      WHERE NOT EXISTS (
        SELECT 1 FROM public.almacenes a
        WHERE a.organizacion_id = o.id AND a.es_principal = true
      )
    ) AS toda_org_con_principal,
    (
      SELECT COUNT(*)
      FROM public.productos p
      LEFT JOIN (
        SELECT organizacion_id, producto_id, SUM(cantidad) AS suma_ex
        FROM public.existencias
        GROUP BY organizacion_id, producto_id
      ) e ON e.organizacion_id = p.organizacion_id AND e.producto_id = p.id
      WHERE COALESCE(p.stock_actual, 0) <> COALESCE(e.suma_ex, 0)
    ) AS productos_descuadrados,
    (
      SELECT COUNT(*)
      FROM public.movimientos_inventario
      WHERE referencia LIKE 'Arranque K1: existencia negativa %'
    ) AS negativos_corregidos_arranque
)
SELECT
  CASE
    WHEN tabla_almacenes
     AND tabla_existencias
     AND columnas_movimientos
     AND rls_almacenes
     AND rls_existencias
     AND movs_sin_escritura_auth
     AND rpc_mover_inventario
     AND mover_solo_service_role
     AND trigger_protege_stock
     AND toda_org_con_principal
     AND productos_descuadrados = 0
    THEN 'OK'
    ELSE 'ERROR'
  END AS estado,
  tabla_almacenes,
  tabla_existencias,
  columnas_movimientos,
  rls_almacenes,
  rls_existencias,
  movs_sin_escritura_auth,
  rpc_mover_inventario,
  mover_solo_service_role,
  trigger_protege_stock,
  toda_org_con_principal,
  productos_descuadrados,
  negativos_corregidos_arranque
FROM checks;

-- 3_verificar.sql (SOLO LECTURA) — Verificación posterior a 2_proveedores_cxp.sql
-- Devuelve UNA SOLA TABLA con columna ok para el SQL Editor de Supabase.
SELECT * FROM (
  SELECT
    1 AS orden,
    'columna proveedores.activo' AS comprobacion,
    COALESCE(
      (
        SELECT data_type || ' NOT NULL DEFAULT ' || COALESCE(column_default, '')
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'proveedores'
          AND column_name = 'activo'
          AND is_nullable = 'NO'
      ),
      'AUSENTE'
    ) AS detalle,
    EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'proveedores'
        AND column_name = 'activo'
        AND data_type = 'boolean'
        AND is_nullable = 'NO'
    ) AS ok

  UNION ALL
  SELECT
    2,
    'indice idx_proveedores_org_activo',
    CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_proveedores_org_activo') THEN 'creado' ELSE 'AUSENTE' END,
    EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_proveedores_org_activo')

  UNION ALL
  SELECT
    3,
    'indice idx_facturas_proveedor_org_created',
    CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_facturas_proveedor_org_created') THEN 'creado' ELSE 'AUSENTE' END,
    EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_facturas_proveedor_org_created')

  UNION ALL
  SELECT
    4,
    'indice idx_pagos_proveedor_org_created',
    CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_pagos_proveedor_org_created') THEN 'creado' ELSE 'AUSENTE' END,
    EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'idx_pagos_proveedor_org_created')

  UNION ALL
  SELECT
    5,
    'proveedores activos/inactivos',
    'total=' || COUNT(*) || ', activos=' || COUNT(*) FILTER (WHERE activo = true) || ', inactivos=' || COUNT(*) FILTER (WHERE activo = false),
    COUNT(*) FILTER (WHERE activo IS NULL) = 0
  FROM public.proveedores
) t
ORDER BY orden;

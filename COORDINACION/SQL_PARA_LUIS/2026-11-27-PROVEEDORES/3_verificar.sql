-- 3_verificar.sql (SOLO LECTURA) — Verificación posterior a 2_proveedores_cxp.sql
SELECT
  column_name,
  data_type,
  is_nullable,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'proveedores'
  AND column_name = 'activo';

SELECT
  indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN (
    'idx_proveedores_org_activo',
    'idx_facturas_proveedor_org_created',
    'idx_pagos_proveedor_org_created'
  )
ORDER BY indexname;

SELECT
  COUNT(*) AS total_proveedores,
  COUNT(*) FILTER (WHERE activo = true) AS activos,
  COUNT(*) FILTER (WHERE activo = false) AS inactivos
FROM public.proveedores;

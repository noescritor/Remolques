-- 2_proveedores_cxp.sql — Migración idempotente de Proveedores y CxP
-- Agrega columna activo en proveedores e índices de rendimiento para paginación/filtros.

BEGIN;

ALTER TABLE public.proveedores
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_proveedores_org_activo
  ON public.proveedores (organizacion_id, activo);

CREATE INDEX IF NOT EXISTS idx_facturas_proveedor_org_created
  ON public.facturas_proveedor (organizacion_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_pagos_proveedor_org_created
  ON public.pagos_proveedor (organizacion_id, created_at DESC);

COMMIT;

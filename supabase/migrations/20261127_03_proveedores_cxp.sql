-- Migración 20261127_03_proveedores_cxp.sql
-- Bloque: Proveedores y Cuentas por Pagar
-- 1. Columna activo en public.proveedores (idempotente) para desactivar/reactivar sin perder historial
-- 2. Índices de apoyo para filtros/orden de facturas y pagos de proveedor por organización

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

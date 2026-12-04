-- 20261204_01_proveedores_acero.sql
-- Agrega la marca proveedores.es_acero (boolean not null default false) para identificar
-- proveedores de acero en el reporte de kilos comprados por mes.
-- Idempotente: se puede ejecutar dos veces sin error y NO marca proveedores automáticamente.

ALTER TABLE public.proveedores
  ADD COLUMN IF NOT EXISTS es_acero BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_proveedores_org_es_acero
  ON public.proveedores (organizacion_id)
  WHERE es_acero = TRUE;

-- Verificación de una sola fila
SELECT
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'proveedores'
      AND column_name = 'es_acero'
  ) AS columna_es_acero_existe,
  COUNT(*) AS total_proveedores,
  COUNT(*) FILTER (WHERE es_acero IS TRUE) AS proveedores_marcados_acero
FROM public.proveedores;

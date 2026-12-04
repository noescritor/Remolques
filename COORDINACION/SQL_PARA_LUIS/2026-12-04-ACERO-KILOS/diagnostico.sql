-- diagnostico.sql (SOLO LECTURA)
-- Sugerencia de proveedores que podrían marcarse como "Proveedor de acero"
-- porque su nombre aparece en acero_precios.proveedor.
-- No modifica ningún dato; correr antes de 20261204_01_proveedores_acero.sql.

WITH precios_prov AS (
  SELECT
    ap.organizacion_id,
    ap.proveedor AS proveedor_en_acero_precios,
    regexp_replace(
      upper(translate(trim(coalesce(ap.proveedor, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')),
      '\s+', ' ', 'g'
    ) AS norm_precio,
    COUNT(*) AS registros_en_acero_precios
  FROM public.acero_precios ap
  WHERE trim(coalesce(ap.proveedor, '')) <> ''
  GROUP BY ap.organizacion_id, ap.proveedor
),
provs AS (
  SELECT
    p.id,
    p.organizacion_id,
    p.nombre,
    p.razon_social,
    p.rfc,
    p.activo,
    regexp_replace(
      upper(translate(trim(coalesce(p.nombre, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')),
      '\s+', ' ', 'g'
    ) AS norm_nombre,
    regexp_replace(
      upper(translate(trim(coalesce(p.razon_social, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')),
      '\s+', ' ', 'g'
    ) AS norm_razon
  FROM public.proveedores p
)
SELECT
  p.id AS proveedor_id,
  p.nombre AS proveedor_nombre,
  p.razon_social,
  p.rfc,
  p.activo,
  pp.proveedor_en_acero_precios,
  pp.registros_en_acero_precios,
  (
    SELECT COUNT(*)
    FROM public.facturas_proveedor f
    WHERE f.organizacion_id = p.organizacion_id
      AND f.proveedor_id = p.id
      AND f.estado <> 'cancelada'
  ) AS facturas_vigentes
FROM provs p
JOIN precios_prov pp
  ON pp.organizacion_id = p.organizacion_id
 AND (
   p.norm_nombre = pp.norm_precio
   OR (p.norm_razon <> '' AND p.norm_razon = pp.norm_precio)
   OR (length(pp.norm_precio) >= 4 AND (p.norm_nombre LIKE '%' || pp.norm_precio || '%' OR pp.norm_precio LIKE '%' || p.norm_nombre || '%'))
 )
ORDER BY pp.registros_en_acero_precios DESC, p.nombre ASC;

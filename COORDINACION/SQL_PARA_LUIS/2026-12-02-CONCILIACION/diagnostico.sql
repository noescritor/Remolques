-- Diagnóstico de solo lectura: facturas de proveedor por año, con/sin XML y método PUE/PPD.
-- Seguro para correr antes y después de la migración de conciliación CxP.

SELECT
  EXTRACT(YEAR FROM f.fecha_emision)::INT AS anio,
  COUNT(*) AS total_facturas,
  COUNT(*) FILTER (WHERE f.estado <> 'cancelada') AS facturas_activas,
  COUNT(*) FILTER (WHERE f.estado = 'cancelada') AS facturas_canceladas,
  COUNT(*) FILTER (WHERE c.id IS NOT NULL) AS con_xml,
  COUNT(*) FILTER (WHERE c.id IS NULL) AS sin_xml,
  COUNT(*) FILTER (WHERE UPPER(COALESCE(c.metodo_pago, '')) = 'PUE') AS pue,
  COUNT(*) FILTER (WHERE UPPER(COALESCE(c.metodo_pago, '')) = 'PPD') AS ppd,
  COUNT(*) FILTER (WHERE c.id IS NOT NULL AND UPPER(COALESCE(c.metodo_pago, '')) NOT IN ('PUE', 'PPD')) AS xml_otro_metodo
FROM facturas_proveedor f
LEFT JOIN facturas_proveedor_cfdi c
  ON c.organizacion_id = f.organizacion_id
 AND (c.factura_id = f.id OR (f.uuid_fiscal IS NOT NULL AND UPPER(c.uuid_fiscal) = UPPER(f.uuid_fiscal)))
GROUP BY EXTRACT(YEAR FROM f.fecha_emision)::INT
ORDER BY anio DESC;

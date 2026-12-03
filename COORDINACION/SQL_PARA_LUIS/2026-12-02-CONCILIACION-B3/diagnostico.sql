-- Diagnóstico de solo lectura previo a Conciliación CxP Bloque 3
-- Seguro para correr en producción: únicamente consultas SELECT.

-- 1. Cantidad de notas de remisión activas en el sistema
SELECT
    COUNT(*) AS notas_remision_activas,
    COALESCE(SUM(importe), 0)::NUMERIC(14,2) AS importe_total_notas
FROM facturas_proveedor
WHERE estado <> 'cancelada'
  AND tipo_documento = 'nota_remision';

-- 2. Facturas candidatas a ser respaldo de una nota de remisión
--    Misma regla que el reporte de posibles duplicados:
--    mismo proveedor y moneda, fecha de emisión dentro de ±60 días de la nota,
--    y suma de facturas candidatas <= importe de la nota.
WITH notas AS (
    SELECT id, organizacion_id, proveedor_id, folio, fecha_emision, moneda, importe
    FROM facturas_proveedor
    WHERE estado <> 'cancelada'
      AND tipo_documento = 'nota_remision'
),
candidatas AS (
    SELECT
        n.id AS nota_id,
        n.folio AS nota_folio,
        n.importe AS nota_importe,
        f.id AS factura_id,
        f.folio AS factura_folio,
        f.importe AS factura_importe
    FROM notas n
    JOIN facturas_proveedor f
      ON f.organizacion_id = n.organizacion_id
     AND f.proveedor_id = n.proveedor_id
     AND UPPER(COALESCE(f.moneda, 'MXN')) = UPPER(COALESCE(n.moneda, 'MXN'))
     AND f.estado <> 'cancelada'
     AND f.tipo_documento = 'factura'
     AND f.id <> n.id
     AND ABS(f.fecha_emision - n.fecha_emision) <= 60
),
notas_con_suma AS (
    SELECT
        nota_id,
        nota_importe,
        COUNT(*) AS num_facturas_candidatas,
        SUM(factura_importe)::NUMERIC(14,2) AS suma_facturas_candidatas
    FROM candidatas
    GROUP BY nota_id, nota_importe
    HAVING SUM(factura_importe) <= nota_importe + 0.01
)
SELECT
    COUNT(*) AS notas_con_posibles_respaldos,
    COALESCE(SUM(num_facturas_candidatas), 0) AS facturas_candidatas_respaldo,
    COALESCE(SUM(suma_facturas_candidatas), 0)::NUMERIC(14,2) AS importe_candidatas_respaldo
FROM notas_con_suma;

-- 3. Pagos en efectivo activos que no tienen referencia (folio de recibo)
SELECT
    (SELECT COUNT(*) FROM cxp_pagos_proveedor
     WHERE anulado = false
       AND LOWER(COALESCE(forma_pago, '')) = 'efectivo'
       AND NULLIF(BTRIM(COALESCE(referencia, '')), '') IS NULL) AS pagos_proveedor_efectivo_sin_ref,
    (SELECT COUNT(*) FROM pagos_factura
     WHERE anulado = false
       AND LOWER(COALESCE(metodo_pago, '')) = 'efectivo'
       AND NULLIF(BTRIM(COALESCE(referencia, '')), '') IS NULL) AS pagos_factura_efectivo_sin_ref;

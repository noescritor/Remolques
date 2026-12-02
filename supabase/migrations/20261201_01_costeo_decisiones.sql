-- Migración: Decisiones de costeo de Leolca (2026-12-01)
-- Idempotente: correrla dos veces no duplica nada y nunca pisa un costo que ya exista.
-- No escribe organizacion_id a mano: lo toma de las filas existentes.

BEGIN;

-- 1. Parámetros de costeo: indirectos_pct (2.5%) y utilidad_pct (22%)
--    Se insertan para cada organización que ya tenga ganancia_factura, sin borrar ganancia_factura.
INSERT INTO parametros_costeo (organizacion_id, clave, valor)
SELECT organizacion_id,
       'indirectos_pct',
       '{"plataforma": 0.025, "dolly": 0.025, "gondola": 0.025}'::jsonb
FROM parametros_costeo
WHERE clave = 'ganancia_factura'
ON CONFLICT (organizacion_id, clave) DO NOTHING;

INSERT INTO parametros_costeo (organizacion_id, clave, valor)
SELECT organizacion_id,
       'utilidad_pct',
       '{"plataforma": 0.22, "dolly": 0.22, "gondola": 0.22}'::jsonb
FROM parametros_costeo
WHERE clave = 'ganancia_factura'
ON CONFLICT (organizacion_id, clave) DO NOTHING;

-- 2. Producto PUENTES DE SUSPENSIÓN (PTR A 2 X 6"): 967.50 (Excel hoja TARIFARIO B23)
--    Solo pone 967.50 y "Tarifario B23" si hoy tiene costo 0 / NULL.
--    Si ya tenía costo > 0, no pisa el costo ni lo marca "Tarifario B23".
UPDATE productos
SET costo = CASE
              WHEN COALESCE(costo, 0) = 0 THEN 967.50
              ELSE costo
            END,
    descripcion = CASE
                    WHEN COALESCE(costo, 0) = 0 AND (descripcion = 'SIN PRECIO' OR descripcion IS NULL OR btrim(descripcion) = '')
                      THEN 'PTR A 2 X 6" (Tarifario B23)'
                    WHEN COALESCE(costo, 0) > 0 AND descripcion = 'SIN PRECIO'
                      THEN 'PTR A 2 X 6"'
                    ELSE descripcion
                  END
WHERE nombre = 'PUENTES DE SUSPENSIÓN (PTR A 2 X 6")'
  AND (COALESCE(costo, 0) = 0 OR descripcion = 'SIN PRECIO');

-- 3. opcion_costos: plataforma, abs/3e_1_retractil = 27,000 (Excel hoja TARIFARIO C76)
INSERT INTO opcion_costos (
  organizacion_id,
  opcion_id,
  tipo_modelo,
  cantidad_base,
  escala,
  costo_unitario,
  fuente,
  notas
)
SELECT o.organizacion_id,
       o.id,
       'plataforma',
       1,
       'fija',
       27000,
       'Tarifario',
       'Excel, hoja TARIFARIO C76'
FROM opciones_configuracion o
JOIN grupos_configuracion g ON g.id = o.grupo_id
WHERE g.clave = 'abs'
  AND o.clave = '3e_1_retractil'
ON CONFLICT (opcion_id, tipo_modelo) DO NOTHING;

-- 4. Precios copiados de otro tipo de remolque (misma cantidad_base y escala; fuente "Supuesto: copiado de <tipo>")
--    No se toca el ABS de 3 ejes del dolly.
WITH copias (grupo_clave, opcion_clave, tipo_origen, tipo_destino) AS (
  VALUES
    -- dolly <- plataforma
    ('eje', 'ampro', 'plataforma', 'dolly'),
    ('eje', 'fleet_master', 'plataforma', 'dolly'),
    ('suspension', 'ampro', 'plataforma', 'dolly'),
    ('suspension', 'fleet_master', 'plataforma', 'dolly'),
    ('suspension', 'hendrickson', 'plataforma', 'dolly'),
    ('suspension', 'alta_hendrickson', 'plataforma', 'dolly'),
    -- plataforma <- gondola
    ('suspension', 'phm', 'gondola', 'plataforma'),
    -- gondola y dolly <- plataforma
    ('retractil', 'chico', 'plataforma', 'gondola'),
    ('retractil', 'chico', 'plataforma', 'dolly')
)
INSERT INTO opcion_costos (
  organizacion_id,
  opcion_id,
  tipo_modelo,
  cantidad_base,
  escala,
  costo_unitario,
  fuente,
  notas,
  producto_id,
  costo_desde_producto
)
SELECT oc_orig.organizacion_id,
       oc_orig.opcion_id,
       c.tipo_destino,
       oc_orig.cantidad_base,
       oc_orig.escala,
       oc_orig.costo_unitario,
       'Supuesto: copiado de ' || c.tipo_origen,
       'Copiado de ' || c.tipo_origen || ' por decisión de costeo 2026-12-01 (por confirmar)',
       oc_orig.producto_id,
       oc_orig.costo_desde_producto
FROM copias c
JOIN grupos_configuracion g ON g.clave = c.grupo_clave
JOIN opciones_configuracion o ON o.grupo_id = g.id AND o.clave = c.opcion_clave
JOIN opcion_costos oc_orig ON oc_orig.opcion_id = o.id AND oc_orig.tipo_modelo = c.tipo_origen
ON CONFLICT (opcion_id, tipo_modelo) DO NOTHING;

-- 5. Opciones cliente y usado en grupos eje y suspension (sin duplicar)
INSERT INTO opciones_configuracion (
  grupo_id,
  organizacion_id,
  clave,
  nombre,
  activo
)
SELECT g.id,
       g.organizacion_id,
       op.clave,
       op.nombre,
       true
FROM grupos_configuracion g
CROSS JOIN (
  VALUES
    ('cliente', 'Los proporciona el cliente'),
    ('usado', 'Usado')
) AS op(clave, nombre)
WHERE g.clave IN ('eje', 'suspension')
ON CONFLICT (grupo_id, clave) DO NOTHING;

COMMIT;

-- 6. Resumen de solo lectura de lo que quedó en la base
SELECT seccion, detalle, valor, fuente
FROM (
  SELECT 1 AS orden,
         'parametros_costeo' AS seccion,
         clave AS detalle,
         valor::text AS valor,
         'parametros_costeo' AS fuente
  FROM parametros_costeo
  WHERE clave IN ('indirectos_pct', 'utilidad_pct', 'ganancia_factura')

  UNION ALL

  SELECT 2 AS orden,
         'producto_acero' AS seccion,
         nombre AS detalle,
         costo::text AS valor,
         COALESCE(descripcion, '') AS fuente
  FROM productos
  WHERE nombre = 'PUENTES DE SUSPENSIÓN (PTR A 2 X 6")'

  UNION ALL

  SELECT 3 AS orden,
         'opcion_costos (' || oc.tipo_modelo || ')' AS seccion,
         g.clave || '/' || o.clave AS detalle,
         oc.costo_unitario::text || ' (cant=' || oc.cantidad_base::text || ', escala=' || oc.escala || ')' AS valor,
         COALESCE(oc.fuente, '') AS fuente
  FROM opcion_costos oc
  JOIN opciones_configuracion o ON o.id = oc.opcion_id
  JOIN grupos_configuracion g ON g.id = o.grupo_id
  WHERE (oc.tipo_modelo = 'plataforma' AND g.clave = 'abs' AND o.clave = '3e_1_retractil')
     OR (oc.tipo_modelo = 'dolly' AND g.clave = 'eje' AND o.clave IN ('ampro', 'fleet_master'))
     OR (oc.tipo_modelo = 'dolly' AND g.clave = 'suspension' AND o.clave IN ('ampro', 'fleet_master', 'hendrickson', 'alta_hendrickson'))
     OR (oc.tipo_modelo = 'plataforma' AND g.clave = 'suspension' AND o.clave = 'phm')
     OR (oc.tipo_modelo IN ('gondola', 'dolly') AND g.clave = 'retractil' AND o.clave = 'chico')

  UNION ALL

  SELECT 4 AS orden,
         'opciones_configuracion' AS seccion,
         g.clave || '/' || o.clave AS detalle,
         o.nombre AS valor,
         CASE WHEN o.activo THEN 'activo' ELSE 'inactivo' END AS fuente
  FROM opciones_configuracion o
  JOIN grupos_configuracion g ON g.id = o.grupo_id
  WHERE g.clave IN ('eje', 'suspension')
    AND o.clave IN ('cliente', 'usado')
) resumen
ORDER BY orden, seccion, detalle;

-- 1_antes.sql — Diagnóstico de solo lectura previo a Migración Proyectos (Bloque T)
-- Devuelve UNA sola fila para que el SQL Editor de Supabase muestre todo el diagnóstico completo.

WITH RECURSIVE cot_raices AS (
    SELECT id, id AS raiz_id, cotizacion_padre_id, 0 AS profundidad
    FROM cotizaciones
    WHERE cotizacion_padre_id IS NULL
    UNION ALL
    SELECT c.id, cr.raiz_id, c.cotizacion_padre_id, cr.profundidad + 1
    FROM cotizaciones c
    JOIN cot_raices cr ON c.cotizacion_padre_id = cr.id
    WHERE cr.profundidad < 25
),
ordenes_clasificadas AS (
    SELECT
        ot.id,
        ot.organizacion_id,
        ot.origen,
        ot.cotizacion_id,
        COALESCE(cr.raiz_id, ot.cotizacion_id) AS raiz_id
    FROM ordenes_trabajo ot
    LEFT JOIN cot_raices cr ON cr.id = ot.cotizacion_id
)
SELECT
    (SELECT COUNT(*) FROM ordenes_trabajo) AS total_ordenes,
    (SELECT COUNT(*) FROM ordenes_trabajo WHERE origen = 'cotizacion') AS ordenes_origen_cotizacion,
    (SELECT COUNT(*) FROM ordenes_trabajo WHERE origen = 'manual') AS ordenes_origen_manual,
    (SELECT COUNT(*) FROM ordenes_trabajo WHERE cotizacion_id IS NOT NULL) AS ordenes_con_cotizacion,
    (SELECT COUNT(DISTINCT (organizacion_id, raiz_id)) FROM ordenes_clasificadas WHERE cotizacion_id IS NOT NULL) AS cotizaciones_raiz_con_ordenes,
    (SELECT COUNT(*) FROM compras_proveedor WHERE cotizacion_id IS NOT NULL) AS compras_con_cotizacion_id,
    (SELECT COUNT(*) FROM proyectos) AS filas_tabla_proyectos_vieja,
    (
        (SELECT COUNT(DISTINCT (organizacion_id, raiz_id)) FROM ordenes_clasificadas WHERE cotizacion_id IS NOT NULL)
        + (SELECT COUNT(*) FROM ordenes_trabajo WHERE cotizacion_id IS NULL)
    ) AS proyectos_que_se_crearian;

-- 3_verificar.sql — Verificación de solo lectura posterior a Migración Proyectos (Bloque T)
-- Devuelve UNA sola fila con todos los indicadores de integridad.

SELECT
    (SELECT COUNT(*) FROM ordenes_trabajo WHERE proyecto_id IS NULL) AS ordenes_sin_proyecto_debe_ser_0,
    (SELECT COUNT(*) FROM proyectos_pedido) AS total_proyectos,
    (SELECT COALESCE(jsonb_object_agg(origen, cnt), '{}'::jsonb)
     FROM (SELECT origen, COUNT(*) AS cnt FROM proyectos_pedido GROUP BY origen) t) AS proyectos_por_origen,
    (SELECT COUNT(*) FROM (
        SELECT organizacion_id, folio FROM proyectos_pedido GROUP BY organizacion_id, folio HAVING COUNT(*) > 1
    ) dup) AS folios_duplicados_debe_ser_0,
    EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_ordenes_trabajo_asignar_proyecto' AND NOT tgisinternal
    ) AS existe_trigger_ordenes,
    EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cotizaciones_heredar_proyecto' AND NOT tgisinternal
    ) AS existe_trigger_cotizaciones,
    (
        (SELECT COUNT(*) FROM pg_class
         WHERE relname IN ('proyectos_pedido', 'proyecto_facturas_cliente', 'proyecto_eventos')
           AND relrowsecurity = true) = 3
    ) AS rls_activo_en_las_3_tablas,
    (SELECT COUNT(*) FROM pg_policies
     WHERE tablename IN ('proyectos_pedido', 'proyecto_facturas_cliente', 'proyecto_eventos')
       AND 'authenticated' = ANY(roles)) AS politicas_authenticated_debe_ser_0;

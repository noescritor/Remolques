-- 3_verificar.sql (SOLO LECTURA, UNA SOLA FILA) — Verificación posterior a 2_carga.sql
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001

WITH proyectos_lote AS (
  SELECT DISTINCT pp.id, pp.folio, pp.nombre, pp.cliente_id, pp.estado
  FROM public.proyectos_pedido pp
  JOIN public.proyecto_eventos pe
    ON pe.proyecto_id = pp.id
   AND pe.organizacion_id = pp.organizacion_id
   AND pe.evento = 'creado'
   AND pe.detalle->>'lote' = 'carga_inicial_2026_11_28'
  WHERE pp.organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid
),
mezclados AS (
  SELECT ot.proyecto_id
  FROM public.ordenes_trabajo ot
  JOIN proyectos_lote pl ON pl.id = ot.proyecto_id
  WHERE ot.organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid
  GROUP BY ot.proyecto_id
  HAVING COUNT(DISTINCT COALESCE(ot.cliente_id, '__SIN_CLIENTE__')) > 1
),
folios_dup AS (
  SELECT folio
  FROM public.proyectos_pedido
  WHERE organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid
  GROUP BY folio
  HAVING COUNT(*) > 1
)
SELECT
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28') AS total_lote,
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28' AND ot.etiqueta ILIKE '%POR CONFIRMAR%') AS total_por_confirmar,
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28' AND ot.cliente_id IS NULL) AS total_sin_cliente,
  COUNT(DISTINCT ot.cliente_id) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28'
      AND (ot.caracteristicas->'carga_inicial'->>'cliente_creado_en_lote')::boolean = TRUE
  ) AS clientes_creados_en_lote,
  COUNT(*) FILTER (
    WHERE coalesce(ot.caracteristicas->'carga_inicial'->>'lote', '') <> 'carga_inicial_2026_11_28'
      AND ot.cancelada_el IS NULL
  ) AS ordenes_previas_intactas,
  COUNT(*) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28'
      AND NOT EXISTS (SELECT 1 FROM public.orden_fases ofa WHERE ofa.orden_trabajo_id = ot.id)
  ) AS equipos_sin_fases_debe_ser_0,
  (SELECT COUNT(*) FROM proyectos_lote) AS proyectos_del_lote,
  COUNT(*) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28'
      AND ot.proyecto_id IS NULL
  ) AS equipos_del_lote_sin_proyecto_debe_ser_0,
  (SELECT COUNT(*) FROM mezclados) AS proyectos_con_clientes_mezclados_debe_ser_0,
  (SELECT COUNT(*) FROM folios_dup) AS folios_proyecto_duplicados_debe_ser_0,
  (SELECT COUNT(*) FROM proyectos_lote WHERE nombre ILIKE '%POR CONFIRMAR%') AS proyectos_por_confirmar
FROM public.ordenes_trabajo ot
WHERE ot.organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid;

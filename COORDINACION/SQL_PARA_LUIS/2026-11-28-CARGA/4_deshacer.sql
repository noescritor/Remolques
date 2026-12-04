-- 4_deshacer.sql — Revierte equipos y proyectos del lote que NO tengan actividad posterior ni documentos ligados.
-- Todo equipo o proyecto del lote conservado se lista al final. Nunca toca registros ajenos al lote.
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001

BEGIN;

CREATE TEMP TABLE _lote_conservados (
  orden_id UUID,
  renglon INT,
  nomenclatura_id TEXT,
  etiqueta TEXT,
  motivos TEXT
) ON COMMIT DROP;

CREATE TEMP TABLE _proyectos_conservados (
  proyecto_id UUID,
  folio TEXT,
  nombre TEXT,
  estado TEXT,
  motivos TEXT
) ON COMMIT DROP;

DO $deshacer$
DECLARE
  v_org UUID := '00000000-0000-0000-0000-000000000001'::uuid;
  v_lote TEXT := 'carga_inicial_2026_11_28';
  r RECORD;
  p RECORD;
  v_motivos TEXT[];
  v_borrados INT := 0;
  v_conservados INT := 0;
  v_proy_borrados INT := 0;
  v_proy_conservados INT := 0;
  v_clientes_borrados INT := 0;
  v_clientes_candidatos TEXT[] := ARRAY[]::TEXT[];
  v_cli_id TEXT;
BEGIN
  -- 1. Revisar y borrar equipos del lote sin actividad posterior
  FOR r IN
    SELECT
      ot.id,
      ot.nomenclatura_id,
      ot.etiqueta,
      ot.cliente_id,
      ot.created_at,
      ot.cancelada_el,
      (ot.caracteristicas->'carga_inicial'->>'renglon')::int AS renglon,
      coalesce((ot.caracteristicas->'carga_inicial'->>'cliente_creado_en_lote')::boolean, FALSE) AS cliente_creado_en_lote
    FROM public.ordenes_trabajo ot
    WHERE ot.organizacion_id = v_org
      AND ot.caracteristicas->'carga_inicial'->>'lote' = v_lote
    ORDER BY (ot.caracteristicas->'carga_inicial'->>'renglon')::int
  LOOP
    v_motivos := ARRAY[]::TEXT[];

    IF to_regclass('public.orden_despiece_entregas') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.orden_despiece_entregas e WHERE e.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'entregas_almacen');
    END IF;

    IF to_regclass('public.pago_aplicaciones') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.pago_aplicaciones pa WHERE pa.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'cobros_aplicados');
    END IF;

    IF to_regclass('public.equipo_valor_cobranza') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.equipo_valor_cobranza ev WHERE ev.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'valor_cobranza');
    END IF;

    IF to_regclass('public.planes_pago') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.planes_pago pp WHERE pp.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'plan_pagos');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.orden_calidad_inspecciones ci WHERE ci.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'calidad');
    END IF;

    IF to_regclass('public.orden_cambios') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.orden_cambios oc WHERE oc.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'cambios_registrados');
    END IF;

    IF r.cancelada_el IS NOT NULL THEN
      v_motivos := array_append(v_motivos, 'cancelada');
    END IF;

    IF to_regclass('public.plan_tareas') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.plan_tareas pt WHERE pt.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'plan_semanal');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.compras_proveedor cp WHERE cp.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'compras_ligadas');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.proyecto_facturas_cliente fc WHERE fc.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'facturas_cliente');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.historial_fases hf
      WHERE hf.orden_trabajo_id = r.id
        AND (hf.usuario_id IS NOT NULL OR hf.fecha_cambio > r.created_at + interval '1 minute')
    ) THEN
      v_motivos := array_append(v_motivos, 'fases_modificadas_despues');
    END IF;

    IF coalesce(array_length(v_motivos, 1), 0) > 0 THEN
      INSERT INTO _lote_conservados (orden_id, renglon, nomenclatura_id, etiqueta, motivos)
      VALUES (r.id, r.renglon, r.nomenclatura_id, r.etiqueta, array_to_string(v_motivos, ', '));
      v_conservados := v_conservados + 1;
    ELSE
      IF r.cliente_creado_en_lote AND r.cliente_id IS NOT NULL THEN
        v_clientes_candidatos := array_append(v_clientes_candidatos, r.cliente_id);
      END IF;
      DELETE FROM public.ordenes_trabajo WHERE id = r.id AND organizacion_id = v_org;
      v_borrados := v_borrados + 1;
    END IF;
  END LOOP;

  -- 2. Revisar y borrar proyectos DEL LOTE que queden sin equipos y sin documentos ligados ni fusiones
  FOR p IN
    SELECT DISTINCT pp.id, pp.folio, pp.nombre, pp.estado, pp.fusionado_en
    FROM public.proyectos_pedido pp
    JOIN public.proyecto_eventos pe
      ON pe.proyecto_id = pp.id
     AND pe.organizacion_id = pp.organizacion_id
     AND pe.evento = 'creado'
     AND pe.detalle->>'lote' = v_lote
    WHERE pp.organizacion_id = v_org
    ORDER BY pp.folio
  LOOP
    v_motivos := ARRAY[]::TEXT[];

    IF EXISTS (SELECT 1 FROM public.ordenes_trabajo ot WHERE ot.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'conserva_equipos');
    END IF;

    IF EXISTS (SELECT 1 FROM public.cotizaciones c WHERE c.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_cotizaciones');
    END IF;

    IF EXISTS (SELECT 1 FROM public.compras_proveedor cp WHERE cp.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_compras');
    END IF;

    IF EXISTS (SELECT 1 FROM public.facturas_proveedor fp WHERE fp.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_facturas_proveedor');
    END IF;

    IF EXISTS (SELECT 1 FROM public.proyecto_facturas_cliente fc WHERE fc.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_facturas_cliente');
    END IF;

    IF p.estado = 'fusionado' OR p.fusionado_en IS NOT NULL THEN
      v_motivos := array_append(v_motivos, 'fusionado');
    END IF;

    IF EXISTS (SELECT 1 FROM public.proyectos_pedido otro WHERE otro.fusionado_en = p.id) THEN
      v_motivos := array_append(v_motivos, 'recibio_fusion');
    END IF;

    IF coalesce(array_length(v_motivos, 1), 0) > 0 THEN
      INSERT INTO _proyectos_conservados (proyecto_id, folio, nombre, estado, motivos)
      VALUES (p.id, p.folio, p.nombre, p.estado, array_to_string(v_motivos, ', '));
      v_proy_conservados := v_proy_conservados + 1;
    ELSE
      DELETE FROM public.proyecto_eventos WHERE proyecto_id = p.id AND organizacion_id = v_org;
      DELETE FROM public.proyectos_pedido WHERE id = p.id AND organizacion_id = v_org;
      v_proy_borrados := v_proy_borrados + 1;
    END IF;
  END LOOP;

  -- 3. Limpiar clientes creados por este lote únicamente si ya no tienen órdenes, proyectos, cotizaciones ni presupuestos
  FOR v_cli_id IN SELECT DISTINCT unnest(v_clientes_candidatos)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.ordenes_trabajo WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.proyectos_pedido WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.cotizaciones WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.presupuestos WHERE cliente_id = v_cli_id)
    THEN
      DELETE FROM public.clientes WHERE id = v_cli_id AND organizacion_id = v_org;
      v_clientes_borrados := v_clientes_borrados + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'Deshacer lote %: % equipos borrados (% conservados), % proyectos borrados (% conservados), % clientes limpiados.',
    v_lote, v_borrados, v_conservados, v_proy_borrados, v_proy_conservados, v_clientes_borrados;
END $deshacer$;

-- Listar equipos conservados (0 filas si todos se pudieron revertir)
SELECT * FROM _lote_conservados ORDER BY renglon;

-- Listar proyectos conservados (0 filas si todos los del lote se pudieron revertir)
SELECT * FROM _proyectos_conservados ORDER BY folio;

COMMIT;

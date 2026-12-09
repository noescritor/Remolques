-- =============================================================================
-- Bloque K2: Vales de almacén (traspasos, salidas a equipo, apartados y
-- liberaciones) + entregas de despiece descontando existencia vía vale.
--
-- Transaccional, aditiva e idempotente (puede correrse 2+ veces sin error).
-- Depende de K1 (20261212_01_almacenes_k1.sql: almacenes, existencias,
-- mover_inventario).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Contador atómico de folios por organización (VA-0001)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vales_almacen_folios (
  organizacion_id UUID PRIMARY KEY REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  ultimo_numero INTEGER NOT NULL DEFAULT 0 CHECK (ultimo_numero >= 0)
);

ALTER TABLE public.vales_almacen_folios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.vales_almacen_folios FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.siguiente_folio_vale_almacen(p_org UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_num INTEGER;
BEGIN
  INSERT INTO public.vales_almacen_folios (organizacion_id, ultimo_numero)
  VALUES (p_org, 1)
  ON CONFLICT (organizacion_id)
  DO UPDATE SET ultimo_numero = public.vales_almacen_folios.ultimo_numero + 1
  RETURNING ultimo_numero INTO v_num;

  RETURN 'VA-' || LPAD(v_num::TEXT, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.siguiente_folio_vale_almacen(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.siguiente_folio_vale_almacen(UUID) TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Tablas vales_almacen y vales_almacen_lineas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vales_almacen (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  folio TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('traspaso', 'salida', 'apartar', 'liberar')),
  almacen_origen_id UUID NOT NULL REFERENCES public.almacenes(id),
  almacen_destino_id UUID NULL REFERENCES public.almacenes(id),
  orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id),
  estado TEXT NOT NULL DEFAULT 'entregado' CHECK (estado IN ('entregado', 'cancelado')),
  solicitado_por_texto TEXT NULL,
  entregado_por UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  entregado_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelado_por UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelado_at TIMESTAMPTZ NULL,
  motivo_cancelacion TEXT NULL,
  motivo_ajuste TEXT NULL,
  notas TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT vales_almacen_destino_check CHECK (
    (tipo = 'traspaso' AND almacen_destino_id IS NOT NULL)
    OR (tipo <> 'traspaso' AND almacen_destino_id IS NULL)
  ),
  CONSTRAINT vales_almacen_orden_check CHECK (
    (tipo IN ('salida', 'apartar', 'liberar') AND orden_trabajo_id IS NOT NULL)
    OR (tipo = 'traspaso')
  ),
  CONSTRAINT vales_almacen_almacenes_distintos_check CHECK (
    almacen_destino_id IS NULL OR almacen_origen_id <> almacen_destino_id
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vales_almacen_org_folio
  ON public.vales_almacen (organizacion_id, folio);

CREATE INDEX IF NOT EXISTS idx_vales_almacen_org_fecha
  ON public.vales_almacen (organizacion_id, created_at DESC, id);

CREATE INDEX IF NOT EXISTS idx_vales_almacen_org_orden
  ON public.vales_almacen (organizacion_id, orden_trabajo_id)
  WHERE orden_trabajo_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_vales_almacen_org_almacenes
  ON public.vales_almacen (organizacion_id, almacen_origen_id, almacen_destino_id);

ALTER TABLE public.vales_almacen ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_vales_almacen_select ON public.vales_almacen;
CREATE POLICY rls_vales_almacen_select
  ON public.vales_almacen
  FOR SELECT
  TO authenticated
  USING (
    organizacion_id IN (
      SELECT po.organizacion_id
      FROM public.perfiles_organizacion po
      WHERE po.usuario_id = auth.uid()
    )
  );

REVOKE INSERT, UPDATE, DELETE ON TABLE public.vales_almacen FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.vales_almacen TO authenticated;

CREATE TABLE IF NOT EXISTS public.vales_almacen_lineas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  vale_id UUID NOT NULL REFERENCES public.vales_almacen(id) ON DELETE CASCADE,
  producto_id TEXT NOT NULL REFERENCES public.productos(id),
  cantidad NUMERIC(14,4) NOT NULL CHECK (cantidad > 0),
  despiece_linea_id UUID NULL REFERENCES public.orden_despiece_lineas(id) ON DELETE SET NULL,
  ajuste_faltante NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (ajuste_faltante >= 0),
  cantidad_de_apartado NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (cantidad_de_apartado >= 0),
  cantidad_de_libre NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (cantidad_de_libre >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vales_almacen_lineas_vale
  ON public.vales_almacen_lineas (organizacion_id, vale_id, id);

CREATE INDEX IF NOT EXISTS idx_vales_almacen_lineas_prod
  ON public.vales_almacen_lineas (organizacion_id, producto_id);

ALTER TABLE public.vales_almacen_lineas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rls_vales_almacen_lineas_select ON public.vales_almacen_lineas;
CREATE POLICY rls_vales_almacen_lineas_select
  ON public.vales_almacen_lineas
  FOR SELECT
  TO authenticated
  USING (
    organizacion_id IN (
      SELECT po.organizacion_id
      FROM public.perfiles_organizacion po
      WHERE po.usuario_id = auth.uid()
    )
  );

REVOKE INSERT, UPDATE, DELETE ON TABLE public.vales_almacen_lineas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.vales_almacen_lineas TO authenticated;

-- Columna vale_id en orden_despiece_entregas para ligar entrega <-> vale
ALTER TABLE public.orden_despiece_entregas
  ADD COLUMN IF NOT EXISTS vale_id UUID NULL REFERENCES public.vales_almacen(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orden_despiece_entregas_vale
  ON public.orden_despiece_entregas (organizacion_id, vale_id)
  WHERE vale_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 3. RPC registrar_vale_almacen(p_org, p_usuario, p_vale jsonb)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_vale_almacen(
  p_org UUID,
  p_usuario UUID,
  p_vale JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tipo TEXT;
  v_origen_id UUID;
  v_destino_id UUID;
  v_orden_id UUID;
  v_ajustar BOOLEAN;
  v_motivo_ajuste TEXT;
  v_solicitado TEXT;
  v_notas TEXT;
  v_lineas JSONB;
  v_alm_origen RECORD;
  v_alm_destino RECORD;
  v_orden RECORD;
  v_folio TEXT;
  v_vale_id UUID;
  v_elem JSONB;
  v_prod_id TEXT;
  v_prod_nombre TEXT;
  v_cant NUMERIC(14,4);
  v_desp_linea_id UUID;
  v_null_uuid CONSTANT UUID := '00000000-0000-0000-0000-000000000000'::uuid;
  v_disp_libre NUMERIC(14,4);
  v_disp_apart NUMERIC(14,4);
  v_disp_total NUMERIC(14,4);
  v_faltante NUMERIC(14,4);
  v_de_apart NUMERIC(14,4);
  v_de_libre NUMERIC(14,4);
  v_faltantes JSONB := '[]'::jsonb;
  v_lineas_norm JSONB := '[]'::jsonb;
  v_lineas_res JSONB := '[]'::jsonb;
  v_movs JSONB;
  v_ref TEXT;
  v_ref_ajuste TEXT;
  v_linea_id UUID;
  v_first_falt JSONB;
  v_req_por_prod JSONB := '{}'::jsonb;
  v_acum_req NUMERIC(14,4);
  v_otros_alm JSONB;
  v_hubo_ajuste BOOLEAN := false;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF p_vale IS NULL OR jsonb_typeof(p_vale) <> 'object' THEN
    RAISE EXCEPTION 'vale_invalido: Datos del vale inválidos';
  END IF;

  v_tipo := LOWER(TRIM(COALESCE(p_vale->>'tipo', '')));
  IF v_tipo NOT IN ('traspaso', 'salida', 'apartar', 'liberar') THEN
    RAISE EXCEPTION 'tipo_vale_invalido: Tipo de vale no válido (use traspaso, salida, apartar o liberar)';
  END IF;

  -- Almacén origen
  IF NULLIF(TRIM(COALESCE(p_vale->>'almacen_origen_id', '')), '') IS NULL THEN
    RAISE EXCEPTION 'almacen_origen_requerido: Debes seleccionar el almacén de origen';
  END IF;
  BEGIN
    v_origen_id := TRIM(p_vale->>'almacen_origen_id')::UUID;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'almacen_invalido: Identificador de almacén origen inválido';
  END;

  SELECT id, nombre, tipo, activo
  INTO v_alm_origen
  FROM public.almacenes
  WHERE id = v_origen_id AND organizacion_id = p_org;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'almacen_no_encontrado: El almacén origen no existe o pertenece a otra organización';
  END IF;
  IF NOT v_alm_origen.activo THEN
    RAISE EXCEPTION 'almacen_inactivo: El almacén origen "%" está inactivo', v_alm_origen.nombre;
  END IF;

  -- Almacén destino (solo traspaso)
  v_destino_id := NULL;
  IF v_tipo = 'traspaso' THEN
    IF NULLIF(TRIM(COALESCE(p_vale->>'almacen_destino_id', '')), '') IS NULL THEN
      RAISE EXCEPTION 'almacen_destino_requerido: El traspaso requiere un almacén destino';
    END IF;
    BEGIN
      v_destino_id := TRIM(p_vale->>'almacen_destino_id')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'almacen_invalido: Identificador de almacén destino inválido';
    END;

    IF v_destino_id = v_origen_id THEN
      RAISE EXCEPTION 'almacenes_iguales: El almacén origen y el almacén destino no pueden ser el mismo';
    END IF;

    SELECT id, nombre, tipo, activo
    INTO v_alm_destino
    FROM public.almacenes
    WHERE id = v_destino_id AND organizacion_id = p_org;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'almacen_no_encontrado: El almacén destino no existe o pertenece a otra organización';
    END IF;
    IF NOT v_alm_destino.activo THEN
      RAISE EXCEPTION 'almacen_inactivo: El almacén destino "%" está inactivo', v_alm_destino.nombre;
    END IF;
  ELSE
    IF NULLIF(TRIM(COALESCE(p_vale->>'almacen_destino_id', '')), '') IS NOT NULL THEN
      RAISE EXCEPTION 'destino_no_aplica: Solo los vales de traspaso llevan almacén destino';
    END IF;
  END IF;

  -- Orden de trabajo (equipo)
  v_orden_id := NULL;
  IF NULLIF(TRIM(COALESCE(p_vale->>'orden_trabajo_id', '')), '') IS NOT NULL THEN
    BEGIN
      v_orden_id := TRIM(p_vale->>'orden_trabajo_id')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'orden_invalida: Identificador de equipo inválido';
    END;

    SELECT id, cancelada_el
    INTO v_orden
    FROM public.ordenes_trabajo
    WHERE id = v_orden_id AND organizacion_id = p_org;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'orden_no_encontrada: El equipo indicado no existe o pertenece a otra organización';
    END IF;
    IF v_orden.cancelada_el IS NOT NULL THEN
      RAISE EXCEPTION 'orden_cancelada: No se pueden registrar vales para un equipo cancelado';
    END IF;
  ELSIF v_tipo IN ('salida', 'apartar', 'liberar') THEN
    RAISE EXCEPTION 'orden_requerida: Este tipo de vale requiere seleccionar un equipo';
  END IF;

  v_ajustar := COALESCE((p_vale->>'ajustar_faltante')::BOOLEAN, false);
  v_motivo_ajuste := NULLIF(TRIM(COALESCE(p_vale->>'motivo_ajuste', '')), '');
  IF v_ajustar AND v_motivo_ajuste IS NULL THEN
    RAISE EXCEPTION 'motivo_ajuste_requerido: Debes indicar el motivo del ajuste por faltante';
  END IF;
  IF v_ajustar AND v_tipo = 'liberar' THEN
    RAISE EXCEPTION 'ajuste_no_permitido: No se puede ajustar faltante al liberar material apartado';
  END IF;

  v_solicitado := NULLIF(TRIM(COALESCE(p_vale->>'solicitado_por_texto', '')), '');
  v_notas := NULLIF(TRIM(COALESCE(p_vale->>'notas', '')), '');

  v_lineas := p_vale->'lineas';
  IF v_lineas IS NULL OR jsonb_typeof(v_lineas) <> 'array' OR jsonb_array_length(v_lineas) = 0 THEN
    RAISE EXCEPTION 'lineas_requeridas: El vale debe incluir al menos una línea de producto';
  END IF;

  -- Validar cada línea (producto de la org, cantidad > 0, despiece_linea_id opcional)
  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_lineas) LOOP
    v_prod_id := NULLIF(TRIM(COALESCE(v_elem->>'producto_id', '')), '');
    IF v_prod_id IS NULL THEN
      RAISE EXCEPTION 'producto_requerido: Todas las líneas deben indicar producto_id';
    END IF;

    SELECT nombre INTO v_prod_nombre
    FROM public.productos
    WHERE id = v_prod_id AND organizacion_id = p_org;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'producto_no_encontrado: El producto "%" no existe o pertenece a otra organización', v_prod_id;
    END IF;

    BEGIN
      v_cant := ROUND((v_elem->>'cantidad')::NUMERIC, 4);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad debe ser un número mayor a cero';
    END;
    IF v_cant IS NULL OR v_cant <= 0 THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad debe ser mayor a cero';
    END IF;

    v_desp_linea_id := NULL;
    IF NULLIF(TRIM(COALESCE(v_elem->>'despiece_linea_id', '')), '') IS NOT NULL THEN
      BEGIN
        v_desp_linea_id := TRIM(v_elem->>'despiece_linea_id')::UUID;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'despiece_linea_invalida: Identificador de línea de despiece inválido';
      END;
      -- m3: validar que la línea de despiece sea de la misma organización Y del mismo equipo del vale
      IF v_orden_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.orden_despiece_lineas
        WHERE id = v_desp_linea_id
          AND organizacion_id = p_org
          AND orden_trabajo_id = v_orden_id
      ) THEN
        RAISE EXCEPTION 'linea_no_encontrada: La línea de despiece no existe o no pertenece a este equipo';
      END IF;
    END IF;

    v_lineas_norm := v_lineas_norm || jsonb_build_array(
      jsonb_build_object(
        'producto_id', v_prod_id,
        'producto_nombre', v_prod_nombre,
        'cantidad', v_cant,
        'despiece_linea_id', v_desp_linea_id
      )
    );
  END LOOP;

  -- Bloquear existencias relevantes del origen en orden determinista para evitar carreras
  PERFORM 1
  FROM public.existencias
  WHERE organizacion_id = p_org
    AND almacen_id = v_origen_id
    AND producto_id IN (
      SELECT DISTINCT elem->>'producto_id'
      FROM jsonb_array_elements(v_lineas_norm) elem
    )
  ORDER BY producto_id, COALESCE(orden_trabajo_id, v_null_uuid)
  FOR UPDATE;

  -- Pre-chequeo de existencias acumulando por producto cuando ajustar_faltante = false
  IF NOT v_ajustar THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(v_lineas_norm) LOOP
      v_prod_id := v_elem->>'producto_id';
      v_prod_nombre := v_elem->>'producto_nombre';
      v_cant := (v_elem->>'cantidad')::NUMERIC(14,4);
      v_acum_req := COALESCE((v_req_por_prod->>v_prod_id)::NUMERIC(14,4), 0) + v_cant;
      v_req_por_prod := jsonb_set(v_req_por_prod, ARRAY[v_prod_id], to_jsonb(v_acum_req));
    END LOOP;

    FOR v_prod_id, v_cant IN
      SELECT key, value::NUMERIC(14,4)
      FROM jsonb_each_text(v_req_por_prod)
      ORDER BY key
    LOOP
      SELECT nombre INTO v_prod_nombre FROM public.productos WHERE id = v_prod_id AND organizacion_id = p_org;

      SELECT COALESCE(cantidad, 0) INTO v_disp_libre
      FROM public.existencias
      WHERE organizacion_id = p_org
        AND almacen_id = v_origen_id
        AND producto_id = v_prod_id
        AND COALESCE(orden_trabajo_id, v_null_uuid) = v_null_uuid;
      v_disp_libre := COALESCE(v_disp_libre, 0);

      v_disp_apart := 0;
      IF v_orden_id IS NOT NULL THEN
        SELECT COALESCE(cantidad, 0) INTO v_disp_apart
        FROM public.existencias
        WHERE organizacion_id = p_org
          AND almacen_id = v_origen_id
          AND producto_id = v_prod_id
          AND orden_trabajo_id = v_orden_id;
        v_disp_apart := COALESCE(v_disp_apart, 0);
      END IF;

      IF v_tipo = 'apartar' THEN
        v_disp_total := v_disp_libre;
      ELSIF v_tipo = 'liberar' THEN
        v_disp_total := v_disp_apart;
      ELSE
        -- traspaso (con o sin equipo) y salida: libre + apartado del mismo equipo
        v_disp_total := v_disp_libre + v_disp_apart;
      END IF;

      IF v_disp_total < v_cant THEN
        -- B3: indicar en qué otros almacenes activos hay existencia libre de este producto
        SELECT COALESCE(jsonb_agg(
          jsonb_build_object(
            'almacen_id', a.id,
            'almacen_nombre', a.nombre,
            'disponible_libre', e.cantidad
          ) ORDER BY a.es_principal DESC, a.nombre ASC
        ), '[]'::jsonb)
        INTO v_otros_alm
        FROM public.existencias e
        JOIN public.almacenes a
          ON a.id = e.almacen_id
         AND a.organizacion_id = p_org
         AND a.activo = true
        WHERE e.organizacion_id = p_org
          AND e.producto_id = v_prod_id
          AND e.almacen_id <> v_origen_id
          AND COALESCE(e.orden_trabajo_id, v_null_uuid) = v_null_uuid
          AND e.cantidad > 0;

        v_faltantes := v_faltantes || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'producto_nombre', v_prod_nombre,
            'almacen_id', v_origen_id,
            'almacen_nombre', v_alm_origen.nombre,
            'disponible', v_disp_total,
            'disponible_libre', v_disp_libre,
            'disponible_apartado', v_disp_apart,
            'pedido', v_cant,
            'faltante', ROUND(v_cant - v_disp_total, 4),
            'en_otros_almacenes', v_otros_alm
          )
        );
      END IF;
    END LOOP;

    IF jsonb_array_length(v_faltantes) > 0 THEN
      v_first_falt := v_faltantes->0;
      RAISE EXCEPTION 'existencia_insuficiente: Existencia insuficiente de "%" en almacén "%" (disponible: %, pedido: %)',
        v_first_falt->>'producto_nombre',
        v_first_falt->>'almacen_nombre',
        v_first_falt->>'disponible',
        v_first_falt->>'pedido'
        USING DETAIL = v_faltantes::TEXT;
    END IF;
  END IF;

  -- Generar folio e insertar cabecera del vale
  v_folio := public.siguiente_folio_vale_almacen(p_org);
  v_ref := 'Vale ' || v_folio;
  v_ref_ajuste := 'Ajuste por faltante — vale ' || v_folio || COALESCE(' (' || v_motivo_ajuste || ')', '');

  INSERT INTO public.vales_almacen (
    organizacion_id,
    folio,
    tipo,
    almacen_origen_id,
    almacen_destino_id,
    orden_trabajo_id,
    estado,
    solicitado_por_texto,
    entregado_por,
    entregado_at,
    motivo_ajuste,
    notas
  ) VALUES (
    p_org,
    v_folio,
    v_tipo,
    v_origen_id,
    v_destino_id,
    v_orden_id,
    'entregado',
    v_solicitado,
    p_usuario,
    now(),
    NULL,
    v_notas
  )
  RETURNING id INTO v_vale_id;

  -- Ejecutar movimientos por línea vía mover_inventario
  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_lineas_norm) LOOP
    v_prod_id := v_elem->>'producto_id';
    v_prod_nombre := v_elem->>'producto_nombre';
    v_cant := (v_elem->>'cantidad')::NUMERIC(14,4);
    v_desp_linea_id := CASE
      WHEN NULLIF(COALESCE(v_elem->>'despiece_linea_id', ''), '') IS NOT NULL
      THEN (v_elem->>'despiece_linea_id')::UUID
      ELSE NULL
    END;

    SELECT COALESCE(cantidad, 0) INTO v_disp_libre
    FROM public.existencias
    WHERE organizacion_id = p_org
      AND almacen_id = v_origen_id
      AND producto_id = v_prod_id
      AND COALESCE(orden_trabajo_id, v_null_uuid) = v_null_uuid;
    v_disp_libre := COALESCE(v_disp_libre, 0);

    v_disp_apart := 0;
    IF v_orden_id IS NOT NULL THEN
      SELECT COALESCE(cantidad, 0) INTO v_disp_apart
      FROM public.existencias
      WHERE organizacion_id = p_org
        AND almacen_id = v_origen_id
        AND producto_id = v_prod_id
        AND orden_trabajo_id = v_orden_id;
      v_disp_apart := COALESCE(v_disp_apart, 0);
    END IF;

    v_faltante := 0;
    v_de_apart := 0;
    v_de_libre := 0;
    v_movs := '[]'::jsonb;

    IF v_tipo = 'traspaso' THEN
      -- Del origen sale primero lo libre; si el origen tiene apartado para ese mismo equipo, puede salir de ahí
      v_disp_total := v_disp_libre + v_disp_apart;
      IF v_disp_total < v_cant THEN
        v_faltante := ROUND(v_cant - v_disp_total, 4);
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'tipo', 'Ajuste',
            'sentido', '+',
            'cantidad', v_faltante,
            'referencia', v_ref_ajuste
          )
        );
        v_disp_libre := v_disp_libre + v_faltante;
      END IF;

      v_de_libre := LEAST(v_disp_libre, v_cant);
      v_de_apart := ROUND(v_cant - v_de_libre, 4);

      IF v_de_libre > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'tipo', 'Salida',
            'cantidad', v_de_libre,
            'referencia', v_ref
          )
        );
      END IF;
      IF v_de_apart > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'orden_trabajo_id', v_orden_id,
            'tipo', 'Salida',
            'cantidad', v_de_apart,
            'referencia', v_ref
          )
        );
      END IF;

      -- Entrada al destino: apartado para v_orden_id si trae equipo, libre si no
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_prod_id,
          'almacen_id', v_destino_id,
          'orden_trabajo_id', v_orden_id,
          'tipo', 'Entrada',
          'cantidad', v_cant,
          'referencia', v_ref
        )
      );

    ELSIF v_tipo = 'salida' THEN
      -- Consumo de un equipo: primero lo apartado para ese equipo y luego lo libre
      v_disp_total := v_disp_apart + v_disp_libre;
      IF v_disp_total < v_cant THEN
        v_faltante := ROUND(v_cant - v_disp_total, 4);
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'tipo', 'Ajuste',
            'sentido', '+',
            'cantidad', v_faltante,
            'referencia', v_ref_ajuste
          )
        );
        v_disp_libre := v_disp_libre + v_faltante;
      END IF;

      v_de_apart := LEAST(v_disp_apart, v_cant);
      v_de_libre := ROUND(v_cant - v_de_apart, 4);

      IF v_de_apart > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'orden_trabajo_id', v_orden_id,
            'tipo', 'Salida',
            'cantidad', v_de_apart,
            'referencia', v_ref
          )
        );
      END IF;
      IF v_de_libre > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'tipo', 'Salida',
            'cantidad', v_de_libre,
            'referencia', v_ref
          )
        );
      END IF;

    ELSIF v_tipo = 'apartar' THEN
      -- Libre -> apartado para el equipo en el mismo almacén
      IF v_disp_libre < v_cant THEN
        v_faltante := ROUND(v_cant - v_disp_libre, 4);
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_prod_id,
            'almacen_id', v_origen_id,
            'tipo', 'Ajuste',
            'sentido', '+',
            'cantidad', v_faltante,
            'referencia', v_ref_ajuste
          )
        );
        v_disp_libre := v_disp_libre + v_faltante;
      END IF;

      v_de_libre := v_cant;
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_prod_id,
          'almacen_id', v_origen_id,
          'tipo', 'Salida',
          'cantidad', v_cant,
          'referencia', v_ref
        ),
        jsonb_build_object(
          'producto_id', v_prod_id,
          'almacen_id', v_origen_id,
          'orden_trabajo_id', v_orden_id,
          'tipo', 'Entrada',
          'cantidad', v_cant,
          'referencia', v_ref
        )
      );

    ELSIF v_tipo = 'liberar' THEN
      -- Apartado -> libre en el mismo almacén
      v_de_apart := v_cant;
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_prod_id,
          'almacen_id', v_origen_id,
          'orden_trabajo_id', v_orden_id,
          'tipo', 'Salida',
          'cantidad', v_cant,
          'referencia', v_ref
        ),
        jsonb_build_object(
          'producto_id', v_prod_id,
          'almacen_id', v_origen_id,
          'tipo', 'Entrada',
          'cantidad', v_cant,
          'referencia', v_ref
        )
      );
    END IF;

    PERFORM public.mover_inventario(p_org, p_usuario, v_movs);

    IF v_faltante > 0 THEN
      v_hubo_ajuste := true;
    END IF;

    INSERT INTO public.vales_almacen_lineas (
      organizacion_id,
      vale_id,
      producto_id,
      cantidad,
      despiece_linea_id,
      ajuste_faltante,
      cantidad_de_apartado,
      cantidad_de_libre
    ) VALUES (
      p_org,
      v_vale_id,
      v_prod_id,
      v_cant,
      v_desp_linea_id,
      v_faltante,
      v_de_apart,
      v_de_libre
    )
    RETURNING id INTO v_linea_id;

    v_lineas_res := v_lineas_res || jsonb_build_array(
      jsonb_build_object(
        'id', v_linea_id,
        'producto_id', v_prod_id,
        'producto_nombre', v_prod_nombre,
        'cantidad', v_cant,
        'ajuste_faltante', v_faltante,
        'cantidad_de_apartado', v_de_apart,
        'cantidad_de_libre', v_de_libre,
        'despiece_linea_id', v_desp_linea_id
      )
    );
  END LOOP;

  -- m2: guardar motivo_ajuste solo si alguna línea realmente tuvo ajuste_faltante > 0
  IF v_hubo_ajuste AND v_motivo_ajuste IS NOT NULL THEN
    UPDATE public.vales_almacen
    SET motivo_ajuste = v_motivo_ajuste
    WHERE id = v_vale_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'vale_id', v_vale_id,
    'folio', v_folio,
    'tipo', v_tipo,
    'estado', 'entregado',
    'almacen_origen_id', v_origen_id,
    'almacen_destino_id', v_destino_id,
    'orden_trabajo_id', v_orden_id,
    'lineas', v_lineas_res
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_vale_almacen(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_vale_almacen(UUID, UUID, JSONB) TO service_role;

-- -----------------------------------------------------------------------------
-- 4. RPC cancelar_vale_almacen(p_org, p_usuario, p_vale_id, p_motivo)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancelar_vale_almacen(
  p_org UUID,
  p_usuario UUID,
  p_vale_id UUID,
  p_motivo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_vale RECORD;
  v_linea RECORD;
  v_motivo TEXT;
  v_movs JSONB := '[]'::jsonb;
  v_ref TEXT;
  v_ref_aj TEXT;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  v_motivo := NULLIF(TRIM(COALESCE(p_motivo, '')), '');
  IF v_motivo IS NULL THEN
    RAISE EXCEPTION 'motivo_requerido: Debes indicar el motivo de cancelación del vale';
  END IF;

  SELECT *
  INTO v_vale
  FROM public.vales_almacen
  WHERE id = p_vale_id AND organizacion_id = p_org
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vale_no_encontrado: El vale no existe o pertenece a otra organización';
  END IF;

  IF v_vale.estado = 'cancelado' THEN
    RAISE EXCEPTION 'vale_ya_cancelado: El vale % ya fue cancelado', v_vale.folio;
  END IF;

  -- B1: si el vale corresponde a una entrega de despiece todavía activa, rechazar cancelación directa
  IF EXISTS (
    SELECT 1
    FROM public.orden_despiece_entregas
    WHERE organizacion_id = p_org
      AND vale_id = v_vale.id
      AND anulada = false
  ) THEN
    RAISE EXCEPTION 'vale_de_despiece: Este vale viene de una entrega de despiece; anúlala desde el checklist del equipo';
  END IF;

  v_ref := 'Cancelación vale ' || v_vale.folio || ': ' || v_motivo;
  v_ref_aj := 'Reversa ajuste por faltante — cancelación vale ' || v_vale.folio;

  FOR v_linea IN
    SELECT *
    FROM public.vales_almacen_lineas
    WHERE vale_id = v_vale.id AND organizacion_id = p_org
    ORDER BY id ASC
  LOOP
    IF v_vale.tipo = 'traspaso' THEN
      -- 1) Sacar del destino (si ya salió del destino, mover_inventario lanza existencia_insuficiente)
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_destino_id,
          'orden_trabajo_id', v_vale.orden_trabajo_id,
          'tipo', 'Salida',
          'cantidad', v_linea.cantidad,
          'referencia', v_ref
        )
      );
      -- 2) Regresar al origen exactamente a libre y/o apartado
      IF v_linea.cantidad_de_libre > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_linea.producto_id,
            'almacen_id', v_vale.almacen_origen_id,
            'tipo', 'Entrada',
            'cantidad', v_linea.cantidad_de_libre,
            'referencia', v_ref
          )
        );
      END IF;
      IF v_linea.cantidad_de_apartado > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_linea.producto_id,
            'almacen_id', v_vale.almacen_origen_id,
            'orden_trabajo_id', v_vale.orden_trabajo_id,
            'tipo', 'Entrada',
            'cantidad', v_linea.cantidad_de_apartado,
            'referencia', v_ref
          )
        );
      END IF;

    ELSIF v_vale.tipo = 'salida' THEN
      -- Regresar al origen lo consumido de apartado y de libre
      IF v_linea.cantidad_de_apartado > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_linea.producto_id,
            'almacen_id', v_vale.almacen_origen_id,
            'orden_trabajo_id', v_vale.orden_trabajo_id,
            'tipo', 'Entrada',
            'cantidad', v_linea.cantidad_de_apartado,
            'referencia', v_ref
          )
        );
      END IF;
      IF v_linea.cantidad_de_libre > 0 THEN
        v_movs := v_movs || jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_linea.producto_id,
            'almacen_id', v_vale.almacen_origen_id,
            'tipo', 'Entrada',
            'cantidad', v_linea.cantidad_de_libre,
            'referencia', v_ref
          )
        );
      END IF;

    ELSIF v_vale.tipo = 'apartar' THEN
      -- Sacar de apartado y regresar a libre
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_origen_id,
          'orden_trabajo_id', v_vale.orden_trabajo_id,
          'tipo', 'Salida',
          'cantidad', v_linea.cantidad,
          'referencia', v_ref
        ),
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_origen_id,
          'tipo', 'Entrada',
          'cantidad', v_linea.cantidad,
          'referencia', v_ref
        )
      );

    ELSIF v_vale.tipo = 'liberar' THEN
      -- Sacar de libre y regresar a apartado
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_origen_id,
          'tipo', 'Salida',
          'cantidad', v_linea.cantidad,
          'referencia', v_ref
        ),
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_origen_id,
          'orden_trabajo_id', v_vale.orden_trabajo_id,
          'tipo', 'Entrada',
          'cantidad', v_linea.cantidad,
          'referencia', v_ref
        )
      );
    END IF;

    -- Revertir el ajuste por faltante si hubo (Ajuste - en libre del origen)
    IF COALESCE(v_linea.ajuste_faltante, 0) > 0 THEN
      v_movs := v_movs || jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_linea.producto_id,
          'almacen_id', v_vale.almacen_origen_id,
          'tipo', 'Ajuste',
          'sentido', '-',
          'cantidad', v_linea.ajuste_faltante,
          'referencia', v_ref_aj
        )
      );
    END IF;
  END LOOP;

  IF jsonb_array_length(v_movs) > 0 THEN
    PERFORM public.mover_inventario(p_org, p_usuario, v_movs);
  END IF;

  UPDATE public.vales_almacen
  SET estado = 'cancelado',
      cancelado_por = p_usuario,
      cancelado_at = now(),
      motivo_cancelacion = v_motivo
  WHERE id = v_vale.id;

  RETURN jsonb_build_object(
    'ok', true,
    'vale_id', v_vale.id,
    'folio', v_vale.folio,
    'estado', 'cancelado'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cancelar_vale_almacen(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancelar_vale_almacen(UUID, UUID, UUID, TEXT) TO service_role;

-- -----------------------------------------------------------------------------
-- 5. Entregas de despiece: registrar_entrega_despiece y anular_entrega_despiece
--    (actualizadas desde 20261127_01_equipos_gestion.sql para crear/cancelar
--     su vale de salida y descontar/regresar existencia)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.registrar_entrega_despiece(UUID, UUID, NUMERIC, TEXT, UUID, TEXT, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.registrar_entrega_despiece(
  p_org_id UUID,
  p_linea_id UUID,
  p_cantidad NUMERIC,
  p_tipo TEXT DEFAULT 'entrega',
  p_operario_id UUID DEFAULT NULL,
  p_operario_nombre TEXT DEFAULT NULL,
  p_motivo TEXT DEFAULT NULL,
  p_entregado_por UUID DEFAULT NULL,
  p_almacen_id UUID DEFAULT NULL,
  p_ajustar_faltante BOOLEAN DEFAULT false,
  p_motivo_ajuste TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orden_id UUID;
  v_orden_cancelada TIMESTAMPTZ;
  v_linea RECORD;
  v_entregado NUMERIC(14, 4);
  v_pendiente NUMERIC(14, 4);
  v_entrega_id UUID;
  v_nueva_cantidad NUMERIC(14, 4);
  v_cant NUMERIC(14, 4);
  v_fecha_mx DATE;
  v_hora_mx TIME;
  v_almacen_id UUID;
  v_vale_res JSONB;
  v_vale_id UUID := NULL;
  v_vale_folio TEXT := NULL;
BEGIN
  IF p_cantidad IS NULL OR p_cantidad = 'NaN'::numeric THEN
    RAISE EXCEPTION 'cantidad_invalida: La cantidad no es válida';
  END IF;

  v_cant := round(p_cantidad, 4);

  IF v_cant <= 0 THEN
    RAISE EXCEPTION 'cantidad_invalida: La cantidad debe ser mayor a 0';
  END IF;

  IF p_tipo NOT IN ('entrega', 'reposicion') THEN
    RAISE EXCEPTION 'tipo_invalido: Solo se permite entrega o reposicion';
  END IF;

  IF p_tipo = 'reposicion' AND (p_motivo IS NULL OR trim(p_motivo) = '') THEN
    RAISE EXCEPTION 'motivo_requerido: La reposición requiere especificar el motivo (ej. pieza dañada, defecto)';
  END IF;

  IF p_operario_id IS NOT NULL THEN
    PERFORM 1 FROM public.operarios WHERE id = p_operario_id AND organizacion_id = p_org_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'operario_no_encontrado: El operario especificado no existe o pertenece a otra organización';
    END IF;
  END IF;

  SELECT orden_trabajo_id INTO v_orden_id
  FROM public.orden_despiece_lineas
  WHERE id = p_linea_id AND organizacion_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'linea_no_encontrada: La línea de despiece no existe o pertenece a otra organización';
  END IF;

  SELECT cancelada_el INTO v_orden_cancelada
  FROM public.ordenes_trabajo
  WHERE id = v_orden_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ot_no_encontrada: La orden de trabajo no existe o pertenece a otra organización';
  END IF;

  IF v_orden_cancelada IS NOT NULL THEN
    RAISE EXCEPTION 'orden_cancelada: No se puede entregar material a un equipo cancelado';
  END IF;

  SELECT * INTO v_linea
  FROM public.orden_despiece_lineas
  WHERE id = p_linea_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'linea_no_encontrada: La línea de despiece no existe o pertenece a otra organización';
  END IF;

  SELECT COALESCE(SUM(cantidad), 0) INTO v_entregado
  FROM public.orden_despiece_entregas
  WHERE linea_id = p_linea_id AND anulada = false AND tipo = 'entrega';

  v_pendiente := GREATEST(0, v_linea.cantidad_requerida - v_entregado);

  IF p_tipo = 'entrega' THEN
    IF (v_entregado + v_cant) > v_linea.cantidad_requerida THEN
      RAISE EXCEPTION 'excede_requerido: La cantidad % excede el saldo pendiente %',
        round(v_cant, 4), round(v_pendiente, 4)
        USING DETAIL = round(v_pendiente, 4)::text, HINT = 'saldo_pendiente';
    END IF;
  END IF;

  -- Si la línea está ligada a un producto del catálogo, descontar vía vale de salida
  IF v_linea.material_id IS NOT NULL THEN
    IF p_almacen_id IS NOT NULL THEN
      v_almacen_id := p_almacen_id;
    ELSE
      SELECT id INTO v_almacen_id
      FROM public.almacenes
      WHERE organizacion_id = p_org_id AND tipo = 'produccion' AND activo = true
      ORDER BY created_at ASC
      LIMIT 1;

      IF v_almacen_id IS NULL THEN
        SELECT id INTO v_almacen_id
        FROM public.almacenes
        WHERE organizacion_id = p_org_id AND es_principal = true AND activo = true
        LIMIT 1;
      END IF;
    END IF;

    IF v_almacen_id IS NULL THEN
      RAISE EXCEPTION 'almacen_no_encontrado: No hay almacén activo configurado para descontar la entrega';
    END IF;

    v_vale_res := public.registrar_vale_almacen(
      p_org_id,
      p_entregado_por,
      jsonb_build_object(
        'tipo', 'salida',
        'almacen_origen_id', v_almacen_id,
        'orden_trabajo_id', v_linea.orden_trabajo_id,
        'ajustar_faltante', COALESCE(p_ajustar_faltante, false),
        'motivo_ajuste', p_motivo_ajuste,
        'solicitado_por_texto', NULLIF(TRIM(COALESCE(p_operario_nombre, '')), ''),
        'notas', COALESCE(NULLIF(TRIM(COALESCE(p_motivo, '')), ''), 'Entrega de despiece'),
        'lineas', jsonb_build_array(
          jsonb_build_object(
            'producto_id', v_linea.material_id,
            'cantidad', v_cant,
            'despiece_linea_id', p_linea_id
          )
        )
      )
    );
    v_vale_id := (v_vale_res->>'vale_id')::UUID;
    v_vale_folio := v_vale_res->>'folio';
  END IF;

  v_fecha_mx := (now() AT TIME ZONE 'America/Mexico_City')::date;
  v_hora_mx := (now() AT TIME ZONE 'America/Mexico_City')::time;

  INSERT INTO public.orden_despiece_entregas (
    organizacion_id,
    orden_trabajo_id,
    linea_id,
    tipo,
    cantidad,
    operario_id,
    operario_nombre,
    entregado_por,
    fecha,
    hora,
    motivo,
    vale_id
  ) VALUES (
    p_org_id,
    v_linea.orden_trabajo_id,
    p_linea_id,
    p_tipo,
    v_cant,
    p_operario_id,
    trim(p_operario_nombre),
    p_entregado_por,
    v_fecha_mx,
    v_hora_mx,
    trim(p_motivo),
    v_vale_id
  )
  RETURNING id INTO v_entrega_id;

  IF p_tipo = 'entrega' THEN
    v_nueva_cantidad := v_entregado + v_cant;
    v_pendiente := GREATEST(0, v_linea.cantidad_requerida - v_nueva_cantidad);
  ELSE
    v_nueva_cantidad := v_entregado;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'entrega_id', v_entrega_id,
    'linea_id', p_linea_id,
    'tipo', p_tipo,
    'cantidad', v_cant,
    'total_entregado', v_nueva_cantidad,
    'requerida', v_linea.cantidad_requerida,
    'pendiente', v_pendiente,
    'completo', (v_nueva_cantidad >= v_linea.cantidad_requerida),
    'fecha', v_fecha_mx,
    'hora', v_hora_mx,
    'vale_id', v_vale_id,
    'vale_folio', v_vale_folio
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_entrega_despiece(UUID, UUID, NUMERIC, TEXT, UUID, TEXT, TEXT, UUID, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_entrega_despiece(UUID, UUID, NUMERIC, TEXT, UUID, TEXT, TEXT, UUID, UUID, BOOLEAN, TEXT) TO service_role;

-- anular_entrega_despiece: conserva la firma de 4 args y cancela el vale ligado si existe
CREATE OR REPLACE FUNCTION public.anular_entrega_despiece(
  p_org_id UUID,
  p_entrega_id UUID,
  p_motivo TEXT,
  p_usuario_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orden_id UUID;
  v_orden_cancelada TIMESTAMPTZ;
  v_entrega RECORD;
  v_linea RECORD;
  v_entregado NUMERIC(14, 4);
BEGIN
  IF p_motivo IS NULL OR trim(p_motivo) = '' THEN
    RAISE EXCEPTION 'motivo_requerido: Se requiere especificar el motivo de anulación';
  END IF;

  SELECT orden_trabajo_id INTO v_orden_id
  FROM public.orden_despiece_entregas
  WHERE id = p_entrega_id AND organizacion_id = p_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'entrega_no_encontrada: La entrega no existe o pertenece a otra organización';
  END IF;

  SELECT cancelada_el INTO v_orden_cancelada
  FROM public.ordenes_trabajo
  WHERE id = v_orden_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF v_orden_cancelada IS NOT NULL THEN
    RAISE EXCEPTION 'orden_cancelada: No se pueden anular entregas de un equipo cancelado';
  END IF;

  SELECT * INTO v_entrega
  FROM public.orden_despiece_entregas
  WHERE id = p_entrega_id AND organizacion_id = p_org_id
  FOR UPDATE;

  SELECT * INTO v_linea
  FROM public.orden_despiece_lineas
  WHERE id = v_entrega.linea_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF v_entrega.anulada THEN
    RAISE EXCEPTION 'ya_anulada: Esta entrega ya se encuentra anulada';
  END IF;

  -- B1: marcar anulada ANTES de cancelar el vale (en la misma transacción) para que la guarda vale_de_despiece lo permita
  UPDATE public.orden_despiece_entregas
  SET anulada = true,
      motivo_anulacion = trim(p_motivo),
      anulada_por = p_usuario_id,
      anulada_en = now()
  WHERE id = p_entrega_id;

  IF v_entrega.vale_id IS NOT NULL THEN
    PERFORM public.cancelar_vale_almacen(
      p_org_id,
      p_usuario_id,
      v_entrega.vale_id,
      'Anulación de entrega de despiece: ' || trim(p_motivo)
    );
  END IF;

  SELECT COALESCE(SUM(cantidad), 0) INTO v_entregado
  FROM public.orden_despiece_entregas
  WHERE linea_id = v_entrega.linea_id AND anulada = false AND tipo = 'entrega';

  SELECT * INTO v_linea FROM public.orden_despiece_lineas WHERE id = v_entrega.linea_id;

  RETURN jsonb_build_object(
    'success', true,
    'entrega_id', p_entrega_id,
    'linea_id', v_entrega.linea_id,
    'vale_id', v_entrega.vale_id,
    'total_entregado', v_entregado,
    'pendiente', GREATEST(0, v_linea.cantidad_requerida - v_entregado)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.anular_entrega_despiece(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anular_entrega_despiece(UUID, UUID, TEXT, UUID) TO service_role;

-- -----------------------------------------------------------------------------
-- 6. B2: entregar_fase_despiece con descuento de inventario vía vale de salida
--    (pre-chequeo todo-o-nada + un vale por línea con material_id + B3 otros almacenes)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.entregar_fase_despiece(UUID, UUID, INTEGER, UUID, UUID, TEXT, UUID);

CREATE OR REPLACE FUNCTION public.entregar_fase_despiece(
  p_org_id UUID,
  p_orden_trabajo_id UUID,
  p_equipo_indice INTEGER,
  p_fase_id UUID,
  p_operario_id UUID DEFAULT NULL,
  p_operario_nombre TEXT DEFAULT NULL,
  p_entregado_por UUID DEFAULT NULL,
  p_almacen_id UUID DEFAULT NULL,
  p_ajustar_faltante BOOLEAN DEFAULT false,
  p_motivo_ajuste TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orden_cancelada TIMESTAMPTZ;
  v_linea RECORD;
  v_entregado NUMERIC(14, 4);
  v_pendiente NUMERIC(14, 4);
  v_entregadas_count INTEGER := 0;
  v_detalles JSONB := '[]'::jsonb;
  v_pendientes_arr JSONB := '[]'::jsonb;
  v_elem JSONB;
  v_entrega_id UUID;
  v_fecha_mx DATE;
  v_hora_mx TIME;
  v_op_nombre TEXT;
  v_almacen_id UUID := NULL;
  v_almacen_nombre TEXT := '';
  v_alm_activo BOOLEAN;
  v_tiene_con_material BOOLEAN := false;
  v_req_por_prod JSONB := '{}'::jsonb;
  v_prod_id TEXT;
  v_prod_nombre TEXT;
  v_req_cant NUMERIC(14, 4);
  v_disp_libre NUMERIC(14, 4);
  v_disp_apart NUMERIC(14, 4);
  v_disp_total NUMERIC(14, 4);
  v_otros_alm JSONB;
  v_faltantes JSONB := '[]'::jsonb;
  v_first_falt JSONB;
  v_vale_res JSONB;
  v_vale_id UUID;
  v_vale_folio TEXT;
  v_null_uuid CONSTANT UUID := '00000000-0000-4000-8000-000000000000'::uuid;
BEGIN
  SELECT cancelada_el INTO v_orden_cancelada
  FROM public.ordenes_trabajo
  WHERE id = p_orden_trabajo_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ot_no_encontrada: La orden de trabajo no existe o pertenece a otra organización';
  END IF;

  IF v_orden_cancelada IS NOT NULL THEN
    RAISE EXCEPTION 'orden_cancelada: No se puede entregar material a un equipo cancelado';
  END IF;

  IF p_operario_id IS NOT NULL THEN
    SELECT nombre INTO v_op_nombre FROM public.operarios WHERE id = p_operario_id AND organizacion_id = p_org_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'operario_no_encontrado: El operario especificado no existe o pertenece a otra organización';
    END IF;
  ELSE
    v_op_nombre := trim(p_operario_nombre);
  END IF;

  IF v_op_nombre IS NULL OR v_op_nombre = '' THEN
    RAISE EXCEPTION 'operario_requerido: Debe especificar el operario que recibe los materiales de la fase';
  END IF;

  -- 1) Recolectar y bloquear todas las líneas pendientes de la fase
  FOR v_linea IN
    SELECT *
    FROM public.orden_despiece_lineas
    WHERE organizacion_id = p_org_id
      AND orden_trabajo_id = p_orden_trabajo_id
      AND equipo_indice = p_equipo_indice
      AND fase_id = p_fase_id
    ORDER BY created_at ASC, id ASC
    FOR UPDATE
  LOOP
    SELECT COALESCE(SUM(cantidad), 0) INTO v_entregado
    FROM public.orden_despiece_entregas
    WHERE linea_id = v_linea.id AND anulada = false AND tipo = 'entrega';

    v_pendiente := GREATEST(0, v_linea.cantidad_requerida - v_entregado);

    IF v_pendiente > 0 THEN
      IF v_linea.material_id IS NOT NULL THEN
        v_tiene_con_material := true;
        v_req_por_prod := jsonb_set(
          v_req_por_prod,
          ARRAY[v_linea.material_id],
          to_jsonb(COALESCE((v_req_por_prod->>v_linea.material_id)::NUMERIC(14,4), 0) + v_pendiente)
        );
      END IF;

      v_pendientes_arr := v_pendientes_arr || jsonb_build_array(
        jsonb_build_object(
          'linea_id', v_linea.id,
          'descripcion', v_linea.descripcion,
          'material_id', v_linea.material_id,
          'pendiente', v_pendiente
        )
      );
    END IF;
  END LOOP;

  -- 2) Si hay líneas con material_id: resolver almacén y hacer pre-chequeo todo-o-nada
  IF v_tiene_con_material THEN
    IF p_almacen_id IS NOT NULL THEN
      SELECT id, nombre, activo INTO v_almacen_id, v_almacen_nombre, v_alm_activo
      FROM public.almacenes
      WHERE id = p_almacen_id AND organizacion_id = p_org_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'almacen_no_encontrado: El almacén seleccionado no existe o pertenece a otra organización';
      END IF;
      IF NOT v_alm_activo THEN
        RAISE EXCEPTION 'almacen_inactivo: El almacén "%" está inactivo', v_almacen_nombre;
      END IF;
    ELSE
      SELECT id, nombre INTO v_almacen_id, v_almacen_nombre
      FROM public.almacenes
      WHERE organizacion_id = p_org_id AND tipo = 'produccion' AND activo = true
      ORDER BY created_at ASC
      LIMIT 1;

      IF v_almacen_id IS NULL THEN
        SELECT id, nombre INTO v_almacen_id, v_almacen_nombre
        FROM public.almacenes
        WHERE organizacion_id = p_org_id AND es_principal = true AND activo = true
        LIMIT 1;
      END IF;

      IF v_almacen_id IS NULL THEN
        RAISE EXCEPTION 'almacen_no_encontrado: No hay almacén activo configurado para descontar la fase';
      END IF;
    END IF;

    IF COALESCE(p_ajustar_faltante, false) THEN
      IF NULLIF(TRIM(COALESCE(p_motivo_ajuste, '')), '') IS NULL THEN
        RAISE EXCEPTION 'motivo_ajuste_requerido: Debes indicar el motivo del ajuste por faltante';
      END IF;
    ELSE
      -- Bloquear existencias del almacén origen en orden determinista
      PERFORM 1
      FROM public.existencias
      WHERE organizacion_id = p_org_id
        AND almacen_id = v_almacen_id
        AND producto_id IN (SELECT key FROM jsonb_each_text(v_req_por_prod))
      ORDER BY producto_id, COALESCE(orden_trabajo_id, v_null_uuid)
      FOR UPDATE;

      FOR v_prod_id, v_req_cant IN
        SELECT key, value::NUMERIC(14,4)
        FROM jsonb_each_text(v_req_por_prod)
        ORDER BY key
      LOOP
        SELECT nombre INTO v_prod_nombre
        FROM public.productos
        WHERE id = v_prod_id AND organizacion_id = p_org_id;

        IF NOT FOUND THEN
          RAISE EXCEPTION 'producto_no_encontrado: El producto "%" no existe o pertenece a otra organización', v_prod_id;
        END IF;

        SELECT COALESCE(cantidad, 0) INTO v_disp_libre
        FROM public.existencias
        WHERE organizacion_id = p_org_id
          AND almacen_id = v_almacen_id
          AND producto_id = v_prod_id
          AND COALESCE(orden_trabajo_id, v_null_uuid) = v_null_uuid;
        v_disp_libre := COALESCE(v_disp_libre, 0);

        SELECT COALESCE(cantidad, 0) INTO v_disp_apart
        FROM public.existencias
        WHERE organizacion_id = p_org_id
          AND almacen_id = v_almacen_id
          AND producto_id = v_prod_id
          AND orden_trabajo_id = p_orden_trabajo_id;
        v_disp_apart := COALESCE(v_disp_apart, 0);

        v_disp_total := v_disp_apart + v_disp_libre;

        IF v_disp_total < v_req_cant THEN
          SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
              'almacen_id', a.id,
              'almacen_nombre', a.nombre,
              'disponible_libre', e.cantidad
            ) ORDER BY a.es_principal DESC, a.nombre ASC
          ), '[]'::jsonb)
          INTO v_otros_alm
          FROM public.existencias e
          JOIN public.almacenes a
            ON a.id = e.almacen_id
           AND a.organizacion_id = p_org_id
           AND a.activo = true
          WHERE e.organizacion_id = p_org_id
            AND e.producto_id = v_prod_id
            AND e.almacen_id <> v_almacen_id
            AND COALESCE(e.orden_trabajo_id, v_null_uuid) = v_null_uuid
            AND e.cantidad > 0;

          v_faltantes := v_faltantes || jsonb_build_array(
            jsonb_build_object(
              'producto_id', v_prod_id,
              'producto_nombre', v_prod_nombre,
              'almacen_id', v_almacen_id,
              'almacen_nombre', v_almacen_nombre,
              'disponible', v_disp_total,
              'disponible_libre', v_disp_libre,
              'disponible_apartado', v_disp_apart,
              'pedido', v_req_cant,
              'faltante', ROUND(v_req_cant - v_disp_total, 4),
              'en_otros_almacenes', v_otros_alm
            )
          );
        END IF;
      END LOOP;

      IF jsonb_array_length(v_faltantes) > 0 THEN
        v_first_falt := v_faltantes->0;
        RAISE EXCEPTION 'existencia_insuficiente: Existencia insuficiente de "%" en almacén "%" (disponible: %, pedido: %)',
          v_first_falt->>'producto_nombre',
          v_first_falt->>'almacen_nombre',
          v_first_falt->>'disponible',
          v_first_falt->>'pedido'
          USING DETAIL = v_faltantes::TEXT;
      END IF;
    END IF;
  END IF;

  -- 3) Ejecutar entregas: un vale de salida por cada línea con material_id
  v_fecha_mx := (now() AT TIME ZONE 'America/Mexico_City')::date;
  v_hora_mx := (now() AT TIME ZONE 'America/Mexico_City')::time;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(v_pendientes_arr) LOOP
    v_vale_id := NULL;
    v_vale_folio := NULL;
    v_pendiente := (v_elem->>'pendiente')::NUMERIC(14,4);

    IF NULLIF(COALESCE(v_elem->>'material_id', ''), '') IS NOT NULL THEN
      v_vale_res := public.registrar_vale_almacen(
        p_org_id,
        p_entregado_por,
        jsonb_build_object(
          'tipo', 'salida',
          'almacen_origen_id', v_almacen_id,
          'orden_trabajo_id', p_orden_trabajo_id,
          'ajustar_faltante', COALESCE(p_ajustar_faltante, false),
          'motivo_ajuste', p_motivo_ajuste,
          'solicitado_por_texto', v_op_nombre,
          'notas', 'Entrega de fase completa',
          'lineas', jsonb_build_array(
            jsonb_build_object(
              'producto_id', v_elem->>'material_id',
              'cantidad', v_pendiente,
              'despiece_linea_id', v_elem->>'linea_id'
            )
          )
        )
      );
      v_vale_id := (v_vale_res->>'vale_id')::UUID;
      v_vale_folio := v_vale_res->>'folio';
    END IF;

    INSERT INTO public.orden_despiece_entregas (
      organizacion_id,
      orden_trabajo_id,
      linea_id,
      tipo,
      cantidad,
      operario_id,
      operario_nombre,
      entregado_por,
      fecha,
      hora,
      motivo,
      vale_id
    ) VALUES (
      p_org_id,
      p_orden_trabajo_id,
      (v_elem->>'linea_id')::UUID,
      'entrega',
      v_pendiente,
      p_operario_id,
      v_op_nombre,
      p_entregado_por,
      v_fecha_mx,
      v_hora_mx,
      'Entrega de fase completa',
      v_vale_id
    )
    RETURNING id INTO v_entrega_id;

    v_entregadas_count := v_entregadas_count + 1;
    v_detalles := v_detalles || jsonb_build_object(
      'linea_id', (v_elem->>'linea_id')::UUID,
      'descripcion', v_elem->>'descripcion',
      'cantidad_entregada', v_pendiente,
      'entrega_id', v_entrega_id,
      'vale_id', v_vale_id,
      'vale_folio', v_vale_folio
    );
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'orden_trabajo_id', p_orden_trabajo_id,
    'equipo_indice', p_equipo_indice,
    'fase_id', p_fase_id,
    'lineas_entregadas', v_entregadas_count,
    'detalles', v_detalles
  );
END;
$$;

REVOKE ALL ON FUNCTION public.entregar_fase_despiece(UUID, UUID, INTEGER, UUID, UUID, TEXT, UUID, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.entregar_fase_despiece(UUID, UUID, INTEGER, UUID, UUID, TEXT, UUID, UUID, BOOLEAN, TEXT) TO service_role;

COMMIT;

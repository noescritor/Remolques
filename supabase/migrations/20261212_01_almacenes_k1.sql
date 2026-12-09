-- Bloque K1: Almacenes, existencias por almacén y función única mover_inventario()
-- Migración aditiva e idempotente (segura de correr dos veces sin duplicar nada).
-- No toca entregas de despiece (eso es K2).

BEGIN;

-- ============================================================================
-- 1. TABLA almacenes + SEMILLA POR ORGANIZACIÓN
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.almacenes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL CHECK (char_length(trim(nombre)) BETWEEN 1 AND 120),
  tipo TEXT NOT NULL CHECK (tipo IN ('principal', 'produccion', 'corte')),
  activo BOOLEAN NOT NULL DEFAULT true,
  es_principal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_almacenes_org_principal
  ON public.almacenes (organizacion_id)
  WHERE es_principal = true;

CREATE UNIQUE INDEX IF NOT EXISTS uq_almacenes_org_nombre
  ON public.almacenes (organizacion_id, LOWER(TRIM(nombre)));

CREATE INDEX IF NOT EXISTS idx_almacenes_org_activo
  ON public.almacenes (organizacion_id, activo);

ALTER TABLE public.almacenes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rls_almacenes_select" ON public.almacenes;
CREATE POLICY "rls_almacenes_select"
  ON public.almacenes
  FOR SELECT
  TO authenticated
  USING (
    organizacion_id IN (
      SELECT organizacion_id
      FROM public.perfiles_organizacion
      WHERE usuario_id = auth.uid()
    )
  );

REVOKE ALL ON public.almacenes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.almacenes TO authenticated;
GRANT ALL ON public.almacenes TO service_role;

-- Semilla idempotente para cada organización existente: Principal, Producción y Pantógrafo
INSERT INTO public.almacenes (organizacion_id, nombre, tipo, activo, es_principal)
SELECT o.id, v.nombre, v.tipo, true, v.es_principal
FROM public.organizaciones o
CROSS JOIN (
  VALUES
    ('Principal',  'principal',  true),
    ('Producción', 'produccion', false),
    ('Pantógrafo', 'corte',      false)
) AS v(nombre, tipo, es_principal)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.almacenes a
  WHERE a.organizacion_id = o.id
    AND (
      (v.es_principal AND a.es_principal = true)
      OR LOWER(TRIM(a.nombre)) = LOWER(TRIM(v.nombre))
    )
);

-- ============================================================================
-- 2. TABLA existencias (almacén + producto + orden_trabajo_id opcional)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.existencias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
  almacen_id UUID NOT NULL REFERENCES public.almacenes(id) ON DELETE RESTRICT,
  producto_id TEXT NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
  orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE RESTRICT,
  cantidad NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_existencias_almacen_producto_orden
  ON public.existencias (
    almacen_id,
    producto_id,
    COALESCE(orden_trabajo_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE INDEX IF NOT EXISTS idx_existencias_org_producto
  ON public.existencias (organizacion_id, producto_id);

CREATE INDEX IF NOT EXISTS idx_existencias_org_almacen
  ON public.existencias (organizacion_id, almacen_id);

ALTER TABLE public.existencias ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rls_existencias_select" ON public.existencias;
CREATE POLICY "rls_existencias_select"
  ON public.existencias
  FOR SELECT
  TO authenticated
  USING (
    organizacion_id IN (
      SELECT organizacion_id
      FROM public.perfiles_organizacion
      WHERE usuario_id = auth.uid()
    )
  );

REVOKE ALL ON public.existencias FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.existencias TO authenticated;
GRANT ALL ON public.existencias TO service_role;

-- ============================================================================
-- 3. COLUMNAS NUEVAS EN movimientos_inventario Y almacen_recepciones + RLS
-- ============================================================================
ALTER TABLE public.movimientos_inventario
  ADD COLUMN IF NOT EXISTS almacen_id UUID NULL REFERENCES public.almacenes(id) ON DELETE SET NULL;

ALTER TABLE public.movimientos_inventario
  ADD COLUMN IF NOT EXISTS orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE SET NULL;

ALTER TABLE public.movimientos_inventario
  ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(14,4) NULL;

CREATE INDEX IF NOT EXISTS idx_movimientos_inv_org_almacen
  ON public.movimientos_inventario (organizacion_id, almacen_id);

CREATE INDEX IF NOT EXISTS idx_movimientos_inv_org_prod_fecha
  ON public.movimientos_inventario (organizacion_id, producto_id, created_at DESC);

ALTER TABLE public.almacen_recepciones
  ADD COLUMN IF NOT EXISTS almacen_id UUID NULL REFERENCES public.almacenes(id) ON DELETE SET NULL;

-- Endurecer RLS en movimientos_inventario: solo SELECT para authenticated; escritura solo service_role
ALTER TABLE public.movimientos_inventario ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Usuarios insertan movimientos en su org" ON public.movimientos_inventario;
DROP POLICY IF EXISTS "Usuarios actualizan movimientos de su org" ON public.movimientos_inventario;
DROP POLICY IF EXISTS "Usuarios borran movimientos de su org" ON public.movimientos_inventario;

REVOKE INSERT, UPDATE, DELETE ON public.movimientos_inventario FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.movimientos_inventario TO authenticated;
GRANT ALL ON public.movimientos_inventario TO service_role;

-- ============================================================================
-- 4. TRIGGER DE PROTECCIÓN EN productos.stock_actual
-- ============================================================================
CREATE OR REPLACE FUNCTION public.proteger_stock_actual_productos()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.stock_actual IS DISTINCT FROM OLD.stock_actual THEN
    IF current_setting('app.mover_inventario', true) IS DISTINCT FROM '1' THEN
      RAISE EXCEPTION 'stock_actual_protegido: No se puede modificar productos.stock_actual directamente; usa mover_inventario()';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.proteger_stock_actual_productos() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_proteger_stock_actual_productos ON public.productos;
CREATE TRIGGER trg_proteger_stock_actual_productos
BEFORE UPDATE OF stock_actual ON public.productos
FOR EACH ROW
EXECUTE FUNCTION public.proteger_stock_actual_productos();

-- ============================================================================
-- 5. FUNCIÓN ÚNICA mover_inventario(p_org, p_usuario, p_movimientos)
-- ============================================================================
-- Cada elemento de p_movimientos (JSONB array):
--   producto_id      TEXT     (obligatorio)
--   almacen_id       UUID     (opcional; si falta, usa el almacén Principal de la org)
--   orden_trabajo_id UUID     (opcional; NULL = existencia libre, UUID = apartado)
--   tipo             TEXT     ('Entrada' | 'Salida' | 'Ajuste' | 'Reserva' | 'Liberacion')
--   sentido          TEXT     (opcional para 'Ajuste': '+' o '-', por defecto '+')
--   cantidad         NUMERIC  (obligatorio, > 0)
--   referencia       TEXT     (opcional)
--   costo_unitario   NUMERIC  (opcional, >= 0)
--   cotizacion_id    TEXT     (opcional)
CREATE OR REPLACE FUNCTION public.mover_inventario(
  p_org UUID,
  p_usuario UUID,
  p_movimientos JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_principal_id UUID;
  v_elem JSONB;
  v_idx INTEGER := 0;
  v_tipo TEXT;
  v_sentido TEXT;
  v_producto_id TEXT;
  v_almacen_id UUID;
  v_orden_id UUID;
  v_cantidad NUMERIC(14,4);
  v_costo_unit NUMERIC(14,4);
  v_referencia TEXT;
  v_cotizacion_id TEXT;
  v_almacen RECORD;
  v_almacen_nombre TEXT := '';
  v_producto RECORD;
  v_prod_ids TEXT[] := '{}'::TEXT[];
  v_prods_con_existencia TEXT[] := '{}'::TEXT[];
  v_normalizados JSONB := '[]'::JSONB;
  v_item JSONB;
  v_key RECORD;
  v_delta NUMERIC(14,4);
  v_disp NUMERIC(14,4);
  v_mov_id UUID;
  v_mov_ids UUID[] := '{}'::UUID[];
  v_pid TEXT;
  v_total_stock NUMERIC(14,4);
  v_null_uuid CONSTANT UUID := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF p_movimientos IS NULL OR jsonb_typeof(p_movimientos) <> 'array' OR jsonb_array_length(p_movimientos) = 0 THEN
    RAISE EXCEPTION 'movimientos_requeridos: Debes enviar al menos un movimiento de inventario';
  END IF;

  -- Almacén principal de la organización (respaldo cuando no viene almacen_id)
  SELECT id INTO v_principal_id
  FROM public.almacenes
  WHERE organizacion_id = p_org
    AND es_principal = true
    AND activo = true
  LIMIT 1;

  -- Fase 1: validar y normalizar todos los movimientos antes de tocar nada
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_movimientos)
  LOOP
    v_idx := v_idx + 1;

    v_tipo := TRIM(COALESCE(v_elem->>'tipo', v_elem->>'tipo_movimiento', ''));
    IF v_tipo NOT IN ('Entrada', 'Salida', 'Ajuste', 'Reserva', 'Liberacion') THEN
      RAISE EXCEPTION 'tipo_movimiento_invalido: Tipo de movimiento "%" no permitido', v_tipo;
    END IF;

    v_sentido := TRIM(COALESCE(v_elem->>'sentido', '+'));
    IF v_tipo = 'Ajuste' AND v_sentido NOT IN ('+', '-') THEN
      RAISE EXCEPTION 'sentido_invalido: El sentido del ajuste debe ser "+" o "-"';
    END IF;

    v_producto_id := NULLIF(TRIM(COALESCE(v_elem->>'producto_id', '')), '');
    IF v_producto_id IS NULL THEN
      RAISE EXCEPTION 'producto_requerido: producto_id es obligatorio en el movimiento %', v_idx;
    END IF;

    SELECT id, nombre
    INTO v_producto
    FROM public.productos
    WHERE id = v_producto_id
      AND organizacion_id = p_org;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'producto_no_encontrado: El producto "%" no existe o pertenece a otra organización', v_producto_id;
    END IF;

    BEGIN
      v_cantidad := ROUND((v_elem->>'cantidad')::NUMERIC, 4);
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad del movimiento % debe ser un número mayor a cero', v_idx;
    END;

    IF v_cantidad IS NULL OR v_cantidad <= 0 THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad del movimiento % debe ser mayor a cero', v_idx;
    END IF;

    -- Almacén (obligatorio para Entrada/Salida/Ajuste; opcional para Reserva/Liberacion)
    v_almacen_id := NULL;
    IF NULLIF(TRIM(COALESCE(v_elem->>'almacen_id', '')), '') IS NOT NULL THEN
      BEGIN
        v_almacen_id := TRIM(v_elem->>'almacen_id')::UUID;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'almacen_invalido: Identificador de almacén inválido';
      END;
    ELSIF v_tipo IN ('Entrada', 'Salida', 'Ajuste') THEN
      v_almacen_id := v_principal_id;
    END IF;

    v_almacen_nombre := '';
    IF v_almacen_id IS NOT NULL THEN
      SELECT id, nombre, activo
      INTO v_almacen
      FROM public.almacenes
      WHERE id = v_almacen_id
        AND organizacion_id = p_org;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'almacen_no_encontrado: El almacén no existe o pertenece a otra organización';
      END IF;

      IF NOT v_almacen.activo THEN
        RAISE EXCEPTION 'almacen_inactivo: El almacén "%" está inactivo', v_almacen.nombre;
      END IF;
      v_almacen_nombre := COALESCE(v_almacen.nombre, '');
    ELSIF v_tipo IN ('Entrada', 'Salida', 'Ajuste') THEN
      RAISE EXCEPTION 'almacen_no_encontrado: La organización no tiene un almacén Principal activo';
    END IF;

    -- Equipo (orden_trabajo_id) opcional
    v_orden_id := NULL;
    IF NULLIF(TRIM(COALESCE(v_elem->>'orden_trabajo_id', '')), '') IS NOT NULL THEN
      BEGIN
        v_orden_id := TRIM(v_elem->>'orden_trabajo_id')::UUID;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'orden_invalida: Identificador de equipo inválido';
      END;

      IF NOT EXISTS (
        SELECT 1
        FROM public.ordenes_trabajo
        WHERE id = v_orden_id
          AND organizacion_id = p_org
      ) THEN
        RAISE EXCEPTION 'orden_no_encontrada: El equipo indicado no existe o pertenece a otra organización';
      END IF;
    END IF;

    -- Costo unitario opcional
    v_costo_unit := NULL;
    IF NULLIF(TRIM(COALESCE(v_elem->>'costo_unitario', '')), '') IS NOT NULL THEN
      BEGIN
        v_costo_unit := ROUND((v_elem->>'costo_unitario')::NUMERIC, 4);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'costo_unitario_invalido: El costo unitario debe ser un número mayor o igual a cero';
      END;
      IF v_costo_unit < 0 THEN
        RAISE EXCEPTION 'costo_unitario_invalido: El costo unitario no puede ser negativo';
      END IF;
    END IF;

    v_referencia := NULLIF(TRIM(COALESCE(v_elem->>'referencia', '')), '');
    v_cotizacion_id := NULLIF(TRIM(COALESCE(v_elem->>'cotizacion_id', '')), '');

    IF NOT (v_producto_id = ANY(v_prod_ids)) THEN
      v_prod_ids := array_append(v_prod_ids, v_producto_id);
    END IF;
    IF v_tipo IN ('Entrada', 'Salida', 'Ajuste') AND NOT (v_producto_id = ANY(v_prods_con_existencia)) THEN
      v_prods_con_existencia := array_append(v_prods_con_existencia, v_producto_id);
    END IF;

    v_normalizados := v_normalizados || jsonb_build_array(
      jsonb_build_object(
        'tipo', v_tipo,
        'sentido', v_sentido,
        'producto_id', v_producto_id,
        'producto_nombre', v_producto.nombre,
        'almacen_id', v_almacen_id,
        'almacen_nombre', v_almacen_nombre,
        'orden_trabajo_id', v_orden_id,
        'cantidad', v_cantidad,
        'costo_unitario', v_costo_unit,
        'referencia', v_referencia,
        'cotizacion_id', v_cotizacion_id
      )
    );
  END LOOP;

  -- Fase 2: bloquear productos y renglones de existencias en orden determinista (evita deadlocks)
  PERFORM id
  FROM public.productos
  WHERE organizacion_id = p_org
    AND id = ANY(v_prod_ids)
  ORDER BY id
  FOR UPDATE;

  -- Asegurar y bloquear renglones de existencias en orden determinista (evita deadlocks)
  FOR v_key IN
    SELECT DISTINCT
      (el->>'almacen_id')::UUID AS almacen_id,
      el->>'producto_id' AS producto_id,
      NULLIF(el->>'orden_trabajo_id', '')::UUID AS orden_trabajo_id
    FROM jsonb_array_elements(v_normalizados) AS el
    WHERE el->>'tipo' IN ('Entrada', 'Salida', 'Ajuste')
    ORDER BY 1, 2, 3 NULLS FIRST
  LOOP
    INSERT INTO public.existencias (
      organizacion_id, almacen_id, producto_id, orden_trabajo_id, cantidad
    ) VALUES (
      p_org, v_key.almacen_id, v_key.producto_id, v_key.orden_trabajo_id, 0
    )
    ON CONFLICT (almacen_id, producto_id, COALESCE(orden_trabajo_id, '00000000-0000-0000-0000-000000000000'::uuid))
    DO NOTHING;

    PERFORM e.id
    FROM public.existencias e
    WHERE e.organizacion_id = p_org
      AND e.almacen_id = v_key.almacen_id
      AND e.producto_id = v_key.producto_id
      AND COALESCE(e.orden_trabajo_id, v_null_uuid) = COALESCE(v_key.orden_trabajo_id, v_null_uuid)
    FOR UPDATE;
  END LOOP;

  -- Fase 3: aplicar movimientos con bandera de sesión habilitada
  PERFORM set_config('app.mover_inventario', '1', true);

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_normalizados)
  LOOP
    v_tipo := v_item->>'tipo';
    v_sentido := v_item->>'sentido';
    v_producto_id := v_item->>'producto_id';
    v_almacen_id := NULLIF(v_item->>'almacen_id', '')::UUID;
    v_orden_id := NULLIF(v_item->>'orden_trabajo_id', '')::UUID;
    v_cantidad := (v_item->>'cantidad')::NUMERIC(14,4);
    v_costo_unit := NULLIF(v_item->>'costo_unitario', '')::NUMERIC(14,4);
    v_referencia := NULLIF(v_item->>'referencia', '');
    v_cotizacion_id := NULLIF(v_item->>'cotizacion_id', '');

    IF v_tipo IN ('Entrada', 'Salida', 'Ajuste') THEN
      IF v_tipo = 'Entrada' OR (v_tipo = 'Ajuste' AND v_sentido = '+') THEN
        v_delta := v_cantidad;
      ELSE
        v_delta := -v_cantidad;
      END IF;

      SELECT cantidad INTO v_disp
      FROM public.existencias
      WHERE organizacion_id = p_org
        AND almacen_id = v_almacen_id
        AND producto_id = v_producto_id
        AND COALESCE(orden_trabajo_id, v_null_uuid) = COALESCE(v_orden_id, v_null_uuid);

      IF COALESCE(v_disp, 0) + v_delta < 0 THEN
        RAISE EXCEPTION 'existencia_insuficiente: Existencia insuficiente de "%" en almacén "%" (disponible: %, pedido: %)',
          v_item->>'producto_nombre', v_item->>'almacen_nombre', COALESCE(v_disp, 0), v_cantidad;
      END IF;

      UPDATE public.existencias
      SET cantidad = cantidad + v_delta,
          updated_at = now()
      WHERE organizacion_id = p_org
        AND almacen_id = v_almacen_id
        AND producto_id = v_producto_id
        AND COALESCE(orden_trabajo_id, v_null_uuid) = COALESCE(v_orden_id, v_null_uuid);

    ELSIF v_tipo = 'Reserva' THEN
      UPDATE public.productos
      SET stock_reservado = COALESCE(stock_reservado, 0) + v_cantidad
      WHERE id = v_producto_id
        AND organizacion_id = p_org;

    ELSIF v_tipo = 'Liberacion' THEN
      UPDATE public.productos
      SET stock_reservado = COALESCE(stock_reservado, 0) - v_cantidad
      WHERE id = v_producto_id
        AND organizacion_id = p_org;
    END IF;

    INSERT INTO public.movimientos_inventario (
      organizacion_id,
      producto_id,
      almacen_id,
      orden_trabajo_id,
      tipo_movimiento,
      cantidad,
      referencia,
      costo_unitario,
      cotizacion_id,
      usuario_id
    ) VALUES (
      p_org,
      v_producto_id,
      v_almacen_id,
      v_orden_id,
      v_tipo,
      v_cantidad,
      v_referencia,
      v_costo_unit,
      v_cotizacion_id,
      p_usuario
    )
    RETURNING id INTO v_mov_id;

    v_mov_ids := array_append(v_mov_ids, v_mov_id);
  END LOOP;

  -- Sincronizar productos.stock_actual = suma de todas las existencias de cada producto afectado
  FOREACH v_pid IN ARRAY v_prods_con_existencia
  LOOP
    SELECT COALESCE(SUM(cantidad), 0)
    INTO v_total_stock
    FROM public.existencias
    WHERE organizacion_id = p_org
      AND producto_id = v_pid;

    UPDATE public.productos
    SET stock_actual = v_total_stock
    WHERE id = v_pid
      AND organizacion_id = p_org;
  END LOOP;

  PERFORM set_config('app.mover_inventario', '0', true);

  RETURN jsonb_build_object(
    'ok', true,
    'movimiento_ids', to_jsonb(v_mov_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mover_inventario(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mover_inventario(UUID, UUID, JSONB) TO service_role;

-- ============================================================================
-- 6. PASAR recibir_factura_almacen POR mover_inventario (firma de main, siempre Principal)
-- ============================================================================
DROP FUNCTION IF EXISTS public.recibir_factura_almacen(UUID, UUID, UUID, JSONB, BOOLEAN, TEXT, UUID);
DROP FUNCTION IF EXISTS public.recibir_factura_almacen(UUID, UUID, UUID, JSONB, BOOLEAN, TEXT);

CREATE OR REPLACE FUNCTION public.recibir_factura_almacen(
  p_org UUID,
  p_usuario UUID,
  p_factura_id UUID,
  p_lineas JSONB,
  p_confirmo_doble BOOLEAN DEFAULT false,
  p_notas TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_factura RECORD;
  v_almacen_id UUID;
  v_tc NUMERIC;
  v_ref_factura TEXT;
  v_folio_compra TEXT;
  v_folios_dup TEXT;
  v_fecha_ref DATE;
  v_recepcion_id UUID;
  v_linea JSONB;
  v_partida_id UUID;
  v_producto_id TEXT;
  v_partidas_vistas UUID[] := '{}'::UUID[];
  v_productos_lote TEXT[] := '{}'::TEXT[];
  v_partida RECORD;
  v_producto RECORD;
  v_tiene_factor BOOLEAN;
  v_factor_confirmado BOOLEAN;
  v_factor NUMERIC(14,6);
  v_cant_calculada NUMERIC(14,4);
  v_cant_recibida NUMERIC(14,4);
  v_costo_unit NUMERIC(14,4);
  v_guardar_alias BOOLEAN;
  v_desc_norm TEXT;
  v_nota_linea TEXT;
  v_mov_res JSONB;
  v_mov_id UUID;
  v_costo_actualizado BOOLEAN;
  v_alias_existente RECORD;
  v_resultados JSONB := '[]'::JSONB;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF p_lineas IS NULL OR jsonb_typeof(p_lineas) <> 'array' OR jsonb_array_length(p_lineas) = 0 THEN
    RAISE EXCEPTION 'lineas_requeridas: Debes seleccionar al menos una partida para recibir';
  END IF;

  -- Siempre entra al almacén Principal activo de la organización
  SELECT id INTO v_almacen_id
  FROM public.almacenes
  WHERE organizacion_id = p_org AND es_principal = true AND activo = true
  LIMIT 1;
  IF v_almacen_id IS NULL THEN
    RAISE EXCEPTION 'almacen_no_encontrado: La organización no tiene un almacén Principal activo';
  END IF;

  -- Bloquear factura de la organización
  SELECT id, organizacion_id, proveedor_id, compra_id, folio, fecha_emision, moneda, tipo_cambio_emision, estado
  INTO v_factura
  FROM public.facturas_proveedor
  WHERE id = p_factura_id AND organizacion_id = p_org
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'factura_no_encontrada: La factura no existe o pertenece a otra organización';
  END IF;

  IF LOWER(COALESCE(v_factura.estado, '')) = 'cancelada' THEN
    RAISE EXCEPTION 'factura_cancelada: No se puede recibir mercancía de una factura cancelada';
  END IF;

  IF UPPER(COALESCE(v_factura.moneda, 'MXN')) = 'USD' THEN
    IF COALESCE(v_factura.tipo_cambio_emision, 0) <= 0 THEN
      RAISE EXCEPTION 'tipo_cambio_requerido: La factura en USD no tiene tipo de cambio de emisión válido';
    END IF;
    v_tc := v_factura.tipo_cambio_emision;
  ELSE
    v_tc := 1;
  END IF;

  -- Recolectar producto_ids del lote y bloquear en orden determinista para evitar deadlocks
  SELECT COALESCE(array_agg(DISTINCT TRIM(elem->>'producto_id')), '{}'::TEXT[])
  INTO v_productos_lote
  FROM jsonb_array_elements(p_lineas) AS elem
  WHERE NULLIF(TRIM(COALESCE(elem->>'producto_id', '')), '') IS NOT NULL;

  PERFORM id
  FROM public.productos
  WHERE organizacion_id = p_org
    AND id = ANY(v_productos_lote)
  ORDER BY id
  FOR UPDATE;

  -- Doble conteo (a + b): rechazar salvo p_confirmo_doble = true
  IF NOT COALESCE(p_confirmo_doble, false) THEN
    IF v_factura.compra_id IS NOT NULL THEN
      SELECT folio INTO v_folio_compra
      FROM public.compras_proveedor
      WHERE id = v_factura.compra_id
        AND organizacion_id = p_org
        AND UPPER(TRIM(COALESCE(estado, ''))) = 'RECIBIDA'
      LIMIT 1;

      IF v_folio_compra IS NOT NULL THEN
        RAISE EXCEPTION 'compra_ya_recibida: La factura está ligada a la compra "%" que ya fue recibida; confirma que no es la misma mercancía',
          v_folio_compra;
      END IF;
    END IF;

    IF v_factura.proveedor_id IS NOT NULL AND array_length(v_productos_lote, 1) > 0 THEN
      v_fecha_ref := COALESCE(v_factura.fecha_emision, CURRENT_DATE);
      SELECT string_agg(DISTINCT c.folio, ', ' ORDER BY c.folio)
      INTO v_folios_dup
      FROM public.compras_proveedor c
      JOIN public.compra_items ci ON ci.compra_id = c.id
      WHERE c.organizacion_id = p_org
        AND c.proveedor_id = v_factura.proveedor_id
        AND UPPER(TRIM(COALESCE(c.estado, ''))) = 'RECIBIDA'
        AND c.fecha IS NOT NULL
        AND c.fecha::DATE >= (v_fecha_ref - 60)
        AND c.fecha::DATE <= (v_fecha_ref + 60)
        AND ci.material_id = ANY(v_productos_lote);

      IF v_folios_dup IS NOT NULL THEN
        RAISE EXCEPTION 'compra_ya_recibida: Existen compras recibidas del mismo proveedor en los últimos 60 días con estos productos (%); confirma que no es la misma mercancía',
          v_folios_dup;
      END IF;
    END IF;
  END IF;

  v_ref_factura := 'Factura ' || COALESCE(NULLIF(TRIM(v_factura.folio), ''), p_factura_id::TEXT);

  INSERT INTO public.almacen_recepciones (
    organizacion_id, factura_id, proveedor_id, compra_id, almacen_id, estado, notas, recibido_por
  ) VALUES (
    p_org, p_factura_id, v_factura.proveedor_id, v_factura.compra_id, v_almacen_id, 'recibida',
    NULLIF(TRIM(COALESCE(p_notas, '')), ''), p_usuario
  )
  RETURNING id INTO v_recepcion_id;

  FOR v_linea IN SELECT * FROM jsonb_array_elements(p_lineas)
  LOOP
    BEGIN
      v_partida_id := NULLIF(TRIM(COALESCE(v_linea->>'partida_id', '')), '')::UUID;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'uuid_invalido: Identificador de partida inválido';
    END;

    v_producto_id := NULLIF(TRIM(COALESCE(v_linea->>'producto_id', '')), '');
    IF v_partida_id IS NULL OR v_producto_id IS NULL THEN
      RAISE EXCEPTION 'parametro_invalido: partida_id y producto_id son obligatorios';
    END IF;

    IF v_partida_id = ANY(v_partidas_vistas) THEN
      RAISE EXCEPTION 'partida_duplicada_en_lote: La partida % está repetida en el mismo lote de recepción', v_partida_id;
    END IF;
    v_partidas_vistas := array_append(v_partidas_vistas, v_partida_id);

    SELECT id, factura_id, organizacion_id, tipo, descripcion, cantidad, precio_unitario, importe, clave_sat, clave_unidad
    INTO v_partida
    FROM public.factura_proveedor_partidas
    WHERE id = v_partida_id AND factura_id = p_factura_id AND organizacion_id = p_org
    FOR UPDATE;

    IF NOT FOUND OR v_partida.tipo <> 'concepto' THEN
      RAISE EXCEPTION 'partida_no_encontrada: La partida % no pertenece como concepto a esta factura', v_partida_id;
    END IF;

    IF EXISTS (SELECT 1 FROM public.almacen_recepcion_lineas WHERE partida_id = v_partida_id AND activa = true) THEN
      RAISE EXCEPTION 'partida_ya_recibida: La partida "%" ya fue recibida en almacén', v_partida.descripcion;
    END IF;

    SELECT id, nombre, tipo, stock_actual, ultimo_costo_compra_fecha
    INTO v_producto
    FROM public.productos
    WHERE id = v_producto_id AND organizacion_id = p_org;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'producto_no_encontrado: El producto seleccionado no pertenece a tu organización';
    END IF;

    IF LOWER(COALESCE(v_producto.tipo, '')) <> 'bien' THEN
      RAISE EXCEPTION 'producto_no_es_bien: El producto "%" es un servicio y no puede recibirse en inventario', v_producto.nombre;
    END IF;

    v_tiene_factor := (v_linea ? 'factor_conversion')
      AND NULLIF(TRIM(COALESCE(v_linea->>'factor_conversion', '')), '') IS NOT NULL;
    v_factor_confirmado := COALESCE((v_linea->>'factor_confirmado')::BOOLEAN, v_tiene_factor);

    IF UPPER(TRIM(COALESCE(v_partida.clave_unidad, ''))) IN ('KGM', 'GRM', 'TNE', 'LBR')
       AND (NOT v_tiene_factor OR NOT v_factor_confirmado) THEN
      RAISE EXCEPTION 'factor_requerido: La partida "%" está en unidad de peso (%) y requiere capturar un factor de conversión explícito',
        v_partida.descripcion, UPPER(TRIM(v_partida.clave_unidad));
    END IF;

    IF v_tiene_factor THEN
      BEGIN
        v_factor := (v_linea->>'factor_conversion')::NUMERIC;
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'factor_invalido: El factor de conversión debe ser un número mayor a cero';
      END;
    ELSE
      v_factor := 1;
    END IF;
    IF v_factor <= 0 THEN
      RAISE EXCEPTION 'factor_invalido: El factor de conversión debe ser mayor a cero';
    END IF;

    IF COALESCE(v_partida.cantidad, 0) <= 0 OR COALESCE(v_partida.importe, 0) <= 0 THEN
      RAISE EXCEPTION 'precio_invalido: La partida "%" no tiene importe o cantidad positiva', v_partida.descripcion;
    END IF;

    v_cant_calculada := ROUND(v_partida.cantidad * v_factor, 4);
    IF (v_linea ? 'cantidad_recibida') AND NULLIF(TRIM(COALESCE(v_linea->>'cantidad_recibida', '')), '') IS NOT NULL THEN
      BEGIN
        v_cant_recibida := ROUND((v_linea->>'cantidad_recibida')::NUMERIC, 4);
      EXCEPTION WHEN OTHERS THEN
        RAISE EXCEPTION 'cantidad_invalida: La cantidad a recibir debe ser un número mayor a cero';
      END;
    ELSE
      v_cant_recibida := v_cant_calculada;
    END IF;
    IF v_cant_recibida IS NULL OR v_cant_recibida <= 0 THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad a recibir debe ser mayor a cero';
    END IF;

    v_costo_unit := ROUND((v_partida.importe / v_partida.cantidad) * v_tc / v_factor, 4);
    IF v_costo_unit <= 0 THEN
      RAISE EXCEPTION 'precio_invalido: El costo unitario calculado para "%" debe ser mayor a cero', v_producto.nombre;
    END IF;

    -- Mover inventario vía función única (actualiza existencias, stock_actual y movimientos_inventario)
    v_mov_res := public.mover_inventario(
      p_org,
      p_usuario,
      jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_producto_id,
          'almacen_id', v_almacen_id,
          'tipo', 'Entrada',
          'cantidad', v_cant_recibida,
          'referencia', v_ref_factura,
          'costo_unitario', v_costo_unit
        )
      )
    );
    v_mov_id := (v_mov_res->'movimiento_ids'->>0)::UUID;

    -- Actualizar último costo de compra sin tocar stock_actual
    v_costo_actualizado := (
      v_producto.ultimo_costo_compra_fecha IS NULL
      OR v_factura.fecha_emision IS NULL
      OR v_factura.fecha_emision >= v_producto.ultimo_costo_compra_fecha
    );

    IF v_costo_actualizado THEN
      UPDATE public.productos
      SET ultimo_costo_compra = v_costo_unit,
          ultimo_costo_compra_fecha = COALESCE(v_factura.fecha_emision, CURRENT_DATE),
          ultimo_costo_compra_factura_id = p_factura_id
      WHERE id = v_producto_id AND organizacion_id = p_org;
    END IF;

    v_nota_linea := NULLIF(TRIM(COALESCE(v_linea->>'notas', '')), '');
    INSERT INTO public.almacen_recepcion_lineas (
      organizacion_id, recepcion_id, partida_id, partida_id_original, producto_id,
      cantidad_xml, unidad_xml, factor_conversion, cantidad_recibida,
      costo_unitario_mxn, movimiento_id, costo_actualizado, activa, notas
    ) VALUES (
      p_org, v_recepcion_id, v_partida_id, v_partida_id, v_producto_id,
      v_partida.cantidad, v_partida.clave_unidad, v_factor, v_cant_recibida,
      v_costo_unit, v_mov_id, v_costo_actualizado, true, v_nota_linea
    );

    -- Guardar alias compartido (destino_tipo = 'producto') sin pisar alias de acero_material
    v_guardar_alias := COALESCE((v_linea->>'guardar_alias')::BOOLEAN, true);
    v_desc_norm := NULLIF(TRIM(COALESCE(v_linea->>'descripcion_normalizada', '')), '');
    IF v_guardar_alias AND v_factura.proveedor_id IS NOT NULL THEN
      IF v_desc_norm IS NULL THEN
        v_desc_norm := LOWER(TRIM(regexp_replace(v_partida.descripcion, '\s+', ' ', 'g')));
      END IF;

      SELECT id, destino_tipo INTO v_alias_existente
      FROM public.catalogo_alias_factura
      WHERE organizacion_id = p_org
        AND proveedor_id = v_factura.proveedor_id
        AND COALESCE(clave_sat, '') = COALESCE(v_partida.clave_sat, '')
        AND descripcion_normalizada = v_desc_norm;

      IF v_alias_existente.id IS NOT NULL THEN
        IF v_alias_existente.destino_tipo = 'producto' THEN
          UPDATE public.catalogo_alias_factura
          SET destino_id = v_producto_id,
              factor_conversion = v_factor,
              veces_confirmado = veces_confirmado + 1,
              ultima_confirmacion = NOW(),
              confirmado_por = p_usuario
          WHERE id = v_alias_existente.id;
        END IF;
      ELSE
        INSERT INTO public.catalogo_alias_factura (
          organizacion_id, proveedor_id, clave_sat, descripcion_normalizada,
          destino_tipo, destino_id, factor_conversion,
          veces_confirmado, ultima_confirmacion, confirmado_por
        ) VALUES (
          p_org, v_factura.proveedor_id, v_partida.clave_sat, v_desc_norm,
          'producto', v_producto_id, v_factor,
          1, NOW(), p_usuario
        );
      END IF;
    END IF;

    v_resultados := v_resultados || jsonb_build_array(
      jsonb_build_object(
        'partida_id', v_partida_id,
        'producto_id', v_producto_id,
        'producto_nombre', v_producto.nombre,
        'cantidad_recibida', v_cant_recibida,
        'costo_unitario_mxn', v_costo_unit,
        'costo_actualizado', v_costo_actualizado,
        'movimiento_id', v_mov_id
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'recepcion_id', v_recepcion_id,
    'almacen_id', v_almacen_id,
    'total_lineas', jsonb_array_length(v_resultados),
    'lineas', v_resultados
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recibir_factura_almacen(UUID, UUID, UUID, JSONB, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recibir_factura_almacen(UUID, UUID, UUID, JSONB, BOOLEAN, TEXT) TO service_role;

-- ============================================================================
-- 7. PASAR anular_recepcion_almacen POR mover_inventario
-- ============================================================================
CREATE OR REPLACE FUNCTION public.anular_recepcion_almacen(
  p_org UUID,
  p_usuario UUID,
  p_recepcion_id UUID,
  p_motivo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_motivo TEXT := TRIM(COALESCE(p_motivo, ''));
  v_rec RECORD;
  v_folio TEXT;
  v_principal_id UUID;
  v_chk RECORD;
  v_lin RECORD;
  v_mov_res JSONB;
  v_mov_id UUID;
  v_lineas_anuladas INTEGER := 0;
  v_null_uuid CONSTANT UUID := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF v_motivo = '' THEN
    RAISE EXCEPTION 'motivo_requerido: Debes capturar el motivo de la anulación';
  END IF;

  SELECT id, organizacion_id, factura_id, almacen_id, estado
  INTO v_rec
  FROM public.almacen_recepciones
  WHERE id = p_recepcion_id AND organizacion_id = p_org
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'recepcion_no_encontrada: La recepción no existe o pertenece a otra organización';
  END IF;

  IF v_rec.estado = 'anulada' THEN
    RAISE EXCEPTION 'recepcion_ya_anulada: Esta recepción ya fue anulada anteriormente';
  END IF;

  SELECT id INTO v_principal_id
  FROM public.almacenes
  WHERE organizacion_id = p_org AND es_principal = true AND activo = true
  LIMIT 1;

  SELECT folio INTO v_folio FROM public.facturas_proveedor WHERE id = v_rec.factura_id;

  -- Bloquear productos involucrados en orden determinista
  PERFORM p.id
  FROM public.productos p
  WHERE p.organizacion_id = p_org
    AND p.id IN (
      SELECT DISTINCT l.producto_id
      FROM public.almacen_recepcion_lineas l
      WHERE l.recepcion_id = p_recepcion_id AND l.activa = true
    )
  ORDER BY p.id
  FOR UPDATE;

  -- Verificar que ningún producto quede con existencia negativa en el almacén donde entró
  FOR v_chk IN
    SELECT
      p.id,
      p.nombre,
      COALESCE(mi.almacen_id, v_rec.almacen_id, v_principal_id) AS almacen_id,
      COALESCE(ex.cantidad, 0) AS existencia_actual,
      SUM(l.cantidad_recibida) AS total_revertir
    FROM public.almacen_recepcion_lineas l
    JOIN public.productos p
      ON p.id = l.producto_id AND p.organizacion_id = p_org
    LEFT JOIN public.movimientos_inventario mi
      ON mi.id = l.movimiento_id
    LEFT JOIN public.existencias ex
      ON ex.organizacion_id = p_org
     AND ex.almacen_id = COALESCE(mi.almacen_id, v_rec.almacen_id, v_principal_id)
     AND ex.producto_id = l.producto_id
     AND COALESCE(ex.orden_trabajo_id, v_null_uuid) = v_null_uuid
    WHERE l.recepcion_id = p_recepcion_id AND l.activa = true
    GROUP BY p.id, p.nombre, COALESCE(mi.almacen_id, v_rec.almacen_id, v_principal_id), ex.cantidad
    ORDER BY p.id
  LOOP
    IF v_chk.existencia_actual < v_chk.total_revertir THEN
      RAISE EXCEPTION 'stock_insuficiente: No hay existencia suficiente de "%" para anular (actual: %, a revertir: %)',
        v_chk.nombre, v_chk.existencia_actual, v_chk.total_revertir;
    END IF;
  END LOOP;

  -- Revertir vía mover_inventario en el mismo almacén donde entró cada línea
  FOR v_lin IN
    SELECT
      l.id,
      l.producto_id,
      l.cantidad_recibida,
      COALESCE(mi.almacen_id, v_rec.almacen_id, v_principal_id) AS almacen_id
    FROM public.almacen_recepcion_lineas l
    LEFT JOIN public.movimientos_inventario mi ON mi.id = l.movimiento_id
    WHERE l.recepcion_id = p_recepcion_id AND l.activa = true
    ORDER BY l.id
  LOOP
    v_mov_res := public.mover_inventario(
      p_org,
      p_usuario,
      jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_lin.producto_id,
          'almacen_id', v_lin.almacen_id,
          'tipo', 'Salida',
          'cantidad', v_lin.cantidad_recibida,
          'referencia', 'Anulación recepción Factura ' || COALESCE(NULLIF(TRIM(v_folio), ''), v_rec.factura_id::TEXT) || ' (' || LEFT(v_motivo, 120) || ')'
        )
      )
    );
    v_mov_id := (v_mov_res->'movimiento_ids'->>0)::UUID;

    UPDATE public.almacen_recepcion_lineas
    SET activa = false,
        partida_id_original = COALESCE(partida_id_original, partida_id),
        partida_id = NULL,
        movimiento_anulacion_id = v_mov_id
    WHERE id = v_lin.id;

    v_lineas_anuladas := v_lineas_anuladas + 1;
  END LOOP;

  UPDATE public.almacen_recepciones
  SET estado = 'anulada',
      anulada_el = NOW(),
      anulada_por = p_usuario,
      motivo_anulacion = v_motivo
  WHERE id = p_recepcion_id AND organizacion_id = p_org;

  RETURN jsonb_build_object(
    'ok', true,
    'recepcion_id', p_recepcion_id,
    'lineas_anuladas', v_lineas_anuladas
  );
END;
$$;

REVOKE ALL ON FUNCTION public.anular_recepcion_almacen(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anular_recepcion_almacen(UUID, UUID, UUID, TEXT) TO service_role;

-- ============================================================================
-- 8. PASAR recibir_compra_proveedor POR mover_inventario (firma de main, siempre Principal)
-- ============================================================================
DROP FUNCTION IF EXISTS public.recibir_compra_proveedor(UUID, UUID, UUID, BOOLEAN, UUID);
DROP FUNCTION IF EXISTS public.recibir_compra_proveedor(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.recibir_compra_proveedor(UUID, UUID, UUID, BOOLEAN);

CREATE OR REPLACE FUNCTION public.recibir_compra_proveedor(
  p_org UUID,
  p_usuario UUID,
  p_compra_id UUID,
  p_confirmo_doble BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_compra RECORD;
  v_almacen_id UUID;
  v_item RECORD;
  v_missing_prod TEXT;
  v_columnas_enteras BOOLEAN := false;
  v_count_items INTEGER := 0;
  v_mov_res JSONB;
  v_mov_id UUID;
  v_movimientos JSONB := '[]'::jsonb;
  v_ref TEXT;
  v_fecha_compra DATE;
  v_folios_dup TEXT;
BEGIN
  IF p_org IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF p_compra_id IS NULL THEN
    RAISE EXCEPTION 'compra_no_encontrada: La compra no existe o pertenece a otra organización';
  END IF;

  -- Siempre entra al almacén Principal activo de la organización
  SELECT id INTO v_almacen_id
  FROM public.almacenes
  WHERE organizacion_id = p_org AND es_principal = true AND activo = true
  LIMIT 1;
  IF v_almacen_id IS NULL THEN
    RAISE EXCEPTION 'almacen_no_encontrado: La organización no tiene un almacén Principal activo';
  END IF;

  -- Bloquear la compra dentro de la organización
  SELECT id, organizacion_id, folio, estado, cotizacion_id, proveedor_id, fecha
  INTO v_compra
  FROM public.compras_proveedor
  WHERE id = p_compra_id
    AND organizacion_id = p_org
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'compra_no_encontrada: La compra no existe o pertenece a otra organización';
  END IF;

  IF v_compra.estado = 'Recibida' THEN
    RETURN jsonb_build_object(
      'ya_recibida', true,
      'compra_id', v_compra.id,
      'folio', v_compra.folio,
      'partidas', 0,
      'movimientos', '[]'::jsonb
    );
  END IF;

  IF v_compra.estado = 'Cancelada' THEN
    RAISE EXCEPTION 'compra_cancelada: No se puede recibir una compra cancelada';
  END IF;

  SELECT COUNT(*) INTO v_count_items
  FROM public.compra_items
  WHERE compra_id = p_compra_id;

  IF v_count_items = 0 THEN
    RAISE EXCEPTION 'compra_sin_partidas: La compra no tiene partidas para recibir';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'productos' AND column_name = 'stock_actual')
        OR (table_name = 'movimientos_inventario' AND column_name = 'cantidad')
      )
      AND data_type IN ('smallint', 'integer', 'bigint')
  ) INTO v_columnas_enteras;

  FOR v_item IN
    SELECT id, material_id, cantidad
    FROM public.compra_items
    WHERE compra_id = p_compra_id
    ORDER BY id
  LOOP
    IF v_item.cantidad IS NULL OR v_item.cantidad <= 0 THEN
      RAISE EXCEPTION 'cantidad_invalida: La cantidad de la partida (%) debe ser mayor a cero', v_item.id;
    END IF;

    IF v_columnas_enteras AND v_item.cantidad <> TRUNC(v_item.cantidad) THEN
      RAISE EXCEPTION 'cantidad_no_entera: La cantidad (%) del producto "%" debe ser entera mientras el inventario use cantidades enteras',
        v_item.cantidad, v_item.material_id;
    END IF;
  END LOOP;

  -- Bloquear productos en orden determinista
  PERFORM p.id
  FROM public.productos p
  WHERE p.organizacion_id = p_org
    AND p.id IN (
      SELECT DISTINCT ci.material_id
      FROM public.compra_items ci
      WHERE ci.compra_id = p_compra_id
    )
  ORDER BY p.id
  FOR UPDATE;

  SELECT ci.material_id
  INTO v_missing_prod
  FROM public.compra_items ci
  LEFT JOIN public.productos p
    ON p.id = ci.material_id
   AND p.organizacion_id = p_org
  WHERE ci.compra_id = p_compra_id
    AND p.id IS NULL
  ORDER BY ci.id
  LIMIT 1;

  IF v_missing_prod IS NOT NULL THEN
    RAISE EXCEPTION 'producto_no_encontrado: El producto "%" no existe o pertenece a otra organización', v_missing_prod;
  END IF;

  -- Guardián inverso de doble conteo (factura -> compra)
  IF NOT COALESCE(p_confirmo_doble, false) THEN
    v_fecha_compra := COALESCE(v_compra.fecha::DATE, CURRENT_DATE);

    SELECT string_agg(DISTINCT folio_ref, ', ' ORDER BY folio_ref)
    INTO v_folios_dup
    FROM (
      SELECT COALESCE(NULLIF(TRIM(fp.folio), ''), fp.id::TEXT) AS folio_ref
      FROM public.almacen_recepciones ar
      JOIN public.facturas_proveedor fp
        ON fp.id = ar.factura_id
       AND fp.organizacion_id = p_org
      JOIN public.almacen_recepcion_lineas arl
        ON arl.recepcion_id = ar.id
       AND arl.organizacion_id = p_org
       AND arl.activa = true
      WHERE ar.organizacion_id = p_org
        AND ar.estado = 'recibida'
        AND (
          ar.compra_id = p_compra_id
          OR fp.compra_id = p_compra_id
          OR (
            v_compra.proveedor_id IS NOT NULL
            AND COALESCE(fp.proveedor_id, ar.proveedor_id) = v_compra.proveedor_id
            AND fp.fecha_emision IS NOT NULL
            AND fp.fecha_emision >= (v_fecha_compra - 60)
            AND fp.fecha_emision <= (v_fecha_compra + 60)
            AND arl.producto_id IN (
              SELECT DISTINCT ci2.material_id
              FROM public.compra_items ci2
              WHERE ci2.compra_id = p_compra_id
            )
          )
        )
    ) dup;

    IF v_folios_dup IS NOT NULL THEN
      RAISE EXCEPTION 'factura_ya_recibida: Esta mercancía ya fue recibida por factura en almacén (%). Confirma que no es la misma mercancía',
        v_folios_dup;
    END IF;
  END IF;

  v_ref := 'Compra ' || COALESCE(NULLIF(TRIM(v_compra.folio), ''), v_compra.id::TEXT);

  FOR v_item IN
    SELECT id, material_id, cantidad
    FROM public.compra_items
    WHERE compra_id = p_compra_id
    ORDER BY id
  LOOP
    v_mov_res := public.mover_inventario(
      p_org,
      p_usuario,
      jsonb_build_array(
        jsonb_build_object(
          'producto_id', v_item.material_id,
          'almacen_id', v_almacen_id,
          'tipo', 'Entrada',
          'cantidad', v_item.cantidad,
          'referencia', v_ref
        )
      )
    );
    v_mov_id := (v_mov_res->'movimiento_ids'->>0)::UUID;

    v_movimientos := v_movimientos || jsonb_build_array(
      jsonb_build_object(
        'movimiento_id', v_mov_id,
        'producto_id', v_item.material_id,
        'cantidad', v_item.cantidad
      )
    );
  END LOOP;

  UPDATE public.compras_proveedor
  SET estado = 'Recibida'
  WHERE id = p_compra_id
    AND organizacion_id = p_org;

  RETURN jsonb_build_object(
    'ya_recibida', false,
    'compra_id', v_compra.id,
    'almacen_id', v_almacen_id,
    'folio', v_compra.folio,
    'partidas', v_count_items,
    'movimientos', v_movimientos
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recibir_compra_proveedor(UUID, UUID, UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recibir_compra_proveedor(UUID, UUID, UUID, BOOLEAN) TO service_role;

-- ============================================================================
-- 9. PASAR TRIGGER procesar_inventario_por_cotizacion POR mover_inventario
--    Nota B2: la salida por venta (Pagada) nunca bloquea un cobro; saca
--    LEAST(disponible_principal, cantidad) y anota el faltante en la referencia.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.procesar_inventario_por_cotizacion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  rec RECORD;
  v_principal_id UUID;
  v_disp NUMERIC(14,4);
  v_a_sacar NUMERIC(14,4);
  v_faltante NUMERIC(14,4);
  v_faltante_txt TEXT;
  v_ref TEXT;
  v_null_uuid CONSTANT UUID := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  IF NEW.estado = 'Aprobada' AND OLD.estado IS DISTINCT FROM 'Aprobada' THEN
    FOR rec IN
      SELECT i.organizacion_id, i.producto_id, i.cantidad
      FROM public.items_cotizacion i
      JOIN public.productos p ON i.producto_id = p.id
      WHERE i.cotizacion_id = NEW.id
        AND p.tipo = 'bien'
        AND COALESCE(i.cantidad, 0) > 0
    LOOP
      PERFORM public.mover_inventario(
        rec.organizacion_id,
        NULL,
        jsonb_build_array(
          jsonb_build_object(
            'producto_id', rec.producto_id,
            'tipo', 'Reserva',
            'cantidad', rec.cantidad,
            'referencia', 'Reserva por Cotización ' || COALESCE(NEW.folio, NEW.id::TEXT),
            'cotizacion_id', NEW.id
          )
        )
      );
    END LOOP;

  ELSIF NEW.estado = 'Pagada' AND OLD.estado IS DISTINCT FROM 'Pagada' THEN
    FOR rec IN
      SELECT i.organizacion_id, i.producto_id, i.cantidad
      FROM public.items_cotizacion i
      JOIN public.productos p ON i.producto_id = p.id
      WHERE i.cotizacion_id = NEW.id
        AND p.tipo = 'bien'
        AND COALESCE(i.cantidad, 0) > 0
    LOOP
      IF OLD.estado = 'Aprobada' THEN
        UPDATE public.productos
        SET stock_reservado = COALESCE(stock_reservado, 0) - rec.cantidad
        WHERE id = rec.producto_id
          AND organizacion_id = rec.organizacion_id;

        v_ref := 'Venta (Stock reservado liquidado) Cotización ' || COALESCE(NEW.folio, NEW.id::TEXT);
      ELSE
        v_ref := 'Venta Directa Cotización ' || COALESCE(NEW.folio, NEW.id::TEXT);
      END IF;

      SELECT id INTO v_principal_id
      FROM public.almacenes
      WHERE organizacion_id = rec.organizacion_id
        AND es_principal = true
        AND activo = true
      LIMIT 1;

      SELECT COALESCE(cantidad, 0) INTO v_disp
      FROM public.existencias
      WHERE organizacion_id = rec.organizacion_id
        AND almacen_id = v_principal_id
        AND producto_id = rec.producto_id
        AND COALESCE(orden_trabajo_id, v_null_uuid) = v_null_uuid;

      v_disp := COALESCE(v_disp, 0);
      v_a_sacar := LEAST(v_disp, rec.cantidad::NUMERIC(14,4));
      v_faltante := GREATEST(0, rec.cantidad::NUMERIC(14,4) - v_a_sacar);

      IF v_faltante > 0 THEN
        v_faltante_txt := TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM v_faltante::TEXT));
        v_ref := v_ref || ' — faltaron ' || v_faltante_txt || ' sin existencia en Principal';
      END IF;

      IF v_a_sacar > 0 AND v_principal_id IS NOT NULL THEN
        PERFORM public.mover_inventario(
          rec.organizacion_id,
          NULL,
          jsonb_build_array(
            jsonb_build_object(
              'producto_id', rec.producto_id,
              'almacen_id', v_principal_id,
              'tipo', 'Salida',
              'cantidad', v_a_sacar,
              'referencia', v_ref,
              'cotizacion_id', NEW.id
            )
          )
        );
      ELSE
        -- Sin existencia en Principal: registrar movimiento informativo con cantidad 0 sin bloquear el cobro
        INSERT INTO public.movimientos_inventario (
          organizacion_id,
          producto_id,
          almacen_id,
          tipo_movimiento,
          cantidad,
          referencia,
          cotizacion_id
        ) VALUES (
          rec.organizacion_id,
          rec.producto_id,
          v_principal_id,
          'Salida',
          0,
          v_ref,
          NEW.id
        );
      END IF;
    END LOOP;

  ELSIF NEW.estado IN ('Cancelada', 'Rechazada') AND OLD.estado = 'Aprobada' THEN
    FOR rec IN
      SELECT i.organizacion_id, i.producto_id, i.cantidad
      FROM public.items_cotizacion i
      JOIN public.productos p ON i.producto_id = p.id
      WHERE i.cotizacion_id = NEW.id
        AND p.tipo = 'bien'
        AND COALESCE(i.cantidad, 0) > 0
    LOOP
      PERFORM public.mover_inventario(
        rec.organizacion_id,
        NULL,
        jsonb_build_array(
          jsonb_build_object(
            'producto_id', rec.producto_id,
            'tipo', 'Liberacion',
            'cantidad', rec.cantidad,
            'referencia', 'Liberación por Cancelación ' || COALESCE(NEW.folio, NEW.id::TEXT),
            'cotizacion_id', NEW.id
          )
        )
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.procesar_inventario_por_cotizacion() FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 10. ARRANQUE IDEMPOTENTE (existencias iniciales en Principal + negativos a 0)
-- ============================================================================
DO $$
DECLARE
  v_prod RECORD;
  v_principal_id UUID;
  v_null_uuid CONSTANT UUID := '00000000-0000-0000-0000-000000000000'::uuid;
BEGIN
  PERFORM set_config('app.mover_inventario', '1', true);

  -- Productos con stock_actual > 0: crear existencia libre en Principal y movimiento Ajuste "Arranque K1"
  FOR v_prod IN
    SELECT p.id, p.organizacion_id, p.stock_actual
    FROM public.productos p
    WHERE COALESCE(p.stock_actual, 0) > 0
    ORDER BY p.organizacion_id, p.id
  LOOP
    SELECT a.id INTO v_principal_id
    FROM public.almacenes a
    WHERE a.organizacion_id = v_prod.organizacion_id
      AND a.es_principal = true
    LIMIT 1;

    IF v_principal_id IS NULL THEN
      CONTINUE;
    END IF;

    -- Idempotencia: si ya tiene existencia libre en Principal o movimiento "Arranque K1", no duplicar
    IF EXISTS (
      SELECT 1
      FROM public.movimientos_inventario m
      WHERE m.organizacion_id = v_prod.organizacion_id
        AND m.producto_id = v_prod.id
        AND m.referencia = 'Arranque K1'
    ) OR EXISTS (
      SELECT 1
      FROM public.existencias e
      WHERE e.almacen_id = v_principal_id
        AND e.producto_id = v_prod.id
        AND COALESCE(e.orden_trabajo_id, v_null_uuid) = v_null_uuid
    ) THEN
      CONTINUE;
    END IF;

    INSERT INTO public.existencias (
      organizacion_id, almacen_id, producto_id, orden_trabajo_id, cantidad
    ) VALUES (
      v_prod.organizacion_id, v_principal_id, v_prod.id, NULL, v_prod.stock_actual
    );

    INSERT INTO public.movimientos_inventario (
      organizacion_id, producto_id, almacen_id, tipo_movimiento, cantidad, referencia
    ) VALUES (
      v_prod.organizacion_id, v_prod.id, v_principal_id, 'Ajuste', v_prod.stock_actual, 'Arranque K1'
    );
  END LOOP;

  -- Productos con stock_actual < 0: existencia 0, stock_actual a 0 y movimiento Ajuste documentado
  FOR v_prod IN
    SELECT p.id, p.organizacion_id, p.stock_actual
    FROM public.productos p
    WHERE COALESCE(p.stock_actual, 0) < 0
    ORDER BY p.organizacion_id, p.id
  LOOP
    SELECT a.id INTO v_principal_id
    FROM public.almacenes a
    WHERE a.organizacion_id = v_prod.organizacion_id
      AND a.es_principal = true
    LIMIT 1;

    IF v_principal_id IS NULL THEN
      CONTINUE;
    END IF;

    INSERT INTO public.existencias (
      organizacion_id, almacen_id, producto_id, orden_trabajo_id, cantidad
    ) VALUES (
      v_prod.organizacion_id, v_principal_id, v_prod.id, NULL, 0
    )
    ON CONFLICT (almacen_id, producto_id, COALESCE(orden_trabajo_id, '00000000-0000-0000-0000-000000000000'::uuid))
    DO NOTHING;

    UPDATE public.productos
    SET stock_actual = 0
    WHERE id = v_prod.id
      AND organizacion_id = v_prod.organizacion_id;

    IF NOT EXISTS (
      SELECT 1
      FROM public.movimientos_inventario m
      WHERE m.organizacion_id = v_prod.organizacion_id
        AND m.producto_id = v_prod.id
        AND m.referencia LIKE 'Arranque K1: existencia negativa %'
    ) THEN
      INSERT INTO public.movimientos_inventario (
        organizacion_id, producto_id, almacen_id, tipo_movimiento, cantidad, referencia
      ) VALUES (
        v_prod.organizacion_id,
        v_prod.id,
        v_principal_id,
        'Ajuste',
        ABS(v_prod.stock_actual),
        'Arranque K1: existencia negativa ' || v_prod.stock_actual::TEXT || ' llevada a 0'
      );
    END IF;
  END LOOP;

  PERFORM set_config('app.mover_inventario', '0', true);
END $$;

COMMIT;

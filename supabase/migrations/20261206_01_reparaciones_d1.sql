-- Bloque D1: Reparaciones de equipos de clientes (órdenes y cotización por reparación)
-- Migración aditiva e idempotente. Módulo independiente: no modifica cotizaciones, pagos,
-- cobros, vistas de cartera E2 ni tablas de precios/costos.

BEGIN;

-- 1. Catálogo de unidades de clientes (equipos propios del cliente que entran a reparación)
CREATE TABLE IF NOT EXISTS equipos_cliente (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  tipo TEXT NOT NULL,
  placas TEXT NULL,
  niv TEXT NULL,
  marca TEXT NULL,
  modelo TEXT NULL,
  color TEXT NULL,
  notas TEXT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'equipos_cliente_tipo_not_empty') THEN
    ALTER TABLE equipos_cliente
      ADD CONSTRAINT equipos_cliente_tipo_not_empty CHECK (TRIM(tipo) <> '');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_equipos_cliente_org_cliente
  ON equipos_cliente (organizacion_id, cliente_id, activo);

CREATE INDEX IF NOT EXISTS idx_equipos_cliente_org_placas
  ON equipos_cliente (organizacion_id, UPPER(TRIM(placas)))
  WHERE placas IS NOT NULL AND TRIM(placas) <> '';

-- NIV único por organización solo cuando no está vacío ni es "S/N"
CREATE UNIQUE INDEX IF NOT EXISTS uq_equipos_cliente_org_niv
  ON equipos_cliente (organizacion_id, UPPER(TRIM(niv)))
  WHERE niv IS NOT NULL AND TRIM(niv) <> '' AND UPPER(TRIM(niv)) <> 'S/N';

CREATE OR REPLACE FUNCTION trg_validar_equipo_cliente_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cli_org UUID;
BEGIN
  SELECT organizacion_id INTO v_cli_org FROM clientes WHERE id = NEW.cliente_id;
  IF v_cli_org IS NULL OR v_cli_org <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'cliente_no_encontrado: El cliente no existe o pertenece a otra organización';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_equipo_cliente ON equipos_cliente;
CREATE TRIGGER trg_validar_equipo_cliente
  BEFORE INSERT OR UPDATE ON equipos_cliente
  FOR EACH ROW EXECUTE FUNCTION trg_validar_equipo_cliente_fn();

-- 2. Catálogo de tipos de trabajo de reparación
CREATE TABLE IF NOT EXISTS reparacion_tipos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  descripcion TEXT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  orden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_tipos_nombre_not_empty') THEN
    ALTER TABLE reparacion_tipos
      ADD CONSTRAINT reparacion_tipos_nombre_not_empty CHECK (TRIM(nombre) <> '');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reparacion_tipos_org_nombre
  ON reparacion_tipos (organizacion_id, LOWER(TRIM(nombre)));

CREATE INDEX IF NOT EXISTS idx_reparacion_tipos_org_orden
  ON reparacion_tipos (organizacion_id, activo, orden, nombre);

-- Semilla idempotente de los 7 tipos base de trabajo
CREATE OR REPLACE FUNCTION sembrar_reparacion_tipos(p_org_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO reparacion_tipos (organizacion_id, nombre, descripcion, activo, orden)
  SELECT p_org_id, v.nombre, v.descripcion, true, v.orden
  FROM (VALUES
    ('Alineación', 'Alineación de ejes y suspensión', 10),
    ('Resoldar piernas', 'Refuerzo o resoldado de patines / piernas', 20),
    ('Cambiar portaloderas', 'Sustitución o reparación de portaloderas', 30),
    ('Adaptar 3er eje', 'Instalación y adaptación de tercer eje', 40),
    ('Sistema retráctil', 'Reparación o ajuste de sistema retráctil', 50),
    ('Reforzar canastilla', 'Refuerzo estructural de canastilla', 60),
    ('Pintura general', 'Preparación y pintura general de la unidad', 70)
  ) AS v(nombre, descripcion, orden)
  WHERE NOT EXISTS (
    SELECT 1 FROM reparacion_tipos rt
    WHERE rt.organizacion_id = p_org_id
      AND LOWER(TRIM(rt.nombre)) = LOWER(TRIM(v.nombre))
  );
END;
$$;

REVOKE ALL ON FUNCTION sembrar_reparacion_tipos(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sembrar_reparacion_tipos(UUID) TO service_role;

DO $$
DECLARE
  v_org RECORD;
BEGIN
  FOR v_org IN SELECT id FROM organizaciones LOOP
    PERFORM sembrar_reparacion_tipos(v_org.id);
  END LOOP;
END $$;

-- 3. Órdenes de reparación
CREATE TABLE IF NOT EXISTS reparaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  folio TEXT NOT NULL,
  cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
  fecha_entrada DATE NOT NULL,
  fecha_salida DATE NULL,
  estatus TEXT NOT NULL DEFAULT 'recibida',
  es_garantia BOOLEAN NOT NULL DEFAULT false,
  sin_cobro BOOLEAN NOT NULL DEFAULT false,
  motivo_sin_cobro TEXT NULL,
  reparacion_origen_id UUID NULL REFERENCES reparaciones(id) ON DELETE SET NULL,
  observacion TEXT NULL,
  contacto TEXT NULL,
  telefono TEXT NULL,
  creado_por UUID NULL,
  cancelada_at TIMESTAMPTZ NULL,
  motivo_cancelacion TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparaciones_estatus_check') THEN
    ALTER TABLE reparaciones
      ADD CONSTRAINT reparaciones_estatus_check
      CHECK (estatus IN ('recibida', 'en_revision', 'cotizada', 'aprobada', 'en_proceso', 'terminada', 'entregada', 'cancelada'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparaciones_fechas_check') THEN
    ALTER TABLE reparaciones
      ADD CONSTRAINT reparaciones_fechas_check
      CHECK (fecha_salida IS NULL OR fecha_salida >= fecha_entrada);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparaciones_sin_cobro_motivo_check') THEN
    ALTER TABLE reparaciones
      ADD CONSTRAINT reparaciones_sin_cobro_motivo_check
      CHECK (NOT sin_cobro OR TRIM(COALESCE(motivo_sin_cobro, '')) <> '');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparaciones_cancelada_motivo_check') THEN
    ALTER TABLE reparaciones
      ADD CONSTRAINT reparaciones_cancelada_motivo_check
      CHECK (estatus <> 'cancelada' OR TRIM(COALESCE(motivo_cancelacion, '')) <> '');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reparaciones_org_folio
  ON reparaciones (organizacion_id, folio);

CREATE INDEX IF NOT EXISTS idx_reparaciones_org_estatus_fecha
  ON reparaciones (organizacion_id, estatus, fecha_entrada DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_reparaciones_org_cliente
  ON reparaciones (organizacion_id, cliente_id, fecha_entrada DESC, id DESC);

CREATE OR REPLACE FUNCTION trg_validar_reparacion_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cli_org UUID;
  v_orig RECORD;
BEGIN
  SELECT organizacion_id INTO v_cli_org FROM clientes WHERE id = NEW.cliente_id;
  IF v_cli_org IS NULL OR v_cli_org <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'cliente_no_encontrado: El cliente no existe o pertenece a otra organización';
  END IF;

  IF NEW.fecha_salida IS NOT NULL AND NEW.fecha_salida < NEW.fecha_entrada THEN
    RAISE EXCEPTION 'fecha_salida_anterior: La fecha de salida no puede ser anterior a la fecha de entrada';
  END IF;

  IF NEW.sin_cobro AND TRIM(COALESCE(NEW.motivo_sin_cobro, '')) = '' THEN
    RAISE EXCEPTION 'motivo_sin_cobro_requerido: Debes indicar el motivo cuando la reparación no se cobra';
  END IF;

  IF NEW.reparacion_origen_id IS NOT NULL THEN
    IF NEW.reparacion_origen_id = NEW.id THEN
      RAISE EXCEPTION 'reparacion_origen_invalida: Una reparación no puede ser garantía de sí misma';
    END IF;
    SELECT id, organizacion_id, cliente_id INTO v_orig
    FROM reparaciones
    WHERE id = NEW.reparacion_origen_id;

    IF NOT FOUND OR v_orig.organizacion_id <> NEW.organizacion_id OR v_orig.cliente_id <> NEW.cliente_id THEN
      RAISE EXCEPTION 'reparacion_origen_otro_cliente: La reparación original debe existir y pertenecer al mismo cliente';
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_reparacion ON reparaciones;
CREATE TRIGGER trg_validar_reparacion
  BEFORE INSERT OR UPDATE ON reparaciones
  FOR EACH ROW EXECUTE FUNCTION trg_validar_reparacion_fn();

-- 4. Equipos y trabajos de cada reparación (una fila por trabajo)
CREATE TABLE IF NOT EXISTS reparacion_equipos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  reparacion_id UUID NOT NULL REFERENCES reparaciones(id) ON DELETE CASCADE,
  equipo_cliente_id UUID NOT NULL REFERENCES equipos_cliente(id) ON DELETE RESTRICT,
  tipo_id UUID NULL REFERENCES reparacion_tipos(id) ON DELETE SET NULL,
  trabajo TEXT NOT NULL,
  estatus TEXT NOT NULL DEFAULT 'pendiente',
  orden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_equipos_trabajo_not_empty') THEN
    ALTER TABLE reparacion_equipos
      ADD CONSTRAINT reparacion_equipos_trabajo_not_empty CHECK (TRIM(trabajo) <> '');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_equipos_estatus_check') THEN
    ALTER TABLE reparacion_equipos
      ADD CONSTRAINT reparacion_equipos_estatus_check
      CHECK (estatus IN ('pendiente', 'en_proceso', 'terminado', 'cancelado'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_reparacion_equipos_org_rep
  ON reparacion_equipos (organizacion_id, reparacion_id, orden, id);

CREATE INDEX IF NOT EXISTS idx_reparacion_equipos_org_equipo
  ON reparacion_equipos (organizacion_id, equipo_cliente_id);

CREATE OR REPLACE FUNCTION trg_validar_reparacion_equipo_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_rep RECORD;
  v_eq RECORD;
BEGIN
  SELECT id, organizacion_id, cliente_id INTO v_rep
  FROM reparaciones
  WHERE id = NEW.reparacion_id;

  IF NOT FOUND OR v_rep.organizacion_id <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'reparacion_no_encontrada: La reparación no existe o pertenece a otra organización';
  END IF;

  SELECT id, organizacion_id, cliente_id INTO v_eq
  FROM equipos_cliente
  WHERE id = NEW.equipo_cliente_id;

  IF NOT FOUND OR v_eq.organizacion_id <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'equipo_no_encontrado: El equipo del cliente no existe o pertenece a otra organización';
  END IF;

  IF v_eq.cliente_id <> v_rep.cliente_id THEN
    RAISE EXCEPTION 'equipo_otro_cliente: El equipo seleccionado pertenece a otro cliente';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_reparacion_equipo ON reparacion_equipos;
CREATE TRIGGER trg_validar_reparacion_equipo
  BEFORE INSERT OR UPDATE ON reparacion_equipos
  FOR EACH ROW EXECUTE FUNCTION trg_validar_reparacion_equipo_fn();

-- 5. Cotizaciones por reparación (versionadas; aprobada es inmutable en BD)
CREATE TABLE IF NOT EXISTS reparacion_cotizaciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  reparacion_id UUID NOT NULL REFERENCES reparaciones(id) ON DELETE CASCADE,
  numero INTEGER NOT NULL,
  estado TEXT NOT NULL DEFAULT 'borrador',
  utilidad_pct NUMERIC(5, 2) NOT NULL DEFAULT 30.00,
  iva_pct NUMERIC(5, 2) NOT NULL DEFAULT 16.00,
  subtotal_mano_obra NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  subtotal_materiales NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  subtotal_servicios NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  utilidad NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  iva NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  total NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  notas TEXT NULL,
  valida_hasta DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_cotizaciones_numero_check') THEN
    ALTER TABLE reparacion_cotizaciones
      ADD CONSTRAINT reparacion_cotizaciones_numero_check CHECK (numero > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_cotizaciones_estado_check') THEN
    ALTER TABLE reparacion_cotizaciones
      ADD CONSTRAINT reparacion_cotizaciones_estado_check
      CHECK (estado IN ('borrador', 'enviada', 'aprobada', 'rechazada', 'cancelada'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_cotizaciones_utilidad_pct_check') THEN
    ALTER TABLE reparacion_cotizaciones
      ADD CONSTRAINT reparacion_cotizaciones_utilidad_pct_check CHECK (utilidad_pct >= 0 AND utilidad_pct <= 100);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reparacion_cotizaciones_iva_pct_check') THEN
    ALTER TABLE reparacion_cotizaciones
      ADD CONSTRAINT reparacion_cotizaciones_iva_pct_check CHECK (iva_pct >= 0 AND iva_pct <= 100);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reparacion_cotizaciones_rep_num
  ON reparacion_cotizaciones (reparacion_id, numero);

CREATE INDEX IF NOT EXISTS idx_reparacion_cotizaciones_org_rep
  ON reparacion_cotizaciones (organizacion_id, reparacion_id, numero DESC);

CREATE OR REPLACE FUNCTION trg_validar_reparacion_cotizacion_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_rep_org UUID;
BEGIN
  SELECT organizacion_id INTO v_rep_org FROM reparaciones WHERE id = NEW.reparacion_id;
  IF v_rep_org IS NULL OR v_rep_org <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'reparacion_no_encontrada: La reparación no existe o pertenece a otra organización';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.estado = 'aprobada' THEN
    -- Una cotización aprobada no se puede editar; solo se permite cambiar a cancelada sin tocar montos/notas
    IF NEW.estado <> 'cancelada'
       OR NEW.utilidad_pct IS DISTINCT FROM OLD.utilidad_pct
       OR NEW.iva_pct IS DISTINCT FROM OLD.iva_pct
       OR NEW.subtotal_mano_obra IS DISTINCT FROM OLD.subtotal_mano_obra
       OR NEW.subtotal_materiales IS DISTINCT FROM OLD.subtotal_materiales
       OR NEW.subtotal_servicios IS DISTINCT FROM OLD.subtotal_servicios
       OR NEW.utilidad IS DISTINCT FROM OLD.utilidad
       OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
       OR NEW.iva IS DISTINCT FROM OLD.iva
       OR NEW.total IS DISTINCT FROM OLD.total
       OR NEW.notas IS DISTINCT FROM OLD.notas
       OR NEW.valida_hasta IS DISTINCT FROM OLD.valida_hasta
    THEN
      RAISE EXCEPTION 'cotizacion_aprobada_inmutable: Una cotización aprobada no se puede editar; crea una nueva versión';
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_reparacion_cotizacion ON reparacion_cotizaciones;
CREATE TRIGGER trg_validar_reparacion_cotizacion
  BEFORE INSERT OR UPDATE ON reparacion_cotizaciones
  FOR EACH ROW EXECUTE FUNCTION trg_validar_reparacion_cotizacion_fn();

-- 6. Mano de obra por trabajador
CREATE TABLE IF NOT EXISTS reparacion_cotizacion_mano_obra (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  cotizacion_id UUID NOT NULL REFERENCES reparacion_cotizaciones(id) ON DELETE CASCADE,
  trabajador TEXT NOT NULL,
  operario_id UUID NULL REFERENCES operarios(id) ON DELETE SET NULL,
  descripcion TEXT NULL,
  horas NUMERIC(10, 2) NOT NULL,
  tarifa_hora NUMERIC(12, 2) NOT NULL,
  importe NUMERIC(12, 2) NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_mo_trabajador_check') THEN
    ALTER TABLE reparacion_cotizacion_mano_obra
      ADD CONSTRAINT rep_cot_mo_trabajador_check CHECK (TRIM(trabajador) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_mo_horas_check') THEN
    ALTER TABLE reparacion_cotizacion_mano_obra
      ADD CONSTRAINT rep_cot_mo_horas_check CHECK (horas > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_mo_tarifa_check') THEN
    ALTER TABLE reparacion_cotizacion_mano_obra
      ADD CONSTRAINT rep_cot_mo_tarifa_check CHECK (tarifa_hora >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_mo_importe_check') THEN
    ALTER TABLE reparacion_cotizacion_mano_obra
      ADD CONSTRAINT rep_cot_mo_importe_check CHECK (importe >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rep_cot_mo_org_cot
  ON reparacion_cotizacion_mano_obra (organizacion_id, cotizacion_id, orden, id);

-- 7. Conceptos (materiales y servicios)
CREATE TABLE IF NOT EXISTS reparacion_cotizacion_conceptos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  cotizacion_id UUID NOT NULL REFERENCES reparacion_cotizaciones(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'pza',
  descripcion TEXT NOT NULL,
  cantidad NUMERIC(12, 4) NOT NULL,
  unidad TEXT NULL,
  precio_unitario NUMERIC(12, 2) NOT NULL,
  importe NUMERIC(12, 2) NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_conc_tipo_check') THEN
    ALTER TABLE reparacion_cotizacion_conceptos
      ADD CONSTRAINT rep_cot_conc_tipo_check CHECK (tipo IN ('pza', 'serv', 'litro', 'metro', 'otro'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_conc_desc_check') THEN
    ALTER TABLE reparacion_cotizacion_conceptos
      ADD CONSTRAINT rep_cot_conc_desc_check CHECK (TRIM(descripcion) <> '');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_conc_cant_check') THEN
    ALTER TABLE reparacion_cotizacion_conceptos
      ADD CONSTRAINT rep_cot_conc_cant_check CHECK (cantidad > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_conc_pu_check') THEN
    ALTER TABLE reparacion_cotizacion_conceptos
      ADD CONSTRAINT rep_cot_conc_pu_check CHECK (precio_unitario >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rep_cot_conc_imp_check') THEN
    ALTER TABLE reparacion_cotizacion_conceptos
      ADD CONSTRAINT rep_cot_conc_imp_check CHECK (importe >= 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_rep_cot_conc_org_cot
  ON reparacion_cotizacion_conceptos (organizacion_id, cotizacion_id, orden, id);

-- Trigger compartido: impide modificar renglones de una cotización aprobada o de otra org
CREATE OR REPLACE FUNCTION trg_validar_renglon_cotizacion_rep_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_cot_id UUID;
  v_org_id UUID;
  v_cot RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_cot_id := OLD.cotizacion_id;
    v_org_id := OLD.organizacion_id;
  ELSE
    v_cot_id := NEW.cotizacion_id;
    v_org_id := NEW.organizacion_id;
  END IF;

  SELECT id, organizacion_id, estado INTO v_cot
  FROM reparacion_cotizaciones
  WHERE id = v_cot_id;

  IF NOT FOUND OR v_cot.organizacion_id <> v_org_id THEN
    RAISE EXCEPTION 'cotizacion_no_encontrada: La cotización de reparación no existe o pertenece a otra organización';
  END IF;

  IF v_cot.estado = 'aprobada' THEN
    RAISE EXCEPTION 'cotizacion_aprobada_inmutable: No se pueden modificar renglones de una cotización aprobada; crea una nueva versión';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_mo_cotizacion_rep ON reparacion_cotizacion_mano_obra;
CREATE TRIGGER trg_validar_mo_cotizacion_rep
  BEFORE INSERT OR UPDATE OR DELETE ON reparacion_cotizacion_mano_obra
  FOR EACH ROW EXECUTE FUNCTION trg_validar_renglon_cotizacion_rep_fn();

DROP TRIGGER IF EXISTS trg_validar_conc_cotizacion_rep ON reparacion_cotizacion_conceptos;
CREATE TRIGGER trg_validar_conc_cotizacion_rep
  BEFORE INSERT OR UPDATE OR DELETE ON reparacion_cotizacion_conceptos
  FOR EACH ROW EXECUTE FUNCTION trg_validar_renglon_cotizacion_rep_fn();

-- 8. Secuencia atómica de folios por organización (modelo calidad_folios)
CREATE TABLE IF NOT EXISTS reparacion_folios (
  organizacion_id UUID PRIMARY KEY REFERENCES organizaciones(id) ON DELETE CASCADE,
  ultimo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. RLS por organización (solo lectura para authenticated; escritura vía servidor/RPC)
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOR v_tbl IN SELECT unnest(ARRAY[
    'equipos_cliente',
    'reparacion_tipos',
    'reparaciones',
    'reparacion_equipos',
    'reparacion_cotizaciones',
    'reparacion_cotizacion_mano_obra',
    'reparacion_cotizacion_conceptos',
    'reparacion_folios'
  ]) LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', 'rls_' || v_tbl || '_select', v_tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT TO authenticated USING (organizacion_id = get_current_org_id())',
      'rls_' || v_tbl || '_select',
      v_tbl
    );
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON %I FROM authenticated', v_tbl);
    EXECUTE format('GRANT SELECT ON %I TO authenticated', v_tbl);
    EXECUTE format('GRANT ALL ON %I TO service_role', v_tbl);
  END LOOP;
END $$;

-- 10. RPC atómica crear_reparacion: asigna folio REP-0001 y crea reparación + equipos + trabajos
CREATE OR REPLACE FUNCTION crear_reparacion(
  p_org_id UUID,
  p_cliente_id TEXT,
  p_fecha_entrada DATE,
  p_fecha_salida DATE DEFAULT NULL,
  p_es_garantia BOOLEAN DEFAULT false,
  p_sin_cobro BOOLEAN DEFAULT false,
  p_motivo_sin_cobro TEXT DEFAULT NULL,
  p_reparacion_origen_id UUID DEFAULT NULL,
  p_observacion TEXT DEFAULT NULL,
  p_contacto TEXT DEFAULT NULL,
  p_telefono TEXT DEFAULT NULL,
  p_creado_por UUID DEFAULT NULL,
  p_equipos JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_seq INTEGER;
  v_folio TEXT;
  v_rep reparaciones%ROWTYPE;
  v_item JSONB;
  v_eq_id UUID;
  v_trab JSONB;
  v_orden INTEGER := 0;
  v_trabajos_creados INTEGER := 0;
  v_niv TEXT;
  v_placas TEXT;
  v_tipo_eq TEXT;
  v_tipo_id UUID;
  v_trabajo_txt TEXT;
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF TRIM(COALESCE(p_cliente_id, '')) = '' THEN
    RAISE EXCEPTION 'cliente_requerido: Debes seleccionar un cliente';
  END IF;

  IF p_fecha_entrada IS NULL THEN
    RAISE EXCEPTION 'fecha_entrada_requerida: La fecha de entrada es obligatoria';
  END IF;

  IF p_equipos IS NULL OR jsonb_typeof(p_equipos) <> 'array' OR jsonb_array_length(p_equipos) = 0 THEN
    RAISE EXCEPTION 'equipos_requeridos: Debes agregar al menos un equipo y trabajo a la reparación';
  END IF;

  -- Folio atómico con bloqueo por fila en reparacion_folios
  INSERT INTO reparacion_folios (organizacion_id, ultimo, created_at, updated_at)
  VALUES (p_org_id, 1, NOW(), NOW())
  ON CONFLICT (organizacion_id)
  DO UPDATE SET ultimo = reparacion_folios.ultimo + 1, updated_at = NOW()
  RETURNING ultimo INTO v_seq;

  v_folio := 'REP-' || LPAD(v_seq::TEXT, 4, '0');

  INSERT INTO reparaciones (
    organizacion_id,
    folio,
    cliente_id,
    fecha_entrada,
    fecha_salida,
    estatus,
    es_garantia,
    sin_cobro,
    motivo_sin_cobro,
    reparacion_origen_id,
    observacion,
    contacto,
    telefono,
    creado_por
  ) VALUES (
    p_org_id,
    v_folio,
    p_cliente_id,
    p_fecha_entrada,
    p_fecha_salida,
    'recibida',
    COALESCE(p_es_garantia, false),
    COALESCE(p_sin_cobro, false),
    NULLIF(TRIM(COALESCE(p_motivo_sin_cobro, '')), ''),
    p_reparacion_origen_id,
    NULLIF(TRIM(COALESCE(p_observacion, '')), ''),
    NULLIF(TRIM(COALESCE(p_contacto, '')), ''),
    NULLIF(TRIM(COALESCE(p_telefono, '')), ''),
    p_creado_por
  )
  RETURNING * INTO v_rep;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_equipos) LOOP
    IF NULLIF(TRIM(COALESCE(v_item->>'equipo_cliente_id', '')), '') IS NOT NULL THEN
      v_eq_id := (v_item->>'equipo_cliente_id')::UUID;
    ELSE
      v_tipo_eq := TRIM(COALESCE(v_item->'nuevo_equipo'->>'tipo', ''));
      IF v_tipo_eq = '' THEN
        RAISE EXCEPTION 'tipo_equipo_requerido: Debes indicar el tipo de unidad al crear un equipo nuevo';
      END IF;
      v_placas := NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'placas', '')), '');
      v_niv := NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'niv', '')), '');

      INSERT INTO equipos_cliente (
        organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo
      ) VALUES (
        p_org_id,
        p_cliente_id,
        v_tipo_eq,
        v_placas,
        v_niv,
        NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'marca', '')), ''),
        NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'modelo', '')), ''),
        NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'color', '')), ''),
        NULLIF(TRIM(COALESCE(v_item->'nuevo_equipo'->>'notas', '')), ''),
        true
      )
      RETURNING id INTO v_eq_id;
    END IF;

    IF v_item->'trabajos' IS NULL OR jsonb_typeof(v_item->'trabajos') <> 'array' OR jsonb_array_length(v_item->'trabajos') = 0 THEN
      RAISE EXCEPTION 'trabajos_requeridos: Cada equipo debe tener al menos un trabajo a realizar';
    END IF;

    FOR v_trab IN SELECT * FROM jsonb_array_elements(v_item->'trabajos') LOOP
      v_trabajo_txt := TRIM(COALESCE(v_trab->>'trabajo', ''));
      IF v_trabajo_txt = '' THEN
        RAISE EXCEPTION 'trabajo_vacio: La descripción del trabajo es obligatoria';
      END IF;
      v_tipo_id := CASE
        WHEN NULLIF(TRIM(COALESCE(v_trab->>'tipo_id', '')), '') IS NOT NULL
        THEN (v_trab->>'tipo_id')::UUID
        ELSE NULL
      END;
      v_orden := v_orden + 1;

      INSERT INTO reparacion_equipos (
        organizacion_id, reparacion_id, equipo_cliente_id, tipo_id, trabajo, estatus, orden
      ) VALUES (
        p_org_id, v_rep.id, v_eq_id, v_tipo_id, v_trabajo_txt, 'pendiente', v_orden
      );
      v_trabajos_creados := v_trabajos_creados + 1;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'reparacion', to_jsonb(v_rep),
    'trabajos_creados', v_trabajos_creados
  );
END;
$$;

REVOKE ALL ON FUNCTION crear_reparacion(UUID, TEXT, DATE, DATE, BOOLEAN, BOOLEAN, TEXT, UUID, TEXT, TEXT, TEXT, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crear_reparacion(UUID, TEXT, DATE, DATE, BOOLEAN, BOOLEAN, TEXT, UUID, TEXT, TEXT, TEXT, UUID, JSONB) TO service_role;

-- 11. RPC atómica cancelar_reparacion (idempotente con FOR UPDATE y motivo obligatorio)
CREATE OR REPLACE FUNCTION cancelar_reparacion(
  p_org_id UUID,
  p_reparacion_id UUID,
  p_motivo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rep reparaciones%ROWTYPE;
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;
  IF TRIM(COALESCE(p_motivo, '')) = '' THEN
    RAISE EXCEPTION 'motivo_requerido: El motivo de cancelación es obligatorio';
  END IF;

  SELECT * INTO v_rep
  FROM reparaciones
  WHERE id = p_reparacion_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'reparacion_no_encontrada: La reparación no existe o pertenece a otra organización';
  END IF;

  IF v_rep.estatus = 'cancelada' THEN
    RETURN jsonb_build_object('ya_cancelada', true, 'reparacion', to_jsonb(v_rep));
  END IF;

  UPDATE reparaciones
  SET estatus = 'cancelada',
      cancelada_at = NOW(),
      motivo_cancelacion = TRIM(p_motivo),
      updated_at = NOW()
  WHERE id = p_reparacion_id AND organizacion_id = p_org_id
  RETURNING * INTO v_rep;

  RETURN jsonb_build_object('ya_cancelada', false, 'reparacion', to_jsonb(v_rep));
END;
$$;

REVOKE ALL ON FUNCTION cancelar_reparacion(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancelar_reparacion(UUID, UUID, TEXT) TO service_role;

-- 12. RPC atómica guardar_cotizacion_reparacion (crea o edita cabecera + mano de obra + conceptos en 1 transacción)
CREATE OR REPLACE FUNCTION guardar_cotizacion_reparacion(
  p_org_id UUID,
  p_reparacion_id UUID,
  p_cotizacion_id UUID DEFAULT NULL,
  p_utilidad_pct NUMERIC DEFAULT 30,
  p_iva_pct NUMERIC DEFAULT 16,
  p_subtotal_mano_obra NUMERIC DEFAULT 0,
  p_subtotal_materiales NUMERIC DEFAULT 0,
  p_subtotal_servicios NUMERIC DEFAULT 0,
  p_utilidad NUMERIC DEFAULT 0,
  p_subtotal NUMERIC DEFAULT 0,
  p_iva NUMERIC DEFAULT 0,
  p_total NUMERIC DEFAULT 0,
  p_notas TEXT DEFAULT NULL,
  p_valida_hasta DATE DEFAULT NULL,
  p_mano_obra JSONB DEFAULT '[]'::jsonb,
  p_conceptos JSONB DEFAULT '[]'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rep reparaciones%ROWTYPE;
  v_cot reparacion_cotizaciones%ROWTYPE;
  v_numero INTEGER;
  v_item JSONB;
  v_orden INTEGER := 0;
  v_op_id UUID;
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF p_reparacion_id IS NULL THEN
    RAISE EXCEPTION 'reparacion_no_encontrada: Reparación requerida';
  END IF;

  -- Bloqueo de fila sobre la reparación para serializar versiones y validar estatus
  SELECT * INTO v_rep
  FROM reparaciones
  WHERE id = p_reparacion_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'reparacion_no_encontrada: La reparación no existe o pertenece a otra organización';
  END IF;

  IF v_rep.estatus IN ('cancelada', 'entregada') THEN
    RAISE EXCEPTION 'reparacion_cerrada: No se puede cotizar una reparación en estatus %', v_rep.estatus;
  END IF;

  IF p_cotizacion_id IS NULL THEN
    SELECT COALESCE(MAX(numero), 0) + 1 INTO v_numero
    FROM reparacion_cotizaciones
    WHERE reparacion_id = p_reparacion_id AND organizacion_id = p_org_id;

    INSERT INTO reparacion_cotizaciones (
      organizacion_id, reparacion_id, numero, estado,
      utilidad_pct, iva_pct,
      subtotal_mano_obra, subtotal_materiales, subtotal_servicios,
      utilidad, subtotal, iva, total,
      notas, valida_hasta
    ) VALUES (
      p_org_id, p_reparacion_id, v_numero, 'borrador',
      p_utilidad_pct, p_iva_pct,
      p_subtotal_mano_obra, p_subtotal_materiales, p_subtotal_servicios,
      p_utilidad, p_subtotal, p_iva, p_total,
      NULLIF(TRIM(COALESCE(p_notas, '')), ''),
      p_valida_hasta
    )
    RETURNING * INTO v_cot;
  ELSE
    SELECT * INTO v_cot
    FROM reparacion_cotizaciones
    WHERE id = p_cotizacion_id
      AND reparacion_id = p_reparacion_id
      AND organizacion_id = p_org_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'cotizacion_no_encontrada: La cotización de reparación no existe o pertenece a otra organización';
    END IF;

    IF v_cot.estado = 'aprobada' THEN
      RAISE EXCEPTION 'cotizacion_aprobada_inmutable: Una cotización aprobada no se puede editar; crea una nueva versión';
    END IF;

    IF v_cot.estado = 'cancelada' THEN
      RAISE EXCEPTION 'transicion_invalida: No se puede editar una cotización cancelada';
    END IF;

    UPDATE reparacion_cotizaciones
    SET utilidad_pct = p_utilidad_pct,
        iva_pct = p_iva_pct,
        subtotal_mano_obra = p_subtotal_mano_obra,
        subtotal_materiales = p_subtotal_materiales,
        subtotal_servicios = p_subtotal_servicios,
        utilidad = p_utilidad,
        subtotal = p_subtotal,
        iva = p_iva,
        total = p_total,
        notas = NULLIF(TRIM(COALESCE(p_notas, '')), ''),
        valida_hasta = p_valida_hasta,
        updated_at = NOW()
    WHERE id = p_cotizacion_id AND organizacion_id = p_org_id
    RETURNING * INTO v_cot;

    DELETE FROM reparacion_cotizacion_mano_obra
    WHERE cotizacion_id = v_cot.id AND organizacion_id = p_org_id;

    DELETE FROM reparacion_cotizacion_conceptos
    WHERE cotizacion_id = v_cot.id AND organizacion_id = p_org_id;
  END IF;

  IF p_mano_obra IS NOT NULL AND jsonb_typeof(p_mano_obra) = 'array' THEN
    v_orden := 0;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_mano_obra) LOOP
      v_orden := v_orden + 1;
      v_op_id := CASE
        WHEN NULLIF(TRIM(COALESCE(v_item->>'operario_id', '')), '') IS NOT NULL
        THEN (v_item->>'operario_id')::UUID
        ELSE NULL
      END;
      INSERT INTO reparacion_cotizacion_mano_obra (
        organizacion_id, cotizacion_id, trabajador, operario_id, descripcion, horas, tarifa_hora, importe, orden
      ) VALUES (
        p_org_id,
        v_cot.id,
        TRIM(COALESCE(v_item->>'trabajador', '')),
        v_op_id,
        NULLIF(TRIM(COALESCE(v_item->>'descripcion', '')), ''),
        (v_item->>'horas')::NUMERIC(10, 2),
        (v_item->>'tarifa_hora')::NUMERIC(12, 2),
        (v_item->>'importe')::NUMERIC(12, 2),
        v_orden
      );
    END LOOP;
  END IF;

  IF p_conceptos IS NOT NULL AND jsonb_typeof(p_conceptos) = 'array' THEN
    v_orden := 0;
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_conceptos) LOOP
      v_orden := v_orden + 1;
      INSERT INTO reparacion_cotizacion_conceptos (
        organizacion_id, cotizacion_id, tipo, descripcion, cantidad, unidad, precio_unitario, importe, orden
      ) VALUES (
        p_org_id,
        v_cot.id,
        LOWER(TRIM(COALESCE(v_item->>'tipo', 'pza'))),
        TRIM(COALESCE(v_item->>'descripcion', '')),
        (v_item->>'cantidad')::NUMERIC(12, 4),
        NULLIF(TRIM(COALESCE(v_item->>'unidad', '')), ''),
        (v_item->>'precio_unitario')::NUMERIC(12, 2),
        (v_item->>'importe')::NUMERIC(12, 2),
        v_orden
      );
    END LOOP;
  END IF;

  IF p_cotizacion_id IS NULL AND v_rep.estatus IN ('recibida', 'en_revision') THEN
    UPDATE reparaciones
    SET estatus = 'cotizada', updated_at = NOW()
    WHERE id = p_reparacion_id AND organizacion_id = p_org_id;
  END IF;

  RETURN to_jsonb(v_cot);
END;
$$;

REVOKE ALL ON FUNCTION guardar_cotizacion_reparacion(UUID, UUID, UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, DATE, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION guardar_cotizacion_reparacion(UUID, UUID, UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, DATE, JSONB, JSONB) TO service_role;

COMMIT;

-- Bloque E2: Seguimiento de cobranza y cartera vencida
-- Migración aditiva e idempotente. No modifica precios, totales, ni lógica de dinero de E1.

BEGIN;

-- 1. Tabla bitácora de seguimientos de cobranza (solo inserción + anulación vía RPC)
CREATE TABLE IF NOT EXISTS cobranza_seguimientos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
  cliente_id TEXT NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  cotizacion_id TEXT NULL REFERENCES cotizaciones(id) ON DELETE SET NULL,
  orden_trabajo_id UUID NULL REFERENCES ordenes_trabajo(id) ON DELETE SET NULL,
  fecha_contacto TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  medio TEXT NOT NULL,
  contacto TEXT NULL,
  resultado TEXT NOT NULL,
  nota TEXT NULL,
  promesa_fecha DATE NULL,
  promesa_monto NUMERIC(12, 2) NULL,
  proxima_accion TEXT NULL,
  proxima_accion_fecha DATE NULL,
  creado_por UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  estado TEXT NOT NULL DEFAULT 'vigente',
  anulado_at TIMESTAMPTZ NULL,
  anulado_por UUID NULL,
  motivo_anulacion TEXT NULL
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cobranza_seguimientos_medio_check') THEN
    ALTER TABLE cobranza_seguimientos
      ADD CONSTRAINT cobranza_seguimientos_medio_check
      CHECK (medio IN ('llamada', 'whatsapp', 'correo', 'visita', 'otro'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cobranza_seguimientos_resultado_check') THEN
    ALTER TABLE cobranza_seguimientos
      ADD CONSTRAINT cobranza_seguimientos_resultado_check
      CHECK (resultado IN ('sin_respuesta', 'contactado', 'promesa_pago', 'solicita_prorroga', 'rechaza_pago', 'pagado', 'otro'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cobranza_seguimientos_estado_check') THEN
    ALTER TABLE cobranza_seguimientos
      ADD CONSTRAINT cobranza_seguimientos_estado_check
      CHECK (estado IN ('vigente', 'anulado'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cobranza_seguimientos_promesa_check') THEN
    ALTER TABLE cobranza_seguimientos
      ADD CONSTRAINT cobranza_seguimientos_promesa_check
      CHECK (
        resultado <> 'promesa_pago'
        OR (promesa_fecha IS NOT NULL AND promesa_monto IS NOT NULL AND promesa_monto > 0)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cobranza_seg_org_cliente_fecha
  ON cobranza_seguimientos(organizacion_id, cliente_id, fecha_contacto DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_cobranza_seg_org_estado
  ON cobranza_seguimientos(organizacion_id, estado);

-- Trigger de integridad referencial por organización/cliente y fecha
CREATE OR REPLACE FUNCTION trg_validar_cobranza_seguimiento_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_hoy DATE := (NOW() AT TIME ZONE 'America/Mexico_City')::date;
  v_cli_org UUID;
  v_cot RECORD;
  v_ord RECORD;
BEGIN
  SELECT organizacion_id INTO v_cli_org
  FROM clientes
  WHERE id = NEW.cliente_id;

  IF v_cli_org IS NULL OR v_cli_org <> NEW.organizacion_id THEN
    RAISE EXCEPTION 'cliente_no_encontrado: El cliente no existe o pertenece a otra organización';
  END IF;

  IF (NEW.fecha_contacto AT TIME ZONE 'America/Mexico_City')::date > v_hoy + 1 THEN
    RAISE EXCEPTION 'fecha_contacto_futura: La fecha de contacto no puede ser mayor a un día en el futuro';
  END IF;

  IF NEW.resultado = 'promesa_pago' AND (NEW.promesa_fecha IS NULL OR COALESCE(NEW.promesa_monto, 0) <= 0) THEN
    RAISE EXCEPTION 'promesa_incompleta: Para promesa de pago debes indicar fecha y monto mayor a cero';
  END IF;

  IF NEW.cotizacion_id IS NOT NULL THEN
    SELECT id, organizacion_id, cliente_id INTO v_cot
    FROM cotizaciones
    WHERE id = NEW.cotizacion_id;

    IF NOT FOUND OR v_cot.organizacion_id <> NEW.organizacion_id OR v_cot.cliente_id IS DISTINCT FROM NEW.cliente_id THEN
      RAISE EXCEPTION 'cotizacion_no_pertenece_cliente: La cotización no pertenece al cliente u organización';
    END IF;
  END IF;

  IF NEW.orden_trabajo_id IS NOT NULL THEN
    SELECT id, organizacion_id, cliente_id, cotizacion_id INTO v_ord
    FROM ordenes_trabajo
    WHERE id = NEW.orden_trabajo_id;

    IF NOT FOUND
      OR v_ord.organizacion_id <> NEW.organizacion_id
      OR (v_ord.cliente_id IS NOT NULL AND v_ord.cliente_id IS DISTINCT FROM NEW.cliente_id)
      OR (NEW.cotizacion_id IS NOT NULL AND v_ord.cotizacion_id IS DISTINCT FROM NEW.cotizacion_id)
    THEN
      RAISE EXCEPTION 'orden_no_pertenece_cliente: La orden de trabajo no pertenece al cliente o cotización';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_cobranza_seguimiento ON cobranza_seguimientos;
CREATE TRIGGER trg_validar_cobranza_seguimiento
  BEFORE INSERT ON cobranza_seguimientos
  FOR EACH ROW EXECUTE FUNCTION trg_validar_cobranza_seguimiento_fn();

-- RLS por organización (solo lectura para authenticated; escritura únicamente vía RPC SECURITY DEFINER)
ALTER TABLE cobranza_seguimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rls_cobranza_seguimientos_select" ON cobranza_seguimientos;
CREATE POLICY "rls_cobranza_seguimientos_select" ON cobranza_seguimientos
  FOR SELECT USING (organizacion_id = get_current_org_id());

DROP POLICY IF EXISTS "rls_cobranza_seguimientos_insert" ON cobranza_seguimientos;

REVOKE INSERT, UPDATE, DELETE ON cobranza_seguimientos FROM authenticated;
GRANT SELECT ON cobranza_seguimientos TO authenticated;

-- 2. Vistas de cartera (security_invoker = true, construidas sobre vistas E1 sin recalcular FIFO)
CREATE OR REPLACE VIEW v_cartera_parcialidades
WITH (security_invoker = true) AS
WITH base AS (
  SELECT
    vpe.parcialidad_id,
    vpe.organizacion_id,
    cc.cliente_id,
    vpe.cotizacion_id,
    vpe.orden_trabajo_id,
    vpe.plan_id,
    vpe.numero,
    vpe.fecha_vencimiento,
    vpe.monto,
    vpe.monto_cubierto,
    vpe.monto_pendiente,
    vpe.estatus,
    ((NOW() AT TIME ZONE 'America/Mexico_City')::date - vpe.fecha_vencimiento)::INT AS dias_vencido
  FROM v_plan_parcialidades_estado vpe
  JOIN planes_pago pl
    ON pl.id = vpe.plan_id
    AND pl.organizacion_id = vpe.organizacion_id
    AND pl.activo = true
  JOIN v_cobranza_cotizacion cc
    ON cc.cotizacion_id = vpe.cotizacion_id
    AND cc.organizacion_id = vpe.organizacion_id
  WHERE cc.saldo > 0.005
    AND cc.cliente_id IS NOT NULL
    AND vpe.monto_pendiente > 0.005
)
SELECT
  parcialidad_id,
  organizacion_id,
  cliente_id,
  cotizacion_id,
  orden_trabajo_id,
  plan_id,
  numero,
  fecha_vencimiento,
  monto,
  monto_cubierto,
  monto_pendiente,
  estatus,
  dias_vencido,
  CASE
    WHEN dias_vencido <= 0 THEN 'por_vencer'
    WHEN dias_vencido <= 30 THEN '1_30'
    WHEN dias_vencido <= 60 THEN '31_60'
    WHEN dias_vencido <= 90 THEN '61_90'
    ELSE '91_mas'
  END AS bucket
FROM base;

CREATE OR REPLACE VIEW v_cartera_cotizacion
WITH (security_invoker = true) AS
WITH cob_cot AS MATERIALIZED (
  SELECT
    cc.cotizacion_id,
    cc.organizacion_id,
    cc.cliente_id,
    cc.folio,
    cc.estado,
    cc.total,
    cc.cobrado,
    cc.saldo
  FROM v_cobranza_cotizacion cc
  WHERE cc.saldo > 0.005
    AND cc.cliente_id IS NOT NULL
),
parcs_con_recorte AS (
  SELECT
    cp.parcialidad_id,
    cp.organizacion_id,
    cp.cotizacion_id,
    cp.fecha_vencimiento,
    cp.monto_pendiente,
    cp.dias_vencido,
    cp.bucket,
    cc.saldo,
    COALESCE(SUM(cp.monto_pendiente) OVER (
      PARTITION BY cp.organizacion_id, cp.cotizacion_id
      ORDER BY cp.fecha_vencimiento ASC, cp.numero ASC, cp.parcialidad_id ASC
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ), 0.00) AS acum_previo
  FROM v_cartera_parcialidades cp
  JOIN cob_cot cc
    ON cc.cotizacion_id = cp.cotizacion_id
    AND cc.organizacion_id = cp.organizacion_id
),
parcs_efectivas AS (
  SELECT
    organizacion_id,
    cotizacion_id,
    fecha_vencimiento,
    monto_pendiente,
    dias_vencido,
    bucket,
    ROUND(LEAST(monto_pendiente, GREATEST(0, saldo - acum_previo)), 2)::NUMERIC(12, 2) AS monto_efectivo
  FROM parcs_con_recorte
),
agg_parcs AS (
  SELECT
    organizacion_id,
    cotizacion_id,
    ROUND(COALESCE(SUM(monto_pendiente), 0), 2)::NUMERIC(12, 2) AS suma_plan_pendiente,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE dias_vencido > 0), 0), 2)::NUMERIC(12, 2) AS vencido,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE dias_vencido <= 0), 0), 2)::NUMERIC(12, 2) AS por_vencer,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE bucket = '1_30'), 0), 2)::NUMERIC(12, 2) AS bucket_1_30,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE bucket = '31_60'), 0), 2)::NUMERIC(12, 2) AS bucket_31_60,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE bucket = '61_90'), 0), 2)::NUMERIC(12, 2) AS bucket_61_90,
    ROUND(COALESCE(SUM(monto_efectivo) FILTER (WHERE bucket = '91_mas'), 0), 2)::NUMERIC(12, 2) AS bucket_91_mas,
    MIN(fecha_vencimiento) FILTER (WHERE dias_vencido > 0 AND monto_efectivo > 0.005) AS parcialidad_mas_vieja
  FROM parcs_efectivas
  GROUP BY organizacion_id, cotizacion_id
)
SELECT
  cc.cotizacion_id,
  cc.organizacion_id,
  cc.cliente_id,
  cc.folio,
  cc.estado,
  cc.total,
  cc.cobrado,
  cc.saldo,
  COALESCE(ap.vencido, 0.00)::NUMERIC(12, 2) AS vencido,
  COALESCE(ap.por_vencer, 0.00)::NUMERIC(12, 2) AS por_vencer,
  ROUND(GREATEST(0, cc.saldo - COALESCE(ap.vencido, 0.00) - COALESCE(ap.por_vencer, 0.00)), 2)::NUMERIC(12, 2) AS sin_fecha,
  COALESCE(ap.bucket_1_30, 0.00)::NUMERIC(12, 2) AS bucket_1_30,
  COALESCE(ap.bucket_31_60, 0.00)::NUMERIC(12, 2) AS bucket_31_60,
  COALESCE(ap.bucket_61_90, 0.00)::NUMERIC(12, 2) AS bucket_61_90,
  COALESCE(ap.bucket_91_mas, 0.00)::NUMERIC(12, 2) AS bucket_91_mas,
  ap.parcialidad_mas_vieja,
  COALESCE((c.firma_fecha AT TIME ZONE 'America/Mexico_City')::date, c.fecha) AS fecha_aprobacion_ref,
  GREATEST(0, ((NOW() AT TIME ZONE 'America/Mexico_City')::date - COALESCE((c.firma_fecha AT TIME ZONE 'America/Mexico_City')::date, c.fecha))::INT) AS dias_desde_aprobacion,
  (COALESCE(ap.suma_plan_pendiente, 0.00) > cc.saldo + 0.005) AS anomalia_plan_excede_saldo,
  'cotizacion'::TEXT AS origen
FROM cob_cot cc
JOIN cotizaciones c
  ON c.id = cc.cotizacion_id AND c.organizacion_id = cc.organizacion_id
LEFT JOIN agg_parcs ap
  ON ap.cotizacion_id = cc.cotizacion_id AND ap.organizacion_id = cc.organizacion_id;

GRANT SELECT ON v_cartera_parcialidades TO authenticated;
GRANT SELECT ON v_cartera_cotizacion TO authenticated;

-- 3. Funciones atómicas SECURITY DEFINER para bitácora de seguimiento
CREATE OR REPLACE FUNCTION registrar_seguimiento_cobranza(
  p_org_id UUID,
  p_cliente_id TEXT,
  p_fecha_contacto TIMESTAMPTZ DEFAULT NOW(),
  p_medio TEXT DEFAULT 'llamada',
  p_contacto TEXT DEFAULT NULL,
  p_resultado TEXT DEFAULT 'contactado',
  p_nota TEXT DEFAULT NULL,
  p_promesa_fecha DATE DEFAULT NULL,
  p_promesa_monto NUMERIC DEFAULT NULL,
  p_proxima_accion TEXT DEFAULT NULL,
  p_proxima_accion_fecha DATE DEFAULT NULL,
  p_cotizacion_id TEXT DEFAULT NULL,
  p_orden_trabajo_id UUID DEFAULT NULL,
  p_usuario_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
  v_promesa_monto NUMERIC(12, 2);
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF TRIM(COALESCE(p_cliente_id, '')) = '' THEN
    RAISE EXCEPTION 'cliente_requerido: Debes seleccionar un cliente';
  END IF;

  IF p_medio IS NULL OR p_medio NOT IN ('llamada', 'whatsapp', 'correo', 'visita', 'otro') THEN
    RAISE EXCEPTION 'medio_invalido: Medio de contacto no válido (%)', COALESCE(p_medio, '');
  END IF;

  IF p_resultado IS NULL OR p_resultado NOT IN ('sin_respuesta', 'contactado', 'promesa_pago', 'solicita_prorroga', 'rechaza_pago', 'pagado', 'otro') THEN
    RAISE EXCEPTION 'resultado_invalido: Resultado de seguimiento no válido (%)', COALESCE(p_resultado, '');
  END IF;

  IF p_promesa_monto IS NOT NULL THEN
    v_promesa_monto := ROUND(p_promesa_monto, 2);
  END IF;

  IF p_resultado = 'promesa_pago' AND (p_promesa_fecha IS NULL OR COALESCE(v_promesa_monto, 0) <= 0) THEN
    RAISE EXCEPTION 'promesa_incompleta: Para promesa de pago debes indicar fecha y monto mayor a cero';
  END IF;

  INSERT INTO cobranza_seguimientos (
    organizacion_id,
    cliente_id,
    cotizacion_id,
    orden_trabajo_id,
    fecha_contacto,
    medio,
    contacto,
    resultado,
    nota,
    promesa_fecha,
    promesa_monto,
    proxima_accion,
    proxima_accion_fecha,
    creado_por,
    estado
  ) VALUES (
    p_org_id,
    p_cliente_id,
    NULLIF(TRIM(COALESCE(p_cotizacion_id, '')), ''),
    p_orden_trabajo_id,
    COALESCE(p_fecha_contacto, NOW()),
    p_medio,
    NULLIF(TRIM(COALESCE(p_contacto, '')), ''),
    p_resultado,
    NULLIF(TRIM(COALESCE(p_nota, '')), ''),
    CASE WHEN p_resultado = 'promesa_pago' THEN p_promesa_fecha ELSE NULL END,
    CASE WHEN p_resultado = 'promesa_pago' THEN v_promesa_monto ELSE NULL END,
    NULLIF(TRIM(COALESCE(p_proxima_accion, '')), ''),
    p_proxima_accion_fecha,
    p_usuario_id,
    'vigente'
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION registrar_seguimiento_cobranza(UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, DATE, NUMERIC, TEXT, DATE, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_seguimiento_cobranza(UUID, TEXT, TIMESTAMPTZ, TEXT, TEXT, TEXT, TEXT, DATE, NUMERIC, TEXT, DATE, TEXT, UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION anular_seguimiento_cobranza(
  p_org_id UUID,
  p_seguimiento_id UUID,
  p_motivo TEXT,
  p_usuario_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row RECORD;
BEGIN
  IF p_org_id IS NULL THEN
    RAISE EXCEPTION 'org_requerida: Organización requerida';
  END IF;

  IF TRIM(COALESCE(p_motivo, '')) = '' THEN
    RAISE EXCEPTION 'motivo_requerido: El motivo de anulación es obligatorio';
  END IF;

  SELECT *
  INTO v_row
  FROM cobranza_seguimientos
  WHERE id = p_seguimiento_id AND organizacion_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'seguimiento_no_encontrado: El seguimiento no existe o pertenece a otra organización';
  END IF;

  IF v_row.estado = 'anulado' THEN
    RETURN jsonb_build_object('ya_anulado', true, 'seguimiento', to_jsonb(v_row));
  END IF;

  UPDATE cobranza_seguimientos
  SET estado = 'anulado',
      anulado_at = NOW(),
      anulado_por = p_usuario_id,
      motivo_anulacion = TRIM(p_motivo)
  WHERE id = p_seguimiento_id AND organizacion_id = p_org_id
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ya_anulado', false, 'seguimiento', to_jsonb(v_row));
END;
$$;

REVOKE ALL ON FUNCTION anular_seguimiento_cobranza(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION anular_seguimiento_cobranza(UUID, UUID, TEXT, UUID) TO service_role;

COMMIT;

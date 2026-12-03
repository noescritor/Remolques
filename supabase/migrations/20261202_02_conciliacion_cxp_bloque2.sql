-- Migración: Conciliación CxP Bloque 2
-- A) Notas de crédito, descuentos y devoluciones (XML tipo E y manuales) + actualización de saldos en vistas y RPCs
-- B) Cuentas bancarias de proveedores, mapeos de Excel por banco y bandeja de movimientos bancarios
-- C) Notas de remisión y conversión atómica a factura CFDI conservando pagos
-- Idempotente y 100% aditiva: segura para ejecutarse múltiples veces sin alterar datos existentes.

BEGIN;

-- ============================================================================
-- C.1. Columna tipo_documento en facturas_proveedor (factura | nota_remision)
-- ============================================================================
ALTER TABLE facturas_proveedor
    ADD COLUMN IF NOT EXISTS tipo_documento TEXT NOT NULL DEFAULT 'factura';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_facturas_proveedor_tipo_documento') THEN
        ALTER TABLE facturas_proveedor
            ADD CONSTRAINT chk_facturas_proveedor_tipo_documento
            CHECK (tipo_documento IN ('factura', 'nota_remision'));
    END IF;
END $$;

-- ============================================================================
-- A.1. Tablas de notas de crédito, descuentos y devoluciones (fuera de pagos_factura)
-- ============================================================================
CREATE TABLE IF NOT EXISTS cxp_notas_credito (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proveedor_id UUID REFERENCES proveedores(id) ON DELETE RESTRICT,
    tipo TEXT NOT NULL DEFAULT 'nota_credito' CHECK (tipo IN ('nota_credito', 'descuento', 'devolucion')),
    tipo_relacion TEXT,
    fecha DATE NOT NULL,
    serie TEXT,
    folio TEXT,
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD')),
    importe NUMERIC(14,2) NOT NULL CHECK (importe > 0),
    uuid_fiscal TEXT,
    rfc_emisor TEXT,
    nombre_emisor TEXT,
    rfc_receptor TEXT,
    xml_contenido TEXT,
    notas TEXT,
    anulada BOOLEAN NOT NULL DEFAULT false,
    anulada_motivo TEXT,
    anulada_at TIMESTAMPTZ,
    usuario_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_notas_credito ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_notas_credito_policy" ON cxp_notas_credito;
CREATE POLICY "org_cxp_notas_credito_policy" ON cxp_notas_credito
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE UNIQUE INDEX IF NOT EXISTS uq_cxp_notas_credito_org_uuid
    ON cxp_notas_credito (organizacion_id, UPPER(uuid_fiscal))
    WHERE uuid_fiscal IS NOT NULL AND btrim(uuid_fiscal) <> '';

CREATE INDEX IF NOT EXISTS idx_cxp_notas_credito_org_fecha
    ON cxp_notas_credito (organizacion_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_cxp_notas_credito_org_prov
    ON cxp_notas_credito (organizacion_id, proveedor_id, moneda, anulada);

CREATE TABLE IF NOT EXISTS cxp_notas_credito_aplicaciones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    nota_credito_id UUID NOT NULL REFERENCES cxp_notas_credito(id) ON DELETE CASCADE,
    factura_id UUID NOT NULL REFERENCES facturas_proveedor(id) ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    anulada BOOLEAN NOT NULL DEFAULT false,
    anulada_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_notas_credito_aplicaciones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_notas_credito_ap_policy" ON cxp_notas_credito_aplicaciones;
CREATE POLICY "org_cxp_notas_credito_ap_policy" ON cxp_notas_credito_aplicaciones
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_nc_ap_nota
    ON cxp_notas_credito_aplicaciones (nota_credito_id);
CREATE INDEX IF NOT EXISTS idx_cxp_nc_ap_factura
    ON cxp_notas_credito_aplicaciones (factura_id)
    WHERE anulada = false;

CREATE TABLE IF NOT EXISTS cxp_notas_credito_partidas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    aplicacion_id UUID NOT NULL REFERENCES cxp_notas_credito_aplicaciones(id) ON DELETE CASCADE,
    partida_id UUID NOT NULL REFERENCES factura_proveedor_partidas(id) ON DELETE RESTRICT,
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_notas_credito_partidas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_notas_credito_partidas_policy" ON cxp_notas_credito_partidas;
CREATE POLICY "org_cxp_notas_credito_partidas_policy" ON cxp_notas_credito_partidas
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_nc_partidas_ap
    ON cxp_notas_credito_partidas (aplicacion_id);
CREATE INDEX IF NOT EXISTS idx_cxp_nc_partidas_partida
    ON cxp_notas_credito_partidas (partida_id);

-- ============================================================================
-- B.1. Tablas de cuentas bancarias de proveedor, mapeos Excel y movimientos bancarios
-- ============================================================================
CREATE TABLE IF NOT EXISTS proveedor_cuentas_bancarias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proveedor_id UUID NOT NULL REFERENCES proveedores(id) ON DELETE CASCADE,
    banco TEXT NOT NULL,
    cuenta TEXT,
    clabe TEXT,
    ultimos_10 TEXT,
    alias TEXT,
    activo BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE proveedor_cuentas_bancarias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_proveedor_cuentas_bancarias_policy" ON proveedor_cuentas_bancarias;
CREATE POLICY "org_proveedor_cuentas_bancarias_policy" ON proveedor_cuentas_bancarias
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_prov_cuentas_org_prov
    ON proveedor_cuentas_bancarias (organizacion_id, proveedor_id);
CREATE INDEX IF NOT EXISTS idx_prov_cuentas_org_ult10
    ON proveedor_cuentas_bancarias (organizacion_id, ultimos_10)
    WHERE activo = true AND ultimos_10 IS NOT NULL;

CREATE TABLE IF NOT EXISTS cxp_mapeos_banco (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    banco TEXT NOT NULL,
    mapeo JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cxp_mapeos_banco_org UNIQUE (organizacion_id, banco)
);

ALTER TABLE cxp_mapeos_banco ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_mapeos_banco_policy" ON cxp_mapeos_banco;
CREATE POLICY "org_cxp_mapeos_banco_policy" ON cxp_mapeos_banco
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE TABLE IF NOT EXISTS cxp_movimientos_bancarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    banco TEXT NOT NULL,
    fecha DATE NOT NULL,
    importe NUMERIC(14,2) NOT NULL CHECK (importe > 0),
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD')),
    concepto TEXT,
    cuenta_destino TEXT,
    cuenta_retiro TEXT,
    referencia TEXT,
    huella_dedup TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'asignado', 'no_proveedor')),
    proveedor_id UUID REFERENCES proveedores(id) ON DELETE SET NULL,
    pago_proveedor_id UUID REFERENCES cxp_pagos_proveedor(id) ON DELETE SET NULL,
    motivo_descarte TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cxp_mov_bancarios_dedup UNIQUE (organizacion_id, huella_dedup)
);

ALTER TABLE cxp_movimientos_bancarios ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_movimientos_bancarios_policy" ON cxp_movimientos_bancarios;
CREATE POLICY "org_cxp_movimientos_bancarios_policy" ON cxp_movimientos_bancarios
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_mov_bancarios_org_estado
    ON cxp_movimientos_bancarios (organizacion_id, estado, fecha DESC);

-- ============================================================================
-- A.2. Actualización de vistas: v_facturas_proveedor_saldo y v_factura_partidas_saldo
--      Descuentan notas de crédito vigentes sin meterlas en pagos_factura.
-- ============================================================================
CREATE OR REPLACE VIEW v_facturas_proveedor_saldo
WITH (security_invoker = true)
AS
SELECT
    f.id,
    f.organizacion_id,
    f.proveedor_id,
    f.compra_id,
    f.sucursal,
    f.folio,
    f.nota,
    f.fecha_emision,
    f.dias_credito,
    f.fecha_vencimiento,
    f.moneda,
    f.importe,
    f.tipo_cambio_emision,
    f.concepto,
    f.estado,
    f.created_at,
    f.updated_at,
    COALESCE(p.pagado, 0)::NUMERIC(14,2) AS pagado,
    (f.importe - COALESCE(p.pagado, 0) - COALESCE(nc.notas_credito, 0))::NUMERIC(14,2) AS saldo,
    p.fecha_ultimo_pago,
    f.uuid_fiscal,
    COALESCE(f.subtotal, f.importe)::NUMERIC(14,2) AS subtotal,
    COALESCE(f.descuento, 0)::NUMERIC(14,2) AS descuento,
    COALESCE(f.impuestos_trasladados, 0)::NUMERIC(14,2) AS impuestos_trasladados,
    COALESCE(f.impuestos_retenidos, 0)::NUMERIC(14,2) AS impuestos_retenidos,
    COALESCE(p.pagado, 0)::NUMERIC(14,2) AS total_pagado,
    (f.importe - COALESCE(p.pagado, 0) - COALESCE(nc.notas_credito, 0))::NUMERIC(14,2) AS saldo_pendiente,
    (f.fecha_vencimiento - (now() AT TIME ZONE 'America/Mexico_City')::date) AS dias_vencimiento,
    CASE
        WHEN (COALESCE(p.pagado, 0) + COALESCE(nc.notas_credito, 0)) >= f.importe THEN 'pagada'
        WHEN (now() AT TIME ZONE 'America/Mexico_City')::date > f.fecha_vencimiento THEN 'vencida'
        WHEN (now() AT TIME ZONE 'America/Mexico_City')::date >= f.fecha_vencimiento - 7 THEN 'por_vencer'
        ELSE 'al_corriente'
    END AS estado_vencimiento,
    COALESCE(nc.notas_credito, 0)::NUMERIC(14,2) AS notas_credito,
    f.tipo_documento
FROM facturas_proveedor f
LEFT JOIN (
    SELECT
        factura_id,
        SUM(monto)::NUMERIC(14,2) AS pagado,
        MAX(fecha_pago) AS fecha_ultimo_pago
    FROM pagos_factura
    WHERE anulado = false
    GROUP BY factura_id
) p ON p.factura_id = f.id
LEFT JOIN (
    SELECT
        nca.factura_id,
        SUM(nca.monto)::NUMERIC(14,2) AS notas_credito
    FROM cxp_notas_credito_aplicaciones nca
    JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
    WHERE nca.anulada = false AND n.anulada = false
    GROUP BY nca.factura_id
) nc ON nc.factura_id = f.id;

DROP VIEW IF EXISTS v_factura_partidas_saldo CASCADE;
CREATE VIEW v_factura_partidas_saldo
WITH (security_invoker = true)
AS
WITH totales_factura AS (
    SELECT
        factura_id,
        COALESCE(SUM(CASE WHEN tipo = 'concepto' THEN importe ELSE 0 END), 0)::NUMERIC(14,2) AS subtotal_conceptos,
        COALESCE(SUM(CASE WHEN tipo = 'otro_cargo' THEN importe ELSE 0 END), 0)::NUMERIC(14,2) AS subtotal_otros_cargos,
        COALESCE(SUM(CASE
            WHEN tipo = 'impuesto_trasladado' THEN importe
            WHEN tipo IN ('retencion', 'descuento') THEN -importe
            ELSE 0
        END), 0)::NUMERIC(14,2) AS neto_ajustes
    FROM factura_proveedor_partidas
    GROUP BY factura_id
),
partidas_base AS (
    SELECT
        p.*,
        tf.subtotal_conceptos,
        tf.subtotal_otros_cargos,
        tf.neto_ajustes,
        CASE
            WHEN tf.subtotal_conceptos > 0 AND p.tipo = 'concepto' THEN
                ROUND(tf.neto_ajustes * (p.importe / tf.subtotal_conceptos), 2)
            WHEN tf.subtotal_conceptos = 0 AND tf.subtotal_otros_cargos > 0 AND p.tipo = 'otro_cargo' THEN
                ROUND(tf.neto_ajustes * (p.importe / tf.subtotal_otros_cargos), 2)
            ELSE 0
        END AS ajuste_prorrateado,
        CASE
            WHEN tf.subtotal_conceptos > 0 AND p.tipo = 'concepto' THEN
                ROW_NUMBER() OVER (
                    PARTITION BY p.factura_id, (p.tipo = 'concepto')
                    ORDER BY p.orden DESC, p.id DESC
                )
            WHEN tf.subtotal_conceptos = 0 AND tf.subtotal_otros_cargos > 0 AND p.tipo = 'otro_cargo' THEN
                ROW_NUMBER() OVER (
                    PARTITION BY p.factura_id, (p.tipo = 'otro_cargo')
                    ORDER BY p.orden DESC, p.id DESC
                )
            ELSE 0
        END AS ranking_ultimo
    FROM factura_proveedor_partidas p
    JOIN totales_factura tf ON tf.factura_id = p.factura_id
),
residuos_calculados AS (
    SELECT
        factura_id,
        (neto_ajustes - SUM(ajuste_prorrateado))::NUMERIC(14,2) AS residuo
    FROM partidas_base
    WHERE (subtotal_conceptos > 0 AND tipo = 'concepto')
       OR (subtotal_conceptos = 0 AND subtotal_otros_cargos > 0 AND tipo = 'otro_cargo')
    GROUP BY factura_id, neto_ajustes
),
partidas_con_importe AS (
    SELECT
        pb.id AS partida_id,
        pb.factura_id,
        pb.organizacion_id,
        pb.tipo,
        pb.descripcion,
        pb.cantidad,
        pb.precio_unitario,
        pb.importe,
        CASE
            WHEN pb.tipo IN ('impuesto_trasladado', 'retencion', 'descuento') THEN 0::NUMERIC(14,2)
            WHEN (pb.subtotal_conceptos > 0 AND pb.tipo = 'concepto') OR
                 (pb.subtotal_conceptos = 0 AND pb.subtotal_otros_cargos > 0 AND pb.tipo = 'otro_cargo') THEN
                (pb.importe + pb.ajuste_prorrateado + CASE WHEN pb.ranking_ultimo = 1 THEN COALESCE(rc.residuo, 0) ELSE 0 END)::NUMERIC(14,2)
            ELSE
                pb.importe::NUMERIC(14,2)
        END AS importe_a_pagar,
        pb.tasa_o_cuota,
        pb.clave_sat,
        pb.clave_unidad,
        pb.orden,
        pb.created_at
    FROM partidas_base pb
    LEFT JOIN residuos_calculados rc ON rc.factura_id = pb.factura_id
),
pagos_por_partida AS (
    SELECT
        pfp.partida_id,
        SUM(pfp.monto)::NUMERIC(14,2) AS monto_pagado
    FROM pagos_factura_partidas pfp
    JOIN pagos_factura pf ON pf.id = pfp.pago_id
    WHERE pf.anulado = false
    GROUP BY pfp.partida_id
),
notas_por_partida AS (
    SELECT
        ncp.partida_id,
        SUM(ncp.monto)::NUMERIC(14,2) AS monto_nota
    FROM cxp_notas_credito_partidas ncp
    JOIN cxp_notas_credito_aplicaciones nca ON nca.id = ncp.aplicacion_id
    JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
    WHERE nca.anulada = false AND n.anulada = false
    GROUP BY ncp.partida_id
)
SELECT
    pi.partida_id AS id,
    pi.partida_id,
    pi.factura_id,
    pi.organizacion_id,
    pi.tipo,
    pi.descripcion,
    pi.cantidad,
    pi.precio_unitario,
    pi.importe,
    pi.importe_a_pagar,
    COALESCE(pag.monto_pagado, 0)::NUMERIC(14,2) AS pagado,
    GREATEST(0, (pi.importe_a_pagar - COALESCE(pag.monto_pagado, 0) - COALESCE(nc.monto_nota, 0)))::NUMERIC(14,2) AS saldo,
    CASE
        WHEN pi.tipo IN ('impuesto_trasladado', 'retencion', 'descuento') THEN 'Liquidada'
        WHEN (COALESCE(pag.monto_pagado, 0) + COALESCE(nc.monto_nota, 0)) >= pi.importe_a_pagar AND pi.importe_a_pagar > 0 THEN 'Liquidada'
        WHEN (COALESCE(pag.monto_pagado, 0) + COALESCE(nc.monto_nota, 0)) > 0 THEN 'Parcial'
        ELSE 'Pendiente'
    END AS estado,
    pi.tasa_o_cuota,
    pi.clave_sat,
    pi.clave_unidad,
    pi.orden,
    pi.created_at,
    COALESCE(nc.monto_nota, 0)::NUMERIC(14,2) AS notas_credito
FROM partidas_con_importe pi
LEFT JOIN pagos_por_partida pag ON pag.partida_id = pi.partida_id
LEFT JOIN notas_por_partida nc ON nc.partida_id = pi.partida_id;

-- ============================================================================
-- A.3. Actualizar registrar_pago_factura, anular_pago_factura y registrar_pago_proveedor
--      para descontar notas de crédito vigentes al calcular v_saldo.
-- ============================================================================
CREATE OR REPLACE FUNCTION registrar_pago_factura(
    p_org UUID,
    p_factura_id UUID,
    p_fecha DATE,
    p_monto NUMERIC,
    p_tipo_cambio NUMERIC,
    p_metodo TEXT,
    p_referencia TEXT,
    p_complemento TEXT,
    p_notas TEXT,
    p_asignaciones JSONB DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_factura RECORD;
    v_pagado NUMERIC(14,2);
    v_notas NUMERIC(14,2);
    v_saldo NUMERIC(14,2);
    v_pago_id UUID;
    v_saldo_restante NUMERIC(14,2);
    v_num_partidas INTEGER;
    v_asig RECORD;
    v_suma_asig NUMERIC(14,2) := 0;
    v_partida_saldo RECORD;
    v_monto_restante NUMERIC(14,2);
    v_monto_a_asignar NUMERIC(14,2);
BEGIN
    p_monto := ROUND(COALESCE(p_monto, 0), 2);

    IF p_monto IS NULL OR p_monto <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'monto_invalido', 'mensaje', 'El monto del pago debe ser mayor a 0');
    END IF;

    IF p_fecha IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'fecha_invalida', 'mensaje', 'La fecha de pago es obligatoria');
    END IF;

    SELECT * INTO v_factura
    FROM facturas_proveedor
    WHERE id = p_factura_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_factura.id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'no_encontrada', 'mensaje', 'Factura no encontrada o pertenece a otra organización');
    END IF;

    IF v_factura.estado = 'cancelada' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'cancelada', 'mensaje', 'No se pueden registrar pagos a una factura cancelada');
    END IF;

    IF v_factura.moneda = 'USD' AND (p_tipo_cambio IS NULL OR p_tipo_cambio <= 0) THEN
        RETURN jsonb_build_object('exito', false, 'error', 'tipo_cambio_requerido', 'mensaje', 'El tipo de cambio es obligatorio para pagos de facturas en dólares');
    END IF;

    SELECT COALESCE(SUM(monto), 0)::NUMERIC(14,2) INTO v_pagado
    FROM pagos_factura
    WHERE factura_id = p_factura_id AND anulado = false;

    SELECT COALESCE(SUM(nca.monto), 0)::NUMERIC(14,2) INTO v_notas
    FROM cxp_notas_credito_aplicaciones nca
    JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
    WHERE nca.factura_id = p_factura_id AND nca.anulada = false AND n.anulada = false;

    v_saldo := (v_factura.importe - v_pagado - v_notas)::NUMERIC(14,2);

    IF p_monto > v_saldo THEN
        RETURN jsonb_build_object(
            'exito', false,
            'error', 'excede_saldo',
            'mensaje', 'El monto a pagar excede el saldo restante de la factura',
            'saldo_actual', v_saldo
        );
    END IF;

    SELECT COUNT(*) INTO v_num_partidas
    FROM factura_proveedor_partidas
    WHERE factura_id = p_factura_id AND organizacion_id = p_org
      AND tipo IN ('concepto', 'otro_cargo');

    IF p_asignaciones IS NOT NULL AND jsonb_typeof(p_asignaciones) = 'array' AND jsonb_array_length(p_asignaciones) > 0 THEN
        IF v_num_partidas = 0 THEN
            RETURN jsonb_build_object('exito', false, 'error', 'factura_sin_partidas', 'mensaje', 'La factura no tiene partidas para asignar pagos específicos');
        END IF;

        FOR v_asig IN
            SELECT
                (elem->>'partida_id')::UUID AS partida_id,
                ROUND(COALESCE((elem->>'monto')::NUMERIC, 0), 2) AS monto
            FROM jsonb_array_elements(p_asignaciones) AS elem
        LOOP
            IF v_asig.monto <= 0 THEN
                RETURN jsonb_build_object('exito', false, 'error', 'monto_partida_invalido', 'mensaje', 'El monto asignado a cada partida debe ser mayor a 0');
            END IF;

            v_suma_asig := v_suma_asig + v_asig.monto;

            SELECT * INTO v_partida_saldo
            FROM v_factura_partidas_saldo
            WHERE partida_id = v_asig.partida_id
              AND factura_id = p_factura_id
              AND organizacion_id = p_org;

            IF v_partida_saldo.partida_id IS NULL THEN
                RETURN jsonb_build_object('exito', false, 'error', 'partida_no_encontrada', 'mensaje', 'Una o más partidas no pertenecen a esta factura');
            END IF;

            IF v_asig.monto > v_partida_saldo.saldo THEN
                RETURN jsonb_build_object(
                    'exito', false,
                    'error', 'excede_saldo_partida',
                    'mensaje', format('El monto de %s excede el saldo pendiente (%s) de la partida "%s"', v_asig.monto, v_partida_saldo.saldo, v_partida_saldo.descripcion),
                    'partida_id', v_asig.partida_id,
                    'saldo_partida', v_partida_saldo.saldo
                );
            END IF;
        END LOOP;

        IF abs(v_suma_asig - p_monto) > 0.001 THEN
            RETURN jsonb_build_object(
                'exito', false,
                'error', 'suma_asignaciones_no_coincide',
                'mensaje', format('La suma de las asignaciones (%s) no coincide con el monto total del pago (%s)', v_suma_asig, p_monto)
            );
        END IF;
    END IF;

    v_pago_id := gen_random_uuid();

    INSERT INTO pagos_factura (
        id, organizacion_id, factura_id, fecha_pago, monto,
        tipo_cambio, metodo_pago, referencia, complemento_pago, notas
    ) VALUES (
        v_pago_id, p_org, p_factura_id, p_fecha, p_monto,
        p_tipo_cambio, coalesce(nullif(trim(p_metodo), ''), 'Transferencia'),
        nullif(trim(p_referencia), ''), nullif(trim(p_complemento), ''), nullif(trim(p_notas), '')
    );

    IF v_num_partidas > 0 THEN
        IF p_asignaciones IS NOT NULL AND jsonb_typeof(p_asignaciones) = 'array' AND jsonb_array_length(p_asignaciones) > 0 THEN
            FOR v_asig IN
                SELECT
                    (elem->>'partida_id')::UUID AS partida_id,
                    ROUND(COALESCE((elem->>'monto')::NUMERIC, 0), 2) AS monto
                FROM jsonb_array_elements(p_asignaciones) AS elem
            LOOP
                INSERT INTO pagos_factura_partidas (organizacion_id, pago_id, partida_id, monto)
                VALUES (p_org, v_pago_id, v_asig.partida_id, v_asig.monto);
            END LOOP;
        ELSE
            v_monto_restante := p_monto;
            FOR v_partida_saldo IN
                SELECT partida_id, saldo
                FROM v_factura_partidas_saldo
                WHERE factura_id = p_factura_id
                  AND organizacion_id = p_org
                  AND tipo IN ('concepto', 'otro_cargo')
                  AND saldo > 0
                ORDER BY orden ASC, partida_id ASC
            LOOP
                v_monto_a_asignar := LEAST(v_monto_restante, v_partida_saldo.saldo);
                IF v_monto_a_asignar > 0 THEN
                    INSERT INTO pagos_factura_partidas (organizacion_id, pago_id, partida_id, monto)
                    VALUES (p_org, v_pago_id, v_partida_saldo.partida_id, v_monto_a_asignar);
                    v_monto_restante := v_monto_restante - v_monto_a_asignar;
                END IF;
                IF v_monto_restante <= 0 THEN EXIT; END IF;
            END LOOP;

            IF v_monto_restante > 0 THEN
                SELECT partida_id INTO v_partida_saldo
                FROM v_factura_partidas_saldo
                WHERE factura_id = p_factura_id AND organizacion_id = p_org AND tipo IN ('concepto', 'otro_cargo')
                ORDER BY orden DESC, partida_id DESC
                LIMIT 1;
                IF v_partida_saldo.partida_id IS NOT NULL THEN
                    INSERT INTO pagos_factura_partidas (organizacion_id, pago_id, partida_id, monto)
                    VALUES (p_org, v_pago_id, v_partida_saldo.partida_id, v_monto_restante);
                END IF;
            END IF;
        END IF;
    END IF;

    v_saldo_restante := (v_saldo - p_monto)::NUMERIC(14,2);

    RETURN jsonb_build_object(
        'exito', true,
        'pago_id', v_pago_id,
        'saldo_restante', v_saldo_restante
    );
END;
$$;

CREATE OR REPLACE FUNCTION anular_pago_factura(
    p_org UUID,
    p_pago_id UUID,
    p_motivo TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_pago RECORD;
    v_saldo_restante NUMERIC(14,2);
BEGIN
    IF p_motivo IS NULL OR trim(p_motivo) = '' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'motivo_requerido', 'mensaje', 'Debe especificar el motivo de anulación');
    END IF;

    SELECT * INTO v_pago
    FROM pagos_factura
    WHERE id = p_pago_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_pago.id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'no_encontrado', 'mensaje', 'Pago no encontrado o pertenece a otra organización');
    END IF;

    IF v_pago.anulado THEN
        RETURN jsonb_build_object('exito', false, 'error', 'ya_anulado', 'mensaje', 'El pago ya se encuentra anulado');
    END IF;

    UPDATE pagos_factura
    SET anulado = true,
        anulado_motivo = trim(p_motivo),
        anulado_at = now()
    WHERE id = p_pago_id;

    SELECT saldo::NUMERIC(14,2) INTO v_saldo_restante
    FROM v_facturas_proveedor_saldo
    WHERE id = v_pago.factura_id;

    RETURN jsonb_build_object(
        'exito', true,
        'pago_id', p_pago_id,
        'saldo_restante', COALESCE(v_saldo_restante, 0)
    );
END;
$$;

CREATE OR REPLACE FUNCTION registrar_pago_proveedor(
    p_org UUID,
    p_proveedor_id UUID,
    p_fecha DATE,
    p_monto NUMERIC,
    p_moneda TEXT,
    p_tipo_cambio NUMERIC,
    p_forma_pago TEXT,
    p_referencia TEXT,
    p_notas TEXT,
    p_aplicaciones JSONB DEFAULT NULL,
    p_aplicar_fifo BOOLEAN DEFAULT TRUE,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_monto NUMERIC(14,2);
    v_moneda TEXT;
    v_forma TEXT;
    v_prov_id UUID;
    v_pago_prov_id UUID;
    v_aplicado NUMERIC(14,2) := 0;
    v_restante NUMERIC(14,2);
    v_aplicaciones_out JSONB := '[]'::jsonb;
    v_ap RECORD;
    v_fac RECORD;
    v_pagado NUMERIC(14,2);
    v_notas NUMERIC(14,2);
    v_saldo NUMERIC(14,2);
    v_a_aplicar NUMERIC(14,2);
    v_res JSONB;
    v_pf_id UUID;
    v_err_parts TEXT[];
BEGIN
    v_monto := ROUND(COALESCE(p_monto, 0), 2);
    IF v_monto <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'monto_invalido', 'mensaje', 'El monto del pago debe ser mayor a 0');
    END IF;

    IF p_fecha IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'fecha_invalida', 'mensaje', 'La fecha de pago es obligatoria');
    END IF;

    v_moneda := UPPER(COALESCE(NULLIF(BTRIM(p_moneda), ''), 'MXN'));
    IF v_moneda NOT IN ('MXN', 'USD') THEN
        RETURN jsonb_build_object('exito', false, 'error', 'moneda_invalida', 'mensaje', 'La moneda debe ser MXN o USD');
    END IF;

    IF v_moneda = 'USD' AND (p_tipo_cambio IS NULL OR p_tipo_cambio <= 0) THEN
        RETURN jsonb_build_object('exito', false, 'error', 'tipo_cambio_requerido', 'mensaje', 'El tipo de cambio es obligatorio para pagos en dólares');
    END IF;

    v_forma := COALESCE(NULLIF(BTRIM(p_forma_pago), ''), 'transferencia');

    BEGIN
        SELECT id INTO v_prov_id
        FROM proveedores
        WHERE id = p_proveedor_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_prov_id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|proveedor_no_encontrado|Proveedor no encontrado en la organización';
        END IF;

        INSERT INTO cxp_pagos_proveedor (
            organizacion_id, proveedor_id, fecha_pago, monto, moneda,
            tipo_cambio, forma_pago, referencia, notas, anulado, usuario_id
        ) VALUES (
            p_org, p_proveedor_id, p_fecha, v_monto, v_moneda,
            CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
            v_forma, NULLIF(BTRIM(p_referencia), ''), NULLIF(BTRIM(p_notas), ''), false, p_usuario_id
        )
        RETURNING id INTO v_pago_prov_id;

        IF p_aplicaciones IS NOT NULL AND jsonb_typeof(p_aplicaciones) = 'array' AND jsonb_array_length(p_aplicaciones) > 0 THEN
            FOR v_ap IN
                SELECT
                    (elem->>'factura_id')::UUID AS factura_id,
                    ROUND(COALESCE((elem->>'monto')::NUMERIC, 0), 2) AS monto
                FROM jsonb_array_elements(p_aplicaciones) AS elem
            LOOP
                IF v_ap.factura_id IS NULL OR v_ap.monto <= 0 THEN
                    RAISE EXCEPTION 'CXP_ERR|aplicacion_invalida|Cada aplicación requiere factura_id y monto mayor a 0';
                END IF;

                v_aplicado := ROUND(v_aplicado + v_ap.monto, 2);
                IF v_aplicado > v_monto + 0.001 THEN
                    RAISE EXCEPTION 'CXP_ERR|excede_monto_pago|La suma de aplicaciones (%) excede el monto del pago (%)', v_aplicado, v_monto;
                END IF;

                SELECT * INTO v_fac
                FROM facturas_proveedor
                WHERE id = v_ap.factura_id AND organizacion_id = p_org
                FOR UPDATE;

                IF v_fac.id IS NULL THEN
                    RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Factura no encontrada en la organización';
                END IF;
                IF v_fac.proveedor_id <> p_proveedor_id THEN
                    RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|La factura % pertenece a otro proveedor', COALESCE(v_fac.folio, v_fac.id::text);
                END IF;
                IF UPPER(COALESCE(v_fac.moneda, 'MXN')) <> v_moneda THEN
                    RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La factura % está en % y el pago es en %', COALESCE(v_fac.folio, v_fac.id::text), v_fac.moneda, v_moneda;
                END IF;

                v_res := registrar_pago_factura(
                    p_org, v_fac.id, p_fecha, v_ap.monto,
                    CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
                    v_forma, p_referencia, NULL, p_notas, NULL
                );

                IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                    RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago a la factura');
                END IF;

                v_pf_id := (v_res->>'pago_id')::UUID;
                UPDATE pagos_factura SET pago_proveedor_id = v_pago_prov_id WHERE id = v_pf_id AND organizacion_id = p_org;

                v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                    jsonb_build_object('pago_factura_id', v_pf_id, 'factura_id', v_fac.id, 'folio', v_fac.folio, 'monto', v_ap.monto)
                );
            END LOOP;
        ELSIF COALESCE(p_aplicar_fifo, TRUE) THEN
            v_restante := v_monto;

            FOR v_fac IN
                SELECT *
                FROM facturas_proveedor
                WHERE organizacion_id = p_org
                  AND proveedor_id = p_proveedor_id
                  AND UPPER(COALESCE(moneda, 'MXN')) = v_moneda
                  AND estado <> 'cancelada'
                ORDER BY fecha_vencimiento ASC NULLS LAST, fecha_emision ASC, id ASC
                FOR UPDATE
            LOOP
                EXIT WHEN v_restante <= 0.009;

                SELECT COALESCE(SUM(monto), 0)::NUMERIC(14,2) INTO v_pagado
                FROM pagos_factura
                WHERE factura_id = v_fac.id AND organizacion_id = p_org AND anulado = false;

                SELECT COALESCE(SUM(nca.monto), 0)::NUMERIC(14,2) INTO v_notas
                FROM cxp_notas_credito_aplicaciones nca
                JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
                WHERE nca.factura_id = v_fac.id AND nca.anulada = false AND n.anulada = false;

                v_saldo := ROUND(v_fac.importe - v_pagado - v_notas, 2);

                IF COALESCE(v_saldo, 0) > 0.009 THEN
                    v_a_aplicar := ROUND(LEAST(v_restante, v_saldo), 2);
                    IF v_a_aplicar > 0 THEN
                        v_res := registrar_pago_factura(
                            p_org, v_fac.id, p_fecha, v_a_aplicar,
                            CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
                            v_forma, p_referencia, NULL, p_notas, NULL
                        );

                        IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                            RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago FIFO');
                        END IF;

                        v_pf_id := (v_res->>'pago_id')::UUID;
                        UPDATE pagos_factura SET pago_proveedor_id = v_pago_prov_id WHERE id = v_pf_id AND organizacion_id = p_org;

                        v_aplicado := ROUND(v_aplicado + v_a_aplicar, 2);
                        v_restante := ROUND(v_restante - v_a_aplicar, 2);
                        v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                            jsonb_build_object('pago_factura_id', v_pf_id, 'factura_id', v_fac.id, 'folio', v_fac.folio, 'monto', v_a_aplicar)
                        );
                    END IF;
                END IF;
            END LOOP;
        END IF;

        RETURN jsonb_build_object(
            'exito', true,
            'pago_proveedor_id', v_pago_prov_id,
            'monto', v_monto,
            'moneda', v_moneda,
            'monto_aplicado', v_aplicado,
            'saldo_a_favor', GREATEST(0, ROUND(v_monto - v_aplicado, 2)),
            'aplicaciones', v_aplicaciones_out
        );
    EXCEPTION
        WHEN unique_violation THEN
            RETURN jsonb_build_object('exito', false, 'error', 'duplicado', 'mensaje', 'Ya existe un pago activo con el mismo proveedor, fecha, monto y referencia');
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object('exito', false, 'error', COALESCE(v_err_parts[2], 'error_validacion'), 'mensaje', COALESCE(v_err_parts[3], SQLERRM));
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

-- ============================================================================
-- A.4. RPCs atómicas para Notas de Crédito (registrar, aplicar a mano y cancelar)
-- ============================================================================
CREATE OR REPLACE FUNCTION registrar_nota_credito(
    p_org UUID,
    p_proveedor_id UUID,
    p_tipo TEXT,
    p_tipo_relacion TEXT,
    p_fecha DATE,
    p_folio TEXT,
    p_serie TEXT,
    p_moneda TEXT,
    p_importe NUMERIC,
    p_uuid_fiscal TEXT DEFAULT NULL,
    p_rfc_emisor TEXT DEFAULT NULL,
    p_nombre_emisor TEXT DEFAULT NULL,
    p_rfc_receptor TEXT DEFAULT NULL,
    p_xml_contenido TEXT DEFAULT NULL,
    p_notas TEXT DEFAULT NULL,
    p_aplicaciones JSONB DEFAULT NULL,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_importe NUMERIC(14,2);
    v_moneda TEXT;
    v_tipo TEXT;
    v_uuid TEXT;
    v_nota_id UUID;
    v_ap RECORD;
    v_fac RECORD;
    v_prov_efectivo UUID := p_proveedor_id;
    v_pagado NUMERIC(14,2);
    v_notas_prev NUMERIC(14,2);
    v_saldo NUMERIC(14,2);
    v_suma_ap NUMERIC(14,2) := 0;
    v_ap_id UUID;
    v_num_partidas INTEGER;
    v_monto_rest NUMERIC(14,2);
    v_partida RECORD;
    v_asignar NUMERIC(14,2);
    v_aplicaciones_out JSONB := '[]'::jsonb;
    v_err_parts TEXT[];
BEGIN
    v_importe := ROUND(COALESCE(p_importe, 0), 2);
    IF v_importe <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'importe_invalido', 'mensaje', 'El importe de la nota debe ser mayor a 0');
    END IF;

    IF p_fecha IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'fecha_invalida', 'mensaje', 'La fecha de la nota es obligatoria');
    END IF;

    v_moneda := UPPER(COALESCE(NULLIF(BTRIM(p_moneda), ''), 'MXN'));
    IF v_moneda NOT IN ('MXN', 'USD') THEN
        RETURN jsonb_build_object('exito', false, 'error', 'moneda_invalida', 'mensaje', 'La moneda debe ser MXN o USD');
    END IF;

    v_tipo := LOWER(COALESCE(NULLIF(BTRIM(p_tipo), ''), 'nota_credito'));
    IF v_tipo NOT IN ('nota_credito', 'descuento', 'devolucion') THEN
        RETURN jsonb_build_object('exito', false, 'error', 'tipo_invalido', 'mensaje', 'Tipo inválido (usa nota_credito, descuento o devolucion)');
    END IF;

    v_uuid := NULLIF(UPPER(BTRIM(COALESCE(p_uuid_fiscal, ''))), '');

    BEGIN
        IF p_proveedor_id IS NOT NULL THEN
            IF NOT EXISTS (SELECT 1 FROM proveedores WHERE id = p_proveedor_id AND organizacion_id = p_org) THEN
                RAISE EXCEPTION 'CXP_ERR|proveedor_no_encontrado|Proveedor no encontrado en la organización';
            END IF;
        END IF;

        INSERT INTO cxp_notas_credito (
            organizacion_id, proveedor_id, tipo, tipo_relacion, fecha,
            serie, folio, moneda, importe, uuid_fiscal,
            rfc_emisor, nombre_emisor, rfc_receptor, xml_contenido, notas, usuario_id
        ) VALUES (
            p_org, p_proveedor_id, v_tipo, NULLIF(BTRIM(p_tipo_relacion), ''), p_fecha,
            NULLIF(BTRIM(p_serie), ''), NULLIF(BTRIM(p_folio), ''), v_moneda, v_importe, v_uuid,
            NULLIF(UPPER(BTRIM(COALESCE(p_rfc_emisor, ''))), ''),
            NULLIF(BTRIM(p_nombre_emisor), ''),
            NULLIF(UPPER(BTRIM(COALESCE(p_rfc_receptor, ''))), ''),
            p_xml_contenido, NULLIF(BTRIM(p_notas), ''), p_usuario_id
        )
        RETURNING id INTO v_nota_id;

        IF p_aplicaciones IS NOT NULL AND jsonb_typeof(p_aplicaciones) = 'array' AND jsonb_array_length(p_aplicaciones) > 0 THEN
            FOR v_ap IN
                SELECT
                    (elem->>'factura_id')::UUID AS factura_id,
                    ROUND(COALESCE((elem->>'monto')::NUMERIC, 0), 2) AS monto
                FROM jsonb_array_elements(p_aplicaciones) AS elem
            LOOP
                IF v_ap.factura_id IS NULL OR v_ap.monto <= 0 THEN
                    RAISE EXCEPTION 'CXP_ERR|aplicacion_invalida|Cada aplicación requiere factura_id y monto mayor a 0';
                END IF;

                v_suma_ap := ROUND(v_suma_ap + v_ap.monto, 2);
                IF v_suma_ap > v_importe + 0.001 THEN
                    RAISE EXCEPTION 'CXP_ERR|excede_importe_nota|La suma aplicada (%) excede el importe de la nota (%)', v_suma_ap, v_importe;
                END IF;

                SELECT * INTO v_fac
                FROM facturas_proveedor
                WHERE id = v_ap.factura_id AND organizacion_id = p_org
                FOR UPDATE;

                IF v_fac.id IS NULL THEN
                    RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Factura no encontrada en la organización';
                END IF;
                IF v_fac.estado = 'cancelada' THEN
                    RAISE EXCEPTION 'CXP_ERR|cancelada|No se puede aplicar una nota a una factura cancelada';
                END IF;
                -- D3: Si la nota venía sin proveedor, tomar el de las facturas y exigir que todas sean del mismo proveedor
                IF v_prov_efectivo IS NULL THEN
                    v_prov_efectivo := v_fac.proveedor_id;
                    UPDATE cxp_notas_credito
                    SET proveedor_id = v_prov_efectivo, updated_at = now()
                    WHERE id = v_nota_id AND organizacion_id = p_org;
                ELSIF v_fac.proveedor_id <> v_prov_efectivo THEN
                    RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|Todas las facturas aplicadas a una nota deben pertenecer al mismo proveedor (%)', COALESCE(v_fac.folio, v_fac.id::text);
                END IF;
                IF UPPER(COALESCE(v_fac.moneda, 'MXN')) <> v_moneda THEN
                    RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La factura % está en % y la nota es en %', COALESCE(v_fac.folio, v_fac.id::text), v_fac.moneda, v_moneda;
                END IF;

                SELECT COALESCE(SUM(monto), 0)::NUMERIC(14,2) INTO v_pagado
                FROM pagos_factura
                WHERE factura_id = v_fac.id AND organizacion_id = p_org AND anulado = false;

                SELECT COALESCE(SUM(nca.monto), 0)::NUMERIC(14,2) INTO v_notas_prev
                FROM cxp_notas_credito_aplicaciones nca
                JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
                WHERE nca.factura_id = v_fac.id AND nca.anulada = false AND n.anulada = false;

                v_saldo := ROUND(v_fac.importe - v_pagado - v_notas_prev, 2);

                IF v_ap.monto > v_saldo + 0.001 THEN
                    RAISE EXCEPTION 'CXP_ERR|excede_saldo|El monto de la nota (%) excede el saldo restante (%) de la factura %', v_ap.monto, v_saldo, COALESCE(v_fac.folio, v_fac.id::text);
                END IF;

                INSERT INTO cxp_notas_credito_aplicaciones (organizacion_id, nota_credito_id, factura_id, monto)
                VALUES (p_org, v_nota_id, v_fac.id, v_ap.monto)
                RETURNING id INTO v_ap_id;

                -- Repartir por partidas en orden, igual que un abono libre
                SELECT COUNT(*) INTO v_num_partidas
                FROM factura_proveedor_partidas
                WHERE factura_id = v_fac.id AND organizacion_id = p_org AND tipo IN ('concepto', 'otro_cargo');

                IF v_num_partidas > 0 THEN
                    v_monto_rest := v_ap.monto;
                    FOR v_partida IN
                        SELECT partida_id, saldo
                        FROM v_factura_partidas_saldo
                        WHERE factura_id = v_fac.id AND organizacion_id = p_org
                          AND tipo IN ('concepto', 'otro_cargo') AND saldo > 0
                        ORDER BY orden ASC, partida_id ASC
                    LOOP
                        v_asignar := LEAST(v_monto_rest, v_partida.saldo);
                        IF v_asignar > 0 THEN
                            INSERT INTO cxp_notas_credito_partidas (organizacion_id, aplicacion_id, partida_id, monto)
                            VALUES (p_org, v_ap_id, v_partida.partida_id, v_asignar);
                            v_monto_rest := ROUND(v_monto_rest - v_asignar, 2);
                        END IF;
                        EXIT WHEN v_monto_rest <= 0;
                    END LOOP;

                    IF v_monto_rest > 0 THEN
                        SELECT partida_id INTO v_partida
                        FROM v_factura_partidas_saldo
                        WHERE factura_id = v_fac.id AND organizacion_id = p_org AND tipo IN ('concepto', 'otro_cargo')
                        ORDER BY orden DESC, partida_id DESC
                        LIMIT 1;
                        IF v_partida.partida_id IS NOT NULL THEN
                            INSERT INTO cxp_notas_credito_partidas (organizacion_id, aplicacion_id, partida_id, monto)
                            VALUES (p_org, v_ap_id, v_partida.partida_id, v_monto_rest);
                        END IF;
                    END IF;
                END IF;

                v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                    jsonb_build_object('aplicacion_id', v_ap_id, 'factura_id', v_fac.id, 'folio', v_fac.folio, 'monto', v_ap.monto)
                );
            END LOOP;
        END IF;

        RETURN jsonb_build_object(
            'exito', true,
            'nota_credito_id', v_nota_id,
            'importe', v_importe,
            'monto_aplicado', v_suma_ap,
            'sin_aplicar', GREATEST(0, ROUND(v_importe - v_suma_ap, 2)),
            'aplicaciones', v_aplicaciones_out
        );
    EXCEPTION
        WHEN unique_violation THEN
            RETURN jsonb_build_object('exito', false, 'error', 'duplicado', 'mensaje', 'Esta nota de crédito (UUID) ya fue importada anteriormente');
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object('exito', false, 'error', COALESCE(v_err_parts[2], 'error_validacion'), 'mensaje', COALESCE(v_err_parts[3], SQLERRM));
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

CREATE OR REPLACE FUNCTION aplicar_nota_credito(
    p_org UUID,
    p_nota_credito_id UUID,
    p_aplicaciones JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_nota RECORD;
    v_ap RECORD;
    v_fac RECORD;
    v_pagado NUMERIC(14,2);
    v_notas_prev NUMERIC(14,2);
    v_saldo NUMERIC(14,2);
    v_suma_ap NUMERIC(14,2) := 0;
    v_ap_id UUID;
    v_num_partidas INTEGER;
    v_monto_rest NUMERIC(14,2);
    v_partida RECORD;
    v_asignar NUMERIC(14,2);
    v_aplicaciones_out JSONB := '[]'::jsonb;
    v_err_parts TEXT[];
BEGIN
    IF p_aplicaciones IS NULL OR jsonb_typeof(p_aplicaciones) <> 'array' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'aplicaciones_invalidas', 'mensaje', 'Las aplicaciones deben enviarse como una lista');
    END IF;

    BEGIN
        SELECT * INTO v_nota
        FROM cxp_notas_credito
        WHERE id = p_nota_credito_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_nota.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrada|Nota de crédito no encontrada';
        END IF;
        IF v_nota.anulada THEN
            RAISE EXCEPTION 'CXP_ERR|ya_anulada|No se puede aplicar una nota cancelada';
        END IF;

        -- Anular aplicaciones previas de esta nota dentro de la misma transacción
        UPDATE cxp_notas_credito_aplicaciones
        SET anulada = true, anulada_at = now()
        WHERE nota_credito_id = p_nota_credito_id AND organizacion_id = p_org AND anulada = false;

        FOR v_ap IN
            SELECT
                (elem->>'factura_id')::UUID AS factura_id,
                ROUND(COALESCE((elem->>'monto')::NUMERIC, 0), 2) AS monto
            FROM jsonb_array_elements(p_aplicaciones) AS elem
        LOOP
            IF v_ap.factura_id IS NULL OR v_ap.monto <= 0 THEN
                RAISE EXCEPTION 'CXP_ERR|aplicacion_invalida|Cada aplicación requiere factura_id y monto mayor a 0';
            END IF;

            v_suma_ap := ROUND(v_suma_ap + v_ap.monto, 2);
            IF v_suma_ap > v_nota.importe + 0.001 THEN
                RAISE EXCEPTION 'CXP_ERR|excede_importe_nota|La suma aplicada (%) excede el importe de la nota (%)', v_suma_ap, v_nota.importe;
            END IF;

            SELECT * INTO v_fac
            FROM facturas_proveedor
            WHERE id = v_ap.factura_id AND organizacion_id = p_org
            FOR UPDATE;

            IF v_fac.id IS NULL THEN
                RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Factura no encontrada en la organización';
            END IF;
            IF v_fac.estado = 'cancelada' THEN
                RAISE EXCEPTION 'CXP_ERR|cancelada|No se puede aplicar una nota a una factura cancelada';
            END IF;
            IF v_nota.proveedor_id IS NULL THEN
                v_nota.proveedor_id := v_fac.proveedor_id;
                UPDATE cxp_notas_credito
                SET proveedor_id = v_fac.proveedor_id, updated_at = now()
                WHERE id = p_nota_credito_id AND organizacion_id = p_org;
            ELSIF v_fac.proveedor_id <> v_nota.proveedor_id THEN
                RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|Todas las facturas aplicadas a una nota deben pertenecer al mismo proveedor';
            END IF;
            IF UPPER(COALESCE(v_fac.moneda, 'MXN')) <> UPPER(COALESCE(v_nota.moneda, 'MXN')) THEN
                RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La moneda de la factura no coincide con la nota';
            END IF;

            SELECT COALESCE(SUM(monto), 0)::NUMERIC(14,2) INTO v_pagado
            FROM pagos_factura
            WHERE factura_id = v_fac.id AND organizacion_id = p_org AND anulado = false;

            SELECT COALESCE(SUM(nca.monto), 0)::NUMERIC(14,2) INTO v_notas_prev
            FROM cxp_notas_credito_aplicaciones nca
            JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
            WHERE nca.factura_id = v_fac.id AND nca.anulada = false AND n.anulada = false;

            v_saldo := ROUND(v_fac.importe - v_pagado - v_notas_prev, 2);

            IF v_ap.monto > v_saldo + 0.001 THEN
                RAISE EXCEPTION 'CXP_ERR|excede_saldo|El monto de la nota (%) excede el saldo restante (%) de la factura %', v_ap.monto, v_saldo, COALESCE(v_fac.folio, v_fac.id::text);
            END IF;

            INSERT INTO cxp_notas_credito_aplicaciones (organizacion_id, nota_credito_id, factura_id, monto)
            VALUES (p_org, p_nota_credito_id, v_fac.id, v_ap.monto)
            RETURNING id INTO v_ap_id;

            SELECT COUNT(*) INTO v_num_partidas
            FROM factura_proveedor_partidas
            WHERE factura_id = v_fac.id AND organizacion_id = p_org AND tipo IN ('concepto', 'otro_cargo');

            IF v_num_partidas > 0 THEN
                v_monto_rest := v_ap.monto;
                FOR v_partida IN
                    SELECT partida_id, saldo
                    FROM v_factura_partidas_saldo
                    WHERE factura_id = v_fac.id AND organizacion_id = p_org
                      AND tipo IN ('concepto', 'otro_cargo') AND saldo > 0
                    ORDER BY orden ASC, partida_id ASC
                LOOP
                    v_asignar := LEAST(v_monto_rest, v_partida.saldo);
                    IF v_asignar > 0 THEN
                        INSERT INTO cxp_notas_credito_partidas (organizacion_id, aplicacion_id, partida_id, monto)
                        VALUES (p_org, v_ap_id, v_partida.partida_id, v_asignar);
                        v_monto_rest := ROUND(v_monto_rest - v_asignar, 2);
                    END IF;
                    EXIT WHEN v_monto_rest <= 0;
                END LOOP;

                IF v_monto_rest > 0 THEN
                    SELECT partida_id INTO v_partida
                    FROM v_factura_partidas_saldo
                    WHERE factura_id = v_fac.id AND organizacion_id = p_org AND tipo IN ('concepto', 'otro_cargo')
                    ORDER BY orden DESC, partida_id DESC
                    LIMIT 1;
                    IF v_partida.partida_id IS NOT NULL THEN
                        INSERT INTO cxp_notas_credito_partidas (organizacion_id, aplicacion_id, partida_id, monto)
                        VALUES (p_org, v_ap_id, v_partida.partida_id, v_monto_rest);
                    END IF;
                END IF;
            END IF;

            v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                jsonb_build_object('aplicacion_id', v_ap_id, 'factura_id', v_fac.id, 'folio', v_fac.folio, 'monto', v_ap.monto)
            );
        END LOOP;

        UPDATE cxp_notas_credito SET updated_at = now() WHERE id = p_nota_credito_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'nota_credito_id', p_nota_credito_id,
            'monto_aplicado', v_suma_ap,
            'sin_aplicar', GREATEST(0, ROUND(v_nota.importe - v_suma_ap, 2)),
            'aplicaciones', v_aplicaciones_out
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object('exito', false, 'error', COALESCE(v_err_parts[2], 'error_validacion'), 'mensaje', COALESCE(v_err_parts[3], SQLERRM));
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

CREATE OR REPLACE FUNCTION cancelar_nota_credito(
    p_org UUID,
    p_nota_credito_id UUID,
    p_motivo TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_motivo TEXT;
    v_nota RECORD;
    v_count INTEGER := 0;
BEGIN
    v_motivo := BTRIM(COALESCE(p_motivo, ''));
    IF v_motivo = '' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'motivo_requerido', 'mensaje', 'El motivo de cancelación es obligatorio');
    END IF;

    SELECT * INTO v_nota
    FROM cxp_notas_credito
    WHERE id = p_nota_credito_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_nota.id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'no_encontrada', 'mensaje', 'Nota de crédito no encontrada');
    END IF;
    IF v_nota.anulada THEN
        RETURN jsonb_build_object('exito', false, 'error', 'ya_anulada', 'mensaje', 'La nota de crédito ya fue cancelada');
    END IF;

    UPDATE cxp_notas_credito_aplicaciones
    SET anulada = true, anulada_at = now()
    WHERE nota_credito_id = p_nota_credito_id AND organizacion_id = p_org AND anulada = false;
    GET DIAGNOSTICS v_count = ROW_COUNT;

    UPDATE cxp_notas_credito
    SET anulada = true,
        anulada_motivo = v_motivo,
        anulada_at = now(),
        updated_at = now()
    WHERE id = p_nota_credito_id AND organizacion_id = p_org;

    RETURN jsonb_build_object(
        'exito', true,
        'nota_credito_id', p_nota_credito_id,
        'aplicaciones_canceladas', v_count
    );
END;
$$;

-- ============================================================================
-- C.2. RPC atómica para convertir Nota de Remisión a Factura CFDI conservando pagos
--      Soporta igual importe o importe mayor (ej. + IVA) y reasigna pagos a nuevas partidas.
-- ============================================================================
CREATE OR REPLACE FUNCTION convertir_nota_remision_a_factura(
    p_org UUID,
    p_factura_id UUID,
    p_folio TEXT,
    p_fecha_emision DATE,
    p_moneda TEXT,
    p_importe NUMERIC,
    p_uuid_fiscal TEXT,
    p_subtotal NUMERIC,
    p_descuento NUMERIC,
    p_impuestos_trasladados NUMERIC,
    p_impuestos_retenidos NUMERIC,
    p_partidas JSONB,
    p_cfdi JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_fac RECORD;
    v_uuid TEXT;
    v_importe NUMERIC(14,2);
    v_pagado NUMERIC(14,2);
    v_notas NUMERIC(14,2);
    v_partida RECORD;
    v_orden INTEGER := 0;
    v_pago RECORD;
    v_nc_ap RECORD;
    v_rest NUMERIC(14,2);
    v_p_saldo RECORD;
    v_asig NUMERIC(14,2);
    v_err_parts TEXT[];
BEGIN
    v_importe := ROUND(COALESCE(p_importe, 0), 2);
    v_uuid := NULLIF(UPPER(BTRIM(COALESCE(p_uuid_fiscal, ''))), '');

    IF v_importe <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'importe_invalido', 'mensaje', 'El importe del CFDI debe ser mayor a 0');
    END IF;
    IF v_uuid IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'uuid_requerido', 'mensaje', 'El UUID fiscal del CFDI es obligatorio');
    END IF;

    BEGIN
        SELECT * INTO v_fac
        FROM facturas_proveedor
        WHERE id = p_factura_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_fac.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Nota de remisión no encontrada';
        END IF;
        IF v_fac.estado = 'cancelada' THEN
            RAISE EXCEPTION 'CXP_ERR|cancelada|No se puede convertir un documento cancelado';
        END IF;
        IF v_fac.uuid_fiscal IS NOT NULL AND BTRIM(v_fac.uuid_fiscal) <> '' THEN
            RAISE EXCEPTION 'CXP_ERR|ya_tiene_cfdi|Este documento ya tiene un UUID fiscal asociado';
        END IF;
        IF EXISTS (
            SELECT 1 FROM facturas_proveedor
            WHERE organizacion_id = p_org AND UPPER(uuid_fiscal) = v_uuid AND id <> p_factura_id
        ) THEN
            RAISE EXCEPTION 'CXP_ERR|uuid_duplicado|Ya existe otra factura con el UUID %', v_uuid;
        END IF;
        IF UPPER(COALESCE(p_moneda, v_fac.moneda)) <> UPPER(COALESCE(v_fac.moneda, 'MXN')) THEN
            RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La moneda del XML (%) no coincide con la de la nota (%)', p_moneda, v_fac.moneda;
        END IF;

        SELECT COALESCE(SUM(monto), 0)::NUMERIC(14,2) INTO v_pagado
        FROM pagos_factura
        WHERE factura_id = p_factura_id AND organizacion_id = p_org AND anulado = false;

        SELECT COALESCE(SUM(nca.monto), 0)::NUMERIC(14,2) INTO v_notas
        FROM cxp_notas_credito_aplicaciones nca
        JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
        WHERE nca.factura_id = p_factura_id AND nca.anulada = false AND n.anulada = false;

        IF v_importe < (v_pagado + v_notas) - 0.001 THEN
            RAISE EXCEPTION 'CXP_ERR|importe_menor_que_pagado|El importe del XML (%) es menor a lo ya pagado/acreditado (%)', v_importe, (v_pagado + v_notas);
        END IF;

        -- 1. Actualizar el mismo registro (conserva su ID y todos sus pagos)
        UPDATE facturas_proveedor
        SET tipo_documento = 'factura',
            folio = COALESCE(NULLIF(BTRIM(p_folio), ''), folio),
            fecha_emision = COALESCE(p_fecha_emision, fecha_emision),
            importe = v_importe,
            uuid_fiscal = v_uuid,
            subtotal = COALESCE(p_subtotal, v_importe),
            descuento = COALESCE(p_descuento, 0),
            impuestos_trasladados = COALESCE(p_impuestos_trasladados, 0),
            impuestos_retenidos = COALESCE(p_impuestos_retenidos, 0),
            updated_at = timezone('utc', now())
        WHERE id = p_factura_id AND organizacion_id = p_org;

        -- 2. Reemplazar partidas y reasignar pagos/notas vigentes en la misma transacción
        IF p_partidas IS NOT NULL AND jsonb_typeof(p_partidas) = 'array' AND jsonb_array_length(p_partidas) > 0 THEN
            DELETE FROM pagos_factura_partidas
            WHERE organizacion_id = p_org
              AND pago_id IN (SELECT id FROM pagos_factura WHERE factura_id = p_factura_id AND organizacion_id = p_org);

            DELETE FROM cxp_notas_credito_partidas
            WHERE organizacion_id = p_org
              AND aplicacion_id IN (SELECT id FROM cxp_notas_credito_aplicaciones WHERE factura_id = p_factura_id AND organizacion_id = p_org);

            DELETE FROM factura_proveedor_partidas
            WHERE factura_id = p_factura_id AND organizacion_id = p_org;

            FOR v_partida IN
                SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                    tipo TEXT,
                    descripcion TEXT,
                    cantidad NUMERIC,
                    precio_unitario NUMERIC,
                    importe NUMERIC,
                    tasa_o_cuota NUMERIC,
                    clave_sat TEXT,
                    clave_unidad TEXT
                )
            LOOP
                v_orden := v_orden + 1;
                INSERT INTO factura_proveedor_partidas (
                    organizacion_id, factura_id, tipo, descripcion, cantidad,
                    precio_unitario, importe, tasa_o_cuota, clave_sat, clave_unidad, orden
                ) VALUES (
                    p_org, p_factura_id, COALESCE(v_partida.tipo, 'concepto'),
                    COALESCE(v_partida.descripcion, 'Partida'),
                    COALESCE(v_partida.cantidad, 1),
                    COALESCE(v_partida.precio_unitario, 0),
                    ROUND(COALESCE(v_partida.importe, 0), 2),
                    v_partida.tasa_o_cuota, v_partida.clave_sat, v_partida.clave_unidad, v_orden
                );
            END LOOP;

            -- Reasignar pagos vigentes a las nuevas partidas en orden
            FOR v_pago IN
                SELECT id, monto
                FROM pagos_factura
                WHERE factura_id = p_factura_id AND organizacion_id = p_org AND anulado = false
                ORDER BY fecha_pago ASC, created_at ASC, id ASC
            LOOP
                v_rest := ROUND(v_pago.monto, 2);
                FOR v_p_saldo IN
                    SELECT partida_id, saldo
                    FROM v_factura_partidas_saldo
                    WHERE factura_id = p_factura_id AND organizacion_id = p_org
                      AND tipo IN ('concepto', 'otro_cargo') AND saldo > 0
                    ORDER BY orden ASC, partida_id ASC
                LOOP
                    v_asig := LEAST(v_rest, v_p_saldo.saldo);
                    IF v_asig > 0 THEN
                        INSERT INTO pagos_factura_partidas (organizacion_id, pago_id, partida_id, monto)
                        VALUES (p_org, v_pago.id, v_p_saldo.partida_id, v_asig);
                        v_rest := ROUND(v_rest - v_asig, 2);
                    END IF;
                    EXIT WHEN v_rest <= 0;
                END LOOP;
            END LOOP;

            -- Reasignar notas de crédito vigentes a las nuevas partidas en orden
            FOR v_nc_ap IN
                SELECT nca.id, nca.monto
                FROM cxp_notas_credito_aplicaciones nca
                JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
                WHERE nca.factura_id = p_factura_id AND nca.organizacion_id = p_org
                  AND nca.anulada = false AND n.anulada = false
                ORDER BY nca.created_at ASC, nca.id ASC
            LOOP
                v_rest := ROUND(v_nc_ap.monto, 2);
                FOR v_p_saldo IN
                    SELECT partida_id, saldo
                    FROM v_factura_partidas_saldo
                    WHERE factura_id = p_factura_id AND organizacion_id = p_org
                      AND tipo IN ('concepto', 'otro_cargo') AND saldo > 0
                    ORDER BY orden ASC, partida_id ASC
                LOOP
                    v_asig := LEAST(v_rest, v_p_saldo.saldo);
                    IF v_asig > 0 THEN
                        INSERT INTO cxp_notas_credito_partidas (organizacion_id, aplicacion_id, partida_id, monto)
                        VALUES (p_org, v_nc_ap.id, v_p_saldo.partida_id, v_asig);
                        v_rest := ROUND(v_rest - v_asig, 2);
                    END IF;
                    EXIT WHEN v_rest <= 0;
                END LOOP;
            END LOOP;
        END IF;

        -- 3. Guardar registro CFDI
        IF p_cfdi IS NOT NULL THEN
            INSERT INTO facturas_proveedor_cfdi (
                organizacion_id, factura_id, uuid_fiscal, version,
                rfc_emisor, nombre_emisor, rfc_receptor, serie, folio,
                fecha_emision, moneda, tipo_cambio, subtotal, descuento,
                impuestos_trasladados, impuestos_retenidos, total,
                metodo_pago, forma_pago, xml_contenido
            ) VALUES (
                p_org, p_factura_id, v_uuid, COALESCE(p_cfdi->>'version', '4.0'),
                UPPER(COALESCE(p_cfdi->>'rfc_emisor', '')),
                COALESCE(p_cfdi->>'nombre_emisor', 'PROVEEDOR'),
                UPPER(COALESCE(p_cfdi->>'rfc_receptor', '')),
                p_cfdi->>'serie', p_cfdi->>'folio',
                COALESCE((p_cfdi->>'fecha_emision')::timestamptz, timezone('utc', now())),
                COALESCE(p_cfdi->>'moneda', v_fac.moneda),
                COALESCE((p_cfdi->>'tipo_cambio')::numeric, 1.0),
                COALESCE((p_cfdi->>'subtotal')::numeric, p_subtotal, v_importe),
                COALESCE((p_cfdi->>'descuento')::numeric, p_descuento, 0),
                COALESCE((p_cfdi->>'impuestos_trasladados')::numeric, p_impuestos_trasladados, 0),
                COALESCE((p_cfdi->>'impuestos_retenidos')::numeric, p_impuestos_retenidos, 0),
                v_importe, p_cfdi->>'metodo_pago', p_cfdi->>'forma_pago',
                COALESCE(p_cfdi->>'xml_contenido', '')
            )
            ON CONFLICT (organizacion_id, uuid_fiscal) DO NOTHING;
        END IF;

        RETURN jsonb_build_object(
            'exito', true,
            'factura_id', p_factura_id,
            'importe_anterior', v_fac.importe,
            'importe_nuevo', v_importe,
            'diferencia_importe', ROUND(v_importe - v_fac.importe, 2),
            'pagado_conservado', v_pagado,
            'saldo_actual', ROUND(v_importe - v_pagado - v_notas, 2),
            'partidas_guardadas', v_orden
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object('exito', false, 'error', COALESCE(v_err_parts[2], 'error_validacion'), 'mensaje', COALESCE(v_err_parts[3], SQLERRM));
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

-- ============================================================================
-- D1 y D2 (Ronda 2): Actualizar guardar_factura_con_partidas para contemplar
-- notas de crédito activas y anuladas en candados de importe/moneda/proveedor y partidas.
-- ============================================================================
CREATE OR REPLACE FUNCTION guardar_factura_con_partidas(
    p_organizacion_id UUID,
    p_factura_id UUID,
    p_proveedor_id UUID,
    p_folio TEXT,
    p_sucursal TEXT,
    p_fecha_emision DATE,
    p_dias_credito INTEGER,
    p_fecha_vencimiento DATE,
    p_moneda TEXT,
    p_importe NUMERIC,
    p_tipo_cambio_emision NUMERIC,
    p_concepto TEXT,
    p_uuid_fiscal TEXT,
    p_subtotal NUMERIC,
    p_descuento NUMERIC,
    p_impuestos_trasladados NUMERIC,
    p_impuestos_retenidos NUMERIC,
    p_partidas JSONB,
    p_cfdi JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_factura_id UUID := p_factura_id;
    v_factura RECORD;
    v_total_pagado NUMERIC(14,2) := 0;
    v_total_notas NUMERIC(14,2) := 0;
    v_total_aplicado NUMERIC(14,2) := 0;
    v_pagos_asignados_activos INTEGER := 0;
    v_notas_asignadas_activas INTEGER := 0;
    v_importe_redondeado NUMERIC(14,2);
    v_uuid_norm TEXT := NULL;
    v_suma_partidas NUMERIC(14,2) := 0;
    v_partida RECORD;
    v_orden INTEGER := 0;
    v_hay_partidas BOOLEAN := false;
    v_partidas_identicas BOOLEAN := false;
BEGIN
    v_importe_redondeado := round(p_importe, 2);

    IF v_importe_redondeado <= 0 THEN
        RAISE EXCEPTION 'importe_invalido: El importe de la factura debe ser mayor a 0'
            USING ERRCODE = '22003';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM proveedores
        WHERE id = p_proveedor_id AND organizacion_id = p_organizacion_id
    ) THEN
        RAISE EXCEPTION 'proveedor_no_encontrado: El proveedor no existe o no pertenece a la organización'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_uuid_fiscal IS NOT NULL AND TRIM(p_uuid_fiscal) <> '' THEN
        v_uuid_norm := UPPER(TRIM(p_uuid_fiscal));
        IF EXISTS (
            SELECT 1 FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND uuid_fiscal = v_uuid_norm
              AND (v_factura_id IS NULL OR id <> v_factura_id)
        ) THEN
            RAISE EXCEPTION 'uuid_fiscal_duplicado: Ya existe una factura registrada con el UUID % en esta organización', v_uuid_norm
                USING ERRCODE = '23505';
        END IF;
    END IF;

    IF v_factura_id IS NOT NULL THEN
        SELECT * INTO v_factura
        FROM facturas_proveedor
        WHERE id = v_factura_id AND organizacion_id = p_organizacion_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'factura_no_encontrada: La factura con ID % no existe o no pertenece a la organización', v_factura_id
                USING ERRCODE = 'P0002';
        END IF;

        IF v_factura.estado = 'cancelada' THEN
            RAISE EXCEPTION 'factura_cancelada: No se puede modificar una factura que ya ha sido cancelada'
                USING ERRCODE = '23514';
        END IF;

        SELECT COALESCE(SUM(round(monto, 2)), 0) INTO v_total_pagado
        FROM pagos_factura
        WHERE factura_id = v_factura_id
          AND organizacion_id = p_organizacion_id
          AND anulado = false;

        SELECT COALESCE(SUM(round(nca.monto, 2)), 0) INTO v_total_notas
        FROM cxp_notas_credito_aplicaciones nca
        JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
        WHERE nca.factura_id = v_factura_id
          AND nca.organizacion_id = p_organizacion_id
          AND nca.anulada = false
          AND n.anulada = false;

        v_total_aplicado := round(v_total_pagado + v_total_notas, 2);

        -- D2: Reglas de inmutabilidad si la factura tiene pagos o notas de crédito vigentes
        IF v_total_aplicado > 0 THEN
            IF p_moneda <> v_factura.moneda THEN
                RAISE EXCEPTION 'no_se_puede_cambiar_moneda_con_pagos: No se puede cambiar la moneda de una factura que ya cuenta con pagos o notas de crédito aplicados'
                    USING ERRCODE = '23514';
            END IF;
            IF p_proveedor_id <> v_factura.proveedor_id THEN
                RAISE EXCEPTION 'no_se_puede_cambiar_proveedor_con_pagos: No se puede cambiar el proveedor de una factura que ya cuenta con pagos o notas de crédito aplicados'
                    USING ERRCODE = '23514';
            END IF;
            IF v_importe_redondeado < v_total_aplicado THEN
                RAISE EXCEPTION 'nuevo_total_menor_que_pagado: El nuevo importe (%) no puede ser menor al monto ya pagado y acreditado (%)',
                    v_importe_redondeado, v_total_aplicado
                    USING ERRCODE = '23514';
            END IF;

            SELECT COUNT(*) INTO v_pagos_asignados_activos
            FROM pagos_factura_partidas pfp
            JOIN pagos_factura pf ON pf.id = pfp.pago_id
            WHERE pf.factura_id = v_factura_id
              AND pf.organizacion_id = p_organizacion_id
              AND pf.anulado = false;

            SELECT COUNT(*) INTO v_notas_asignadas_activas
            FROM cxp_notas_credito_partidas ncp
            JOIN cxp_notas_credito_aplicaciones nca ON nca.id = ncp.aplicacion_id
            JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
            WHERE nca.factura_id = v_factura_id
              AND nca.organizacion_id = p_organizacion_id
              AND nca.anulada = false
              AND n.anulada = false;

            -- D1: Tratar notas activas igual que pagos activos al modificar partidas
            IF (v_pagos_asignados_activos > 0 OR v_notas_asignadas_activas > 0) AND p_partidas IS NOT NULL THEN
                IF jsonb_typeof(p_partidas) <> 'array' THEN
                    IF v_notas_asignadas_activas > 0 THEN
                        RAISE EXCEPTION 'notas_asignadas_activas: Cancela las notas de crédito aplicadas antes de modificar las partidas'
                            USING ERRCODE = '23514';
                    END IF;
                    RAISE EXCEPTION 'pagos_asignados_activos: Anula los pagos asignados antes de modificar las partidas'
                        USING ERRCODE = '23514';
                END IF;

                WITH entrantes AS (
                    SELECT
                        row_number() OVER () AS pos,
                        COALESCE(x.tipo, 'concepto') AS tipo,
                        COALESCE(x.cantidad, 1)::NUMERIC AS cantidad,
                        COALESCE(x.precio_unitario, 0)::NUMERIC AS precio_unitario,
                        round(COALESCE(x.importe, 0), 2) AS importe
                    FROM jsonb_to_recordset(p_partidas) AS x(
                        tipo TEXT,
                        cantidad NUMERIC,
                        precio_unitario NUMERIC,
                        importe NUMERIC
                    )
                ),
                existentes AS (
                    SELECT
                        row_number() OVER (ORDER BY orden ASC, id ASC) AS pos,
                        tipo,
                        cantidad,
                        precio_unitario,
                        round(importe, 2) AS importe
                    FROM factura_proveedor_partidas
                    WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id
                )
                SELECT
                    ((SELECT COUNT(*) FROM entrantes) = (SELECT COUNT(*) FROM existentes))
                    AND NOT EXISTS (
                        SELECT 1
                        FROM entrantes en
                        FULL OUTER JOIN existentes ex ON ex.pos = en.pos
                        WHERE en.pos IS NULL
                           OR ex.pos IS NULL
                           OR en.tipo IS DISTINCT FROM ex.tipo
                           OR en.cantidad IS DISTINCT FROM ex.cantidad
                           OR en.precio_unitario IS DISTINCT FROM ex.precio_unitario
                           OR en.importe IS DISTINCT FROM ex.importe
                    )
                INTO v_partidas_identicas;

                IF NOT v_partidas_identicas THEN
                    IF v_notas_asignadas_activas > 0 THEN
                        RAISE EXCEPTION 'notas_asignadas_activas: Cancela las notas de crédito aplicadas antes de modificar las partidas'
                            USING ERRCODE = '23514';
                    END IF;
                    RAISE EXCEPTION 'pagos_asignados_activos: Anula los pagos asignados antes de modificar las partidas'
                        USING ERRCODE = '23514';
                END IF;
            END IF;
        END IF;
    END IF;

    IF p_partidas IS NOT NULL AND jsonb_typeof(p_partidas) = 'array' AND jsonb_array_length(p_partidas) > 0 THEN
        v_hay_partidas := true;
        FOR v_partida IN
            SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                tipo TEXT,
                descripcion TEXT,
                cantidad NUMERIC,
                precio_unitario NUMERIC,
                importe NUMERIC,
                tasa_o_cuota NUMERIC,
                clave_sat TEXT,
                clave_unidad TEXT
            )
        LOOP
            IF v_partida.tipo IN ('concepto', 'impuesto_trasladado', 'otro_cargo') THEN
                v_suma_partidas := v_suma_partidas + round(COALESCE(v_partida.importe, 0), 2);
            ELSIF v_partida.tipo IN ('descuento', 'retencion') THEN
                v_suma_partidas := v_suma_partidas - round(COALESCE(v_partida.importe, 0), 2);
            END IF;
        END LOOP;

        IF abs(v_importe_redondeado - v_suma_partidas) > 0.01 THEN
            RAISE EXCEPTION 'importe_no_cuadra: El importe de la factura (%) no coincide con la suma neta de las partidas (%)',
                v_importe_redondeado, v_suma_partidas
                USING ERRCODE = '22000',
                      DETAIL = format('Importe factura: %s, Suma calculada de partidas: %s', v_importe_redondeado, v_suma_partidas);
        END IF;
    END IF;

    IF v_factura_id IS NOT NULL THEN
        UPDATE facturas_proveedor
        SET proveedor_id = p_proveedor_id,
            folio = p_folio,
            sucursal = p_sucursal,
            fecha_emision = p_fecha_emision,
            dias_credito = COALESCE(p_dias_credito, 30),
            fecha_vencimiento = p_fecha_vencimiento,
            moneda = p_moneda,
            importe = v_importe_redondeado,
            tipo_cambio_emision = p_tipo_cambio_emision,
            concepto = p_concepto,
            uuid_fiscal = v_uuid_norm,
            subtotal = p_subtotal,
            descuento = COALESCE(p_descuento, 0),
            impuestos_trasladados = COALESCE(p_impuestos_trasladados, 0),
            impuestos_retenidos = COALESCE(p_impuestos_retenidos, 0),
            updated_at = timezone('utc', now())
        WHERE id = v_factura_id
          AND organizacion_id = p_organizacion_id;

        IF v_partidas_identicas THEN
            UPDATE factura_proveedor_partidas fpp
            SET descripcion = COALESCE(en.descripcion, fpp.descripcion),
                tasa_o_cuota = en.tasa_o_cuota,
                clave_sat = en.clave_sat,
                clave_unidad = en.clave_unidad
            FROM (
                SELECT
                    row_number() OVER () AS pos,
                    descripcion,
                    tasa_o_cuota,
                    clave_sat,
                    clave_unidad
                FROM jsonb_to_recordset(p_partidas) AS x(
                    descripcion TEXT,
                    tasa_o_cuota NUMERIC,
                    clave_sat TEXT,
                    clave_unidad TEXT
                )
            ) en
            JOIN (
                SELECT
                    id,
                    row_number() OVER (ORDER BY orden ASC, id ASC) AS pos
                FROM factura_proveedor_partidas
                WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id
            ) ex ON ex.pos = en.pos
            WHERE fpp.id = ex.id;

            SELECT COUNT(*) INTO v_orden
            FROM factura_proveedor_partidas
            WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id;
        ELSIF p_partidas IS NOT NULL THEN
            -- 1. Limpiar asignaciones de pagos anulados
            DELETE FROM pagos_factura_partidas
            WHERE organizacion_id = p_organizacion_id
              AND pago_id IN (
                  SELECT id FROM pagos_factura
                  WHERE factura_id = v_factura_id
                    AND organizacion_id = p_organizacion_id
                    AND anulado = true
              );

            -- 2. D1: Limpiar asignaciones de notas de crédito anuladas para no violar FK ON DELETE RESTRICT
            DELETE FROM cxp_notas_credito_partidas
            WHERE organizacion_id = p_organizacion_id
              AND aplicacion_id IN (
                  SELECT nca.id
                  FROM cxp_notas_credito_aplicaciones nca
                  JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
                  WHERE nca.factura_id = v_factura_id
                    AND nca.organizacion_id = p_organizacion_id
                    AND (nca.anulada = true OR n.anulada = true)
              );

            -- 3. Borrar partidas existentes
            DELETE FROM factura_proveedor_partidas
            WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id;
        END IF;
    ELSE
        INSERT INTO facturas_proveedor (
            organizacion_id, proveedor_id, folio, sucursal, fecha_emision,
            dias_credito, fecha_vencimiento, moneda, importe, tipo_cambio_emision,
            concepto, uuid_fiscal, subtotal, descuento, impuestos_trasladados, impuestos_retenidos
        ) VALUES (
            p_organizacion_id, p_proveedor_id, p_folio, p_sucursal, p_fecha_emision,
            COALESCE(p_dias_credito, 30), p_fecha_vencimiento, p_moneda, v_importe_redondeado, p_tipo_cambio_emision,
            p_concepto, v_uuid_norm, p_subtotal, COALESCE(p_descuento, 0),
            COALESCE(p_impuestos_trasladados, 0), COALESCE(p_impuestos_retenidos, 0)
        )
        RETURNING id INTO v_factura_id;
    END IF;

    IF v_hay_partidas AND NOT v_partidas_identicas THEN
        FOR v_partida IN
            SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                tipo TEXT,
                descripcion TEXT,
                cantidad NUMERIC,
                precio_unitario NUMERIC,
                importe NUMERIC,
                tasa_o_cuota NUMERIC,
                clave_sat TEXT,
                clave_unidad TEXT
            )
        LOOP
            v_orden := v_orden + 1;
            INSERT INTO factura_proveedor_partidas (
                organizacion_id, factura_id, tipo, descripcion, cantidad,
                precio_unitario, importe, tasa_o_cuota, clave_sat, clave_unidad, orden
            ) VALUES (
                p_organizacion_id, v_factura_id, COALESCE(v_partida.tipo, 'concepto'),
                COALESCE(v_partida.descripcion, 'Partida sin descripción'),
                COALESCE(v_partida.cantidad, 1), COALESCE(v_partida.precio_unitario, 0),
                round(COALESCE(v_partida.importe, 0), 2), v_partida.tasa_o_cuota,
                v_partida.clave_sat, v_partida.clave_unidad, v_orden
            );
        END LOOP;
    END IF;

    IF p_cfdi IS NOT NULL AND v_uuid_norm IS NOT NULL THEN
        INSERT INTO facturas_proveedor_cfdi (
            organizacion_id, factura_id, uuid_fiscal, version, rfc_emisor, nombre_emisor,
            rfc_receptor, serie, folio, fecha_emision, moneda, tipo_cambio, subtotal,
            descuento, impuestos_trasladados, impuestos_retenidos, total, metodo_pago,
            forma_pago, xml_contenido
        ) VALUES (
            p_organizacion_id, v_factura_id, v_uuid_norm, COALESCE(p_cfdi->>'version', '4.0'),
            UPPER(COALESCE(p_cfdi->>'rfc_emisor', '')), COALESCE(p_cfdi->>'nombre_emisor', 'PROVEEDOR'),
            UPPER(COALESCE(p_cfdi->>'rfc_receptor', '')), p_cfdi->>'serie', p_cfdi->>'folio',
            COALESCE((p_cfdi->>'fecha_emision')::timestamptz, timezone('utc', now())),
            COALESCE(p_cfdi->>'moneda', p_moneda), COALESCE((p_cfdi->>'tipo_cambio')::numeric, p_tipo_cambio_emision, 1.0),
            COALESCE((p_cfdi->>'subtotal')::numeric, p_subtotal, v_importe_redondeado),
            COALESCE((p_cfdi->>'descuento')::numeric, p_descuento, 0),
            COALESCE((p_cfdi->>'impuestos_trasladados')::numeric, p_impuestos_trasladados, 0),
            COALESCE((p_cfdi->>'impuestos_retenidos')::numeric, p_impuestos_retenidos, 0),
            v_importe_redondeado, p_cfdi->>'metodo_pago', p_cfdi->>'forma_pago',
            COALESCE(p_cfdi->>'xml_contenido', '')
        )
        ON CONFLICT (organizacion_id, uuid_fiscal) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'factura_id', v_factura_id,
        'importe', v_importe_redondeado,
        'total_pagado', v_total_pagado,
        'total_notas', v_total_notas,
        'partidas_guardadas', v_orden
    );
END;
$$;

-- ============================================================================
-- D6 (Ronda 2): RPC atómica asignar_movimiento_bancario con bloqueo FOR UPDATE
-- Evita doble clic y garantiza que movimiento + pago queden siempre consistentes.
-- ============================================================================
CREATE OR REPLACE FUNCTION asignar_movimiento_bancario(
    p_org UUID,
    p_movimiento_id UUID,
    p_proveedor_id UUID,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_mov RECORD;
    v_ref TEXT;
    v_res JSONB;
    v_pago_id UUID;
    v_err_parts TEXT[];
BEGIN
    BEGIN
        SELECT * INTO v_mov
        FROM cxp_movimientos_bancarios
        WHERE id = p_movimiento_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_mov.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Movimiento bancario no encontrado';
        END IF;
        IF v_mov.estado = 'asignado' AND v_mov.pago_proveedor_id IS NOT NULL THEN
            RAISE EXCEPTION 'CXP_ERR|ya_asignado|Este movimiento ya fue asignado a un pago';
        END IF;

        v_ref := COALESCE(NULLIF(BTRIM(v_mov.referencia), ''), v_mov.banco || '-' || v_mov.id::text);

        v_res := registrar_pago_proveedor(
            p_org,
            p_proveedor_id,
            v_mov.fecha,
            v_mov.importe,
            COALESCE(v_mov.moneda, 'MXN'),
            NULL,
            'transferencia',
            v_ref,
            CASE WHEN v_mov.concepto IS NOT NULL THEN v_mov.banco || ': ' || v_mov.concepto ELSE 'Importado de ' || v_mov.banco END,
            NULL,
            true,
            p_usuario_id
        );

        IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
            RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_pago'), COALESCE(v_res->>'mensaje', 'No se pudo registrar el pago del movimiento');
        END IF;

        v_pago_id := (v_res->>'pago_proveedor_id')::UUID;

        UPDATE cxp_movimientos_bancarios
        SET estado = 'asignado',
            proveedor_id = p_proveedor_id,
            pago_proveedor_id = v_pago_id,
            updated_at = now()
        WHERE id = p_movimiento_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'movimiento_id', p_movimiento_id,
            'pago_proveedor_id', v_pago_id,
            'total_aplicado', COALESCE((v_res->>'monto_aplicado')::NUMERIC, 0),
            'saldo_a_favor', COALESCE((v_res->>'saldo_a_favor')::NUMERIC, 0)
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object('exito', false, 'error', COALESCE(v_err_parts[2], 'error_validacion'), 'mensaje', COALESCE(v_err_parts[3], SQLERRM));
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

-- Permisos estrictos de RPCs (service_role)
REVOKE ALL ON FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) TO service_role;
ALTER FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) SET search_path = public;

REVOKE ALL ON FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID) TO service_role;
ALTER FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB) TO service_role;

REVOKE ALL ON FUNCTION anular_pago_factura(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION anular_pago_factura(UUID, UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID) TO service_role;

REVOKE ALL ON FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO service_role;
ALTER FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) TO service_role;
ALTER FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) SET search_path = public;

REVOKE ALL ON FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) TO service_role;
ALTER FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) TO service_role;
ALTER FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) SET search_path = public;

COMMIT;

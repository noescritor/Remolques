-- Migración: Conciliación CxP Bloque 3
-- A) Notas de remisión respaldadas por varias facturas PUE (respaldo_nota)
-- B) Anticipos (es_anticipo, referencia_anticipo, dejar como anticipo)
-- C) Devoluciones a proveedor sin nota de crédito (cxp_devoluciones_proveedor + reversión atómica)
-- D) Pagos en efectivo con folio de recibo y quién recibió obligatorios
-- F5) Re-ligado automático y manual de complementos REP huérfanos
-- Idempotente y 100% aditiva: segura para ejecutarse múltiples veces sin alterar datos existentes.

BEGIN;

-- ============================================================================
-- A.1. Columnas y restricciones en facturas_proveedor para respaldo_nota
-- ============================================================================
ALTER TABLE facturas_proveedor
    ADD COLUMN IF NOT EXISTS nota_remision_id UUID REFERENCES facturas_proveedor(id) ON DELETE RESTRICT;

ALTER TABLE facturas_proveedor
    DROP CONSTRAINT IF EXISTS chk_facturas_proveedor_tipo_documento;

ALTER TABLE facturas_proveedor
    ADD CONSTRAINT chk_facturas_proveedor_tipo_documento
    CHECK (tipo_documento IN ('factura', 'nota_remision', 'respaldo_nota'));

ALTER TABLE facturas_proveedor
    DROP CONSTRAINT IF EXISTS chk_facturas_proveedor_respaldo_padre;

ALTER TABLE facturas_proveedor
    ADD CONSTRAINT chk_facturas_proveedor_respaldo_padre
    CHECK (
        (tipo_documento = 'respaldo_nota' AND nota_remision_id IS NOT NULL AND nota_remision_id <> id)
        OR (tipo_documento <> 'respaldo_nota' AND nota_remision_id IS NULL)
    );

CREATE INDEX IF NOT EXISTS idx_facturas_proveedor_nota_remision
    ON facturas_proveedor (organizacion_id, nota_remision_id)
    WHERE nota_remision_id IS NOT NULL;

-- ============================================================================
-- B.1 y D.1. Columnas para anticipos y pagos en efectivo
-- ============================================================================
ALTER TABLE cxp_pagos_proveedor
    ADD COLUMN IF NOT EXISTS es_anticipo BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE cxp_pagos_proveedor
    ADD COLUMN IF NOT EXISTS referencia_anticipo TEXT;

ALTER TABLE cxp_pagos_proveedor
    ADD COLUMN IF NOT EXISTS recibido_por TEXT;

ALTER TABLE pagos_factura
    ADD COLUMN IF NOT EXISTS recibido_por TEXT;

CREATE INDEX IF NOT EXISTS idx_cxp_pagos_prov_anticipo
    ON cxp_pagos_proveedor (organizacion_id, proveedor_id, es_anticipo)
    WHERE anulado = false AND es_anticipo = true;

-- ============================================================================
-- C.1. Tabla de devoluciones a proveedor sin nota de crédito
-- ============================================================================
CREATE TABLE IF NOT EXISTS cxp_devoluciones_proveedor (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proveedor_id UUID NOT NULL REFERENCES proveedores(id) ON DELETE RESTRICT,
    factura_id UUID REFERENCES facturas_proveedor(id) ON DELETE SET NULL,
    fecha DATE NOT NULL,
    descripcion TEXT NOT NULL,
    cantidad NUMERIC(14,3) NOT NULL DEFAULT 1 CHECK (cantidad > 0),
    importe NUMERIC(14,2) NOT NULL CHECK (importe > 0),
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'repuesta', 'descontada', 'cancelada')),
    nota_credito_id UUID REFERENCES cxp_notas_credito(id) ON DELETE SET NULL,
    fecha_resolucion DATE,
    notas TEXT,
    usuario_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_devoluciones_proveedor ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_devoluciones_proveedor_policy" ON cxp_devoluciones_proveedor;
CREATE POLICY "org_cxp_devoluciones_proveedor_policy" ON cxp_devoluciones_proveedor
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_devoluciones_org_prov_estado
    ON cxp_devoluciones_proveedor (organizacion_id, proveedor_id, estado, fecha DESC);

CREATE INDEX IF NOT EXISTS idx_cxp_devoluciones_org_nc
    ON cxp_devoluciones_proveedor (organizacion_id, nota_credito_id)
    WHERE nota_credito_id IS NOT NULL;

-- ============================================================================
-- A.2. Vistas actualizadas: respaldo_nota NO suma deuda ni saldo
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
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE COALESCE(p.pagado, 0)::NUMERIC(14,2)
    END AS pagado,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE (f.importe - COALESCE(p.pagado, 0) - COALESCE(nc.notas_credito, 0))::NUMERIC(14,2)
    END AS saldo,
    p.fecha_ultimo_pago,
    f.uuid_fiscal,
    COALESCE(f.subtotal, f.importe)::NUMERIC(14,2) AS subtotal,
    COALESCE(f.descuento, 0)::NUMERIC(14,2) AS descuento,
    COALESCE(f.impuestos_trasladados, 0)::NUMERIC(14,2) AS impuestos_trasladados,
    COALESCE(f.impuestos_retenidos, 0)::NUMERIC(14,2) AS impuestos_retenidos,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE COALESCE(p.pagado, 0)::NUMERIC(14,2)
    END AS total_pagado,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE (f.importe - COALESCE(p.pagado, 0) - COALESCE(nc.notas_credito, 0))::NUMERIC(14,2)
    END AS saldo_pendiente,
    (f.fecha_vencimiento - (now() AT TIME ZONE 'America/Mexico_City')::date) AS dias_vencimiento,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 'pagada'
        WHEN (COALESCE(p.pagado, 0) + COALESCE(nc.notas_credito, 0)) >= f.importe THEN 'pagada'
        WHEN (now() AT TIME ZONE 'America/Mexico_City')::date > f.fecha_vencimiento THEN 'vencida'
        WHEN (now() AT TIME ZONE 'America/Mexico_City')::date >= f.fecha_vencimiento - 7 THEN 'por_vencer'
        ELSE 'al_corriente'
    END AS estado_vencimiento,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE COALESCE(nc.notas_credito, 0)::NUMERIC(14,2)
    END AS notas_credito,
    f.tipo_documento,
    f.nota_remision_id,
    COALESCE(resp.facturado_respaldos, 0)::NUMERIC(14,2) AS facturado_respaldos,
    CASE
        WHEN f.tipo_documento = 'nota_remision' THEN
            GREATEST(0, COALESCE(p.pagado, 0) - COALESCE(resp.facturado_respaldos, 0))::NUMERIC(14,2)
        ELSE 0::NUMERIC(14,2)
    END AS pagado_sin_factura,
    CASE
        WHEN f.tipo_documento = 'nota_remision' THEN
            GREATEST(0, f.importe - COALESCE(resp.facturado_respaldos, 0))::NUMERIC(14,2)
        ELSE 0::NUMERIC(14,2)
    END AS por_facturar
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
) nc ON nc.factura_id = f.id
LEFT JOIN (
    SELECT
        nota_remision_id,
        SUM(importe)::NUMERIC(14,2) AS facturado_respaldos
    FROM facturas_proveedor
    WHERE tipo_documento = 'respaldo_nota'
      AND estado <> 'cancelada'
      AND nota_remision_id IS NOT NULL
    GROUP BY nota_remision_id
) resp ON resp.nota_remision_id = f.id;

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
    CASE WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2) ELSE COALESCE(pag.monto_pagado, 0)::NUMERIC(14,2) END AS pagado,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2)
        ELSE GREATEST(0, (pi.importe_a_pagar - COALESCE(pag.monto_pagado, 0) - COALESCE(nc.monto_nota, 0)))::NUMERIC(14,2)
    END AS saldo,
    CASE
        WHEN f.tipo_documento = 'respaldo_nota' THEN 'Liquidada'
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
    CASE WHEN f.tipo_documento = 'respaldo_nota' THEN 0::NUMERIC(14,2) ELSE COALESCE(nc.monto_nota, 0)::NUMERIC(14,2) END AS notas_credito
FROM partidas_con_importe pi
JOIN facturas_proveedor f ON f.id = pi.factura_id
LEFT JOIN pagos_por_partida pag ON pag.partida_id = pi.partida_id
LEFT JOIN notas_por_partida nc ON nc.partida_id = pi.partida_id;

-- ============================================================================
-- F5. RPC para re-ligar complementos REP huérfanos por UUID
-- ============================================================================
CREATE OR REPLACE FUNCTION religar_complementos_huerfanos(
    p_org UUID,
    p_factura_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_count INTEGER := 0;
BEGIN
    UPDATE cxp_complementos_pago_doctos d
    SET factura_id = f.id
    FROM facturas_proveedor f
    WHERE d.organizacion_id = p_org
      AND d.factura_id IS NULL
      AND f.organizacion_id = p_org
      AND f.estado <> 'cancelada'
      AND f.uuid_fiscal IS NOT NULL
      AND BTRIM(f.uuid_fiscal) <> ''
      AND UPPER(BTRIM(d.id_documento)) = UPPER(BTRIM(f.uuid_fiscal))
      AND (p_factura_id IS NULL OR f.id = p_factura_id);

    GET DIAGNOSTICS v_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'exito', true,
        'vinculados', v_count
    );
END;
$$;

-- Trigger automático F5: al insertar o actualizar uuid_fiscal de una factura activa,
-- ligar inmediatamente cualquier DoctoRelacionado REP huérfano con el mismo UUID.
CREATE OR REPLACE FUNCTION fn_trg_religar_rep_al_guardar_factura()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.estado <> 'cancelada' AND NEW.uuid_fiscal IS NOT NULL AND BTRIM(NEW.uuid_fiscal) <> '' THEN
        UPDATE cxp_complementos_pago_doctos
        SET factura_id = NEW.id
        WHERE organizacion_id = NEW.organizacion_id
          AND factura_id IS NULL
          AND UPPER(BTRIM(id_documento)) = UPPER(BTRIM(NEW.uuid_fiscal));
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_facturas_proveedor_religar_rep ON facturas_proveedor;
CREATE TRIGGER trg_facturas_proveedor_religar_rep
    AFTER INSERT OR UPDATE OF uuid_fiscal, estado ON facturas_proveedor
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_religar_rep_al_guardar_factura();

-- ============================================================================
-- A.3, B.2, D.2. Actualizar registrar_pago_factura (rechaza respaldo_nota + valida efectivo)
-- ============================================================================
DROP FUNCTION IF EXISTS registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB);
DROP FUNCTION IF EXISTS registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT);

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
    p_asignaciones JSONB DEFAULT NULL,
    p_recibido_por TEXT DEFAULT NULL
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
    v_metodo TEXT;
BEGIN
    p_monto := ROUND(COALESCE(p_monto, 0), 2);

    IF p_monto IS NULL OR p_monto <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'monto_invalido', 'mensaje', 'El monto del pago debe ser mayor a 0');
    END IF;

    IF p_fecha IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'fecha_invalida', 'mensaje', 'La fecha de pago es obligatoria');
    END IF;

    v_metodo := coalesce(nullif(trim(p_metodo), ''), 'Transferencia');
    IF LOWER(v_metodo) = 'efectivo' THEN
        IF NULLIF(BTRIM(COALESCE(p_referencia, '')), '') IS NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'efectivo_requiere_folio', 'mensaje', 'Para pagos en efectivo el folio del recibo es obligatorio');
        END IF;
        IF NULLIF(BTRIM(COALESCE(p_recibido_por, '')), '') IS NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'efectivo_requiere_recibido_por', 'mensaje', 'Para pagos en efectivo debes indicar quién recibió el dinero');
        END IF;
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

    IF v_factura.tipo_documento = 'respaldo_nota' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'es_respaldo_nota', 'mensaje', 'Esta factura es respaldo de una nota de remisión; aplica los pagos directamente a la nota');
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
        tipo_cambio, metodo_pago, referencia, complemento_pago, notas, recibido_por
    ) VALUES (
        v_pago_id, p_org, p_factura_id, p_fecha, p_monto,
        p_tipo_cambio, v_metodo,
        nullif(trim(p_referencia), ''), nullif(trim(p_complemento), ''),
        nullif(trim(p_notas), ''), nullif(trim(p_recibido_por), '')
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

-- ============================================================================
-- Actualizar registrar_pago_proveedor (anticipo, efectivo, skip respaldo_nota)
-- ============================================================================
DROP FUNCTION IF EXISTS registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID);
DROP FUNCTION IF EXISTS registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID, BOOLEAN, TEXT, TEXT);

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
    p_usuario_id UUID DEFAULT NULL,
    p_es_anticipo BOOLEAN DEFAULT FALSE,
    p_referencia_anticipo TEXT DEFAULT NULL,
    p_recibido_por TEXT DEFAULT NULL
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
    v_es_anticipo BOOLEAN := COALESCE(p_es_anticipo, FALSE);
    v_usar_fifo BOOLEAN;
    v_aplicado_por_fifo BOOLEAN := FALSE;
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
    IF LOWER(v_forma) = 'efectivo' THEN
        IF NULLIF(BTRIM(COALESCE(p_referencia, '')), '') IS NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'efectivo_requiere_folio', 'mensaje', 'Para pagos en efectivo el folio del recibo es obligatorio');
        END IF;
        IF NULLIF(BTRIM(COALESCE(p_recibido_por, '')), '') IS NULL THEN
            RETURN jsonb_build_object('exito', false, 'error', 'efectivo_requiere_recibido_por', 'mensaje', 'Para pagos en efectivo debes indicar quién recibió el dinero');
        END IF;
    END IF;

    v_usar_fifo := CASE WHEN v_es_anticipo THEN FALSE ELSE COALESCE(p_aplicar_fifo, TRUE) END;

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
            tipo_cambio, forma_pago, referencia, notas, anulado, usuario_id,
            es_anticipo, referencia_anticipo, recibido_por
        ) VALUES (
            p_org, p_proveedor_id, p_fecha, v_monto, v_moneda,
            CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
            v_forma, NULLIF(BTRIM(p_referencia), ''), NULLIF(BTRIM(p_notas), ''), false, p_usuario_id,
            v_es_anticipo, NULLIF(BTRIM(p_referencia_anticipo), ''), NULLIF(BTRIM(p_recibido_por), '')
        )
        RETURNING id INTO v_pago_prov_id;

        IF NOT v_es_anticipo AND p_aplicaciones IS NOT NULL AND jsonb_typeof(p_aplicaciones) = 'array' AND jsonb_array_length(p_aplicaciones) > 0 THEN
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
                IF v_fac.tipo_documento = 'respaldo_nota' THEN
                    RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|La factura % es respaldo de una nota de remisión; aplica el pago a la nota', COALESCE(v_fac.folio, v_fac.id::text);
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
                    v_forma, p_referencia, NULL, p_notas, NULL, p_recibido_por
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
        ELSIF v_usar_fifo THEN
            v_restante := v_monto;

            FOR v_fac IN
                SELECT *
                FROM facturas_proveedor
                WHERE organizacion_id = p_org
                  AND proveedor_id = p_proveedor_id
                  AND UPPER(COALESCE(moneda, 'MXN')) = v_moneda
                  AND estado <> 'cancelada'
                  AND COALESCE(tipo_documento, 'factura') <> 'respaldo_nota'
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
                            v_forma, p_referencia, NULL, p_notas, NULL, p_recibido_por
                        );

                        IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                            RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago FIFO');
                        END IF;

                        v_pf_id := (v_res->>'pago_id')::UUID;
                        UPDATE pagos_factura SET pago_proveedor_id = v_pago_prov_id WHERE id = v_pf_id AND organizacion_id = p_org;

                        v_aplicado := ROUND(v_aplicado + v_a_aplicar, 2);
                        v_restante := ROUND(v_restante - v_a_aplicar, 2);
                        v_aplicado_por_fifo := TRUE;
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
            'es_anticipo', v_es_anticipo,
            'referencia_anticipo', NULLIF(BTRIM(p_referencia_anticipo), ''),
            'aplicado_por_fifo', v_aplicado_por_fifo,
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
-- Actualizar reaplicar_pago_proveedor (dejar como anticipo + rechazar respaldo_nota)
-- ============================================================================
DROP FUNCTION IF EXISTS reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC);
DROP FUNCTION IF EXISTS reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC, BOOLEAN, TEXT);

CREATE OR REPLACE FUNCTION reaplicar_pago_proveedor(
    p_org UUID,
    p_pago_proveedor_id UUID,
    p_aplicaciones JSONB,
    p_tipo_cambio NUMERIC DEFAULT NULL,
    p_es_anticipo BOOLEAN DEFAULT NULL,
    p_referencia_anticipo TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_pago RECORD;
    v_tc NUMERIC(12,4);
    v_aplicado NUMERIC(14,2) := 0;
    v_aplicaciones_out JSONB := '[]'::jsonb;
    v_pf RECORD;
    v_ap RECORD;
    v_fac RECORD;
    v_res JSONB;
    v_pf_id UUID;
    v_err_parts TEXT[];
BEGIN
    IF p_aplicaciones IS NULL OR jsonb_typeof(p_aplicaciones) <> 'array' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'aplicaciones_invalidas', 'mensaje', 'Las aplicaciones deben enviarse como una lista');
    END IF;

    BEGIN
        SELECT * INTO v_pago
        FROM cxp_pagos_proveedor
        WHERE id = p_pago_proveedor_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_pago.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Pago al proveedor no encontrado';
        END IF;

        IF v_pago.anulado THEN
            RAISE EXCEPTION 'CXP_ERR|ya_anulado|No se puede re-aplicar un pago anulado';
        END IF;

        PERFORM 1 FROM proveedores WHERE id = v_pago.proveedor_id AND organizacion_id = p_org FOR UPDATE;

        v_tc := COALESCE(p_tipo_cambio, v_pago.tipo_cambio);
        IF UPPER(COALESCE(v_pago.moneda, 'MXN')) = 'USD' AND (v_tc IS NULL OR v_tc <= 0) THEN
            RAISE EXCEPTION 'CXP_ERR|tipo_cambio_requerido|El tipo de cambio es obligatorio para pagos en dólares';
        END IF;

        FOR v_pf IN
            SELECT id
            FROM pagos_factura
            WHERE pago_proveedor_id = p_pago_proveedor_id
              AND organizacion_id = p_org
              AND anulado = false
            FOR UPDATE
        LOOP
            v_res := anular_pago_factura(p_org, v_pf.id, 'Re-aplicación de pago al proveedor');
            IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_anulacion'), COALESCE(v_res->>'mensaje', 'No se pudo revertir una aplicación previa');
            END IF;
        END LOOP;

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
            IF v_aplicado > v_pago.monto + 0.001 THEN
                RAISE EXCEPTION 'CXP_ERR|excede_monto_pago|La suma de aplicaciones (%) excede el monto del pago (%)', v_aplicado, v_pago.monto;
            END IF;

            SELECT * INTO v_fac
            FROM facturas_proveedor
            WHERE id = v_ap.factura_id AND organizacion_id = p_org
            FOR UPDATE;

            IF v_fac.id IS NULL THEN
                RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Factura no encontrada en la organización';
            END IF;
            IF v_fac.tipo_documento = 'respaldo_nota' THEN
                RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|La factura % es respaldo de una nota de remisión; aplica el pago a la nota', COALESCE(v_fac.folio, v_fac.id::text);
            END IF;
            IF v_fac.proveedor_id <> v_pago.proveedor_id THEN
                RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|La factura % pertenece a otro proveedor', COALESCE(v_fac.folio, v_fac.id::text);
            END IF;
            IF UPPER(COALESCE(v_fac.moneda, 'MXN')) <> UPPER(COALESCE(v_pago.moneda, 'MXN')) THEN
                RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La factura % está en % y el pago es en %', COALESCE(v_fac.folio, v_fac.id::text), v_fac.moneda, v_pago.moneda;
            END IF;

            v_res := registrar_pago_factura(
                p_org,
                v_fac.id,
                v_pago.fecha_pago,
                v_ap.monto,
                CASE WHEN UPPER(COALESCE(v_pago.moneda, 'MXN')) = 'USD' THEN v_tc ELSE NULL END,
                v_pago.forma_pago,
                v_pago.referencia,
                NULL,
                v_pago.notas,
                NULL,
                v_pago.recibido_por
            );

            IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago a la factura');
            END IF;

            v_pf_id := (v_res->>'pago_id')::UUID;
            UPDATE pagos_factura
            SET pago_proveedor_id = p_pago_proveedor_id
            WHERE id = v_pf_id AND organizacion_id = p_org;

            v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                jsonb_build_object(
                    'pago_factura_id', v_pf_id,
                    'factura_id', v_fac.id,
                    'folio', v_fac.folio,
                    'monto', v_ap.monto
                )
            );
        END LOOP;

        UPDATE cxp_pagos_proveedor
        SET tipo_cambio = CASE WHEN UPPER(COALESCE(moneda, 'MXN')) = 'USD' THEN v_tc ELSE tipo_cambio END,
            es_anticipo = COALESCE(p_es_anticipo, es_anticipo),
            referencia_anticipo = CASE
                WHEN p_referencia_anticipo IS NOT NULL THEN NULLIF(BTRIM(p_referencia_anticipo), '')
                ELSE referencia_anticipo
            END,
            updated_at = now()
        WHERE id = p_pago_proveedor_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'pago_proveedor_id', p_pago_proveedor_id,
            'monto', v_pago.monto,
            'moneda', v_pago.moneda,
            'es_anticipo', COALESCE(p_es_anticipo, v_pago.es_anticipo),
            'monto_aplicado', v_aplicado,
            'saldo_a_favor', GREATEST(0, ROUND(v_pago.monto - v_aplicado, 2)),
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

-- ============================================================================
-- Actualizar asignar_movimiento_bancario (soporta anticipo y reporta FIFO)
-- ============================================================================
DROP FUNCTION IF EXISTS asignar_movimiento_bancario(UUID, UUID, UUID, UUID);
DROP FUNCTION IF EXISTS asignar_movimiento_bancario(UUID, UUID, UUID, UUID, BOOLEAN, TEXT);

CREATE OR REPLACE FUNCTION asignar_movimiento_bancario(
    p_org UUID,
    p_movimiento_id UUID,
    p_proveedor_id UUID,
    p_usuario_id UUID DEFAULT NULL,
    p_es_anticipo BOOLEAN DEFAULT FALSE,
    p_referencia_anticipo TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_mov RECORD;
    v_ref TEXT;
    v_res JSONB;
    v_pago_id UUID;
    v_err_parts TEXT[];
    v_es_anticipo BOOLEAN := COALESCE(p_es_anticipo, FALSE);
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
            NOT v_es_anticipo,
            p_usuario_id,
            v_es_anticipo,
            p_referencia_anticipo,
            NULL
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
            'es_anticipo', v_es_anticipo,
            'aplicado_por_fifo', COALESCE((v_res->>'aplicado_por_fifo')::BOOLEAN, false),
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

-- ============================================================================
-- Actualizar registrar_nota_credito, aplicar_nota_credito y cancelar_nota_credito
-- (rechaza respaldo_nota; cancelar_nota_credito revierte devolución atómicamente)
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
                IF v_fac.tipo_documento = 'respaldo_nota' THEN
                    RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|No se puede aplicar una nota de crédito a una factura de respaldo; aplícala a la nota de remisión';
                END IF;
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
            IF v_fac.tipo_documento = 'respaldo_nota' THEN
                RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|No se puede aplicar una nota de crédito a una factura de respaldo; aplícala a la nota de remisión';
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
    v_dev_count INTEGER := 0;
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

    -- C) Si esta nota vino de una devolución descontada, volverla a pendiente en la misma transacción
    UPDATE cxp_devoluciones_proveedor
    SET estado = 'pendiente',
        nota_credito_id = NULL,
        fecha_resolucion = NULL,
        updated_at = now()
    WHERE organizacion_id = p_org
      AND nota_credito_id = p_nota_credito_id
      AND estado = 'descontada';
    GET DIAGNOSTICS v_dev_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'exito', true,
        'nota_credito_id', p_nota_credito_id,
        'aplicaciones_canceladas', v_count,
        'devoluciones_revertidas', v_dev_count
    );
END;
$$;

-- ============================================================================
-- A.4. RPCs atómicas para respaldos de notas de remisión
-- ============================================================================
CREATE OR REPLACE FUNCTION crear_respaldo_nota(
    p_org UUID,
    p_nota_remision_id UUID,
    p_folio TEXT,
    p_fecha_emision DATE,
    p_moneda TEXT,
    p_importe NUMERIC,
    p_uuid_fiscal TEXT,
    p_subtotal NUMERIC,
    p_descuento NUMERIC,
    p_impuestos_trasladados NUMERIC,
    p_impuestos_retenidos NUMERIC,
    p_concepto TEXT DEFAULT NULL,
    p_partidas JSONB DEFAULT NULL,
    p_cfdi JSONB DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_nota RECORD;
    v_importe NUMERIC(14,2);
    v_uuid TEXT;
    v_facturado NUMERIC(14,2);
    v_por_facturar NUMERIC(14,2);
    v_respaldo_id UUID;
    v_partida RECORD;
    v_orden INTEGER := 0;
    v_err_parts TEXT[];
BEGIN
    v_importe := ROUND(COALESCE(p_importe, 0), 2);
    v_uuid := NULLIF(UPPER(BTRIM(COALESCE(p_uuid_fiscal, ''))), '');

    IF v_importe <= 0 THEN
        RETURN jsonb_build_object('exito', false, 'error', 'importe_invalido', 'mensaje', 'El importe del respaldo debe ser mayor a 0');
    END IF;

    BEGIN
        SELECT * INTO v_nota
        FROM facturas_proveedor
        WHERE id = p_nota_remision_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_nota.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|nota_no_encontrada|Nota de remisión no encontrada';
        END IF;
        IF v_nota.estado = 'cancelada' THEN
            RAISE EXCEPTION 'CXP_ERR|cancelada|No se puede respaldar una nota cancelada';
        END IF;
        IF v_nota.tipo_documento <> 'nota_remision' THEN
            RAISE EXCEPTION 'CXP_ERR|no_es_nota_remision|El documento seleccionado no es una nota de remisión';
        END IF;
        IF UPPER(COALESCE(NULLIF(BTRIM(p_moneda), ''), v_nota.moneda)) <> UPPER(COALESCE(v_nota.moneda, 'MXN')) THEN
            RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La moneda del respaldo (%) no coincide con la nota (%)', p_moneda, v_nota.moneda;
        END IF;

        IF v_uuid IS NOT NULL AND EXISTS (
            SELECT 1 FROM facturas_proveedor
            WHERE organizacion_id = p_org AND UPPER(uuid_fiscal) = v_uuid
        ) THEN
            RAISE EXCEPTION 'CXP_ERR|uuid_duplicado|Ya existe una factura registrada con el UUID %', v_uuid;
        END IF;

        SELECT COALESCE(SUM(importe), 0)::NUMERIC(14,2) INTO v_facturado
        FROM facturas_proveedor
        WHERE organizacion_id = p_org
          AND nota_remision_id = p_nota_remision_id
          AND tipo_documento = 'respaldo_nota'
          AND estado <> 'cancelada';

        v_por_facturar := ROUND(v_nota.importe - v_facturado, 2);

        IF v_importe > v_por_facturar + 0.001 THEN
            RAISE EXCEPTION 'CXP_ERR|excede_por_facturar|El importe de la factura (%) excede lo pendiente por facturar de la nota (%)', v_importe, v_por_facturar;
        END IF;

        INSERT INTO facturas_proveedor (
            organizacion_id, proveedor_id, folio, sucursal, fecha_emision,
            dias_credito, fecha_vencimiento, moneda, importe, tipo_cambio_emision,
            concepto, uuid_fiscal, subtotal, descuento, impuestos_trasladados,
            impuestos_retenidos, tipo_documento, nota_remision_id, estado
        ) VALUES (
            p_org, v_nota.proveedor_id, COALESCE(NULLIF(BTRIM(p_folio), ''), 'RESP'),
            v_nota.sucursal, COALESCE(p_fecha_emision, v_nota.fecha_emision),
            0, COALESCE(p_fecha_emision, v_nota.fecha_emision),
            v_nota.moneda, v_importe, v_nota.tipo_cambio_emision,
            COALESCE(NULLIF(BTRIM(p_concepto), ''), 'Respaldo de nota ' || COALESCE(v_nota.folio, '')),
            v_uuid, COALESCE(p_subtotal, v_importe), COALESCE(p_descuento, 0),
            COALESCE(p_impuestos_trasladados, 0), COALESCE(p_impuestos_retenidos, 0),
            'respaldo_nota', p_nota_remision_id, 'abierta'
        )
        RETURNING id INTO v_respaldo_id;

        IF p_partidas IS NOT NULL AND jsonb_typeof(p_partidas) = 'array' AND jsonb_array_length(p_partidas) > 0 THEN
            FOR v_partida IN
                SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                    tipo TEXT, descripcion TEXT, cantidad NUMERIC, precio_unitario NUMERIC,
                    importe NUMERIC, tasa_o_cuota NUMERIC, clave_sat TEXT, clave_unidad TEXT
                )
            LOOP
                v_orden := v_orden + 1;
                INSERT INTO factura_proveedor_partidas (
                    organizacion_id, factura_id, tipo, descripcion, cantidad,
                    precio_unitario, importe, tasa_o_cuota, clave_sat, clave_unidad, orden
                ) VALUES (
                    p_org, v_respaldo_id, COALESCE(v_partida.tipo, 'concepto'),
                    COALESCE(v_partida.descripcion, 'Partida'), COALESCE(v_partida.cantidad, 1),
                    COALESCE(v_partida.precio_unitario, 0), ROUND(COALESCE(v_partida.importe, 0), 2),
                    v_partida.tasa_o_cuota, v_partida.clave_sat, v_partida.clave_unidad, v_orden
                );
            END LOOP;
        END IF;

        IF p_cfdi IS NOT NULL AND v_uuid IS NOT NULL THEN
            INSERT INTO facturas_proveedor_cfdi (
                organizacion_id, factura_id, uuid_fiscal, version, rfc_emisor, nombre_emisor,
                rfc_receptor, serie, folio, fecha_emision, moneda, tipo_cambio, subtotal,
                descuento, impuestos_trasladados, impuestos_retenidos, total,
                metodo_pago, forma_pago, xml_contenido
            ) VALUES (
                p_org, v_respaldo_id, v_uuid, COALESCE(p_cfdi->>'version', '4.0'),
                UPPER(COALESCE(p_cfdi->>'rfc_emisor', '')), COALESCE(p_cfdi->>'nombre_emisor', 'PROVEEDOR'),
                UPPER(COALESCE(p_cfdi->>'rfc_receptor', '')), p_cfdi->>'serie', p_cfdi->>'folio',
                COALESCE((p_cfdi->>'fecha_emision')::timestamptz, timezone('utc', now())),
                COALESCE(p_cfdi->>'moneda', v_nota.moneda), COALESCE((p_cfdi->>'tipo_cambio')::numeric, 1.0),
                COALESCE((p_cfdi->>'subtotal')::numeric, p_subtotal, v_importe),
                COALESCE((p_cfdi->>'descuento')::numeric, p_descuento, 0),
                COALESCE((p_cfdi->>'impuestos_trasladados')::numeric, p_impuestos_trasladados, 0),
                COALESCE((p_cfdi->>'impuestos_retenidos')::numeric, p_impuestos_retenidos, 0),
                v_importe, p_cfdi->>'metodo_pago', p_cfdi->>'forma_pago',
                COALESCE(p_cfdi->>'xml_contenido', '')
            )
            ON CONFLICT (organizacion_id, uuid_fiscal) DO NOTHING;

            PERFORM religar_complementos_huerfanos(p_org, v_respaldo_id);
        END IF;

        RETURN jsonb_build_object(
            'exito', true,
            'factura_id', v_respaldo_id,
            'nota_remision_id', p_nota_remision_id,
            'facturado_total', ROUND(v_facturado + v_importe, 2),
            'por_facturar', GREATEST(0, ROUND(v_nota.importe - v_facturado - v_importe, 2))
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

CREATE OR REPLACE FUNCTION vincular_factura_como_respaldo(
    p_org UUID,
    p_factura_id UUID,
    p_nota_remision_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_nota RECORD;
    v_fac RECORD;
    v_pagos_activos INTEGER := 0;
    v_notas_activas INTEGER := 0;
    v_facturado NUMERIC(14,2);
    v_por_facturar NUMERIC(14,2);
    v_err_parts TEXT[];
BEGIN
    IF p_factura_id IS NULL OR p_nota_remision_id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'parametros_invalidos', 'mensaje', 'Factura y nota de remisión son obligatorias');
    END IF;
    IF p_factura_id = p_nota_remision_id THEN
        RETURN jsonb_build_object('exito', false, 'error', 'mismo_documento', 'mensaje', 'Un documento no puede ser respaldo de sí mismo');
    END IF;

    BEGIN
        -- Bloquear ambos registros en orden determinista para evitar deadlocks
        IF p_factura_id < p_nota_remision_id THEN
            SELECT * INTO v_fac FROM facturas_proveedor WHERE id = p_factura_id AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_nota FROM facturas_proveedor WHERE id = p_nota_remision_id AND organizacion_id = p_org FOR UPDATE;
        ELSE
            SELECT * INTO v_nota FROM facturas_proveedor WHERE id = p_nota_remision_id AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_fac FROM facturas_proveedor WHERE id = p_factura_id AND organizacion_id = p_org FOR UPDATE;
        END IF;

        IF v_nota.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|nota_no_encontrada|Nota de remisión no encontrada';
        END IF;
        IF v_fac.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Factura no encontrada';
        END IF;
        IF v_nota.estado = 'cancelada' OR v_fac.estado = 'cancelada' THEN
            RAISE EXCEPTION 'CXP_ERR|cancelada|No se pueden vincular documentos cancelados';
        END IF;
        IF v_nota.tipo_documento <> 'nota_remision' THEN
            RAISE EXCEPTION 'CXP_ERR|no_es_nota_remision|El documento destino debe ser una nota de remisión';
        END IF;
        IF v_fac.tipo_documento <> 'factura' THEN
            RAISE EXCEPTION 'CXP_ERR|tipo_invalido|Solo se puede vincular una factura normal como respaldo';
        END IF;
        IF v_fac.proveedor_id <> v_nota.proveedor_id THEN
            RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|La factura y la nota de remisión deben ser del mismo proveedor';
        END IF;
        IF UPPER(COALESCE(v_fac.moneda, 'MXN')) <> UPPER(COALESCE(v_nota.moneda, 'MXN')) THEN
            RAISE EXCEPTION 'CXP_ERR|moneda_distinta|La factura y la nota de remisión deben tener la misma moneda';
        END IF;

        SELECT COUNT(*) INTO v_pagos_activos
        FROM pagos_factura
        WHERE factura_id = p_factura_id AND organizacion_id = p_org AND anulado = false;

        SELECT COUNT(*) INTO v_notas_activas
        FROM cxp_notas_credito_aplicaciones nca
        JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
        WHERE nca.factura_id = p_factura_id AND nca.organizacion_id = p_org
          AND nca.anulada = false AND n.anulada = false;

        IF v_pagos_activos > 0 OR v_notas_activas > 0 THEN
            RAISE EXCEPTION 'CXP_ERR|tiene_pagos_o_notas|Reasigna los pagos de esta factura a la nota antes de vincularla';
        END IF;

        SELECT COALESCE(SUM(importe), 0)::NUMERIC(14,2) INTO v_facturado
        FROM facturas_proveedor
        WHERE organizacion_id = p_org
          AND nota_remision_id = p_nota_remision_id
          AND tipo_documento = 'respaldo_nota'
          AND estado <> 'cancelada';

        v_por_facturar := ROUND(v_nota.importe - v_facturado, 2);

        IF v_fac.importe > v_por_facturar + 0.001 THEN
            RAISE EXCEPTION 'CXP_ERR|excede_por_facturar|El importe de la factura (%) excede lo pendiente por facturar de la nota (%)', v_fac.importe, v_por_facturar;
        END IF;

        UPDATE facturas_proveedor
        SET tipo_documento = 'respaldo_nota',
            nota_remision_id = p_nota_remision_id,
            updated_at = timezone('utc', now())
        WHERE id = p_factura_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'factura_id', p_factura_id,
            'nota_remision_id', p_nota_remision_id,
            'facturado_total', ROUND(v_facturado + v_fac.importe, 2),
            'por_facturar', GREATEST(0, ROUND(v_nota.importe - v_facturado - v_fac.importe, 2))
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

CREATE OR REPLACE FUNCTION desvincular_respaldo_nota(
    p_org UUID,
    p_factura_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_fac RECORD;
BEGIN
    SELECT * INTO v_fac
    FROM facturas_proveedor
    WHERE id = p_factura_id AND organizacion_id = p_org
    FOR UPDATE;

    IF v_fac.id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'no_encontrada', 'mensaje', 'Factura no encontrada');
    END IF;
    IF v_fac.tipo_documento <> 'respaldo_nota' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'no_es_respaldo', 'mensaje', 'Esta factura no está vinculada como respaldo de una nota');
    END IF;

    UPDATE facturas_proveedor
    SET tipo_documento = 'factura',
        nota_remision_id = NULL,
        updated_at = timezone('utc', now())
    WHERE id = p_factura_id AND organizacion_id = p_org;

    RETURN jsonb_build_object(
        'exito', true,
        'factura_id', p_factura_id,
        'nota_remision_anterior_id', v_fac.nota_remision_id
    );
END;
$$;

-- ============================================================================
-- C.2. RPC atómica descontar_devolucion_proveedor
--      Crea nota de crédito interna tipo 'devolucion' y marca la devolución como descontada.
-- ============================================================================
CREATE OR REPLACE FUNCTION descontar_devolucion_proveedor(
    p_org UUID,
    p_devolucion_id UUID,
    p_factura_id UUID DEFAULT NULL,
    p_fecha DATE DEFAULT NULL,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_dev RECORD;
    v_fac RECORD;
    v_target_factura_id UUID;
    v_moneda TEXT := 'MXN';
    v_aplicaciones JSONB := NULL;
    v_fecha_res DATE := COALESCE(p_fecha, (now() AT TIME ZONE 'America/Mexico_City')::date);
    v_res JSONB;
    v_nc_id UUID;
    v_err_parts TEXT[];
BEGIN
    BEGIN
        SELECT * INTO v_dev
        FROM cxp_devoluciones_proveedor
        WHERE id = p_devolucion_id AND organizacion_id = p_org
        FOR UPDATE;

        IF v_dev.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrada|Devolución no encontrada';
        END IF;
        IF v_dev.estado <> 'pendiente' THEN
            RAISE EXCEPTION 'CXP_ERR|estado_invalido|Solo se puede descontar una devolución en estado pendiente (actual: %)', v_dev.estado;
        END IF;

        v_target_factura_id := COALESCE(p_factura_id, v_dev.factura_id);
        IF v_target_factura_id IS NOT NULL THEN
            SELECT * INTO v_fac
            FROM facturas_proveedor
            WHERE id = v_target_factura_id AND organizacion_id = p_org
            FOR UPDATE;

            IF v_fac.id IS NULL THEN
                RAISE EXCEPTION 'CXP_ERR|factura_no_encontrada|Documento destino no encontrado';
            END IF;
            IF v_fac.proveedor_id <> v_dev.proveedor_id THEN
                RAISE EXCEPTION 'CXP_ERR|proveedor_distinto|El documento destino pertenece a otro proveedor';
            END IF;
            IF v_fac.tipo_documento = 'respaldo_nota' THEN
                RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|No se puede descontar sobre una factura de respaldo; usa la nota de remisión';
            END IF;
            v_moneda := COALESCE(v_fac.moneda, 'MXN');
            v_aplicaciones := jsonb_build_array(
                jsonb_build_object('factura_id', v_target_factura_id, 'monto', v_dev.importe)
            );
        END IF;

        v_res := registrar_nota_credito(
            p_org,
            v_dev.proveedor_id,
            'devolucion',
            NULL,
            v_fecha_res,
            'DEV-' || UPPER(LEFT(v_dev.id::text, 8)),
            NULL,
            v_moneda,
            v_dev.importe,
            NULL, NULL, NULL, NULL, NULL,
            'Devolución descontada: ' || v_dev.descripcion,
            v_aplicaciones,
            p_usuario_id
        );

        IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
            RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_nota_credito'), COALESCE(v_res->>'mensaje', 'No se pudo generar la nota interna de devolución');
        END IF;

        v_nc_id := (v_res->>'nota_credito_id')::UUID;

        UPDATE cxp_devoluciones_proveedor
        SET estado = 'descontada',
            nota_credito_id = v_nc_id,
            factura_id = COALESCE(v_target_factura_id, factura_id),
            fecha_resolucion = v_fecha_res,
            updated_at = now()
        WHERE id = p_devolucion_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'devolucion_id', p_devolucion_id,
            'nota_credito_id', v_nc_id,
            'factura_id', v_target_factura_id,
            'importe', v_dev.importe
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
-- Actualizar convertir_nota_remision_a_factura (bloquear si ya tiene respaldos + F5 relink)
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
    v_respaldos_activos INTEGER := 0;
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
        IF v_fac.tipo_documento = 'respaldo_nota' THEN
            RAISE EXCEPTION 'CXP_ERR|es_respaldo_nota|No se puede convertir una factura de respaldo';
        END IF;
        IF v_fac.uuid_fiscal IS NOT NULL AND BTRIM(v_fac.uuid_fiscal) <> '' THEN
            RAISE EXCEPTION 'CXP_ERR|ya_tiene_cfdi|Este documento ya tiene un UUID fiscal asociado';
        END IF;

        SELECT COUNT(*) INTO v_respaldos_activos
        FROM facturas_proveedor
        WHERE organizacion_id = p_org
          AND nota_remision_id = p_factura_id
          AND tipo_documento = 'respaldo_nota'
          AND estado <> 'cancelada';

        IF v_respaldos_activos > 0 THEN
            RAISE EXCEPTION 'CXP_ERR|tiene_respaldos|Esta nota ya tiene facturas de respaldo; agrega el nuevo XML como respaldo en lugar de convertirla';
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
                    tipo TEXT, descripcion TEXT, cantidad NUMERIC, precio_unitario NUMERIC,
                    importe NUMERIC, tasa_o_cuota NUMERIC, clave_sat TEXT, clave_unidad TEXT
                )
            LOOP
                v_orden := v_orden + 1;
                INSERT INTO factura_proveedor_partidas (
                    organizacion_id, factura_id, tipo, descripcion, cantidad,
                    precio_unitario, importe, tasa_o_cuota, clave_sat, clave_unidad, orden
                ) VALUES (
                    p_org, p_factura_id, COALESCE(v_partida.tipo, 'concepto'),
                    COALESCE(v_partida.descripcion, 'Partida'), COALESCE(v_partida.cantidad, 1),
                    COALESCE(v_partida.precio_unitario, 0), ROUND(COALESCE(v_partida.importe, 0), 2),
                    v_partida.tasa_o_cuota, v_partida.clave_sat, v_partida.clave_unidad, v_orden
                );
            END LOOP;

            FOR v_pago IN
                SELECT id, monto FROM pagos_factura
                WHERE factura_id = p_factura_id AND organizacion_id = p_org AND anulado = false
                ORDER BY fecha_pago ASC, created_at ASC, id ASC
            LOOP
                v_rest := ROUND(v_pago.monto, 2);
                FOR v_p_saldo IN
                    SELECT partida_id, saldo FROM v_factura_partidas_saldo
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
                    SELECT partida_id, saldo FROM v_factura_partidas_saldo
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

        IF p_cfdi IS NOT NULL THEN
            INSERT INTO facturas_proveedor_cfdi (
                organizacion_id, factura_id, uuid_fiscal, version, rfc_emisor, nombre_emisor,
                rfc_receptor, serie, folio, fecha_emision, moneda, tipo_cambio, subtotal,
                descuento, impuestos_trasladados, impuestos_retenidos, total,
                metodo_pago, forma_pago, xml_contenido
            ) VALUES (
                p_org, p_factura_id, v_uuid, COALESCE(p_cfdi->>'version', '4.0'),
                UPPER(COALESCE(p_cfdi->>'rfc_emisor', '')), COALESCE(p_cfdi->>'nombre_emisor', 'PROVEEDOR'),
                UPPER(COALESCE(p_cfdi->>'rfc_receptor', '')), p_cfdi->>'serie', p_cfdi->>'folio',
                COALESCE((p_cfdi->>'fecha_emision')::timestamptz, timezone('utc', now())),
                COALESCE(p_cfdi->>'moneda', v_fac.moneda), COALESCE((p_cfdi->>'tipo_cambio')::numeric, 1.0),
                COALESCE((p_cfdi->>'subtotal')::numeric, p_subtotal, v_importe),
                COALESCE((p_cfdi->>'descuento')::numeric, p_descuento, 0),
                COALESCE((p_cfdi->>'impuestos_trasladados')::numeric, p_impuestos_trasladados, 0),
                COALESCE((p_cfdi->>'impuestos_retenidos')::numeric, p_impuestos_retenidos, 0),
                v_importe, p_cfdi->>'metodo_pago', p_cfdi->>'forma_pago',
                COALESCE(p_cfdi->>'xml_contenido', '')
            )
            ON CONFLICT (organizacion_id, uuid_fiscal) DO NOTHING;
        END IF;

        -- F5: auto-ligar complementos REP huérfanos que ya referenciaban este UUID
        PERFORM religar_complementos_huerfanos(p_org, p_factura_id);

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
-- R1 y R2 (Ronda 2): Actualizar guardar_factura_con_partidas para proteger
-- edición de respaldo_nota (proveedor/moneda/importe <= por_facturar) y
-- nota_remision (importe >= facturado en respaldos vigentes).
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
    v_nota_padre RECORD;
    v_otros_respaldos NUMERIC(14,2) := 0;
    v_facturado_respaldos NUMERIC(14,2) := 0;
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

        -- R1: Candados al editar una factura de respaldo (respaldo_nota)
        IF v_factura.tipo_documento = 'respaldo_nota' THEN
            SELECT * INTO v_nota_padre
            FROM facturas_proveedor
            WHERE id = v_factura.nota_remision_id AND organizacion_id = p_organizacion_id
            FOR UPDATE;

            IF v_nota_padre.id IS NULL THEN
                RAISE EXCEPTION 'nota_padre_no_encontrada: La nota de remisión asociada no existe'
                    USING ERRCODE = 'P0002';
            END IF;
            IF p_proveedor_id <> v_nota_padre.proveedor_id THEN
                RAISE EXCEPTION 'respaldo_proveedor_distinto: El respaldo debe pertenecer al mismo proveedor de la nota de remisión'
                    USING ERRCODE = '23514';
            END IF;
            IF UPPER(COALESCE(p_moneda, 'MXN')) <> UPPER(COALESCE(v_nota_padre.moneda, 'MXN')) THEN
                RAISE EXCEPTION 'respaldo_moneda_distinta: El respaldo debe tener la misma moneda de la nota de remisión'
                    USING ERRCODE = '23514';
            END IF;

            SELECT COALESCE(SUM(round(importe, 2)), 0)::NUMERIC(14,2) INTO v_otros_respaldos
            FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND nota_remision_id = v_nota_padre.id
              AND tipo_documento = 'respaldo_nota'
              AND estado <> 'cancelada'
              AND id <> v_factura_id;

            IF v_importe_redondeado > round(v_nota_padre.importe - v_otros_respaldos, 2) + 0.001 THEN
                RAISE EXCEPTION 'respaldo_excede_por_facturar: El respaldo excede lo pendiente por facturar de la nota'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        -- R2: Candados al editar una nota de remisión que ya tiene respaldos vigentes
        IF v_factura.tipo_documento = 'nota_remision' THEN
            SELECT COALESCE(SUM(round(importe, 2)), 0)::NUMERIC(14,2) INTO v_facturado_respaldos
            FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND nota_remision_id = v_factura_id
              AND tipo_documento = 'respaldo_nota'
              AND estado <> 'cancelada';

            IF v_facturado_respaldos > 0 THEN
                IF p_proveedor_id <> v_factura.proveedor_id THEN
                    RAISE EXCEPTION 'nota_con_respaldos_proveedor: Desvincula las facturas de respaldo antes de cambiar el proveedor de la nota'
                        USING ERRCODE = '23514';
                END IF;
                IF UPPER(COALESCE(p_moneda, 'MXN')) <> UPPER(COALESCE(v_factura.moneda, 'MXN')) THEN
                    RAISE EXCEPTION 'nota_con_respaldos_moneda: Desvincula las facturas de respaldo antes de cambiar la moneda de la nota'
                        USING ERRCODE = '23514';
                END IF;
                IF v_importe_redondeado < v_facturado_respaldos - 0.001 THEN
                    RAISE EXCEPTION 'nota_menor_que_respaldos: El importe de la nota no puede ser menor a lo ya facturado en respaldos'
                        USING ERRCODE = '23514';
                END IF;
            END IF;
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
            DELETE FROM pagos_factura_partidas
            WHERE organizacion_id = p_organizacion_id
              AND pago_id IN (
                  SELECT id FROM pagos_factura
                  WHERE factura_id = v_factura_id
                    AND organizacion_id = p_organizacion_id
                    AND anulado = true
              );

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
-- Permisos estrictos de RPCs (service_role)
-- ============================================================================
REVOKE ALL ON FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) TO service_role;
ALTER FUNCTION guardar_factura_con_partidas(UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) SET search_path = public;
REVOKE ALL ON FUNCTION religar_complementos_huerfanos(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION religar_complementos_huerfanos(UUID, UUID) TO service_role;
ALTER FUNCTION religar_complementos_huerfanos(UUID, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) TO service_role;
ALTER FUNCTION registrar_pago_factura(UUID, UUID, DATE, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID, BOOLEAN, TEXT, TEXT) TO service_role;
ALTER FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID, BOOLEAN, TEXT, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC, BOOLEAN, TEXT) TO service_role;
ALTER FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC, BOOLEAN, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID, BOOLEAN, TEXT) TO service_role;
ALTER FUNCTION asignar_movimiento_bancario(UUID, UUID, UUID, UUID, BOOLEAN, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) TO service_role;
ALTER FUNCTION registrar_nota_credito(UUID, UUID, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) TO service_role;
ALTER FUNCTION aplicar_nota_credito(UUID, UUID, JSONB) SET search_path = public;

REVOKE ALL ON FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) TO service_role;
ALTER FUNCTION cancelar_nota_credito(UUID, UUID, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION crear_respaldo_nota(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION crear_respaldo_nota(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, JSONB, JSONB) TO service_role;
ALTER FUNCTION crear_respaldo_nota(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, JSONB, JSONB) SET search_path = public;

REVOKE ALL ON FUNCTION vincular_factura_como_respaldo(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION vincular_factura_como_respaldo(UUID, UUID, UUID) TO service_role;
ALTER FUNCTION vincular_factura_como_respaldo(UUID, UUID, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION desvincular_respaldo_nota(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION desvincular_respaldo_nota(UUID, UUID) TO service_role;
ALTER FUNCTION desvincular_respaldo_nota(UUID, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION descontar_devolucion_proveedor(UUID, UUID, UUID, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION descontar_devolucion_proveedor(UUID, UUID, UUID, DATE, UUID) TO service_role;
ALTER FUNCTION descontar_devolucion_proveedor(UUID, UUID, UUID, DATE, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) TO service_role;
ALTER FUNCTION convertir_nota_remision_a_factura(UUID, UUID, TEXT, DATE, TEXT, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB) SET search_path = public;

COMMIT;

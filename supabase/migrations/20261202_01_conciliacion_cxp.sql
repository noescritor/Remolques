-- Migración: Conciliación de proveedores, pagos sin factura obligatoria y complementos de pago (REP)
-- Fecha: 2026-12-02
-- Idempotente y 100% aditiva: no borra ni modifica facturas ni pagos existentes.

BEGIN;

-- 1. Tabla cxp_pagos_proveedor: pagos/transferencias al proveedor (sin factura obligatoria)
CREATE TABLE IF NOT EXISTS cxp_pagos_proveedor (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proveedor_id UUID NOT NULL REFERENCES proveedores(id) ON DELETE RESTRICT,
    fecha_pago DATE NOT NULL,
    monto NUMERIC(14,2) NOT NULL CHECK (monto > 0),
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD')),
    tipo_cambio NUMERIC(12,4) CHECK (tipo_cambio IS NULL OR tipo_cambio > 0),
    forma_pago TEXT NOT NULL DEFAULT 'transferencia',
    referencia TEXT,
    notas TEXT,
    anulado BOOLEAN NOT NULL DEFAULT false,
    anulado_motivo TEXT,
    anulado_at TIMESTAMPTZ,
    usuario_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_pagos_proveedor ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_pagos_proveedor_policy" ON cxp_pagos_proveedor;
CREATE POLICY "org_cxp_pagos_proveedor_policy" ON cxp_pagos_proveedor
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_pagos_prov_org_fecha
    ON cxp_pagos_proveedor (organizacion_id, fecha_pago DESC);
CREATE INDEX IF NOT EXISTS idx_cxp_pagos_prov_org_prov_moneda
    ON cxp_pagos_proveedor (organizacion_id, proveedor_id, moneda, anulado);

-- Índice único parcial para impedir duplicados con referencia no vacía en pagos vigentes
CREATE UNIQUE INDEX IF NOT EXISTS uq_cxp_pagos_prov_dedup_ref
    ON cxp_pagos_proveedor (
      organizacion_id,
      proveedor_id,
      fecha_pago,
      monto,
      moneda,
      lower(btrim(referencia))
    )
    WHERE anulado = false AND referencia IS NOT NULL AND btrim(referencia) <> '';

-- 2. Relación aditiva desde pagos_factura hacia cxp_pagos_proveedor
--    Los pagos existentes quedan con pago_proveedor_id = NULL (pago directo a factura).
ALTER TABLE pagos_factura
    ADD COLUMN IF NOT EXISTS pago_proveedor_id UUID REFERENCES cxp_pagos_proveedor(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_pagos_factura_pago_proveedor
    ON pagos_factura (pago_proveedor_id)
    WHERE pago_proveedor_id IS NOT NULL;

-- 3. Marcado manual PUE/PPD en facturas capturadas sin XML
ALTER TABLE facturas_proveedor
    ADD COLUMN IF NOT EXISTS metodo_pago_manual TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_facturas_proveedor_metodo_pago_manual') THEN
        ALTER TABLE facturas_proveedor
            ADD CONSTRAINT chk_facturas_proveedor_metodo_pago_manual
            CHECK (metodo_pago_manual IS NULL OR metodo_pago_manual IN ('PUE', 'PPD'));
    END IF;
END $$;

-- 4. Complementos de pago (REP): cabecera XML tipo P
CREATE TABLE IF NOT EXISTS cxp_complementos_pago (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proveedor_id UUID REFERENCES proveedores(id) ON DELETE SET NULL,
    uuid_fiscal TEXT NOT NULL,
    version_cfdi TEXT NOT NULL CHECK (version_cfdi IN ('3.3', '4.0')),
    version_pagos TEXT NOT NULL CHECK (version_pagos IN ('1.0', '2.0')),
    rfc_emisor TEXT NOT NULL,
    nombre_emisor TEXT,
    rfc_receptor TEXT NOT NULL,
    fecha_emision TIMESTAMPTZ NOT NULL,
    fecha_timbrado TIMESTAMPTZ,
    serie TEXT,
    folio TEXT,
    xml_contenido TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_cxp_rep_org_uuid UNIQUE (organizacion_id, uuid_fiscal)
);

ALTER TABLE cxp_complementos_pago ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_complementos_pago_policy" ON cxp_complementos_pago;
CREATE POLICY "org_cxp_complementos_pago_policy" ON cxp_complementos_pago
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_rep_org_prov
    ON cxp_complementos_pago (organizacion_id, proveedor_id);
CREATE INDEX IF NOT EXISTS idx_cxp_rep_org_fecha
    ON cxp_complementos_pago (organizacion_id, fecha_emision DESC);

-- 5. Nodos <Pago> dentro de cada complemento REP
CREATE TABLE IF NOT EXISTS cxp_complementos_pago_pagos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    complemento_id UUID NOT NULL REFERENCES cxp_complementos_pago(id) ON DELETE CASCADE,
    fecha_pago TIMESTAMPTZ NOT NULL,
    forma_pago_p TEXT NOT NULL,
    moneda_p TEXT NOT NULL,
    tipo_cambio_p NUMERIC(12,6) DEFAULT 1,
    monto NUMERIC(14,2) NOT NULL CHECK (monto >= 0),
    num_operacion TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_complementos_pago_pagos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_rep_pagos_policy" ON cxp_complementos_pago_pagos;
CREATE POLICY "org_cxp_rep_pagos_policy" ON cxp_complementos_pago_pagos
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_rep_pagos_comp
    ON cxp_complementos_pago_pagos (complemento_id);

-- 6. Nodos <DoctoRelacionado> dentro de cada <Pago> de un REP
CREATE TABLE IF NOT EXISTS cxp_complementos_pago_doctos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    complemento_id UUID NOT NULL REFERENCES cxp_complementos_pago(id) ON DELETE CASCADE,
    pago_rep_id UUID NOT NULL REFERENCES cxp_complementos_pago_pagos(id) ON DELETE CASCADE,
    factura_id UUID REFERENCES facturas_proveedor(id) ON DELETE SET NULL,
    id_documento TEXT NOT NULL,
    serie TEXT,
    folio TEXT,
    moneda_dr TEXT NOT NULL DEFAULT 'MXN',
    equivalencia_dr NUMERIC(14,6) DEFAULT 1,
    num_parcialidad INTEGER,
    imp_saldo_ant NUMERIC(14,2),
    imp_pagado NUMERIC(14,2) NOT NULL CHECK (imp_pagado >= 0),
    imp_saldo_insoluto NUMERIC(14,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE cxp_complementos_pago_doctos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "org_cxp_rep_doctos_policy" ON cxp_complementos_pago_doctos;
CREATE POLICY "org_cxp_rep_doctos_policy" ON cxp_complementos_pago_doctos
    FOR ALL TO authenticated
    USING (organizacion_id = get_current_org_id())
    WITH CHECK (organizacion_id = get_current_org_id());

CREATE INDEX IF NOT EXISTS idx_cxp_rep_doctos_org_doc
    ON cxp_complementos_pago_doctos (organizacion_id, id_documento);
CREATE INDEX IF NOT EXISTS idx_cxp_rep_doctos_factura
    ON cxp_complementos_pago_doctos (factura_id)
    WHERE factura_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cxp_rep_doctos_comp
    ON cxp_complementos_pago_doctos (complemento_id);

-- 7. RPCs atómicas para pagos al proveedor (D1) y complementos REP (D2)
--    Reusan registrar_pago_factura y anular_pago_factura para mantener
--    bloqueos FOR UPDATE, tipo_cambio en USD y pagos_factura_partidas sincronizados.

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
        -- Bloquear al proveedor para serializar pagos simultáneos y evitar sobreaplicación FIFO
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
                    p_org,
                    v_fac.id,
                    p_fecha,
                    v_ap.monto,
                    CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
                    v_forma,
                    p_referencia,
                    NULL,
                    p_notas,
                    NULL
                );

                IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                    RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago a la factura');
                END IF;

                v_pf_id := (v_res->>'pago_id')::UUID;
                UPDATE pagos_factura
                SET pago_proveedor_id = v_pago_prov_id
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

                SELECT ROUND(v_fac.importe - COALESCE(SUM(monto), 0), 2) INTO v_saldo
                FROM pagos_factura
                WHERE factura_id = v_fac.id AND organizacion_id = p_org AND anulado = false;

                IF COALESCE(v_saldo, 0) > 0.009 THEN
                    v_a_aplicar := ROUND(LEAST(v_restante, v_saldo), 2);
                    IF v_a_aplicar > 0 THEN
                        v_res := registrar_pago_factura(
                            p_org,
                            v_fac.id,
                            p_fecha,
                            v_a_aplicar,
                            CASE WHEN v_moneda = 'USD' THEN p_tipo_cambio ELSE NULL END,
                            v_forma,
                            p_referencia,
                            NULL,
                            p_notas,
                            NULL
                        );

                        IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                            RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_aplicacion'), COALESCE(v_res->>'mensaje', 'No se pudo aplicar el pago FIFO');
                        END IF;

                        v_pf_id := (v_res->>'pago_id')::UUID;
                        UPDATE pagos_factura
                        SET pago_proveedor_id = v_pago_prov_id
                        WHERE id = v_pf_id AND organizacion_id = p_org;

                        v_aplicado := ROUND(v_aplicado + v_a_aplicar, 2);
                        v_restante := ROUND(v_restante - v_a_aplicar, 2);
                        v_aplicaciones_out := v_aplicaciones_out || jsonb_build_array(
                            jsonb_build_object(
                                'pago_factura_id', v_pf_id,
                                'factura_id', v_fac.id,
                                'folio', v_fac.folio,
                                'monto', v_a_aplicar
                            )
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
                RETURN jsonb_build_object(
                    'exito', false,
                    'error', COALESCE(v_err_parts[2], 'error_validacion'),
                    'mensaje', COALESCE(v_err_parts[3], SQLERRM)
                );
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

CREATE OR REPLACE FUNCTION reaplicar_pago_proveedor(
    p_org UUID,
    p_pago_proveedor_id UUID,
    p_aplicaciones JSONB,
    p_tipo_cambio NUMERIC DEFAULT NULL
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

        -- Bloquear al proveedor para serializar operaciones concurrentes
        PERFORM 1 FROM proveedores WHERE id = v_pago.proveedor_id AND organizacion_id = p_org FOR UPDATE;

        v_tc := COALESCE(p_tipo_cambio, v_pago.tipo_cambio);
        IF UPPER(COALESCE(v_pago.moneda, 'MXN')) = 'USD' AND (v_tc IS NULL OR v_tc <= 0) THEN
            RAISE EXCEPTION 'CXP_ERR|tipo_cambio_requerido|El tipo de cambio es obligatorio para pagos en dólares';
        END IF;

        -- 1. Anular aplicaciones vigentes previas dentro de la misma transacción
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

        -- 2. Aplicar las nuevas asignaciones vía registrar_pago_factura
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
                NULL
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
            updated_at = now()
        WHERE id = p_pago_proveedor_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'pago_proveedor_id', p_pago_proveedor_id,
            'monto', v_pago.monto,
            'moneda', v_pago.moneda,
            'monto_aplicado', v_aplicado,
            'saldo_a_favor', GREATEST(0, ROUND(v_pago.monto - v_aplicado, 2)),
            'aplicaciones', v_aplicaciones_out
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object(
                    'exito', false,
                    'error', COALESCE(v_err_parts[2], 'error_validacion'),
                    'mensaje', COALESCE(v_err_parts[3], SQLERRM)
                );
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

CREATE OR REPLACE FUNCTION anular_pago_proveedor(
    p_org UUID,
    p_pago_proveedor_id UUID,
    p_motivo TEXT
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_motivo TEXT;
    v_pago RECORD;
    v_pf RECORD;
    v_res JSONB;
    v_count INTEGER := 0;
    v_err_parts TEXT[];
BEGIN
    v_motivo := BTRIM(COALESCE(p_motivo, ''));
    IF v_motivo = '' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'motivo_requerido', 'mensaje', 'El motivo de anulación es obligatorio');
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
            RAISE EXCEPTION 'CXP_ERR|ya_anulado|El pago ya se encuentra anulado';
        END IF;

        FOR v_pf IN
            SELECT id
            FROM pagos_factura
            WHERE pago_proveedor_id = p_pago_proveedor_id
              AND organizacion_id = p_org
              AND anulado = false
            FOR UPDATE
        LOOP
            v_res := anular_pago_factura(p_org, v_pf.id, v_motivo);
            IF NOT COALESCE((v_res->>'exito')::BOOLEAN, false) THEN
                RAISE EXCEPTION 'CXP_ERR|%|%', COALESCE(v_res->>'error', 'error_anulacion'), COALESCE(v_res->>'mensaje', 'No se pudo anular una aplicación del pago');
            END IF;
            v_count := v_count + 1;
        END LOOP;

        UPDATE cxp_pagos_proveedor
        SET anulado = true,
            anulado_motivo = v_motivo,
            anulado_at = now(),
            updated_at = now()
        WHERE id = p_pago_proveedor_id AND organizacion_id = p_org;

        RETURN jsonb_build_object(
            'exito', true,
            'pago_proveedor_id', p_pago_proveedor_id,
            'aplicaciones_anuladas', v_count
        );
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLERRM LIKE 'CXP_ERR|%' THEN
                v_err_parts := string_to_array(SQLERRM, '|');
                RETURN jsonb_build_object(
                    'exito', false,
                    'error', COALESCE(v_err_parts[2], 'error_validacion'),
                    'mensaje', COALESCE(v_err_parts[3], SQLERRM)
                );
            END IF;
            RETURN jsonb_build_object('exito', false, 'error', 'error_interno', 'mensaje', SQLERRM);
    END;
END;
$$;

CREATE OR REPLACE FUNCTION guardar_complemento_pago_rep(
    p_org UUID,
    p_cabecera JSONB,
    p_pagos JSONB
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_comp_id UUID;
    v_pago_id UUID;
    v_pago JSONB;
    v_doc JSONB;
    v_pagos_count INTEGER := 0;
    v_doctos_count INTEGER := 0;
BEGIN
    IF p_cabecera IS NULL OR p_pagos IS NULL OR jsonb_typeof(p_pagos) <> 'array' THEN
        RETURN jsonb_build_object('exito', false, 'error', 'payload_invalido', 'mensaje', 'Datos de complemento inválidos');
    END IF;

    BEGIN
        INSERT INTO cxp_complementos_pago (
            organizacion_id,
            proveedor_id,
            uuid_fiscal,
            version_cfdi,
            version_pagos,
            rfc_emisor,
            nombre_emisor,
            rfc_receptor,
            fecha_emision,
            fecha_timbrado,
            serie,
            folio,
            xml_contenido
        ) VALUES (
            p_org,
            NULLIF(p_cabecera->>'proveedor_id', '')::UUID,
            UPPER(BTRIM(p_cabecera->>'uuid_fiscal')),
            p_cabecera->>'version_cfdi',
            p_cabecera->>'version_pagos',
            UPPER(BTRIM(p_cabecera->>'rfc_emisor')),
            NULLIF(p_cabecera->>'nombre_emisor', ''),
            UPPER(BTRIM(p_cabecera->>'rfc_receptor')),
            (p_cabecera->>'fecha_emision')::TIMESTAMPTZ,
            NULLIF(p_cabecera->>'fecha_timbrado', '')::TIMESTAMPTZ,
            NULLIF(p_cabecera->>'serie', ''),
            NULLIF(p_cabecera->>'folio', ''),
            p_cabecera->>'xml_contenido'
        )
        RETURNING id INTO v_comp_id;

        FOR v_pago IN SELECT * FROM jsonb_array_elements(p_pagos)
        LOOP
            INSERT INTO cxp_complementos_pago_pagos (
                organizacion_id,
                complemento_id,
                fecha_pago,
                forma_pago_p,
                moneda_p,
                tipo_cambio_p,
                monto,
                num_operacion
            ) VALUES (
                p_org,
                v_comp_id,
                (v_pago->>'fecha_pago')::TIMESTAMPTZ,
                COALESCE(NULLIF(v_pago->>'forma_pago_p', ''), '03'),
                UPPER(COALESCE(NULLIF(v_pago->>'moneda_p', ''), 'MXN')),
                COALESCE((v_pago->>'tipo_cambio_p')::NUMERIC, 1),
                ROUND(COALESCE((v_pago->>'monto')::NUMERIC, 0), 2),
                NULLIF(v_pago->>'num_operacion', '')
            )
            RETURNING id INTO v_pago_id;

            v_pagos_count := v_pagos_count + 1;

            IF v_pago->'doctos' IS NOT NULL AND jsonb_typeof(v_pago->'doctos') = 'array' THEN
                FOR v_doc IN SELECT * FROM jsonb_array_elements(v_pago->'doctos')
                LOOP
                    INSERT INTO cxp_complementos_pago_doctos (
                        organizacion_id,
                        complemento_id,
                        pago_rep_id,
                        factura_id,
                        id_documento,
                        serie,
                        folio,
                        moneda_dr,
                        equivalencia_dr,
                        num_parcialidad,
                        imp_saldo_ant,
                        imp_pagado,
                        imp_saldo_insoluto
                    ) VALUES (
                        p_org,
                        v_comp_id,
                        v_pago_id,
                        NULLIF(v_doc->>'factura_id', '')::UUID,
                        UPPER(BTRIM(v_doc->>'id_documento')),
                        NULLIF(v_doc->>'serie', ''),
                        NULLIF(v_doc->>'folio', ''),
                        UPPER(COALESCE(NULLIF(v_doc->>'moneda_dr', ''), 'MXN')),
                        COALESCE((v_doc->>'equivalencia_dr')::NUMERIC, 1),
                        NULLIF(v_doc->>'num_parcialidad', '')::INTEGER,
                        NULLIF(v_doc->>'imp_saldo_ant', '')::NUMERIC,
                        ROUND(COALESCE((v_doc->>'imp_pagado')::NUMERIC, 0), 2),
                        NULLIF(v_doc->>'imp_saldo_insoluto', '')::NUMERIC
                    );
                    v_doctos_count := v_doctos_count + 1;
                END LOOP;
            END IF;
        END LOOP;

        RETURN jsonb_build_object(
            'exito', true,
            'complemento_id', v_comp_id,
            'pagos_guardados', v_pagos_count,
            'doctos_guardados', v_doctos_count
        );
    EXCEPTION
        WHEN unique_violation THEN
            RETURN jsonb_build_object('exito', false, 'error', 'duplicado', 'mensaje', 'El complemento ya está registrado');
        WHEN OTHERS THEN
            RETURN jsonb_build_object('exito', false, 'error', 'error_guardado_rep', 'mensaje', SQLERRM);
    END;
END;
$$;

REVOKE ALL ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID) TO service_role;
ALTER FUNCTION registrar_pago_proveedor(UUID, UUID, DATE, NUMERIC, TEXT, NUMERIC, TEXT, TEXT, TEXT, JSONB, BOOLEAN, UUID) SET search_path = public;

REVOKE ALL ON FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC) TO service_role;
ALTER FUNCTION reaplicar_pago_proveedor(UUID, UUID, JSONB, NUMERIC) SET search_path = public;

REVOKE ALL ON FUNCTION anular_pago_proveedor(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION anular_pago_proveedor(UUID, UUID, TEXT) TO service_role;
ALTER FUNCTION anular_pago_proveedor(UUID, UUID, TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION guardar_complemento_pago_rep(UUID, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION guardar_complemento_pago_rep(UUID, JSONB, JSONB) TO service_role;
ALTER FUNCTION guardar_complemento_pago_rep(UUID, JSONB, JSONB) SET search_path = public;

COMMIT;

-- 8. Diagnóstico de solo lectura: facturas por año, con/sin XML y PUE/PPD (1 fila por factura)
SELECT
  EXTRACT(YEAR FROM f.fecha_emision)::INT AS anio,
  COUNT(*) AS total_facturas,
  COUNT(*) FILTER (WHERE f.estado <> 'cancelada') AS facturas_activas,
  COUNT(*) FILTER (WHERE f.estado = 'cancelada') AS facturas_canceladas,
  COUNT(*) FILTER (WHERE c.id IS NOT NULL) AS con_xml,
  COUNT(*) FILTER (WHERE c.id IS NULL) AS sin_xml,
  COUNT(*) FILTER (WHERE UPPER(COALESCE(c.metodo_pago, f.metodo_pago_manual, '')) = 'PUE') AS pue,
  COUNT(*) FILTER (WHERE UPPER(COALESCE(c.metodo_pago, f.metodo_pago_manual, '')) = 'PPD') AS ppd
FROM facturas_proveedor f
LEFT JOIN LATERAL (
  SELECT cfdi.id, cfdi.metodo_pago
  FROM facturas_proveedor_cfdi cfdi
  WHERE cfdi.organizacion_id = f.organizacion_id
    AND (cfdi.factura_id = f.id OR (f.uuid_fiscal IS NOT NULL AND UPPER(cfdi.uuid_fiscal) = UPPER(f.uuid_fiscal)))
  ORDER BY (cfdi.factura_id = f.id) DESC, cfdi.created_at DESC
  LIMIT 1
) c ON true
GROUP BY EXTRACT(YEAR FROM f.fecha_emision)::INT
ORDER BY anio DESC;

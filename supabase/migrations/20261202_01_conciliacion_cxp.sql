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

COMMIT;

-- 7. Diagnóstico de solo lectura: facturas por año, con/sin XML y PUE/PPD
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
LEFT JOIN facturas_proveedor_cfdi c
  ON c.organizacion_id = f.organizacion_id
 AND (c.factura_id = f.id OR (f.uuid_fiscal IS NOT NULL AND UPPER(c.uuid_fiscal) = UPPER(f.uuid_fiscal)))
GROUP BY EXTRACT(YEAR FROM f.fecha_emision)::INT
ORDER BY anio DESC;

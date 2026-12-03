-- Migración: Módulo Proyectos — Bloque T (Trazabilidad)
-- Crea proyectos_pedido, proyecto_facturas_cliente, proyecto_eventos,
-- folios consecutivos con advisory lock, triggers de asignación/herencia,
-- RPC atómica de fusión y relleno idempotente de órdenes y compras existentes.
-- NOTA: No toca ni reutiliza la tabla vieja `proyectos` (abril 2026, ids text).
-- Idempotente: segura para ejecutarse dos o más veces sin duplicar proyectos.

BEGIN;

-- ============================================================================
-- 1. Tabla proyectos_pedido
-- ============================================================================
CREATE TABLE IF NOT EXISTS proyectos_pedido (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    folio TEXT NOT NULL,
    nombre TEXT NOT NULL CHECK (char_length(btrim(nombre)) BETWEEN 1 AND 200),
    cliente_id TEXT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    fecha_pedido DATE NULL,
    estado TEXT NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'cerrado', 'cancelado', 'fusionado')),
    fusionado_en UUID NULL REFERENCES proyectos_pedido(id) ON DELETE RESTRICT,
    origen TEXT NOT NULL CHECK (origen IN ('cotizacion', 'manual', 'carga_inicial', 'migracion')),
    notas TEXT NULL,
    creado_por UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_proyectos_pedido_org_folio UNIQUE (organizacion_id, folio),
    CONSTRAINT chk_proyectos_pedido_fusionado CHECK (
        (estado = 'fusionado' AND fusionado_en IS NOT NULL AND fusionado_en <> id)
        OR (estado <> 'fusionado' AND fusionado_en IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_proyectos_pedido_org_estado
    ON proyectos_pedido (organizacion_id, estado);
CREATE INDEX IF NOT EXISTS idx_proyectos_pedido_org_cliente
    ON proyectos_pedido (organizacion_id, cliente_id)
    WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_proyectos_pedido_org_created
    ON proyectos_pedido (organizacion_id, created_at DESC);

-- ============================================================================
-- 2. Columnas nuevas en tablas existentes (nullable + índices)
-- ============================================================================
ALTER TABLE ordenes_trabajo
    ADD COLUMN IF NOT EXISTS proyecto_id UUID NULL REFERENCES proyectos_pedido(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_ordenes_trabajo_proyecto_id
    ON ordenes_trabajo (organizacion_id, proyecto_id);

ALTER TABLE cotizaciones
    ADD COLUMN IF NOT EXISTS proyecto_id UUID NULL REFERENCES proyectos_pedido(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_cotizaciones_proyecto_id
    ON cotizaciones (proyecto_id)
    WHERE proyecto_id IS NOT NULL;

ALTER TABLE compras_proveedor
    ADD COLUMN IF NOT EXISTS proyecto_id UUID NULL REFERENCES proyectos_pedido(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS orden_trabajo_id UUID NULL REFERENCES ordenes_trabajo(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_compras_proveedor_proyecto_id
    ON compras_proveedor (organizacion_id, proyecto_id)
    WHERE proyecto_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_compras_proveedor_orden_trabajo_id
    ON compras_proveedor (organizacion_id, orden_trabajo_id)
    WHERE orden_trabajo_id IS NOT NULL;

ALTER TABLE facturas_proveedor
    ADD COLUMN IF NOT EXISTS proyecto_id UUID NULL REFERENCES proyectos_pedido(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_facturas_proveedor_proyecto_id
    ON facturas_proveedor (organizacion_id, proyecto_id)
    WHERE proyecto_id IS NOT NULL;

-- ============================================================================
-- 3. Tabla proyecto_facturas_cliente
-- ============================================================================
CREATE TABLE IF NOT EXISTS proyecto_facturas_cliente (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proyecto_id UUID NOT NULL REFERENCES proyectos_pedido(id) ON DELETE RESTRICT,
    orden_trabajo_id UUID NULL REFERENCES ordenes_trabajo(id) ON DELETE SET NULL,
    uuid_fiscal TEXT NOT NULL CHECK (uuid_fiscal = UPPER(btrim(uuid_fiscal)) AND btrim(uuid_fiscal) <> ''),
    serie TEXT NULL,
    folio TEXT NULL,
    tipo_comprobante TEXT NOT NULL CHECK (tipo_comprobante IN ('I', 'E')),
    fecha_emision DATE NOT NULL,
    rfc_emisor TEXT NULL,
    rfc_receptor TEXT NULL,
    nombre_receptor TEXT NULL,
    moneda TEXT NOT NULL DEFAULT 'MXN',
    subtotal NUMERIC(14,2) NULL,
    iva NUMERIC(14,2) NULL,
    total NUMERIC(14,2) NULL,
    metodo_pago TEXT NULL,
    origen TEXT NOT NULL DEFAULT 'manual' CHECK (origen IN ('xml', 'manual')),
    xml_contenido TEXT NULL,
    notas TEXT NULL,
    estado TEXT NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'cancelada')),
    motivo_cancelacion TEXT NULL,
    cancelada_el TIMESTAMPTZ NULL,
    cancelada_por UUID NULL,
    creado_por UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_proyecto_facturas_cliente_org_uuid UNIQUE (organizacion_id, uuid_fiscal)
);

ALTER TABLE proyecto_facturas_cliente
    ADD COLUMN IF NOT EXISTS origen TEXT NOT NULL DEFAULT 'manual' CHECK (origen IN ('xml', 'manual')),
    ADD COLUMN IF NOT EXISTS iva NUMERIC(14,2) NULL,
    ADD COLUMN IF NOT EXISTS rfc_emisor TEXT NULL,
    ADD COLUMN IF NOT EXISTS notas TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_proyecto_facturas_cliente_org_proy
    ON proyecto_facturas_cliente (organizacion_id, proyecto_id, fecha_emision DESC);

CREATE INDEX IF NOT EXISTS idx_proyecto_facturas_cliente_orden
    ON proyecto_facturas_cliente (organizacion_id, orden_trabajo_id)
    WHERE orden_trabajo_id IS NOT NULL;

-- ============================================================================
-- 4. Tabla proyecto_eventos (bitácora)
-- ============================================================================
CREATE TABLE IF NOT EXISTS proyecto_eventos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES organizaciones(id) ON DELETE CASCADE,
    proyecto_id UUID NOT NULL REFERENCES proyectos_pedido(id) ON DELETE CASCADE,
    evento TEXT NOT NULL,
    detalle JSONB NOT NULL DEFAULT '{}'::jsonb,
    usuario_id UUID NULL,
    creado_el TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proyecto_eventos_org_proy_fecha
    ON proyecto_eventos (organizacion_id, proyecto_id, creado_el DESC);

-- ============================================================================
-- 5. RLS activado en las 3 tablas nuevas, SIN políticas para authenticated
--    (todo pasa por el API con service_role)
-- ============================================================================
ALTER TABLE proyectos_pedido ENABLE ROW LEVEL SECURITY;
ALTER TABLE proyecto_facturas_cliente ENABLE ROW LEVEL SECURITY;
ALTER TABLE proyecto_eventos ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 6. Funciones auxiliares: siguiente_folio_proyecto y cotizacion_raiz_id
-- ============================================================================
CREATE OR REPLACE FUNCTION siguiente_folio_proyecto(p_org UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_siguiente INTEGER;
BEGIN
    IF p_org IS NULL THEN
        RAISE EXCEPTION 'organizacion_id es obligatorio para generar folio de proyecto';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('proyectos_pedido_folio:' || p_org::text));

    SELECT COALESCE(
        MAX(
            CASE
                WHEN folio ~ '^PRY-[0-9]+$' THEN substring(folio FROM '^PRY-([0-9]+)$')::INTEGER
                ELSE 0
            END
        ),
        0
    ) + 1
    INTO v_siguiente
    FROM proyectos_pedido
    WHERE organizacion_id = p_org;

    RETURN 'PRY-' || LPAD(v_siguiente::TEXT, GREATEST(4, char_length(v_siguiente::TEXT)), '0');
END;
$$;

CREATE OR REPLACE FUNCTION cotizacion_raiz_id(p_cot_id TEXT)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_curr TEXT := p_cot_id;
    v_parent TEXT;
    v_steps INTEGER := 0;
BEGIN
    IF p_cot_id IS NULL THEN
        RETURN NULL;
    END IF;

    LOOP
        v_steps := v_steps + 1;
        EXIT WHEN v_steps > 25;

        SELECT cotizacion_padre_id INTO v_parent
        FROM cotizaciones
        WHERE id = v_curr;

        IF v_parent IS NULL OR v_parent = v_curr THEN
            EXIT;
        END IF;
        v_curr := v_parent;
    END LOOP;

    RETURN v_curr;
END;
$$;

-- ============================================================================
-- 7. Trigger en cotizaciones: versión nueva hereda proyecto_id del padre
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_trg_cotizaciones_heredar_proyecto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_padre_proy UUID;
    v_raiz_id TEXT;
BEGIN
    IF NEW.proyecto_id IS NULL AND NEW.cotizacion_padre_id IS NOT NULL THEN
        SELECT proyecto_id INTO v_padre_proy
        FROM cotizaciones
        WHERE id = NEW.cotizacion_padre_id;

        IF v_padre_proy IS NULL THEN
            v_raiz_id := cotizacion_raiz_id(NEW.cotizacion_padre_id);
            IF v_raiz_id IS NOT NULL THEN
                SELECT proyecto_id INTO v_padre_proy
                FROM cotizaciones
                WHERE id = v_raiz_id;
            END IF;
        END IF;

        IF v_padre_proy IS NOT NULL THEN
            NEW.proyecto_id := v_padre_proy;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cotizaciones_heredar_proyecto ON cotizaciones;
CREATE TRIGGER trg_cotizaciones_heredar_proyecto
    BEFORE INSERT ON cotizaciones
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_cotizaciones_heredar_proyecto();

-- ============================================================================
-- 8. Trigger BEFORE INSERT en ordenes_trabajo: asigna o crea proyecto_id
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_trg_ordenes_trabajo_asignar_proyecto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_proy_id UUID;
    v_raiz_id TEXT;
    v_cot RECORD;
    v_cli_nombre TEXT;
    v_desc TEXT;
    v_nombre TEXT;
    v_origen TEXT;
    v_folio TEXT;
    v_fecha DATE;
BEGIN
    IF NEW.proyecto_id IS NOT NULL THEN
        RETURN NEW;
    END IF;

    -- Caso A: orden ligada a una cotización
    IF NEW.cotizacion_id IS NOT NULL THEN
        v_raiz_id := cotizacion_raiz_id(NEW.cotizacion_id);

        -- Serializar altas concurrentes sobre la misma cotización raíz (N1)
        PERFORM 1
        FROM cotizaciones
        WHERE id = COALESCE(v_raiz_id, NEW.cotizacion_id)
        FOR UPDATE;

        -- Buscar si la cotización o su raíz ya tienen proyecto_id
        SELECT proyecto_id INTO v_proy_id
        FROM cotizaciones
        WHERE id = NEW.cotizacion_id AND proyecto_id IS NOT NULL;

        IF v_proy_id IS NULL AND v_raiz_id IS NOT NULL THEN
            SELECT proyecto_id INTO v_proy_id
            FROM cotizaciones
            WHERE id = v_raiz_id AND proyecto_id IS NOT NULL;
        END IF;

        IF v_proy_id IS NULL THEN
            SELECT id, folio, cliente_id, fecha, descripcion INTO v_cot
            FROM cotizaciones
            WHERE id = COALESCE(v_raiz_id, NEW.cotizacion_id);

            IF COALESCE(NEW.cliente_id, v_cot.cliente_id) IS NOT NULL THEN
                SELECT nombre_razon_social INTO v_cli_nombre
                FROM clientes
                WHERE id = COALESCE(NEW.cliente_id, v_cot.cliente_id);
            END IF;

            v_desc := COALESCE(
                NULLIF(BTRIM(NEW.etiqueta), ''),
                NULLIF(BTRIM(NEW.modelo), ''),
                NULLIF(BTRIM(NEW.tipo_equipo), ''),
                NULLIF(BTRIM(v_cot.descripcion), ''),
                NULLIF(BTRIM(v_cot.folio), ''),
                NULLIF(BTRIM(NEW.nomenclatura_id), ''),
                'Pedido'
            );
            v_nombre := LEFT(
                CASE
                    WHEN NULLIF(BTRIM(v_cli_nombre), '') IS NOT NULL THEN BTRIM(v_cli_nombre) || ' — ' || v_desc
                    ELSE v_desc
                END,
                200
            );
            v_fecha := COALESCE(NEW.fecha_pedido, v_cot.fecha, CURRENT_DATE);
            v_folio := siguiente_folio_proyecto(NEW.organizacion_id);

            INSERT INTO proyectos_pedido (
                organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, origen
            ) VALUES (
                NEW.organizacion_id, v_folio, v_nombre, COALESCE(NEW.cliente_id, v_cot.cliente_id),
                v_fecha, 'activo', 'cotizacion'
            )
            RETURNING id INTO v_proy_id;

            -- Asignar a la cotización raíz y a todas sus versiones
            WITH RECURSIVE arbol AS (
                SELECT id FROM cotizaciones WHERE id = COALESCE(v_raiz_id, NEW.cotizacion_id)
                UNION ALL
                SELECT c.id FROM cotizaciones c JOIN arbol a ON c.cotizacion_padre_id = a.id
            )
            UPDATE cotizaciones
            SET proyecto_id = v_proy_id
            WHERE id IN (SELECT id FROM arbol)
              AND proyecto_id IS NULL;

            INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle)
            VALUES (
                NEW.organizacion_id,
                v_proy_id,
                'creado',
                jsonb_build_object('origen', 'cotizacion', 'cotizacion_raiz_id', COALESCE(v_raiz_id, NEW.cotizacion_id))
            );
        END IF;

        NEW.proyecto_id := v_proy_id;
        RETURN NEW;
    END IF;

    -- Caso B: orden manual o carga inicial (sin cotización)
    IF NEW.caracteristicas IS NOT NULL
       AND (NEW.caracteristicas ? 'carga_inicial')
       AND LOWER(COALESCE(NEW.caracteristicas->>'carga_inicial', '')) NOT IN ('', 'false', '0') THEN
        v_origen := 'carga_inicial';
    ELSE
        v_origen := 'manual';
    END IF;

    IF NEW.cliente_id IS NOT NULL THEN
        SELECT nombre_razon_social INTO v_cli_nombre
        FROM clientes
        WHERE id = NEW.cliente_id;
    END IF;

    v_desc := COALESCE(
        NULLIF(BTRIM(NEW.etiqueta), ''),
        NULLIF(BTRIM(NEW.modelo), ''),
        NULLIF(BTRIM(NEW.tipo_equipo), ''),
        NULLIF(BTRIM(NEW.nomenclatura_id), ''),
        'Equipo'
    );
    v_nombre := LEFT(
        CASE
            WHEN NULLIF(BTRIM(v_cli_nombre), '') IS NOT NULL THEN BTRIM(v_cli_nombre) || ' — ' || v_desc
            ELSE v_desc
        END,
        200
    );
    v_fecha := COALESCE(NEW.fecha_pedido, CURRENT_DATE);
    v_folio := siguiente_folio_proyecto(NEW.organizacion_id);

    INSERT INTO proyectos_pedido (
        organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, origen
    ) VALUES (
        NEW.organizacion_id, v_folio, v_nombre, NEW.cliente_id, v_fecha, 'activo', v_origen
    )
    RETURNING id INTO v_proy_id;

    INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle)
    VALUES (
        NEW.organizacion_id,
        v_proy_id,
        'creado',
        jsonb_build_object('origen', v_origen, 'nomenclatura_id', NEW.nomenclatura_id)
    );

    NEW.proyecto_id := v_proy_id;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ordenes_trabajo_asignar_proyecto ON ordenes_trabajo;
CREATE TRIGGER trg_ordenes_trabajo_asignar_proyecto
    BEFORE INSERT ON ordenes_trabajo
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_ordenes_trabajo_asignar_proyecto();

-- ============================================================================
-- 8b. Trigger BEFORE INSERT/UPDATE en compras_proveedor: hereda proyecto de cotizacion_id
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_trg_compras_proveedor_heredar_proyecto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_proy_id UUID;
    v_raiz_id TEXT;
BEGIN
    IF NEW.proyecto_id IS NULL AND NEW.cotizacion_id IS NOT NULL THEN
        SELECT proyecto_id INTO v_proy_id
        FROM cotizaciones
        WHERE id = NEW.cotizacion_id AND proyecto_id IS NOT NULL;

        IF v_proy_id IS NULL THEN
            v_raiz_id := cotizacion_raiz_id(NEW.cotizacion_id);
            IF v_raiz_id IS NOT NULL THEN
                SELECT proyecto_id INTO v_proy_id
                FROM cotizaciones
                WHERE id = v_raiz_id AND proyecto_id IS NOT NULL;
            END IF;
        END IF;

        IF v_proy_id IS NOT NULL THEN
            NEW.proyecto_id := v_proy_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_compras_proveedor_heredar_proyecto ON compras_proveedor;
CREATE TRIGGER trg_compras_proveedor_heredar_proyecto
    BEFORE INSERT OR UPDATE OF cotizacion_id, proyecto_id ON compras_proveedor
    FOR EACH ROW
    EXECUTE FUNCTION fn_trg_compras_proveedor_heredar_proyecto();

-- ============================================================================
-- 9. RPC atómica para fusionar dos proyectos (patrón CXP_ERR|codigo|mensaje)
-- ============================================================================
CREATE OR REPLACE FUNCTION fusionar_proyectos_pedido(
    p_org UUID,
    p_destino_id UUID,
    p_origen_id UUID,
    p_usuario_id UUID DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_destino RECORD;
    v_origen RECORD;
    v_eq_count INTEGER := 0;
    v_cot_count INTEGER := 0;
    v_comp_count INTEGER := 0;
    v_fp_count INTEGER := 0;
    v_fc_count INTEGER := 0;
    v_ev_count INTEGER := 0;
    v_err_parts TEXT[];
BEGIN
    IF p_destino_id IS NULL OR p_origen_id IS NULL THEN
        RETURN jsonb_build_object('exito', false, 'error', 'parametros_invalidos', 'mensaje', 'Proyecto destino y origen son obligatorios');
    END IF;
    IF p_destino_id = p_origen_id THEN
        RETURN jsonb_build_object('exito', false, 'error', 'mismo_proyecto', 'mensaje', 'No puedes fusionar un proyecto consigo mismo');
    END IF;

    BEGIN
        -- Bloquear ambos proyectos en orden determinista para evitar deadlocks
        IF p_destino_id < p_origen_id THEN
            SELECT * INTO v_destino FROM proyectos_pedido WHERE id = p_destino_id AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_origen  FROM proyectos_pedido WHERE id = p_origen_id  AND organizacion_id = p_org FOR UPDATE;
        ELSE
            SELECT * INTO v_origen  FROM proyectos_pedido WHERE id = p_origen_id  AND organizacion_id = p_org FOR UPDATE;
            SELECT * INTO v_destino FROM proyectos_pedido WHERE id = p_destino_id AND organizacion_id = p_org FOR UPDATE;
        END IF;

        IF v_destino.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Proyecto destino no encontrado';
        END IF;
        IF v_origen.id IS NULL THEN
            RAISE EXCEPTION 'CXP_ERR|no_encontrado|Proyecto origen no encontrado';
        END IF;
        IF v_destino.estado IN ('fusionado', 'cancelado') THEN
            RAISE EXCEPTION 'CXP_ERR|estado_invalido|El proyecto destino está % y no puede recibir fusiones', v_destino.estado;
        END IF;
        IF v_origen.estado IN ('fusionado', 'cancelado') THEN
            RAISE EXCEPTION 'CXP_ERR|estado_invalido|El proyecto origen está % y no puede fusionarse', v_origen.estado;
        END IF;
        IF v_destino.cliente_id IS NOT NULL AND v_origen.cliente_id IS NOT NULL AND v_destino.cliente_id <> v_origen.cliente_id THEN
            RAISE EXCEPTION 'CXP_ERR|clientes_distintos|No se pueden fusionar proyectos de clientes distintos';
        END IF;

        -- Si el destino no tenía cliente y el origen sí, heredarlo
        IF v_destino.cliente_id IS NULL AND v_origen.cliente_id IS NOT NULL THEN
            UPDATE proyectos_pedido
            SET cliente_id = v_origen.cliente_id, updated_at = now()
            WHERE id = p_destino_id AND organizacion_id = p_org;
        END IF;

        -- Mover equipos
        UPDATE ordenes_trabajo
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_eq_count = ROW_COUNT;

        -- Mover cotizaciones
        UPDATE cotizaciones
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id;
        GET DIAGNOSTICS v_cot_count = ROW_COUNT;

        -- Mover compras a proveedor
        UPDATE compras_proveedor
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_comp_count = ROW_COUNT;

        -- Mover facturas de proveedor ligadas directo
        UPDATE facturas_proveedor
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_fp_count = ROW_COUNT;

        -- Mover facturas al cliente
        UPDATE proyecto_facturas_cliente
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_fc_count = ROW_COUNT;

        -- Mover eventos históricos del origen al destino
        UPDATE proyecto_eventos
        SET proyecto_id = p_destino_id
        WHERE proyecto_id = p_origen_id AND organizacion_id = p_org;
        GET DIAGNOSTICS v_ev_count = ROW_COUNT;

        -- Marcar proyecto origen como fusionado
        UPDATE proyectos_pedido
        SET estado = 'fusionado',
            fusionado_en = p_destino_id,
            updated_at = now()
        WHERE id = p_origen_id AND organizacion_id = p_org;

        UPDATE proyectos_pedido
        SET updated_at = now()
        WHERE id = p_destino_id AND organizacion_id = p_org;

        -- Registrar evento de fusión en el destino
        INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle, usuario_id)
        VALUES (
            p_org,
            p_destino_id,
            'fusionado',
            jsonb_build_object(
                'proyecto_origen_id', p_origen_id,
                'folio_origen', v_origen.folio,
                'nombre_origen', v_origen.nombre,
                'equipos_movidos', v_eq_count,
                'cotizaciones_movidas', v_cot_count,
                'compras_movidas', v_comp_count,
                'facturas_proveedor_movidas', v_fp_count,
                'facturas_cliente_movidas', v_fc_count,
                'eventos_movidos', v_ev_count
            ),
            p_usuario_id
        );

        RETURN jsonb_build_object(
            'exito', true,
            'proyecto_destino_id', p_destino_id,
            'proyecto_origen_id', p_origen_id,
            'equipos_movidos', v_eq_count,
            'cotizaciones_movidas', v_cot_count,
            'compras_movidas', v_comp_count,
            'facturas_proveedor_movidas', v_fp_count,
            'facturas_cliente_movidas', v_fc_count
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

-- ============================================================================
-- 10. Relleno idempotente de datos existentes (solo toca proyecto_id IS NULL)
-- ============================================================================
DO $$
DECLARE
    v_grp RECORD;
    v_ord RECORD;
    v_proy_id UUID;
    v_cli_nombre TEXT;
    v_desc TEXT;
    v_nombre TEXT;
    v_folio TEXT;
    v_origen TEXT;
    v_sin_proy INTEGER;
BEGIN
    -- 10a. Órdenes con cotización: 1 proyecto por (organizacion_id, cotizacion_raiz_id)
    FOR v_grp IN
        SELECT
            ot.organizacion_id,
            cotizacion_raiz_id(ot.cotizacion_id) AS raiz_id,
            MIN(ot.created_at) AS primera_fecha
        FROM ordenes_trabajo ot
        WHERE ot.proyecto_id IS NULL
          AND ot.cotizacion_id IS NOT NULL
        GROUP BY ot.organizacion_id, cotizacion_raiz_id(ot.cotizacion_id)
        ORDER BY MIN(ot.created_at) ASC
    LOOP
        -- Reutilizar si la cotización raíz ya tenía proyecto_id
        SELECT proyecto_id INTO v_proy_id
        FROM cotizaciones
        WHERE id = v_grp.raiz_id AND proyecto_id IS NOT NULL;

        IF v_proy_id IS NULL THEN
            SELECT
                c.folio AS cot_folio,
                c.cliente_id AS cot_cliente_id,
                c.fecha AS cot_fecha,
                c.descripcion AS cot_desc,
                ot.cliente_id AS ord_cliente_id,
                ot.fecha_pedido AS ord_fecha_pedido,
                ot.etiqueta,
                ot.modelo,
                ot.tipo_equipo,
                ot.nomenclatura_id
            INTO v_ord
            FROM ordenes_trabajo ot
            LEFT JOIN cotizaciones c ON c.id = v_grp.raiz_id
            WHERE ot.organizacion_id = v_grp.organizacion_id
              AND cotizacion_raiz_id(ot.cotizacion_id) = v_grp.raiz_id
            ORDER BY ot.created_at ASC, ot.id ASC
            LIMIT 1;

            v_cli_nombre := NULL;
            IF COALESCE(v_ord.ord_cliente_id, v_ord.cot_cliente_id) IS NOT NULL THEN
                SELECT nombre_razon_social INTO v_cli_nombre
                FROM clientes
                WHERE id = COALESCE(v_ord.ord_cliente_id, v_ord.cot_cliente_id);
            END IF;

            v_desc := COALESCE(
                NULLIF(BTRIM(v_ord.etiqueta), ''),
                NULLIF(BTRIM(v_ord.modelo), ''),
                NULLIF(BTRIM(v_ord.tipo_equipo), ''),
                NULLIF(BTRIM(v_ord.cot_desc), ''),
                NULLIF(BTRIM(v_ord.cot_folio), ''),
                NULLIF(BTRIM(v_ord.nomenclatura_id), ''),
                'Pedido'
            );
            v_nombre := LEFT(
                CASE
                    WHEN NULLIF(BTRIM(v_cli_nombre), '') IS NOT NULL THEN BTRIM(v_cli_nombre) || ' — ' || v_desc
                    ELSE v_desc
                END,
                200
            );
            v_folio := siguiente_folio_proyecto(v_grp.organizacion_id);

            INSERT INTO proyectos_pedido (
                organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, origen
            ) VALUES (
                v_grp.organizacion_id,
                v_folio,
                v_nombre,
                COALESCE(v_ord.ord_cliente_id, v_ord.cot_cliente_id),
                COALESCE(v_ord.ord_fecha_pedido, v_ord.cot_fecha, v_grp.primera_fecha::date),
                'activo',
                'migracion'
            )
            RETURNING id INTO v_proy_id;

            -- Ligar raíz y todas sus versiones
            WITH RECURSIVE arbol AS (
                SELECT id FROM cotizaciones WHERE id = v_grp.raiz_id
                UNION ALL
                SELECT c.id FROM cotizaciones c JOIN arbol a ON c.cotizacion_padre_id = a.id
            )
            UPDATE cotizaciones
            SET proyecto_id = v_proy_id
            WHERE id IN (SELECT id FROM arbol)
              AND proyecto_id IS NULL;

            INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle)
            VALUES (
                v_grp.organizacion_id,
                v_proy_id,
                'creado',
                jsonb_build_object('origen', 'migracion', 'cotizacion_raiz_id', v_grp.raiz_id)
            );
        END IF;

        -- Ligar todas las órdenes de esa cotización raíz (y sus versiones)
        UPDATE ordenes_trabajo
        SET proyecto_id = v_proy_id
        WHERE organizacion_id = v_grp.organizacion_id
          AND proyecto_id IS NULL
          AND cotizacion_id IS NOT NULL
          AND cotizacion_raiz_id(cotizacion_id) = v_grp.raiz_id;
    END LOOP;

    -- 10b. Órdenes manuales (sin cotización): 1 proyecto por orden
    FOR v_ord IN
        SELECT *
        FROM ordenes_trabajo
        WHERE proyecto_id IS NULL
          AND cotizacion_id IS NULL
        ORDER BY created_at ASC, id ASC
    LOOP
        v_cli_nombre := NULL;
        IF v_ord.cliente_id IS NOT NULL THEN
            SELECT nombre_razon_social INTO v_cli_nombre
            FROM clientes
            WHERE id = v_ord.cliente_id;
        END IF;

        IF v_ord.caracteristicas IS NOT NULL
           AND (v_ord.caracteristicas ? 'carga_inicial')
           AND LOWER(COALESCE(v_ord.caracteristicas->>'carga_inicial', '')) NOT IN ('', 'false', '0') THEN
            v_origen := 'carga_inicial';
        ELSE
            v_origen := 'migracion';
        END IF;

        v_desc := COALESCE(
            NULLIF(BTRIM(v_ord.etiqueta), ''),
            NULLIF(BTRIM(v_ord.modelo), ''),
            NULLIF(BTRIM(v_ord.tipo_equipo), ''),
            NULLIF(BTRIM(v_ord.nomenclatura_id), ''),
            'Equipo'
        );
        v_nombre := LEFT(
            CASE
                WHEN NULLIF(BTRIM(v_cli_nombre), '') IS NOT NULL THEN BTRIM(v_cli_nombre) || ' — ' || v_desc
                ELSE v_desc
            END,
            200
        );
        v_folio := siguiente_folio_proyecto(v_ord.organizacion_id);

        INSERT INTO proyectos_pedido (
            organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, origen
        ) VALUES (
            v_ord.organizacion_id,
            v_folio,
            v_nombre,
            v_ord.cliente_id,
            COALESCE(v_ord.fecha_pedido, v_ord.created_at::date),
            'activo',
            v_origen
        )
        RETURNING id INTO v_proy_id;

        UPDATE ordenes_trabajo
        SET proyecto_id = v_proy_id
        WHERE id = v_ord.id AND proyecto_id IS NULL;

        INSERT INTO proyecto_eventos (organizacion_id, proyecto_id, evento, detalle)
        VALUES (
            v_ord.organizacion_id,
            v_proy_id,
            'creado',
            jsonb_build_object('origen', v_origen, 'orden_trabajo_id', v_ord.id)
        );
    END LOOP;

    -- 10c. compras_proveedor con cotizacion_id: heredar proyecto_id de la cotización
    UPDATE compras_proveedor cp
    SET proyecto_id = COALESCE(c.proyecto_id, cr.proyecto_id)
    FROM cotizaciones c
    LEFT JOIN cotizaciones cr ON cr.id = cotizacion_raiz_id(c.id)
    WHERE cp.proyecto_id IS NULL
      AND cp.cotizacion_id IS NOT NULL
      AND c.id = cp.cotizacion_id
      AND COALESCE(c.proyecto_id, cr.proyecto_id) IS NOT NULL;

    -- 10d. Verificar que ninguna orden quedó sin proyecto antes de aplicar NOT NULL
    SELECT COUNT(*) INTO v_sin_proy
    FROM ordenes_trabajo
    WHERE proyecto_id IS NULL;

    IF v_sin_proy > 0 THEN
        RAISE EXCEPTION 'Relleno incompleto: quedaron % ordenes_trabajo sin proyecto_id', v_sin_proy;
    END IF;
END $$;

ALTER TABLE ordenes_trabajo
    ALTER COLUMN proyecto_id SET NOT NULL;

-- ============================================================================
-- 11. Permisos estrictos de RPCs (service_role)
-- ============================================================================
REVOKE ALL ON FUNCTION siguiente_folio_proyecto(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION siguiente_folio_proyecto(UUID) TO service_role;
ALTER FUNCTION siguiente_folio_proyecto(UUID) SET search_path = public;

REVOKE ALL ON FUNCTION cotizacion_raiz_id(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION cotizacion_raiz_id(TEXT) TO service_role;
ALTER FUNCTION cotizacion_raiz_id(TEXT) SET search_path = public;

REVOKE ALL ON FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) TO service_role;
ALTER FUNCTION fusionar_proyectos_pedido(UUID, UUID, UUID, UUID) SET search_path = public;

COMMIT;

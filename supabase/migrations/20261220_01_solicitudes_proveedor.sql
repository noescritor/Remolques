-- ============================================================================
-- Migración: Solicitudes de cotización a proveedores
-- Fecha: 2026-12-11
-- Descripción:
--   1. Columnas opcionales de catálogo CONTPAQi/SAT en productos + índices.
--   2. Tablas nuevas con RLS (solo SELECT a authenticated de su org;
--      escritura exclusiva vía service_role / RPC):
--        - solicitudes_proveedor
--        - solicitud_proveedor_invitados
--        - solicitud_proveedor_partidas
--        - solicitud_proveedor_precios
--        - producto_proveedor
--   3. Folio atómico: solicitudes_proveedor_folios + RPC
--      siguiente_folio_solicitud_proveedor(p_org UUID) (patrón L6).
--   4. RPC atómica generar_compras_desde_solicitud(p_org, p_solicitud, p_usuario)
--      SECURITY DEFINER exclusiva para service_role.
-- Transaccional e idempotente (puede correrse 2+ veces sin error).
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Columnas nuevas en productos (opcionales) + índices
-- ============================================================================
ALTER TABLE public.productos
    ADD COLUMN IF NOT EXISTS clave_contpaqi TEXT NULL,
    ADD COLUMN IF NOT EXISTS id_contpaqi INTEGER NULL,
    ADD COLUMN IF NOT EXISTS clave_sat TEXT NULL,
    ADD COLUMN IF NOT EXISTS clave_unidad_sat TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_org_id_contpaqi_uniq
    ON public.productos (organizacion_id, id_contpaqi)
    WHERE id_contpaqi IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_productos_org_clave_contpaqi
    ON public.productos (organizacion_id, clave_contpaqi);

-- ============================================================================
-- 2. Tablas nuevas
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.solicitudes_proveedor (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    folio TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'Borrador'
        CHECK (estado IN ('Borrador', 'Enviada', 'Cerrada', 'Cancelada')),
    fecha DATE NOT NULL DEFAULT CURRENT_DATE,
    fecha_limite DATE NULL,
    proyecto_id UUID NULL REFERENCES public.proyectos_pedido(id) ON DELETE SET NULL,
    orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE SET NULL,
    cotizacion_id TEXT NULL,
    notas TEXT NULL,
    creado_por UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organizacion_id, folio)
);

CREATE INDEX IF NOT EXISTS idx_solicitudes_proveedor_org_fecha
    ON public.solicitudes_proveedor (organizacion_id, fecha DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.solicitud_proveedor_invitados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    solicitud_id UUID NOT NULL REFERENCES public.solicitudes_proveedor(id) ON DELETE CASCADE,
    proveedor_id UUID NOT NULL REFERENCES public.proveedores(id) ON DELETE RESTRICT,
    estado TEXT NOT NULL DEFAULT 'Por enviar'
        CHECK (estado IN ('Por enviar', 'Enviada', 'Respondió', 'No cotizó')),
    enviada_el TIMESTAMPTZ NULL,
    respondio_el TIMESTAMPTZ NULL,
    dias_entrega INTEGER NULL CHECK (dias_entrega IS NULL OR dias_entrega >= 0),
    vigencia_hasta DATE NULL,
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD')),
    condiciones_pago TEXT NULL,
    notas TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (solicitud_id, proveedor_id)
);

CREATE INDEX IF NOT EXISTS idx_sol_prov_invitados_solicitud
    ON public.solicitud_proveedor_invitados (organizacion_id, solicitud_id);

CREATE TABLE IF NOT EXISTS public.solicitud_proveedor_partidas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    solicitud_id UUID NOT NULL REFERENCES public.solicitudes_proveedor(id) ON DELETE CASCADE,
    producto_id TEXT NULL REFERENCES public.productos(id) ON DELETE SET NULL,
    descripcion TEXT NOT NULL,
    cantidad NUMERIC(14,4) NOT NULL CHECK (cantidad > 0),
    unidad TEXT NULL,
    nota TEXT NULL,
    orden INTEGER NOT NULL DEFAULT 0,
    ganador_invitado_id UUID NULL REFERENCES public.solicitud_proveedor_invitados(id) ON DELETE SET NULL,
    compra_id UUID NULL REFERENCES public.compras_proveedor(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sol_prov_partidas_solicitud
    ON public.solicitud_proveedor_partidas (organizacion_id, solicitud_id, orden);

CREATE TABLE IF NOT EXISTS public.solicitud_proveedor_precios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    invitado_id UUID NOT NULL REFERENCES public.solicitud_proveedor_invitados(id) ON DELETE CASCADE,
    partida_id UUID NOT NULL REFERENCES public.solicitud_proveedor_partidas(id) ON DELETE CASCADE,
    precio_unitario NUMERIC(14,4) NULL CHECK (precio_unitario IS NULL OR precio_unitario >= 0),
    no_lo_maneja BOOLEAN NOT NULL DEFAULT false,
    clave_proveedor TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_sol_prov_precios_valor CHECK (no_lo_maneja OR precio_unitario IS NOT NULL),
    UNIQUE (invitado_id, partida_id)
);

CREATE INDEX IF NOT EXISTS idx_sol_prov_precios_invitado
    ON public.solicitud_proveedor_precios (organizacion_id, invitado_id);

CREATE INDEX IF NOT EXISTS idx_sol_prov_precios_partida
    ON public.solicitud_proveedor_precios (organizacion_id, partida_id);

CREATE TABLE IF NOT EXISTS public.producto_proveedor (
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    producto_id TEXT NOT NULL REFERENCES public.productos(id) ON DELETE CASCADE,
    proveedor_id UUID NOT NULL REFERENCES public.proveedores(id) ON DELETE CASCADE,
    clave_proveedor TEXT NULL,
    ultimo_precio NUMERIC(14,4) NULL CHECK (ultimo_precio IS NULL OR ultimo_precio >= 0),
    moneda TEXT NOT NULL DEFAULT 'MXN' CHECK (moneda IN ('MXN', 'USD')),
    fecha_ultimo_precio DATE NULL,
    origen TEXT NOT NULL DEFAULT 'solicitud' CHECK (origen IN ('solicitud', 'compra')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (organizacion_id, producto_id, proveedor_id)
);

CREATE INDEX IF NOT EXISTS idx_producto_proveedor_org_prod
    ON public.producto_proveedor (organizacion_id, producto_id);

-- ============================================================================
-- 3. RLS y privilegios (solo SELECT a authenticated de su org; escrituras solo service_role)
-- ============================================================================
DO $$
DECLARE
    t TEXT;
    pol_name TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'solicitudes_proveedor',
        'solicitud_proveedor_invitados',
        'solicitud_proveedor_partidas',
        'solicitud_proveedor_precios',
        'producto_proveedor'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
        EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);

        pol_name := 'rls_' || t || '_select';
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_name, t);
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (organizacion_id IN (SELECT organizacion_id FROM public.perfiles_organizacion WHERE usuario_id = auth.uid()))',
            pol_name,
            t
        );
    END LOOP;
END $$;

-- ============================================================================
-- 4. Folio atómico: solicitudes_proveedor_folios + siguiente_folio_solicitud_proveedor
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.solicitudes_proveedor_folios (
    organizacion_id UUID PRIMARY KEY REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    ultimo_numero INTEGER NOT NULL DEFAULT 0 CHECK (ultimo_numero >= 0)
);

ALTER TABLE public.solicitudes_proveedor_folios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.solicitudes_proveedor_folios FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.solicitudes_proveedor_folios TO service_role;

CREATE OR REPLACE FUNCTION public.siguiente_folio_solicitud_proveedor(
    p_org UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_max INTEGER := 0;
    v_siguiente INTEGER;
BEGIN
    IF p_org IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: La organización es obligatoria.'
            USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('solicitudes_proveedor_folios:' || p_org::text));

    IF NOT EXISTS (
        SELECT 1 FROM public.solicitudes_proveedor_folios WHERE organizacion_id = p_org
    ) THEN
        SELECT COALESCE(MAX(
            CASE
                WHEN substring(folio FROM '([0-9]+)$') ~ '^[0-9]{1,9}$'
                THEN substring(folio FROM '([0-9]+)$')::integer
                ELSE 0
            END
        ), 0)
        INTO v_max
        FROM public.solicitudes_proveedor
        WHERE organizacion_id = p_org
          AND folio IS NOT NULL;

        INSERT INTO public.solicitudes_proveedor_folios (organizacion_id, ultimo_numero)
        VALUES (p_org, v_max + 1)
        ON CONFLICT (organizacion_id)
        DO UPDATE SET ultimo_numero = public.solicitudes_proveedor_folios.ultimo_numero + 1
        RETURNING ultimo_numero INTO v_siguiente;
    ELSE
        UPDATE public.solicitudes_proveedor_folios
        SET ultimo_numero = ultimo_numero + 1
        WHERE organizacion_id = p_org
        RETURNING ultimo_numero INTO v_siguiente;
    END IF;

    RETURN 'SC-' || lpad(v_siguiente::text, 5, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.siguiente_folio_solicitud_proveedor(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.siguiente_folio_solicitud_proveedor(UUID) TO service_role;

-- ============================================================================
-- 5. RPC atómica: generar_compras_desde_solicitud(p_org, p_solicitud, p_usuario)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generar_compras_desde_solicitud(
    p_org UUID,
    p_solicitud UUID,
    p_usuario UUID DEFAULT NULL
)
RETURNS TABLE (
    compra_id UUID,
    folio TEXT,
    proveedor_id UUID,
    total NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    r_sol RECORD;
    r_part RECORD;
    r_inv RECORD;
    r_precio RECORD;
    r_grupo RECORD;
    v_sin_prod TEXT[] := ARRAY[]::TEXT[];
    v_prods_ajenos TEXT[] := ARRAY[]::TEXT[];
    v_pendientes_generar INTEGER := 0;
    v_next_oc INTEGER := 1;
    v_folio_oc TEXT;
    v_compra_id UUID;
    v_total_compra NUMERIC(14,2);
    v_restantes INTEGER := 0;
    v_ahora TIMESTAMPTZ := timezone('utc', now());
    v_hoy DATE := timezone('America/Mexico_City', now())::date;
BEGIN
    IF p_org IS NULL OR p_solicitud IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: Organización y solicitud son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    -- Bloquear la solicitud para serializar doble clic / llamadas concurrentes
    SELECT * INTO r_sol
    FROM public.solicitudes_proveedor
    WHERE id = p_solicitud
      AND organizacion_id = p_org
    FOR UPDATE;

    IF r_sol.id IS NULL THEN
        RAISE EXCEPTION 'solicitud_no_encontrada: La solicitud no existe o pertenece a otra organización.'
            USING ERRCODE = 'P0002';
    END IF;

    IF r_sol.estado = 'Cancelada' THEN
        RAISE EXCEPTION 'solicitud_cancelada: No se pueden generar compras de una solicitud cancelada.';
    END IF;

    -- Contar partidas con ganador pendientes de compra
    SELECT COUNT(*) INTO v_pendientes_generar
    FROM public.solicitud_proveedor_partidas
    WHERE solicitud_id = p_solicitud
      AND organizacion_id = p_org
      AND ganador_invitado_id IS NOT NULL
      AND solicitud_proveedor_partidas.compra_id IS NULL;

    IF v_pendientes_generar = 0 THEN
        RAISE EXCEPTION 'nada_que_generar: No hay partidas con ganador pendientes de generar orden de compra.';
    END IF;

    -- Validación previa todo-o-nada (si una falla, no se crea ninguna compra)
    SELECT ARRAY_AGG(descripcion ORDER BY orden, created_at)
    INTO v_sin_prod
    FROM public.solicitud_proveedor_partidas
    WHERE solicitud_id = p_solicitud
      AND organizacion_id = p_org
      AND ganador_invitado_id IS NOT NULL
      AND solicitud_proveedor_partidas.compra_id IS NULL
      AND (producto_id IS NULL OR length(trim(producto_id)) = 0);

    IF v_sin_prod IS NOT NULL AND array_length(v_sin_prod, 1) > 0 THEN
        RAISE EXCEPTION 'partida_sin_producto: Las siguientes partidas no están ligadas a un producto del catálogo: %',
            array_to_string(v_sin_prod, ', ')
            USING DETAIL = to_jsonb(v_sin_prod)::text;
    END IF;

    -- Validar que todo producto_id ganador pertenezca a p_org (todo-o-nada)
    SELECT ARRAY_AGG(p.producto_id ORDER BY p.orden, p.created_at)
    INTO v_prods_ajenos
    FROM public.solicitud_proveedor_partidas p
    LEFT JOIN public.productos pr
      ON pr.id = p.producto_id
     AND pr.organizacion_id = p_org
    WHERE p.solicitud_id = p_solicitud
      AND p.organizacion_id = p_org
      AND p.ganador_invitado_id IS NOT NULL
      AND p.compra_id IS NULL
      AND pr.id IS NULL;

    IF v_prods_ajenos IS NOT NULL AND array_length(v_prods_ajenos, 1) > 0 THEN
        RAISE EXCEPTION 'producto_invalido: Uno o más productos no existen o pertenecen a otra organización: %',
            array_to_string(v_prods_ajenos, ', ');
    END IF;

    FOR r_part IN
        SELECT p.*
        FROM public.solicitud_proveedor_partidas p
        WHERE p.solicitud_id = p_solicitud
          AND p.organizacion_id = p_org
          AND p.ganador_invitado_id IS NOT NULL
          AND p.compra_id IS NULL
        ORDER BY p.orden, p.created_at
    LOOP
        -- Validar que el invitado ganador pertenece a esta misma solicitud y organización
        SELECT * INTO r_inv
        FROM public.solicitud_proveedor_invitados
        WHERE id = r_part.ganador_invitado_id
          AND solicitud_id = p_solicitud
          AND organizacion_id = p_org;

        IF r_inv.id IS NULL THEN
            RAISE EXCEPTION 'ganador_invalido: El proveedor ganador seleccionado no pertenece a esta solicitud.';
        END IF;

        -- Validar moneda MXN (las órdenes de compra solo manejan pesos)
        IF COALESCE(r_inv.moneda, 'MXN') <> 'MXN' THEN
            RAISE EXCEPTION 'moneda_no_soportada: Las órdenes de compra solo manejan pesos (MXN); el ganador está en %.',
                r_inv.moneda;
        END IF;

        -- Validar que el ganador tiene precio y no está marcado "no lo maneja"
        SELECT * INTO r_precio
        FROM public.solicitud_proveedor_precios
        WHERE invitado_id = r_inv.id
          AND partida_id = r_part.id
          AND organizacion_id = p_org;

        IF r_precio.id IS NULL OR r_precio.no_lo_maneja = true OR r_precio.precio_unitario IS NULL THEN
            RAISE EXCEPTION 'ganador_sin_precio: El proveedor ganador no tiene precio capturado para la partida "%".',
                r_part.descripcion;
        END IF;
    END LOOP;

    -- Candado de folio OC por organización: máximo sufijo numérico (1..9 dígitos) + 1
    PERFORM pg_advisory_xact_lock(hashtext('oc_folio:' || p_org::text));

    SELECT COALESCE(MAX(
        CASE
            WHEN substring(cp.folio FROM '([0-9]+)$') ~ '^[0-9]{1,9}$'
            THEN substring(cp.folio FROM '([0-9]+)$')::integer
            ELSE 0
        END
    ), 0) + 1
    INTO v_next_oc
    FROM public.compras_proveedor cp
    WHERE cp.organizacion_id = p_org
      AND cp.folio IS NOT NULL;

    -- Crear una compra Pendiente por cada proveedor ganador
    FOR r_grupo IN
        SELECT DISTINCT inv.proveedor_id, inv.id AS invitado_id
        FROM public.solicitud_proveedor_partidas p
        JOIN public.solicitud_proveedor_invitados inv
          ON inv.id = p.ganador_invitado_id
        WHERE p.solicitud_id = p_solicitud
          AND p.organizacion_id = p_org
          AND p.ganador_invitado_id IS NOT NULL
          AND p.compra_id IS NULL
        ORDER BY inv.proveedor_id
    LOOP
        v_folio_oc := 'OC-' || lpad(v_next_oc::text, 5, '0');
        v_next_oc := v_next_oc + 1;
        v_total_compra := 0;

        INSERT INTO public.compras_proveedor (
            organizacion_id,
            folio,
            proveedor_id,
            estado,
            fecha,
            created_at,
            proyecto_id,
            orden_trabajo_id,
            cotizacion_id
        ) VALUES (
            p_org,
            v_folio_oc,
            r_grupo.proveedor_id,
            'Pendiente',
            v_ahora,
            clock_timestamp(),
            r_sol.proyecto_id,
            r_sol.orden_trabajo_id,
            r_sol.cotizacion_id
        )
        RETURNING id INTO v_compra_id;

        FOR r_part IN
            SELECT p.*, pr.precio_unitario, pr.clave_proveedor
            FROM public.solicitud_proveedor_partidas p
            JOIN public.solicitud_proveedor_precios pr
              ON pr.partida_id = p.id
             AND pr.invitado_id = p.ganador_invitado_id
            WHERE p.solicitud_id = p_solicitud
              AND p.organizacion_id = p_org
              AND p.ganador_invitado_id = r_grupo.invitado_id
              AND p.compra_id IS NULL
            ORDER BY p.orden, p.created_at
        LOOP
            INSERT INTO public.compra_items (
                compra_id,
                material_id,
                cantidad,
                costo_unitario
            ) VALUES (
                v_compra_id,
                r_part.producto_id,
                r_part.cantidad,
                r_part.precio_unitario
            );

            UPDATE public.solicitud_proveedor_partidas
            SET compra_id = v_compra_id
            WHERE id = r_part.id
              AND organizacion_id = p_org;

            INSERT INTO public.producto_proveedor (
                organizacion_id,
                producto_id,
                proveedor_id,
                clave_proveedor,
                ultimo_precio,
                moneda,
                fecha_ultimo_precio,
                origen,
                updated_at
            ) VALUES (
                p_org,
                r_part.producto_id,
                r_grupo.proveedor_id,
                NULLIF(trim(COALESCE(r_part.clave_proveedor, '')), ''),
                r_part.precio_unitario,
                'MXN',
                v_hoy,
                'solicitud',
                v_ahora
            )
            ON CONFLICT ON CONSTRAINT producto_proveedor_pkey
            DO UPDATE SET
                clave_proveedor = COALESCE(EXCLUDED.clave_proveedor, public.producto_proveedor.clave_proveedor),
                ultimo_precio = EXCLUDED.ultimo_precio,
                moneda = EXCLUDED.moneda,
                fecha_ultimo_precio = EXCLUDED.fecha_ultimo_precio,
                origen = 'solicitud',
                updated_at = v_ahora;

            v_total_compra := round(v_total_compra + (r_part.cantidad * r_part.precio_unitario), 2);
        END LOOP;

        compra_id := v_compra_id;
        folio := v_folio_oc;
        proveedor_id := r_grupo.proveedor_id;
        total := v_total_compra;
        RETURN NEXT;
    END LOOP;

    -- Si ya todas las partidas con ganador tienen compra, cerrar la solicitud
    SELECT COUNT(*) INTO v_restantes
    FROM public.solicitud_proveedor_partidas
    WHERE solicitud_id = p_solicitud
      AND organizacion_id = p_org
      AND ganador_invitado_id IS NOT NULL
      AND solicitud_proveedor_partidas.compra_id IS NULL;

    IF v_restantes = 0 THEN
        UPDATE public.solicitudes_proveedor
        SET estado = 'Cerrada',
            updated_at = v_ahora
        WHERE id = p_solicitud
          AND organizacion_id = p_org;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.generar_compras_desde_solicitud(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generar_compras_desde_solicitud(UUID, UUID, UUID) TO service_role;

-- ============================================================================
-- 6. RPC de solo lectura: sugerir_proveedores_historial(p_org, p_producto, p_palabras, p_min)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sugerir_proveedores_historial(
    p_org UUID,
    p_producto TEXT DEFAULT NULL,
    p_palabras TEXT[] DEFAULT ARRAY[]::TEXT[],
    p_min INTEGER DEFAULT 1
)
RETURNS TABLE (
    proveedor_id UUID,
    proveedor_nombre TEXT,
    contacto TEXT,
    telefono TEXT,
    tipo TEXT,
    origen TEXT,
    precio NUMERIC,
    moneda TEXT,
    fecha DATE,
    descripcion_encontrada TEXT,
    coincidencias INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_prod TEXT := NULLIF(trim(COALESCE(p_producto, '')), '');
    v_min INTEGER := GREATEST(COALESCE(p_min, 1), 1);
    v_palabras TEXT[];
BEGIN
    IF p_org IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: La organización es obligatoria.'
            USING ERRCODE = '22023';
    END IF;

    -- Normalizar palabras de búsqueda (sin acentos, minúsculas, solo alfanumérico)
    SELECT COALESCE(ARRAY_AGG(DISTINCT w), ARRAY[]::TEXT[])
    INTO v_palabras
    FROM (
        SELECT regexp_replace(
            lower(translate(COALESCE(raw_w, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')),
            '[^a-z0-9]',
            '',
            'g'
        ) AS w
        FROM unnest(COALESCE(p_palabras, ARRAY[]::TEXT[])) AS raw_w
    ) sub
    WHERE length(sub.w) > 0;

    RETURN QUERY
    WITH exactos_raw AS (
        -- Compras previas no canceladas del producto
        SELECT
            cp.proveedor_id,
            'compra'::TEXT AS origen,
            ci.costo_unitario::NUMERIC AS precio,
            'MXN'::TEXT AS moneda,
            COALESCE(cp.fecha::DATE, cp.created_at::DATE) AS fecha,
            cp.created_at AS sort_ts
        FROM public.compra_items ci
        JOIN public.compras_proveedor cp
          ON cp.id = ci.compra_id
        WHERE v_prod IS NOT NULL
          AND cp.organizacion_id = p_org
          AND COALESCE(cp.estado, '') <> 'Cancelada'
          AND cp.proveedor_id IS NOT NULL
          AND ci.material_id = v_prod

        UNION ALL

        -- Relación producto_proveedor de la organización
        SELECT
            pp.proveedor_id,
            COALESCE(pp.origen, 'solicitud')::TEXT AS origen,
            pp.ultimo_precio::NUMERIC AS precio,
            COALESCE(pp.moneda, 'MXN')::TEXT AS moneda,
            pp.fecha_ultimo_precio AS fecha,
            pp.updated_at AS sort_ts
        FROM public.producto_proveedor pp
        WHERE v_prod IS NOT NULL
          AND pp.organizacion_id = p_org
          AND pp.producto_id = v_prod
    ),
    exactos_por_prov AS (
        SELECT DISTINCT ON (er.proveedor_id)
            er.proveedor_id,
            p.nombre AS proveedor_nombre,
            p.contacto,
            p.telefono,
            'exacto'::TEXT AS tipo,
            er.origen,
            er.precio,
            er.moneda,
            er.fecha,
            NULL::TEXT AS descripcion_encontrada,
            NULL::INTEGER AS coincidencias
        FROM exactos_raw er
        JOIN public.proveedores p
          ON p.id = er.proveedor_id
         AND p.organizacion_id = p_org
        ORDER BY er.proveedor_id, er.fecha DESC NULLS LAST, er.sort_ts DESC NULLS LAST
    ),
    parecidos_eval AS (
        SELECT
            fp.proveedor_id,
            fpp.descripcion,
            fpp.precio_unitario::NUMERIC AS precio,
            COALESCE(fp.moneda, 'MXN')::TEXT AS moneda,
            fp.fecha_emision AS fecha,
            (
                SELECT COUNT(*)::INTEGER
                FROM unnest(v_palabras) AS kw
                WHERE lower(translate(COALESCE(fpp.descripcion, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'))
                      ~ ('\m' || kw || '\M')
            ) AS matches
        FROM public.factura_proveedor_partidas fpp
        JOIN public.facturas_proveedor fp
          ON fp.id = fpp.factura_id
        WHERE array_length(v_palabras, 1) > 0
          AND fpp.organizacion_id = p_org
          AND fp.organizacion_id = p_org
          AND fpp.tipo = 'concepto'
          AND COALESCE(fp.estado, '') <> 'cancelada'
          AND fp.proveedor_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM exactos_por_prov ep WHERE ep.proveedor_id = fp.proveedor_id
          )
    ),
    parecidos_por_prov AS (
        SELECT DISTINCT ON (pe.proveedor_id)
            pe.proveedor_id,
            p.nombre AS proveedor_nombre,
            p.contacto,
            p.telefono,
            'parecido'::TEXT AS tipo,
            'factura_cxp'::TEXT AS origen,
            pe.precio,
            pe.moneda,
            pe.fecha,
            pe.descripcion AS descripcion_encontrada,
            pe.matches AS coincidencias
        FROM parecidos_eval pe
        JOIN public.proveedores p
          ON p.id = pe.proveedor_id
         AND p.organizacion_id = p_org
        WHERE pe.matches >= v_min
        ORDER BY pe.proveedor_id, pe.matches DESC, pe.fecha DESC NULLS LAST
    ),
    combinado AS (
        SELECT 1 AS prio, ep.* FROM exactos_por_prov ep
        UNION ALL
        SELECT 2 AS prio, pp.* FROM parecidos_por_prov pp
    )
    SELECT
        c.proveedor_id,
        c.proveedor_nombre,
        c.contacto,
        c.telefono,
        c.tipo,
        c.origen,
        c.precio,
        c.moneda,
        c.fecha,
        c.descripcion_encontrada,
        c.coincidencias
    FROM combinado c
    ORDER BY
        c.prio ASC,
        COALESCE(c.coincidencias, 0) DESC,
        c.fecha DESC NULLS LAST,
        c.proveedor_nombre ASC
    LIMIT 10;
END;
$$;

REVOKE ALL ON FUNCTION public.sugerir_proveedores_historial(UUID, TEXT, TEXT[], INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sugerir_proveedores_historial(UUID, TEXT, TEXT[], INTEGER) TO service_role;

COMMIT;

-- ============================================================================
-- Migración: Áreas operativas por cuenta y avisos entre áreas
-- Fecha: 2026-12-07
-- Descripción:
--   1. Actualiza perfiles_organizacion.area_operativa al catálogo oficial de
--      10 áreas (o NULL = sin área), eliminando DEFAULT 'Ventas' y traduciendo
--      valores previos de forma idempotente:
--        Gerencia -> Dirección
--        Compras  -> Cuentas por pagar
--        General  -> NULL
--        Ventas   -> NULL (solo en la migración desde el esquema anterior,
--                    porque era indistinguible del DEFAULT 'Ventas')
--        Almacén  -> Almacén
--      NOTA: No toca produccion_areas (áreas físicas del taller).
--   2. Refuerza privilegios y RLS en perfiles_organizacion (solo lectura propia
--      para authenticated; sin escritura directa).
--   3. Crea tablas avisos_area y avisos_lecturas con deduplicación única por
--      (organizacion_id, clave_dedup), integridad multi-org y RLS estricto.
--   4. Crea RPCs SECURITY DEFINER (solo service_role) para alta con dedup,
--      conteo liviano, lectura individual/masiva y asignación de área.
-- ============================================================================

BEGIN;

-- 1. Actualizar catálogo y valores de perfiles_organizacion.area_operativa
DO $$
DECLARE
    v_es_esquema_viejo BOOLEAN := FALSE;
    v_conname TEXT;
BEGIN
    -- Detectar si aún estamos en el esquema previo (constraint con 'Gerencia' o default 'Ventas')
    SELECT TRUE INTO v_es_esquema_viejo
    FROM pg_constraint
    WHERE conrelid = 'public.perfiles_organizacion'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%Gerencia%'
    LIMIT 1;

    IF NOT COALESCE(v_es_esquema_viejo, FALSE) THEN
        SELECT TRUE INTO v_es_esquema_viejo
        FROM pg_attrdef d
        JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
        WHERE d.adrelid = 'public.perfiles_organizacion'::regclass
          AND a.attname = 'area_operativa'
          AND pg_get_expr(d.adbin, d.adrelid) LIKE '%Ventas%'
        LIMIT 1;
    END IF;

    -- Eliminar cualquier CHECK previo sobre area_operativa
    FOR v_conname IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.perfiles_organizacion'::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) LIKE '%area_operativa%'
    LOOP
        EXECUTE format('ALTER TABLE public.perfiles_organizacion DROP CONSTRAINT IF EXISTS %I', v_conname);
    END LOOP;

    -- Quitar DEFAULT 'Ventas'
    ALTER TABLE public.perfiles_organizacion
        ALTER COLUMN area_operativa DROP DEFAULT;

    -- Traducir valores legados (siempre idempotente para Gerencia/Compras/General)
    UPDATE public.perfiles_organizacion
    SET area_operativa = 'Dirección'
    WHERE area_operativa = 'Gerencia';

    UPDATE public.perfiles_organizacion
    SET area_operativa = 'Cuentas por pagar'
    WHERE area_operativa = 'Compras';

    UPDATE public.perfiles_organizacion
    SET area_operativa = NULL
    WHERE area_operativa = 'General';

    -- Solo al migrar desde el esquema viejo: 'Ventas' era el DEFAULT indistinguible
    IF COALESCE(v_es_esquema_viejo, FALSE) THEN
        UPDATE public.perfiles_organizacion
        SET area_operativa = NULL
        WHERE area_operativa = 'Ventas';
    END IF;

    -- Limpiar cualquier valor fuera del catálogo oficial (por seguridad)
    UPDATE public.perfiles_organizacion
    SET area_operativa = NULL
    WHERE area_operativa IS NOT NULL
      AND area_operativa NOT IN (
          'Dirección',
          'Cotizaciones',
          'Ventas',
          'Producción',
          'Almacén',
          'Calidad',
          'Cuentas por cobrar',
          'Cobranza',
          'Cuentas por pagar',
          'Personal'
      );

    -- Agregar CHECK actualizado (NULL permitido = sin área)
    ALTER TABLE public.perfiles_organizacion
        ADD CONSTRAINT perfiles_organizacion_area_operativa_check
        CHECK (
            area_operativa IS NULL OR area_operativa IN (
                'Dirección',
                'Cotizaciones',
                'Ventas',
                'Producción',
                'Almacén',
                'Calidad',
                'Cuentas por cobrar',
                'Cobranza',
                'Cuentas por pagar',
                'Personal'
            )
        );
END $$;

-- Reforzar RLS y privilegios de perfiles_organizacion (sin escritura directa desde cliente)
ALTER TABLE public.perfiles_organizacion ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.perfiles_organizacion FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.perfiles_organizacion TO authenticated;
GRANT ALL ON TABLE public.perfiles_organizacion TO service_role;

DROP POLICY IF EXISTS "po_select" ON public.perfiles_organizacion;
CREATE POLICY "po_select" ON public.perfiles_organizacion
    FOR SELECT TO authenticated
    USING (usuario_id = auth.uid());

-- ============================================================================
-- 2. Tablas avisos_area y avisos_lecturas
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.avisos_area (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    autor_id UUID NULL,
    autor_nombre TEXT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('manual', 'automatico')),
    evento_codigo TEXT NULL,
    area_destino TEXT NOT NULL CHECK (
        area_destino IN (
            'Todos',
            'Dirección',
            'Cotizaciones',
            'Ventas',
            'Producción',
            'Almacén',
            'Calidad',
            'Cuentas por cobrar',
            'Cobranza',
            'Cuentas por pagar',
            'Personal'
        )
    ),
    orden_trabajo_id UUID NULL REFERENCES public.ordenes_trabajo(id) ON DELETE SET NULL,
    proyecto_id UUID NULL REFERENCES public.proyectos_pedido(id) ON DELETE SET NULL,
    titulo TEXT NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 160),
    mensaje TEXT NOT NULL CHECK (char_length(btrim(mensaje)) BETWEEN 1 AND 500),
    clave_dedup TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_avisos_area_org_dedup
    ON public.avisos_area (organizacion_id, clave_dedup)
    WHERE clave_dedup IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_avisos_area_org_fecha
    ON public.avisos_area (organizacion_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_avisos_area_org_destino
    ON public.avisos_area (organizacion_id, area_destino, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_avisos_area_orden
    ON public.avisos_area (orden_trabajo_id)
    WHERE orden_trabajo_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.avisos_lecturas (
    aviso_id UUID NOT NULL REFERENCES public.avisos_area(id) ON DELETE CASCADE,
    usuario_id UUID NOT NULL,
    organizacion_id UUID NOT NULL REFERENCES public.organizaciones(id) ON DELETE CASCADE,
    leido_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
    PRIMARY KEY (aviso_id, usuario_id)
);

CREATE INDEX IF NOT EXISTS idx_avisos_lecturas_org_usr
    ON public.avisos_lecturas (organizacion_id, usuario_id);

-- ============================================================================
-- 3. Triggers de integridad multi-organización
-- ============================================================================

CREATE OR REPLACE FUNCTION public.validar_aviso_area()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_ord_org UUID;
    v_ord_proy UUID;
    v_proy_org UUID;
BEGIN
    NEW.titulo := btrim(COALESCE(NEW.titulo, ''));
    NEW.mensaje := btrim(COALESCE(NEW.mensaje, ''));
    IF NEW.clave_dedup IS NOT NULL THEN
        NEW.clave_dedup := NULLIF(btrim(NEW.clave_dedup), '');
    END IF;

    IF NEW.orden_trabajo_id IS NOT NULL THEN
        SELECT organizacion_id, proyecto_id
        INTO v_ord_org, v_ord_proy
        FROM public.ordenes_trabajo
        WHERE id = NEW.orden_trabajo_id;

        IF v_ord_org IS NULL OR v_ord_org <> NEW.organizacion_id THEN
            RAISE EXCEPTION 'orden_trabajo_otra_org: La orden de trabajo no pertenece a esta organización.';
        END IF;

        IF NEW.proyecto_id IS NULL AND v_ord_proy IS NOT NULL THEN
            NEW.proyecto_id := v_ord_proy;
        END IF;
    END IF;

    IF NEW.proyecto_id IS NOT NULL THEN
        SELECT organizacion_id
        INTO v_proy_org
        FROM public.proyectos_pedido
        WHERE id = NEW.proyecto_id;

        IF v_proy_org IS NULL OR v_proy_org <> NEW.organizacion_id THEN
            RAISE EXCEPTION 'proyecto_otra_org: El proyecto no pertenece a esta organización.';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_aviso_area ON public.avisos_area;
CREATE TRIGGER trg_validar_aviso_area
    BEFORE INSERT OR UPDATE ON public.avisos_area
    FOR EACH ROW EXECUTE FUNCTION public.validar_aviso_area();

CREATE OR REPLACE FUNCTION public.validar_aviso_lectura()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_aviso_org UUID;
BEGIN
    SELECT organizacion_id
    INTO v_aviso_org
    FROM public.avisos_area
    WHERE id = NEW.aviso_id;

    IF v_aviso_org IS NULL OR v_aviso_org <> NEW.organizacion_id THEN
        RAISE EXCEPTION 'aviso_otra_org: El aviso no pertenece a esta organización.';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_aviso_lectura ON public.avisos_lecturas;
CREATE TRIGGER trg_validar_aviso_lectura
    BEFORE INSERT OR UPDATE ON public.avisos_lecturas
    FOR EACH ROW EXECUTE FUNCTION public.validar_aviso_lectura();

-- ============================================================================
-- 4. RLS en avisos_area y avisos_lecturas
-- ============================================================================

CREATE OR REPLACE FUNCTION public.usuario_puede_ver_aviso(
    p_org UUID,
    p_area_destino TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.perfiles_organizacion po
        WHERE po.organizacion_id = p_org
          AND po.usuario_id = auth.uid()
          AND (
              po.rol IN ('propietario', 'admin')
              OR p_area_destino = 'Todos'
              OR po.area_operativa = p_area_destino
          )
    );
$$;

REVOKE ALL ON FUNCTION public.usuario_puede_ver_aviso(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_puede_ver_aviso(UUID, TEXT) TO authenticated, service_role;

ALTER TABLE public.avisos_area ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avisos_lecturas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.avisos_area FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.avisos_area TO authenticated;
GRANT ALL ON TABLE public.avisos_area TO service_role;

DROP POLICY IF EXISTS "rls_avisos_area_select" ON public.avisos_area;
CREATE POLICY "rls_avisos_area_select" ON public.avisos_area
    FOR SELECT TO authenticated
    USING (public.usuario_puede_ver_aviso(organizacion_id, area_destino));

REVOKE ALL ON TABLE public.avisos_lecturas FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.avisos_lecturas TO authenticated;
GRANT ALL ON TABLE public.avisos_lecturas TO service_role;

DROP POLICY IF EXISTS "rls_avisos_lecturas_select" ON public.avisos_lecturas;
CREATE POLICY "rls_avisos_lecturas_select" ON public.avisos_lecturas
    FOR SELECT TO authenticated
    USING (
        usuario_id = auth.uid()
        AND EXISTS (
            SELECT 1
            FROM public.perfiles_organizacion po
            WHERE po.usuario_id = auth.uid()
              AND po.organizacion_id = avisos_lecturas.organizacion_id
        )
    );

DROP POLICY IF EXISTS "rls_avisos_lecturas_insert" ON public.avisos_lecturas;
CREATE POLICY "rls_avisos_lecturas_insert" ON public.avisos_lecturas
    FOR INSERT TO authenticated
    WITH CHECK (
        usuario_id = auth.uid()
        AND EXISTS (
            SELECT 1
            FROM public.avisos_area a
            WHERE a.id = avisos_lecturas.aviso_id
              AND a.organizacion_id = avisos_lecturas.organizacion_id
              AND public.usuario_puede_ver_aviso(a.organizacion_id, a.area_destino)
        )
    );

-- ============================================================================
-- 5. RPCs SECURITY DEFINER (exclusivos de service_role)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.crear_aviso_area(
    p_org UUID,
    p_autor_id UUID,
    p_autor_nombre TEXT,
    p_tipo TEXT,
    p_area_destino TEXT,
    p_titulo TEXT,
    p_mensaje TEXT,
    p_orden_trabajo_id UUID DEFAULT NULL,
    p_proyecto_id UUID DEFAULT NULL,
    p_evento_codigo TEXT DEFAULT NULL,
    p_clave_dedup TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_dedup TEXT := NULLIF(btrim(COALESCE(p_clave_dedup, '')), '');
    v_row public.avisos_area%ROWTYPE;
BEGIN
    IF p_org IS NULL THEN
        RAISE EXCEPTION 'org_requerida: organizacion_id es obligatorio.';
    END IF;

    INSERT INTO public.avisos_area (
        organizacion_id,
        autor_id,
        autor_nombre,
        tipo,
        evento_codigo,
        area_destino,
        orden_trabajo_id,
        proyecto_id,
        titulo,
        mensaje,
        clave_dedup
    ) VALUES (
        p_org,
        p_autor_id,
        NULLIF(btrim(COALESCE(p_autor_nombre, '')), ''),
        p_tipo,
        NULLIF(btrim(COALESCE(p_evento_codigo, '')), ''),
        p_area_destino,
        p_orden_trabajo_id,
        p_proyecto_id,
        btrim(COALESCE(p_titulo, '')),
        btrim(COALESCE(p_mensaje, '')),
        v_dedup
    )
    ON CONFLICT (organizacion_id, clave_dedup) WHERE clave_dedup IS NOT NULL
    DO NOTHING
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
        RETURN jsonb_build_object(
            'insertado', false,
            'duplicado', true,
            'aviso', NULL
        );
    END IF;

    RETURN jsonb_build_object(
        'insertado', true,
        'duplicado', false,
        'aviso', row_to_json(v_row)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.crear_aviso_area(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crear_aviso_area(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, UUID, TEXT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.actualizar_area_miembro(
    p_org UUID,
    p_actor_id UUID,
    p_usuario_id UUID,
    p_area_operativa TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_rol TEXT;
    v_area TEXT := NULLIF(btrim(COALESCE(p_area_operativa, '')), '');
    v_row public.perfiles_organizacion%ROWTYPE;
BEGIN
    IF p_org IS NULL OR p_actor_id IS NULL OR p_usuario_id IS NULL THEN
        RAISE EXCEPTION 'parametro_invalido: Organización, actor y usuario son obligatorios.';
    END IF;

    SELECT rol INTO v_actor_rol
    FROM public.perfiles_organizacion
    WHERE organizacion_id = p_org
      AND usuario_id = p_actor_id;

    IF v_actor_rol IS NULL OR v_actor_rol NOT IN ('propietario', 'admin') THEN
        RAISE EXCEPTION 'permiso_denegado: Solo administradores o propietarios pueden asignar el área de un miembro.';
    END IF;

    UPDATE public.perfiles_organizacion
    SET area_operativa = v_area
    WHERE organizacion_id = p_org
      AND usuario_id = p_usuario_id
    RETURNING * INTO v_row;

    IF v_row.id IS NULL THEN
        RAISE EXCEPTION 'miembro_no_encontrado: El miembro no pertenece a esta organización.';
    END IF;

    RETURN row_to_json(v_row)::JSONB;
END;
$$;

REVOKE ALL ON FUNCTION public.actualizar_area_miembro(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.actualizar_area_miembro(UUID, UUID, UUID, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.contar_avisos_no_leidos(
    p_org UUID,
    p_usuario_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rol TEXT;
    v_area TEXT;
    v_total INTEGER := 0;
BEGIN
    SELECT rol, area_operativa
    INTO v_rol, v_area
    FROM public.perfiles_organizacion
    WHERE organizacion_id = p_org
      AND usuario_id = p_usuario_id;

    IF v_rol IS NULL THEN
        RETURN 0;
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_total
    FROM public.avisos_area a
    WHERE a.organizacion_id = p_org
      AND (
          v_rol IN ('propietario', 'admin')
          OR a.area_destino = 'Todos'
          OR (v_area IS NOT NULL AND a.area_destino = v_area)
      )
      AND NOT EXISTS (
          SELECT 1
          FROM public.avisos_lecturas l
          WHERE l.aviso_id = a.id
            AND l.usuario_id = p_usuario_id
      );

    RETURN v_total;
END;
$$;

REVOKE ALL ON FUNCTION public.contar_avisos_no_leidos(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.contar_avisos_no_leidos(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.marcar_aviso_leido(
    p_org UUID,
    p_usuario_id UUID,
    p_aviso_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rol TEXT;
    v_area TEXT;
    v_aviso_area TEXT;
BEGIN
    SELECT rol, area_operativa
    INTO v_rol, v_area
    FROM public.perfiles_organizacion
    WHERE organizacion_id = p_org
      AND usuario_id = p_usuario_id;

    IF v_rol IS NULL THEN
        RAISE EXCEPTION 'sin_acceso_org: El usuario no pertenece a la organización.';
    END IF;

    SELECT a.area_destino
    INTO v_aviso_area
    FROM public.avisos_area a
    WHERE a.id = p_aviso_id
      AND a.organizacion_id = p_org;

    IF v_aviso_area IS NULL THEN
        RAISE EXCEPTION 'aviso_no_encontrado: El aviso no existe en esta organización.';
    END IF;

    IF NOT (
        v_rol IN ('propietario', 'admin')
        OR v_aviso_area = 'Todos'
        OR (v_area IS NOT NULL AND v_aviso_area = v_area)
    ) THEN
        RAISE EXCEPTION 'aviso_otra_area: El aviso no corresponde a tu área.';
    END IF;

    INSERT INTO public.avisos_lecturas (aviso_id, usuario_id, organizacion_id)
    VALUES (p_aviso_id, p_usuario_id, p_org)
    ON CONFLICT (aviso_id, usuario_id) DO NOTHING;

    RETURN jsonb_build_object('ok', true, 'aviso_id', p_aviso_id);
END;
$$;

REVOKE ALL ON FUNCTION public.marcar_aviso_leido(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_aviso_leido(UUID, UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.marcar_todos_avisos_leidos(
    p_org UUID,
    p_usuario_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rol TEXT;
    v_area TEXT;
    v_marcados INTEGER := 0;
BEGIN
    SELECT rol, area_operativa
    INTO v_rol, v_area
    FROM public.perfiles_organizacion
    WHERE organizacion_id = p_org
      AND usuario_id = p_usuario_id;

    IF v_rol IS NULL THEN
        RAISE EXCEPTION 'sin_acceso_org: El usuario no pertenece a la organización.';
    END IF;

    WITH ins AS (
        INSERT INTO public.avisos_lecturas (aviso_id, usuario_id, organizacion_id)
        SELECT a.id, p_usuario_id, p_org
        FROM public.avisos_area a
        WHERE a.organizacion_id = p_org
          AND (
              v_rol IN ('propietario', 'admin')
              OR a.area_destino = 'Todos'
              OR (v_area IS NOT NULL AND a.area_destino = v_area)
          )
          AND NOT EXISTS (
              SELECT 1
              FROM public.avisos_lecturas l
              WHERE l.aviso_id = a.id
                AND l.usuario_id = p_usuario_id
          )
        ON CONFLICT (aviso_id, usuario_id) DO NOTHING
        RETURNING 1
    )
    SELECT COUNT(*)::INTEGER INTO v_marcados FROM ins;

    RETURN jsonb_build_object('ok', true, 'marcados', v_marcados);
END;
$$;

REVOKE ALL ON FUNCTION public.marcar_todos_avisos_leidos(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_todos_avisos_leidos(UUID, UUID) TO service_role;

COMMIT;

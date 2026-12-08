-- ============================================================================
-- Migración: 20261210_01_limpieza_avisos_rol.sql
-- Ronda de limpieza (L9): normalizar comparación de rol con LOWER(TRIM(...))
-- en las 4 funciones de avisos definidas en 20261207_01_areas_avisos.sql.
-- Conserva firmas, SECURITY DEFINER, search_path, REVOKE y GRANT vigentes.
-- ============================================================================

BEGIN;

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
              LOWER(TRIM(po.rol)) IN ('propietario', 'admin')
              OR p_area_destino = 'Todos'
              OR po.area_operativa = p_area_destino
          )
    );
$$;

REVOKE ALL ON FUNCTION public.usuario_puede_ver_aviso(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_puede_ver_aviso(UUID, TEXT) TO authenticated, service_role;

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
          LOWER(TRIM(v_rol)) IN ('propietario', 'admin')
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
        LOWER(TRIM(v_rol)) IN ('propietario', 'admin')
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
              LOWER(TRIM(v_rol)) IN ('propietario', 'admin')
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

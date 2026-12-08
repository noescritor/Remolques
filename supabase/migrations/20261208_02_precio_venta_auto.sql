-- ============================================================================
-- Migración: Precio de venta automático (costo x (1 + margen), sin IVA)
-- Fecha: 2026-12-08
-- Descripción:
--   1. productos.precio_manual BOOLEAN NOT NULL DEFAULT false: si es true el
--      sistema no toca el precio de ese producto.
--   2. Parámetro margen_venta_pct = {"general": 0.35} en parametros_costeo,
--      sembrado para cada organización que ya tenga parámetros (sin pisar).
--   3. Trigger BEFORE INSERT OR UPDATE OF costo, precio_manual, precio_unitario en productos:
--      con precio_manual = false y costo > 0, precio_unitario =
--      ROUND(costo * (1 + margen), 2). El margen sale de parametros_costeo de
--      la organización del producto; 0.35 si no existe o es inválido.
--      Incluye precio_unitario para que nadie fije a mano el precio de un producto
--      no manual (el trigger lo regresa a costo x margen).
--   4. RPC recalcular_precios_venta(p_org) (solo service_role): recalcula los
--      productos no manuales con costo > 0 de esa organización y devuelve
--      cuántos cambió.
-- Aditiva e idempotente. NO carga precios históricos (eso es un SQL aparte).
-- ============================================================================

BEGIN;

-- 1. Bandera de precio manual
ALTER TABLE productos
    ADD COLUMN IF NOT EXISTS precio_manual BOOLEAN NOT NULL DEFAULT false;

-- 2. Parámetro por organización (solo donde ya existen parámetros)
INSERT INTO parametros_costeo (organizacion_id, clave, valor)
SELECT DISTINCT p.organizacion_id, 'margen_venta_pct', '{"general": 0.35}'::jsonb
FROM parametros_costeo p
ON CONFLICT (organizacion_id, clave) DO NOTHING;

-- Función única de margen vigente (0.35 si falta o es inválido)
CREATE OR REPLACE FUNCTION margen_venta_vigente(p_org UUID)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_valor JSONB;
    v_margen NUMERIC;
BEGIN
    SELECT pc.valor INTO v_valor
    FROM parametros_costeo pc
    WHERE pc.organizacion_id = p_org
      AND pc.clave = 'margen_venta_pct';

    IF v_valor IS NULL OR jsonb_typeof(v_valor) <> 'object'
       OR jsonb_typeof(v_valor -> 'general') <> 'number' THEN
        RETURN 0.35;
    END IF;

    v_margen := (v_valor ->> 'general')::NUMERIC;
    IF v_margen IS NULL OR v_margen < 0 OR v_margen > 10 THEN
        RETURN 0.35;
    END IF;
    RETURN v_margen;
END;
$$;

REVOKE ALL ON FUNCTION margen_venta_vigente(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION margen_venta_vigente(UUID) TO service_role;

-- 3. Trigger de precio automático
CREATE OR REPLACE FUNCTION productos_precio_venta_auto()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF NEW.precio_manual = false AND NEW.costo IS NOT NULL AND NEW.costo > 0 THEN
        NEW.precio_unitario := ROUND(NEW.costo * (1 + margen_venta_vigente(NEW.organizacion_id)), 2);
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION productos_precio_venta_auto() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_productos_precio_venta_auto ON productos;
CREATE TRIGGER trg_productos_precio_venta_auto
    BEFORE INSERT OR UPDATE OF costo, precio_manual, precio_unitario ON productos
    FOR EACH ROW
    EXECUTE FUNCTION productos_precio_venta_auto();

-- 4. RPC de recálculo masivo
CREATE OR REPLACE FUNCTION recalcular_precios_venta(p_org UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_margen NUMERIC;
    v_cambiados INTEGER;
BEGIN
    IF p_org IS NULL THEN
        RAISE EXCEPTION 'Organización requerida';
    END IF;

    v_margen := margen_venta_vigente(p_org);

    -- El trigger también se dispara aquí (UPDATE OF precio_unitario) y calcula el mismo valor.
    UPDATE productos
    SET precio_unitario = ROUND(costo * (1 + v_margen), 2),
        updated_at = now()
    WHERE organizacion_id = p_org
      AND precio_manual = false
      AND costo > 0
      AND precio_unitario IS DISTINCT FROM ROUND(costo * (1 + v_margen), 2);

    GET DIAGNOSTICS v_cambiados = ROW_COUNT;
    RETURN v_cambiados;
END;
$$;

REVOKE ALL ON FUNCTION recalcular_precios_venta(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION recalcular_precios_venta(UUID) TO service_role;

COMMIT;

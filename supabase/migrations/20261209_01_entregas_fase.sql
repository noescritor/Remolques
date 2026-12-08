-- ============================================================================
-- Migración: Bloque N — Guardar fase de producción del equipo en cada entrega
-- Fecha: 2026-12-09
-- Descripción:
--   1. Agrega orden_despiece_entregas.fase_produccion_id UUID NULL
--      REFERENCES public.fases_produccion(id) ON DELETE SET NULL.
--      Las entregas previas permanecen en NULL (no se rellenan).
--   2. Crea trigger BEFORE INSERT que llena fase_produccion_id con
--      ordenes_trabajo.fase_actual_id de la misma orden y organización,
--      únicamente cuando viene NULL. Función SECURITY DEFINER con search_path
--      fijo y sin EXECUTE para anon ni authenticated.
-- ============================================================================

BEGIN;

ALTER TABLE public.orden_despiece_entregas
    ADD COLUMN IF NOT EXISTS fase_produccion_id UUID NULL
    REFERENCES public.fases_produccion(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_orden_despiece_entregas_fase_prod
    ON public.orden_despiece_entregas (fase_produccion_id)
    WHERE fase_produccion_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.trg_fn_llenar_fase_entrega()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_fase_actual UUID;
BEGIN
    IF NEW.fase_produccion_id IS NOT NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.orden_trabajo_id IS NULL OR NEW.organizacion_id IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT ot.fase_actual_id
    INTO v_fase_actual
    FROM public.ordenes_trabajo ot
    WHERE ot.id = NEW.orden_trabajo_id
      AND ot.organizacion_id = NEW.organizacion_id;

    IF v_fase_actual IS NOT NULL THEN
        NEW.fase_produccion_id := v_fase_actual;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_llenar_fase_entrega() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_fn_llenar_fase_entrega() TO service_role;

DROP TRIGGER IF EXISTS trg_llenar_fase_entrega ON public.orden_despiece_entregas;
CREATE TRIGGER trg_llenar_fase_entrega
    BEFORE INSERT ON public.orden_despiece_entregas
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_llenar_fase_entrega();

COMMIT;

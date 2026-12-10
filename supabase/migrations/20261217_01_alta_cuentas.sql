-- Migración 20261217_01_alta_cuentas.sql
-- Alta de cuentas desde Equipo con contraseña temporal.
-- 1. perfiles_organizacion.debe_cambiar_password (default false) y .activo (default true).
--    Las filas existentes quedan false / true.
-- 2. Un usuario autenticado no puede escribir en perfiles_organizacion (ni cambiar su rol,
--    activo ni debe_cambiar_password): solo el API con service role.
--    Capas: (a) se eliminan políticas de escritura, (b) REVOKE de INSERT/UPDATE/DELETE,
--    (c) trigger que rechaza cambios de columnas sensibles hechos con rol authenticated/anon.
-- Idempotente: se puede correr varias veces.

BEGIN;

ALTER TABLE public.perfiles_organizacion
  ADD COLUMN IF NOT EXISTS debe_cambiar_password BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.perfiles_organizacion
  ADD COLUMN IF NOT EXISTS activo BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.perfiles_organizacion ENABLE ROW LEVEL SECURITY;

-- (a) Cualquier política que no sea de lectura y aplique a authenticated/anon/public se elimina.
DO $cierre$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'perfiles_organizacion'
      AND cmd <> 'SELECT'
      AND (roles && ARRAY['authenticated', 'anon', 'public']::name[])
  LOOP
    EXECUTE format('DROP POLICY %I ON public.perfiles_organizacion', pol.policyname);
  END LOOP;
END $cierre$;

-- (b) Sin privilegios de escritura para clientes; service_role conserva todo.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.perfiles_organizacion FROM PUBLIC, anon, authenticated;

-- (c) Defensa en profundidad: aunque algún día se otorgue UPDATE, estas columnas no cambian desde el cliente.
CREATE OR REPLACE FUNCTION public.trg_proteger_perfiles_organizacion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.rol IS DISTINCT FROM OLD.rol
       OR NEW.activo IS DISTINCT FROM OLD.activo
       OR NEW.debe_cambiar_password IS DISTINCT FROM OLD.debe_cambiar_password
       OR NEW.organizacion_id IS DISTINCT FROM OLD.organizacion_id
       OR NEW.usuario_id IS DISTINCT FROM OLD.usuario_id
    THEN
      RAISE EXCEPTION 'campo_protegido: rol, activo y debe_cambiar_password solo los cambia el API.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_perfiles_organizacion ON public.perfiles_organizacion;
CREATE TRIGGER trg_proteger_perfiles_organizacion
  BEFORE UPDATE ON public.perfiles_organizacion
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_proteger_perfiles_organizacion();

COMMIT;

-- Verificador de solo lectura de 20261217_01_alta_cuentas.sql
-- Termina en una fila con resultado = 'OK'. Si algo falta, lanza excepción con el motivo.
-- Uso: psql -v ON_ERROR_STOP=1 -f docs/cuentas/verificacion_alta_cuentas.sql

DO $$
DECLARE
  v_col RECORD;
  v_n INT;
BEGIN
  -- Columnas, tipo, NOT NULL y default
  SELECT data_type, is_nullable, column_default INTO v_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'perfiles_organizacion' AND column_name = 'debe_cambiar_password';
  IF NOT FOUND OR v_col.data_type <> 'boolean' OR v_col.is_nullable <> 'NO' OR v_col.column_default IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'debe_cambiar_password: debe ser BOOLEAN NOT NULL DEFAULT false';
  END IF;

  SELECT data_type, is_nullable, column_default INTO v_col
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'perfiles_organizacion' AND column_name = 'activo';
  IF NOT FOUND OR v_col.data_type <> 'boolean' OR v_col.is_nullable <> 'NO' OR v_col.column_default IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'activo: debe ser BOOLEAN NOT NULL DEFAULT true';
  END IF;

  -- Ninguna fila queda sin valor (NOT NULL lo garantiza; se confirma el conteo de nulos)
  SELECT COUNT(*) INTO v_n FROM public.perfiles_organizacion WHERE activo IS NULL OR debe_cambiar_password IS NULL;
  IF v_n <> 0 THEN RAISE EXCEPTION 'Hay % filas con banderas nulas', v_n; END IF;

  -- RLS activo y sin políticas de escritura para clientes
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.perfiles_organizacion'::regclass) THEN
    RAISE EXCEPTION 'RLS apagado en perfiles_organizacion';
  END IF;

  SELECT COUNT(*) INTO v_n
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'perfiles_organizacion'
    AND cmd <> 'SELECT'
    AND (roles && ARRAY['authenticated', 'anon', 'public']::name[]);
  IF v_n <> 0 THEN RAISE EXCEPTION 'Quedan % políticas de escritura abiertas a clientes', v_n; END IF;

  -- Sin privilegios de escritura para authenticated/anon
  SELECT COUNT(*) INTO v_n
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public' AND table_name = 'perfiles_organizacion'
    AND grantee IN ('authenticated', 'anon', 'PUBLIC')
    AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');
  IF v_n <> 0 THEN RAISE EXCEPTION 'authenticated/anon conservan privilegios de escritura (%)', v_n; END IF;

  -- Trigger de columnas protegidas
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.perfiles_organizacion'::regclass
      AND tgname = 'trg_proteger_perfiles_organizacion'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'Falta el trigger trg_proteger_perfiles_organizacion';
  END IF;
END $$;

SELECT 'OK' AS resultado;

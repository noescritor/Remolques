-- Verificador de solo lectura para Tablero: fecha real de término y "No aplica".
-- Seguro para correr en producción. Resultado esperado: una sola fila con estado = 'OK'.

WITH checks AS (
  SELECT
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'orden_fases'
        AND column_name = 'no_aplica'
        AND data_type = 'boolean'
        AND is_nullable = 'NO'
    ) AS col_orden_fases_no_aplica,
    EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'chk_orden_fases_no_aplica_terminada'
        AND conrelid = 'public.orden_fases'::regclass
    ) AS chk_no_aplica_terminada,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'historial_fases'
        AND column_name = 'no_aplica'
        AND data_type = 'boolean'
    ) AS col_historial_no_aplica,
    (
      SELECT COUNT(*) FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'actualizar_fase_orden'
    ) = 1 AS firma_unica_actualizar_fase,
    EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'actualizar_fase_orden'
        AND p.pronargs = 9
        AND p.prosecdef = true
    ) AS rpc_9_args_secdef,
    NOT has_function_privilege(
      'anon',
      'public.actualizar_fase_orden(uuid, uuid, uuid, text, date, text, uuid, date, boolean)',
      'EXECUTE'
    )
    AND NOT has_function_privilege(
      'authenticated',
      'public.actualizar_fase_orden(uuid, uuid, uuid, text, date, text, uuid, date, boolean)',
      'EXECUTE'
    ) AS rpc_solo_service_role
)
SELECT
  CASE
    WHEN col_orden_fases_no_aplica
     AND chk_no_aplica_terminada
     AND col_historial_no_aplica
     AND firma_unica_actualizar_fase
     AND rpc_9_args_secdef
     AND rpc_solo_service_role
    THEN 'OK'
    ELSE 'ERROR'
  END AS estado,
  col_orden_fases_no_aplica,
  chk_no_aplica_terminada,
  col_historial_no_aplica,
  firma_unica_actualizar_fase,
  rpc_9_args_secdef,
  rpc_solo_service_role
FROM checks;

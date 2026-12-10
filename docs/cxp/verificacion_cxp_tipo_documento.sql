-- Verificador de solo lectura para CxP: guardar_factura_con_partidas con p_tipo_documento.
-- Seguro para correr en producción. Resultado esperado: una sola fila con estado = 'OK'.

WITH checks AS (
  SELECT
    (
      SELECT COUNT(*) FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'guardar_factura_con_partidas'
    ) = 1 AS firma_unica,
    EXISTS (
      SELECT 1 FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = 'guardar_factura_con_partidas'
        AND p.pronargs = 20
        AND p.prosecdef = true
    ) AS rpc_20_args_secdef,
    NOT has_function_privilege(
      'anon',
      'public.guardar_factura_con_partidas(uuid, uuid, uuid, text, text, date, integer, date, text, numeric, numeric, text, text, numeric, numeric, numeric, numeric, jsonb, jsonb, text)',
      'EXECUTE'
    )
    AND NOT has_function_privilege(
      'authenticated',
      'public.guardar_factura_con_partidas(uuid, uuid, uuid, text, text, date, integer, date, text, numeric, numeric, text, text, numeric, numeric, numeric, numeric, jsonb, jsonb, text)',
      'EXECUTE'
    ) AS rpc_solo_service_role
)
SELECT
  CASE
    WHEN firma_unica AND rpc_20_args_secdef AND rpc_solo_service_role
    THEN 'OK'
    ELSE 'ERROR'
  END AS estado,
  firma_unica,
  rpc_20_args_secdef,
  rpc_solo_service_role
FROM checks;

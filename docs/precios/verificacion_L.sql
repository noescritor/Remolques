-- Verificación de solo lectura de la migración 20261208_02_precio_venta_auto.sql
-- No crea ni modifica nada (solo consulta el catálogo y datos existentes).
-- Resultado esperado (una línea): t|t|t|t|t|t
--   1 columna precio_manual BOOLEAN NOT NULL DEFAULT false
--   2 trigger BEFORE INSERT OR UPDATE OF costo, precio_manual, precio_unitario habilitado
--   3 funciones SECURITY DEFINER con search_path fijo
--   4 recalcular_precios_venta: EXECUTE solo para service_role
--   5 margen_venta_vigente: EXECUTE solo para service_role
--   6 toda organización con parametros_costeo tiene margen_venta_pct
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns
          WHERE table_schema='public' AND table_name='productos' AND column_name='precio_manual'
            AND data_type='boolean' AND is_nullable='NO' AND column_default='false') AS col_ok,
  EXISTS (SELECT 1 FROM pg_trigger t
          WHERE t.tgrelid='public.productos'::regclass AND t.tgname='trg_productos_precio_venta_auto'
            AND t.tgenabled='O'
            AND (t.tgtype & 2)=2      -- BEFORE
            AND (t.tgtype & 4)=4      -- INSERT
            AND (t.tgtype & 16)=16    -- UPDATE
            AND (t.tgtype & 1)=1      -- FOR EACH ROW
            AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
                   FROM pg_attribute a
                  WHERE a.attrelid=t.tgrelid AND a.attnum = ANY (t.tgattr))
                = ARRAY['costo','precio_manual','precio_unitario']) AS trigger_ok,
  (SELECT count(*)=3 FROM pg_proc p
    WHERE p.pronamespace='public'::regnamespace
      AND p.proname IN ('margen_venta_vigente','productos_precio_venta_auto','recalcular_precios_venta')
      AND p.prosecdef
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) AS definer_ok,
  (has_function_privilege('service_role','public.recalcular_precios_venta(uuid)','EXECUTE')
   AND NOT has_function_privilege('authenticated','public.recalcular_precios_venta(uuid)','EXECUTE')
   AND NOT has_function_privilege('anon','public.recalcular_precios_venta(uuid)','EXECUTE')) AS rpc_grant_ok,
  (has_function_privilege('service_role','public.margen_venta_vigente(uuid)','EXECUTE')
   AND NOT has_function_privilege('authenticated','public.margen_venta_vigente(uuid)','EXECUTE')
   AND NOT has_function_privilege('anon','public.margen_venta_vigente(uuid)','EXECUTE')) AS margen_grant_ok,
  NOT EXISTS (SELECT 1 FROM (SELECT DISTINCT organizacion_id FROM parametros_costeo) o
              WHERE NOT EXISTS (SELECT 1 FROM parametros_costeo q
                                WHERE q.organizacion_id=o.organizacion_id AND q.clave='margen_venta_pct')) AS semilla_ok;

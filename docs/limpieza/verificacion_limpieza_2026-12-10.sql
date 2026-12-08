-- ============================================================================
-- Verificador de solo lectura: migración 20261210_01_limpieza_avisos_rol.sql
-- Devuelve una fila con primera columna 'OK' o 'ERROR' y detalle por chequeo.
-- ============================================================================

WITH objetivos(firma, nombre, es_rls_helper) AS (
    VALUES
        ('public.usuario_puede_ver_aviso(uuid,text)', 'usuario_puede_ver_aviso', true),
        ('public.contar_avisos_no_leidos(uuid,uuid)', 'contar_avisos_no_leidos', false),
        ('public.marcar_aviso_leido(uuid,uuid,uuid)', 'marcar_aviso_leido', false),
        ('public.marcar_todos_avisos_leidos(uuid,uuid)', 'marcar_todos_avisos_leidos', false)
),
inspeccion AS (
    SELECT
        o.nombre,
        o.firma,
        o.es_rls_helper,
        p.oid IS NOT NULL AS existe,
        COALESCE(p.prosecdef, false) AS security_definer,
        COALESCE(LOWER(p.prosrc) LIKE '%lower(trim(%', false) AS usa_lower_trim,
        CASE
            WHEN p.oid IS NULL THEN false
            ELSE NOT has_function_privilege('anon', p.oid, 'EXECUTE')
        END AS sin_exec_anon,
        CASE
            WHEN p.oid IS NULL THEN false
            WHEN o.es_rls_helper THEN has_function_privilege('authenticated', p.oid, 'EXECUTE')
            ELSE NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
        END AS privilegio_auth_correcto
    FROM objetivos o
    LEFT JOIN pg_proc p ON p.oid = to_regprocedure(o.firma)
),
resumen AS (
    SELECT
        COUNT(*) FILTER (WHERE existe) AS funciones_existentes,
        COUNT(*) FILTER (WHERE usa_lower_trim) AS funciones_con_lower_trim,
        COUNT(*) FILTER (WHERE security_definer) AS funciones_secdef,
        COUNT(*) FILTER (WHERE sin_exec_anon) AS funciones_sin_anon,
        COUNT(*) FILTER (WHERE privilegio_auth_correcto) AS funciones_auth_ok
    FROM inspeccion
)
SELECT
    CASE
        WHEN funciones_existentes = 4
         AND funciones_con_lower_trim = 4
         AND funciones_secdef = 4
         AND funciones_sin_anon = 4
         AND funciones_auth_ok = 4
        THEN 'OK'
        ELSE 'ERROR'
    END AS resultado,
    funciones_existentes,
    funciones_con_lower_trim,
    funciones_secdef,
    funciones_sin_anon,
    funciones_auth_ok
FROM resumen;

-- Verificador integración B1 + B2 (20261211_03_fusion_gastos). SOLO LECTURA.
-- Esperado: OK | t | t | t
SELECT CASE WHEN mueve_tareas AND mueve_gastos AND sin_execute_publico THEN 'OK' ELSE 'ERROR' END AS resultado,
       mueve_tareas, mueve_gastos, sin_execute_publico
FROM (
  SELECT
    pg_get_functiondef(p.oid) LIKE '%UPDATE proyecto_tareas%' AS mueve_tareas,
    pg_get_functiondef(p.oid) LIKE '%UPDATE proyecto_gastos%' AS mueve_gastos,
    NOT has_function_privilege('anon', p.oid, 'EXECUTE')
      AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE') AS sin_execute_publico
  FROM pg_proc p
  WHERE p.proname = 'fusionar_proyectos_pedido'
    AND p.pronamespace = 'public'::regnamespace
) v;

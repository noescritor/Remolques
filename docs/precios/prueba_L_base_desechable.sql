-- PRUEBA de la migración 20261208_02_precio_venta_auto.sql.
-- SOLO EN UNA BASE DESECHABLE (crea organizaciones y productos de prueba dentro de una
-- transacción y termina con ROLLBACK, pero igual no la corras en producción).
-- Cada caso lanza EXCEPTION si falla. Resultado esperado al final: una fila con
--   OK: 10 casos de precio automatico
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO organizaciones (id, nombre) VALUES
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Org prueba A'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Org prueba B');
INSERT INTO parametros_costeo (organizacion_id, clave, valor) VALUES
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'margen_venta_pct', '{"general": 0.50}');

INSERT INTO productos (id, nombre, unidad, costo, precio_unitario, organizacion_id, precio_manual) VALUES
  ('pv-a1', 'A1', 'pza', 100, 5, 'aaaaaaaa-0000-0000-0000-00000000000a', false),
  ('pv-a2', 'A2 cero', 'pza', 0, 7, 'aaaaaaaa-0000-0000-0000-00000000000a', false),
  ('pv-a3', 'A3 manual', 'pza', 100, 3, 'aaaaaaaa-0000-0000-0000-00000000000a', true),
  ('pv-a4', 'A4 nulo', 'pza', NULL, 11, 'aaaaaaaa-0000-0000-0000-00000000000a', false),
  ('pv-b1', 'B1', 'pza', 200, 9, 'bbbbbbbb-0000-0000-0000-00000000000b', false);

DO $$
DECLARE
  v NUMERIC; n INTEGER;
BEGIN
  -- 1. insertar con costo: precio = costo x 1.35 (margen por defecto 0.35 sin parametro)
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a1';
  IF v IS DISTINCT FROM 135.00 THEN RAISE EXCEPTION 'caso 1: esperado 135.00, hubo %', v; END IF;
  -- 2. costo 0 no toca el precio
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a2';
  IF v IS DISTINCT FROM 7.00 THEN RAISE EXCEPTION 'caso 2: costo 0 cambio el precio: %', v; END IF;
  -- 3. precio_manual no se toca al insertar
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a3';
  IF v IS DISTINCT FROM 3.00 THEN RAISE EXCEPTION 'caso 3: manual cambio: %', v; END IF;
  -- 4. costo NULL no toca el precio
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a4';
  IF v IS DISTINCT FROM 11.00 THEN RAISE EXCEPTION 'caso 4: costo NULL cambio el precio: %', v; END IF;
  -- 5. el margen de OTRA organizacion no se mezcla (B = 0.50, A = 0.35)
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-b1';
  IF v IS DISTINCT FROM 300.00 THEN RAISE EXCEPTION 'caso 5: org B esperado 300.00, hubo %', v; END IF;

  -- 6. cambiar el costo cambia el precio (redondeo a centavos: 123.45 x 1.35 = 166.6575 -> 166.66)
  UPDATE productos SET costo = 123.45 WHERE id='pv-a1';
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a1';
  IF v IS DISTINCT FROM 166.66 THEN RAISE EXCEPTION 'caso 6: esperado 166.66, hubo %', v; END IF;
  -- 7. con precio_manual el cambio de costo NO cambia el precio
  UPDATE productos SET costo = 500 WHERE id='pv-a3';
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a3';
  IF v IS DISTINCT FROM 3.00 THEN RAISE EXCEPTION 'caso 7: manual cambio con el costo: %', v; END IF;

  -- 8. la RPC solo cambia no manuales con costo > 0 de SU organizacion y devuelve el conteo
  --    (se cambia el margen de A a 0.40: A1 = 123.45 x 1.40 = 172.83)
  INSERT INTO parametros_costeo (organizacion_id, clave, valor)
    VALUES ('aaaaaaaa-0000-0000-0000-00000000000a', 'margen_venta_pct', '{"general": 0.40}');
  n := recalcular_precios_venta('aaaaaaaa-0000-0000-0000-00000000000a');
  IF n <> 1 THEN RAISE EXCEPTION 'caso 8: la RPC debia cambiar 1 (A1), cambio %', n; END IF;
  IF (SELECT precio_unitario FROM productos WHERE id='pv-a1') <> 172.83 THEN RAISE EXCEPTION 'caso 8: A1 no se recalculo'; END IF;
  IF (SELECT precio_unitario FROM productos WHERE id='pv-a3') <> 3 THEN RAISE EXCEPTION 'caso 8: la RPC toco un manual'; END IF;
  IF (SELECT precio_unitario FROM productos WHERE id='pv-b1') <> 300 THEN RAISE EXCEPTION 'caso 8: la RPC toco otra organizacion'; END IF;
  IF (SELECT precio_unitario FROM productos WHERE id='pv-a2') <> 7 THEN RAISE EXCEPTION 'caso 8: la RPC toco costo 0'; END IF;
  -- segunda corrida: nada que cambiar
  n := recalcular_precios_venta('aaaaaaaa-0000-0000-0000-00000000000a');
  IF n <> 0 THEN RAISE EXCEPTION 'caso 8: segunda corrida cambio %', n; END IF;
  -- regresar A a 0.35 para los casos siguientes
  UPDATE parametros_costeo SET valor = '{"general": 0.35}'
    WHERE organizacion_id = 'aaaaaaaa-0000-0000-0000-00000000000a' AND clave = 'margen_venta_pct';
  n := recalcular_precios_venta('aaaaaaaa-0000-0000-0000-00000000000a');
  IF (SELECT precio_unitario FROM productos WHERE id='pv-a1') <> 166.66 THEN RAISE EXCEPTION 'caso 8: A1 no regreso a 0.35'; END IF;

  -- 9. quitar precio_manual recalcula en ese momento
  UPDATE productos SET precio_manual = false WHERE id='pv-a3';
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a3';
  IF v IS DISTINCT FROM 675.00 THEN RAISE EXCEPTION 'caso 9: esperado 675.00, hubo %', v; END IF;

  -- 10. nadie fija a mano el precio de un producto no manual; uno manual si se puede
  UPDATE productos SET precio_unitario = 1 WHERE id='pv-a1';
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a1';
  IF v IS DISTINCT FROM 166.66 THEN RAISE EXCEPTION 'caso 10: el precio de un no manual quedo en %', v; END IF;
  UPDATE productos SET precio_manual = true, precio_unitario = 42 WHERE id='pv-a3';
  SELECT precio_unitario INTO v FROM productos WHERE id='pv-a3';
  IF v IS DISTINCT FROM 42.00 THEN RAISE EXCEPTION 'caso 10: el manual no acepto 42, quedo %', v; END IF;
END $$;

SELECT 'OK: 10 casos de precio automatico' AS resultado;
ROLLBACK;

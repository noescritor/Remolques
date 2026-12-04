-- 1_antes.sql (SOLO LECTURA, UNA SOLA FILA) — Diagnóstico previo a la carga inicial de equipos y proyectos
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001
-- Equipos a cargar: 102 | Proyectos a crear: 62 (POR CONFIRMAR: 31)

WITH candidatos(nombre_excel, nombre_norm, equipos_en_lote) AS (
VALUES
  ('ABEL HERNANDEZ', 'ABEL HERNANDEZ', 1),
  ('ADRIAN RIOS FLORES', 'ADRIAN RIOS FLORES', 1),
  ('AGUSTIN ANDADE LOZADA', 'AGUSTIN ANDADE LOZADA', 2),
  ('AGUSTIN ANDRADE LOZADA', 'AGUSTIN ANDRADE LOZADA', 1),
  ('ALFREDO SANCHEZ', 'ALFREDO SANCHEZ', 1),
  ('ALFREDO SILVA', 'ALFREDO SILVA', 4),
  ('BRAYCA', 'BRAYCA', 3),
  ('Buitres', 'BUITRES', 2),
  ('Camorra', 'CAMORRA', 2),
  ('CARLOS CASTILLO', 'CARLOS CASTILLO', 1),
  ('CARLOS CASTILLO HERNANDEZ', 'CARLOS CASTILLO HERNANDEZ', 2),
  ('CINTHYA RAMIREZ HERNANDEZ', 'CINTHYA RAMIREZ HERNANDEZ', 1),
  ('DOROTEO ORTEGA PIÑA', 'DOROTEO ORTEGA PINA', 1),
  ('EFREN MUÑOZ', 'EFREN MUNOZ', 1),
  ('ERIK CASTRO CASTELAN', 'ERIK CASTRO CASTELAN', 2),
  ('FELIMON', 'FELIMON', 1),
  ('FRANCISCO GONZALEZ PINEDA', 'FRANCISCO GONZALEZ PINEDA', 4),
  ('GABRIEL GONZALEZ / JOSUE GONZALEZ', 'GABRIEL GONZALEZ / JOSUE GONZALEZ', 3),
  ('GENARO GONZALEZ', 'GENARO GONZALEZ', 2),
  ('GENARO ZAMORA EPIGMENIO', 'GENARO ZAMORA EPIGMENIO', 2),
  ('GERMAIN RAMIREZ SALAZAR', 'GERMAIN RAMIREZ SALAZAR', 6),
  ('GUILLERMO CUEVAS', 'GUILLERMO CUEVAS', 1),
  ('HERACLIO AMADOR ALRCON', 'HERACLIO AMADOR ALRCON', 2),
  ('ING. MIGUEL', 'ING. MIGUEL', 2),
  ('IRENE YAÑEZ', 'IRENE YANEZ', 2),
  ('ISAMEL VARGAS', 'ISAMEL VARGAS', 1),
  ('JAIROROMERO', 'JAIROROMERO', 1),
  ('JAVIER PASTEN', 'JAVIER PASTEN', 3),
  ('JORGE GONZALEZ HERNANDEZ', 'JORGE GONZALEZ HERNANDEZ', 3),
  ('JUAN CARLOS GARRIDO', 'JUAN CARLOS GARRIDO', 1),
  ('JUAN CARLOS GARRIDO / ALMA LORENA GUERRA', 'JUAN CARLOS GARRIDO / ALMA LORENA GUERRA', 1),
  ('Juan Carlos Teoyotl', 'JUAN CARLOS TEOYOTL', 1),
  ('NOE CORTEZ ORTEGA', 'NOE CORTEZ ORTEGA', 1),
  ('OSCAR ORTEGA D ELA FUENTE', 'OSCAR ORTEGA D ELA FUENTE', 1),
  ('PAPA DE SAUL ORTEGA', 'PAPA DE SAUL ORTEGA', 1),
  ('RCARDO MARTINEZ', 'RCARDO MARTINEZ', 1),
  ('RICARDO MARTINEZ', 'RICARDO MARTINEZ', 1),
  ('RUBEN ALVARADO', 'RUBEN ALVARADO', 2),
  ('RUBEN DARIO ORTEGA', 'RUBEN DARIO ORTEGA', 1),
  ('SAUL SALAS ROSAS', 'SAUL SALAS ROSAS', 7),
  ('SHOTES / IRENE YAÑES', 'SHOTES / IRENE YANES', 6),
  ('SHOTES / IRENE YAÑEZ', 'SHOTES / IRENE YANEZ', 3),
  ('TRANSPORTES DYDE', 'TRANSPORTES DYDE', 2),
  ('ZENON VARGAS LOPEZ', 'ZENON VARGAS LOPEZ', 1),
  ('ZOTO/ CUADEO DE USO', 'ZOTO/ CUADEO DE USO', 1)
),
existentes AS (
  SELECT
    id,
    nombre_razon_social,
    regexp_replace(upper(translate(trim(coalesce(nombre_razon_social, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')), '\s+', ' ', 'g') AS norm
  FROM public.clientes
  WHERE organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid
)
SELECT
  o.id AS organizacion_id,
  o.nombre AS organizacion,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.cancelada_el IS NULL) AS ordenes_activas_actuales,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.cancelada_el IS NOT NULL) AS ordenes_canceladas_actuales,
  (SELECT COUNT(*) FROM public.proyectos_pedido p WHERE p.organizacion_id = o.id) AS proyectos_actuales,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.caracteristicas->'carga_inicial'->>'lote' = 'carga_inicial_2026_11_28') AS ya_cargadas_en_este_lote,
  102::int AS equipos_a_cargar,
  62::int AS proyectos_que_se_crearian,
  31::int AS proyectos_por_confirmar_a_crear,
  (SELECT COUNT(*) FROM public.clientes c WHERE c.organizacion_id = o.id) AS clientes_actuales,
  (SELECT COUNT(*) FROM candidatos c LEFT JOIN existentes e ON e.norm = c.nombre_norm WHERE e.id IS NULL) AS clientes_a_crear,
  (SELECT COUNT(*) FROM candidatos c JOIN existentes e ON e.norm = c.nombre_norm) AS clientes_existentes_empatados
FROM public.organizaciones o
WHERE o.id = '00000000-0000-0000-0000-000000000001'::uuid;

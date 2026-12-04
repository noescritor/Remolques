-- 1_antes.sql (SOLO LECTURA, UNA SOLA FILA) — Diagnóstico previo a la carga inicial de equipos y proyectos
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001
-- Equipos a cargar: 102 | Proyectos a crear: 60 (POR CONFIRMAR: 29)

WITH candidatos(nombre_excel, nombre_norm, equipos_en_lote) AS (
VALUES
  ('ABEL HERNANDEZ', 'ABEL HERNANDEZ', 1),
  ('ADRIAN RIOS FLORES', 'ADRIAN RIOS FLORES', 1),
  ('AGUSTIN ANDRADE LOZADA', 'AGUSTIN ANDRADE LOZADA', 3),
  ('ALFREDO SANCHEZ', 'ALFREDO SANCHEZ', 1),
  ('ALFREDO SILVA', 'ALFREDO SILVA', 4),
  ('ALMA LORENA GUERRA', 'ALMA LORENA GUERRA', 2),
  ('BRAYCA', 'BRAYCA', 3),
  ('BUITRES', 'BUITRES', 2),
  ('CAMORRA', 'CAMORRA', 2),
  ('CARLOS CASTILLO HERNANDEZ', 'CARLOS CASTILLO HERNANDEZ', 3),
  ('CINTHYA RAMIREZ HERNANDEZ', 'CINTHYA RAMIREZ HERNANDEZ', 1),
  ('DOROTEO ORTEGA PIÑA', 'DOROTEO ORTEGA PINA', 1),
  ('EFREN MUÑOZ AGUILAR', 'EFREN MUNOZ AGUILAR', 1),
  ('ERIK CASTRO CASTELAN', 'ERIK CASTRO CASTELAN', 2),
  ('FILEMON', 'FILEMON', 1),
  ('FRANCISCO GONZALEZ', 'FRANCISCO GONZALEZ', 4),
  ('GABRIEL GONZALEZ / JOSUE GONZALEZ', 'GABRIEL GONZALEZ / JOSUE GONZALEZ', 3),
  ('GENARO GONZALEZ GUZMAN', 'GENARO GONZALEZ GUZMAN', 2),
  ('GENARO ZAMORA EPIGMENIO', 'GENARO ZAMORA EPIGMENIO', 2),
  ('GERMAIN RAMIREZ SALAZAR', 'GERMAIN RAMIREZ SALAZAR', 6),
  ('GUILLERMO CUEVAS', 'GUILLERMO CUEVAS', 1),
  ('HERACLIO AMADOR ALARCON', 'HERACLIO AMADOR ALARCON', 2),
  ('ING. MIGUEL', 'ING. MIGUEL', 2),
  ('IRENE YAÑEZ MARQUEZ', 'IRENE YANEZ MARQUEZ', 11),
  ('ISMAEL VARGAS', 'ISMAEL VARGAS', 1),
  ('JAIRO ROMERO', 'JAIRO ROMERO', 1),
  ('JAVIER PASTEN', 'JAVIER PASTEN', 3),
  ('JORGE GONZALEZ HERNANDEZ', 'JORGE GONZALEZ HERNANDEZ', 3),
  ('JUAN CARLOS TEOYOTL', 'JUAN CARLOS TEOYOTL', 1),
  ('NOE CORTEZ ORTEGA', 'NOE CORTEZ ORTEGA', 1),
  ('OSCAR ORTEGA DE LA FUENTE', 'OSCAR ORTEGA DE LA FUENTE', 1),
  ('PAPA DE SAUL ORTEGA', 'PAPA DE SAUL ORTEGA', 1),
  ('RICARDO MARTINEZ', 'RICARDO MARTINEZ', 2),
  ('RUBEN ALVARADO', 'RUBEN ALVARADO', 2),
  ('RUBEN DARIO ORTEGA', 'RUBEN DARIO ORTEGA', 1),
  ('SAUL SALAS ROSAS', 'SAUL SALAS ROSAS', 7),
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
  60::int AS proyectos_que_se_crearian,
  29::int AS proyectos_por_confirmar_a_crear,
  (SELECT COUNT(*) FROM public.clientes c WHERE c.organizacion_id = o.id) AS clientes_actuales,
  (SELECT COUNT(*) FROM candidatos c LEFT JOIN existentes e ON e.norm = c.nombre_norm WHERE e.id IS NULL) AS clientes_a_crear,
  (SELECT COUNT(*) FROM candidatos c JOIN existentes e ON e.norm = c.nombre_norm) AS clientes_existentes_empatados
FROM public.organizaciones o
WHERE o.id = '00000000-0000-0000-0000-000000000001'::uuid;

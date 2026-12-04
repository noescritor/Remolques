-- 0_clientes_parecidos.sql (SOLO LECTURA, SIN EXTENSIONES) — Detecta clientes parecidos antes de 1_antes.sql
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001
-- Criterios: prefijo (uno empieza con el otro), >=2 palabras de >=3 letras en común, o diferencia de 1 sola letra.

WITH candidatos(nombre_en_carga, nombre_norm, renglones) AS (
VALUES
  ('ABEL HERNANDEZ', 'ABEL HERNANDEZ', '36'),
  ('ADRIAN RIOS FLORES', 'ADRIAN RIOS FLORES', '32'),
  ('AGUSTIN ANDRADE LOZADA', 'AGUSTIN ANDRADE LOZADA', '5, 6, 70'),
  ('ALFREDO SANCHEZ', 'ALFREDO SANCHEZ', '44'),
  ('ALFREDO SILVA', 'ALFREDO SILVA', '54, 55, 58, 85'),
  ('ALMA LORENA GUERRA', 'ALMA LORENA GUERRA', '7, 13'),
  ('BRAYCA', 'BRAYCA', '60, 61, 82'),
  ('BUITRES', 'BUITRES', '46, 47'),
  ('CAMORRA', 'CAMORRA', '49, 50'),
  ('CARLOS CASTILLO HERNANDEZ', 'CARLOS CASTILLO HERNANDEZ', '8, 12, 80'),
  ('CINTHYA RAMIREZ HERNANDEZ', 'CINTHYA RAMIREZ HERNANDEZ', '101'),
  ('DOROTEO ORTEGA PIÑA', 'DOROTEO ORTEGA PINA', '23'),
  ('EFREN MUÑOZ AGUILAR', 'EFREN MUNOZ AGUILAR', '38'),
  ('ERIK CASTRO CASTELAN', 'ERIK CASTRO CASTELAN', '14, 15'),
  ('FILEMON', 'FILEMON', '59'),
  ('FRANCISCO GONZALEZ', 'FRANCISCO GONZALEZ', '17, 18, 19, 20'),
  ('GABRIEL GONZALEZ / JOSUE GONZALEZ', 'GABRIEL GONZALEZ / JOSUE GONZALEZ', '31, 34, 77'),
  ('GENARO GONZALEZ GUZMAN', 'GENARO GONZALEZ GUZMAN', '21, 83'),
  ('GENARO ZAMORA EPIGMENIO', 'GENARO ZAMORA EPIGMENIO', '91, 92'),
  ('GERMAIN RAMIREZ SALAZAR', 'GERMAIN RAMIREZ SALAZAR', '1, 2, 3, 4, 75, 76'),
  ('GUILLERMO CUEVAS', 'GUILLERMO CUEVAS', '22'),
  ('HERACLIO AMADOR ALARCON', 'HERACLIO AMADOR ALARCON', '33, 35'),
  ('ING. MIGUEL', 'ING. MIGUEL', '68, 69'),
  ('IRENE YAÑEZ MARQUEZ', 'IRENE YANEZ MARQUEZ', '29, 30, 62, 63, 64, 65, 66, 67, 86, 87, 88'),
  ('ISMAEL VARGAS', 'ISMAEL VARGAS', '102'),
  ('JAIRO ROMERO', 'JAIRO ROMERO', '57'),
  ('JAVIER PASTEN', 'JAVIER PASTEN', '40, 41, 84'),
  ('JORGE GONZALEZ HERNANDEZ', 'JORGE GONZALEZ HERNANDEZ', '11, 16, 71'),
  ('JUAN CARLOS TEOYOTL', 'JUAN CARLOS TEOYOTL', '100'),
  ('NOE CORTEZ ORTEGA', 'NOE CORTEZ ORTEGA', '56'),
  ('OSCAR ORTEGA DE LA FUENTE', 'OSCAR ORTEGA DE LA FUENTE', '37'),
  ('PAPA DE SAUL ORTEGA', 'PAPA DE SAUL ORTEGA', '45'),
  ('RICARDO MARTINEZ', 'RICARDO MARTINEZ', '39, 81'),
  ('RUBEN ALVARADO', 'RUBEN ALVARADO', '52, 53'),
  ('RUBEN DARIO ORTEGA', 'RUBEN DARIO ORTEGA', '51'),
  ('SAUL SALAS ROSAS', 'SAUL SALAS ROSAS', '24, 25, 26, 27, 28, 73, 74'),
  ('TRANSPORTES DYDE', 'TRANSPORTES DYDE', '42, 43'),
  ('ZENON VARGAS LOPEZ', 'ZENON VARGAS LOPEZ', '72'),
  ('ZOTO/ CUADEO DE USO', 'ZOTO/ CUADEO DE USO', '79')
),
existentes AS (
  SELECT
    id,
    nombre_razon_social,
    regexp_replace(upper(translate(trim(coalesce(nombre_razon_social, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')), '\s+', ' ', 'g') AS norm
  FROM public.clientes
  WHERE organizacion_id = '00000000-0000-0000-0000-000000000001'::uuid
),
por_crear AS (
  SELECT c.nombre_en_carga, c.nombre_norm, c.renglones
  FROM candidatos c
  LEFT JOIN existentes e ON e.norm = c.nombre_norm
  WHERE e.id IS NULL
),
contra_base AS (
  SELECT
    p.nombre_en_carga,
    p.renglones,
    e.nombre_razon_social AS cliente_parecido,
    'base'::text AS origen_parecido,
    array_to_string(
      array_remove(ARRAY[
        CASE WHEN (least(length(p.nombre_norm), length(e.norm)) >= 4 AND (p.nombre_norm LIKE e.norm || '%' OR e.norm LIKE p.nombre_norm || '%')) THEN 'prefijo' END,
        CASE WHEN ((SELECT COUNT(*) FROM (SELECT DISTINCT tok FROM regexp_split_to_table(p.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3 INTERSECT SELECT DISTINCT tok FROM regexp_split_to_table(e.norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3) _pc) >= 2) THEN 'palabras_comunes' END,
        CASE WHEN ((length(p.nombre_norm) = length(e.norm) AND (SELECT COUNT(*) FROM generate_series(1, length(p.nombre_norm)) AS i WHERE substr(p.nombre_norm, i, 1) <> substr(e.norm, i, 1)) = 1) OR (length(p.nombre_norm) = length(e.norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(p.nombre_norm)) AS i WHERE substr(p.nombre_norm, 1, i - 1) || substr(p.nombre_norm, i + 1) = e.norm)) OR (length(e.norm) = length(p.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(e.norm)) AS i WHERE substr(e.norm, 1, i - 1) || substr(e.norm, i + 1) = p.nombre_norm))) THEN 'una_letra' END
      ], NULL),
      ', '
    ) AS motivo_parecido
  FROM por_crear p
  JOIN existentes e ON e.norm <> p.nombre_norm
  WHERE (least(length(p.nombre_norm), length(e.norm)) >= 4 AND (p.nombre_norm LIKE e.norm || '%' OR e.norm LIKE p.nombre_norm || '%'))
     OR ((SELECT COUNT(*) FROM (SELECT DISTINCT tok FROM regexp_split_to_table(p.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3 INTERSECT SELECT DISTINCT tok FROM regexp_split_to_table(e.norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3) _pc) >= 2)
     OR ((length(p.nombre_norm) = length(e.norm) AND (SELECT COUNT(*) FROM generate_series(1, length(p.nombre_norm)) AS i WHERE substr(p.nombre_norm, i, 1) <> substr(e.norm, i, 1)) = 1) OR (length(p.nombre_norm) = length(e.norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(p.nombre_norm)) AS i WHERE substr(p.nombre_norm, 1, i - 1) || substr(p.nombre_norm, i + 1) = e.norm)) OR (length(e.norm) = length(p.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(e.norm)) AS i WHERE substr(e.norm, 1, i - 1) || substr(e.norm, i + 1) = p.nombre_norm)))
),
dentro_lote AS (
  SELECT
    a.nombre_en_carga,
    a.renglones,
    b.nombre_en_carga AS cliente_parecido,
    'lote'::text AS origen_parecido,
    array_to_string(
      array_remove(ARRAY[
        CASE WHEN (least(length(a.nombre_norm), length(b.nombre_norm)) >= 4 AND (a.nombre_norm LIKE b.nombre_norm || '%' OR b.nombre_norm LIKE a.nombre_norm || '%')) THEN 'prefijo' END,
        CASE WHEN ((SELECT COUNT(*) FROM (SELECT DISTINCT tok FROM regexp_split_to_table(a.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3 INTERSECT SELECT DISTINCT tok FROM regexp_split_to_table(b.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3) _pc) >= 2) THEN 'palabras_comunes' END,
        CASE WHEN ((length(a.nombre_norm) = length(b.nombre_norm) AND (SELECT COUNT(*) FROM generate_series(1, length(a.nombre_norm)) AS i WHERE substr(a.nombre_norm, i, 1) <> substr(b.nombre_norm, i, 1)) = 1) OR (length(a.nombre_norm) = length(b.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(a.nombre_norm)) AS i WHERE substr(a.nombre_norm, 1, i - 1) || substr(a.nombre_norm, i + 1) = b.nombre_norm)) OR (length(b.nombre_norm) = length(a.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(b.nombre_norm)) AS i WHERE substr(b.nombre_norm, 1, i - 1) || substr(b.nombre_norm, i + 1) = a.nombre_norm))) THEN 'una_letra' END
      ], NULL),
      ', '
    ) AS motivo_parecido
  FROM candidatos a
  JOIN candidatos b ON a.nombre_norm < b.nombre_norm
  WHERE (least(length(a.nombre_norm), length(b.nombre_norm)) >= 4 AND (a.nombre_norm LIKE b.nombre_norm || '%' OR b.nombre_norm LIKE a.nombre_norm || '%'))
     OR ((SELECT COUNT(*) FROM (SELECT DISTINCT tok FROM regexp_split_to_table(a.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3 INTERSECT SELECT DISTINCT tok FROM regexp_split_to_table(b.nombre_norm, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3) _pc) >= 2)
     OR ((length(a.nombre_norm) = length(b.nombre_norm) AND (SELECT COUNT(*) FROM generate_series(1, length(a.nombre_norm)) AS i WHERE substr(a.nombre_norm, i, 1) <> substr(b.nombre_norm, i, 1)) = 1) OR (length(a.nombre_norm) = length(b.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(a.nombre_norm)) AS i WHERE substr(a.nombre_norm, 1, i - 1) || substr(a.nombre_norm, i + 1) = b.nombre_norm)) OR (length(b.nombre_norm) = length(a.nombre_norm) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(b.nombre_norm)) AS i WHERE substr(b.nombre_norm, 1, i - 1) || substr(b.nombre_norm, i + 1) = a.nombre_norm)))
)
SELECT nombre_en_carga, renglones, cliente_parecido, origen_parecido, motivo_parecido
FROM (
  SELECT * FROM contra_base
  UNION ALL
  SELECT * FROM dentro_lote
) resultados
ORDER BY origen_parecido, nombre_en_carga, cliente_parecido;

# Reporte — Carga de equipos, ronda 2 (ajuste a Proyectos)

- **Rama**: `carga-equipos-r2-2026-12-03` (desde `main` `fafa075`, integrando `ed39308` y conservando `scripts/verificar.mjs` de `main`).
- **Lote**: `carga_inicial_2026_11_28`
- **Organización objetivo**: `00000000-0000-0000-0000-000000000001`
- **Excel de propuesta generado**: `COORDINACION/CARGA_EQUIPOS_2026-11-26/PROYECTOS_PROPUESTOS_2026-12-03.xlsx` (hojas `Proyectos propuestos` y `Resumen`).
- **Scripts SQL regenerados**: `COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/{1_antes.sql, 2_carga.sql, 3_verificar.sql, 4_deshacer.sql}`.

---

## 1. Resumen de agrupación

| Métrica | Cantidad |
|---|---:|
| Equipos a cargar (`¿Se carga? = SI`) | 102 |
| Equipos no cargados | 9 |
| **Proyectos a crear** | **62** |
| Proyectos multi-equipo (≥2 equipos) | 21 |
| Proyectos individuales (1 equipo) | 41 |
| **Proyectos marcados `POR CONFIRMAR`** | **31** |
| Equipos sin cliente (inventario propio) | 13 |
| Clientes únicos en el lote | 45 |

### Reglas aplicadas en `scripts/generar_carga_equipos.cjs`
1. **Con cliente + fecha de pedido**: clave `CLI::<clienteNorm>::<fechaPedido>`, sin marca `POR CONFIRMAR`.
2. **Con cliente, sin fecha de pedido**: clave `CLI::<clienteNorm>::SIN_FECHA`, nombre terminado en `· POR CONFIRMAR`.
3. **Sin cliente (inventario propio)**: 1 proyecto por equipo, con excepción cuando ≥2 equipos sin cliente comparten la misma etiqueta base y la misma fecha de pedido (ej. los 3 `RIFA DIC 2026` del `2026-10-27` en un solo proyecto `INV::RIFA DIC 2026::2026-10-27`).
4. **Ajuste manual**: si la hoja `Carga` incluye la columna `Proyecto` con valor, manda sobre la regla automática.
5. **Invariante duro**: nunca se mezclan equipos de clientes distintos en un mismo proyecto (el generador lanza error explícito si se intenta).

---

## 2. Proyectos multi-equipo (21 grupos)

| Nombre propuesto del proyecto | Cliente | Fecha de pedido | Equipos | Por confirmar | Renglones |
|---|---|---|---:|---|---|
| GERMAIN RAMIREZ SALAZAR — 4 Plataformas + 2 Dollys | GERMAIN RAMIREZ SALAZAR | 2026-02-09 | 6 | No | #1, #2, #3, #4, #75, #76 |
| AGUSTIN ANDADE LOZADA — 2 Plataformas | AGUSTIN ANDADE LOZADA | 2026-02-12 | 2 | No | #5, #6 |
| CARLOS CASTILLO HERNANDEZ — 2 Plataformas | CARLOS CASTILLO HERNANDEZ | 2026-07-01 | 2 | No | #8, #12 |
| RIFA DIC 2026 (3 equipos) | (Inventario propio) | 2026-10-27 | 3 | No | #9, #10, #78 |
| JORGE GONZALEZ HERNANDEZ — 2 Plataformas | JORGE GONZALEZ HERNANDEZ | 2026-09-09 | 2 | No | #11, #16 |
| FRANCISCO GONZALEZ PINEDA — 4 Plataformas | FRANCISCO GONZALEZ PINEDA | 2026-09-15 | 4 | No | #17, #18, #19, #20 |
| SAUL SALAS ROSAS — 4 Plataformas + 2 Dollys | SAUL SALAS ROSAS | 2026-10-19 | 6 | No | #24, #25, #26, #27, #73, #74 |
| IRENE YAÑEZ — 2 Plataformas | IRENE YAÑEZ | 2026-09-09 | 2 | No | #29, #30 |
| GABRIEL GONZALEZ / JOSUE GONZALEZ — 2 Plataformas | GABRIEL GONZALEZ / JOSUE GONZALEZ | 2026-10-30 | 2 | No | #31, #34 |
| HERACLIO AMADOR ALRCON — 2 Plataformas | HERACLIO AMADOR ALRCON | 2026-10-28 | 2 | No | #33, #35 |
| JAVIER PASTEN — 2 Plataformas + 1 Dolly · POR CONFIRMAR | JAVIER PASTEN | Sin fecha | 3 | Sí | #40, #41, #84 |
| TRANSPORTES DYDE — 2 Plataformas · POR CONFIRMAR | TRANSPORTES DYDE | Sin fecha | 2 | Sí | #42, #43 |
| Buitres — 2 Plataformas · POR CONFIRMAR | Buitres | Sin fecha | 2 | Sí | #46, #47 |
| Camorra — 2 Plataformas · POR CONFIRMAR | Camorra | Sin fecha | 2 | Sí | #49, #50 |
| RUBEN ALVARADO — 2 Góndolas · POR CONFIRMAR | RUBEN ALVARADO | Sin fecha | 2 | Sí | #52, #53 |
| ALFREDO SILVA — 3 Góndolas | ALFREDO SILVA | 2026-03-25 | 3 | No | #54, #55, #58 |
| BRAYCA — 2 Góndolas + 1 Dolly · POR CONFIRMAR | BRAYCA | Sin fecha | 3 | Sí | #60, #61, #82 |
| SHOTES / IRENE YAÑES — 6 Góndolas · POR CONFIRMAR | SHOTES / IRENE YAÑES | Sin fecha | 6 | Sí | #62, #63, #64, #65, #66, #67 |
| ING. MIGUEL — 2 Góndolas · POR CONFIRMAR | ING. MIGUEL | Sin fecha | 2 | Sí | #68, #69 |
| SHOTES / IRENE YAÑEZ — 3 Dollys · POR CONFIRMAR | SHOTES / IRENE YAÑEZ | Sin fecha | 3 | Sí | #86, #87, #88 |
| GENARO ZAMORA EPIGMENIO — 2 Tráilas | GENARO ZAMORA EPIGMENIO | 2026-01-01 | 2 | No | #91, #92 |

---

## 3. Proyectos marcados `POR CONFIRMAR` (31 proyectos)

| Nombre propuesto del proyecto | Cliente | Equipos | Renglones |
|---|---|---:|---|
| EFREN MUÑOZ — Plataforma 40FT 2EJES · POR CONFIRMAR | EFREN MUÑOZ | 1 | #38 |
| RICARDO MARTINEZ — Plataforma 40FT 2EJES · POR CONFIRMAR | RICARDO MARTINEZ | 1 | #39 |
| JAVIER PASTEN — 2 Plataformas + 1 Dolly · POR CONFIRMAR | JAVIER PASTEN | 3 | #40, #41, #84 |
| TRANSPORTES DYDE — 2 Plataformas · POR CONFIRMAR | TRANSPORTES DYDE | 2 | #42, #43 |
| ALFREDO SANCHEZ — Plataforma · POR CONFIRMAR | ALFREDO SANCHEZ | 1 | #44 |
| PAPA DE SAUL ORTEGA — Plataforma · POR CONFIRMAR | PAPA DE SAUL ORTEGA | 1 | #45 |
| Buitres — 2 Plataformas · POR CONFIRMAR | Buitres | 2 | #46, #47 |
| Stock #1 · POR CONFIRMAR | (Inventario propio) | 1 | #48 |
| Camorra — 2 Plataformas · POR CONFIRMAR | Camorra | 2 | #49, #50 |
| RUBEN DARIO ORTEGA — Plataforma 42 FT · POR CONFIRMAR | RUBEN DARIO ORTEGA | 1 | #51 |
| RUBEN ALVARADO — 2 Góndolas · POR CONFIRMAR | RUBEN ALVARADO | 2 | #52, #53 |
| JAIROROMERO — Góndola 35M3 · POR CONFIRMAR | JAIROROMERO | 1 | #57 |
| BRAYCA — 2 Góndolas + 1 Dolly · POR CONFIRMAR | BRAYCA | 3 | #60, #61, #82 |
| SHOTES / IRENE YAÑES — 6 Góndolas · POR CONFIRMAR | SHOTES / IRENE YAÑES | 6 | #62, #63, #64, #65, #66, #67 |
| ING. MIGUEL — 2 Góndolas · POR CONFIRMAR | ING. MIGUEL | 2 | #68, #69 |
| ZOTO/ CUADEO DE USO — Dolly · POR CONFIRMAR | ZOTO/ CUADEO DE USO | 1 | #79 |
| CARLOS CASTILLO — Dolly · POR CONFIRMAR | CARLOS CASTILLO | 1 | #80 |
| RCARDO MARTINEZ — Dolly · POR CONFIRMAR | RCARDO MARTINEZ | 1 | #81 |
| GENARO GONZALEZ — Dolly · POR CONFIRMAR | GENARO GONZALEZ | 1 | #83 |
| ALFREDO SILVA — Dolly · POR CONFIRMAR | ALFREDO SILVA | 1 | #85 |
| SHOTES / IRENE YAÑEZ — 3 Dollys · POR CONFIRMAR | SHOTES / IRENE YAÑEZ | 3 | #86, #87, #88 |
| Dolly Amaillo · POR CONFIRMAR | (Inventario propio) | 1 | #89 |
| Dolly Susp. Alta Rojo · POR CONFIRMAR | (Inventario propio) | 1 | #90 |
| Traila A-05 Azul Marino de 3 Ton. · POR CONFIRMAR | (Inventario propio) | 1 | #93 |
| Traila A-04 Rojo de 1 Eje · POR CONFIRMAR | (Inventario propio) | 1 | #94 |
| Traila A-03 Azul Marino de 3 Ton. · POR CONFIRMAR | (Inventario propio) | 1 | #95 |
| Traila A-02 Cian de 6 Ton. · POR CONFIRMAR | (Inventario propio) | 1 | #96 |
| Traila A-01 Rojo de 3 Ton. · POR CONFIRMAR | (Inventario propio) | 1 | #97 |
| Traila para caballos Rojo · POR CONFIRMAR | (Inventario propio) | 1 | #98 |
| Traila A-06 Carro de comida 1,5 Ton. · POR CONFIRMAR | (Inventario propio) | 1 | #99 |
| Juan Carlos Teoyotl — Tráila · POR CONFIRMAR | Juan Carlos Teoyotl | 1 | #100 |

---

## 4. Pantalla "Pendientes por completar"

- Se agregó la sección **"Proyectos por confirmar"** (`proyectos_por_confirmar` en `motor/pendientes_completar.ts`, `src/app/utils/pendientesApi.ts` y `src/app/components/Pendientes/PendientesCompletarPage.tsx`).
- Consulta `proyectos_pedido` con `serviceClient` (porque `proyectos_pedido` y `productos` tienen RLS sin políticas para `authenticated`), paginado en lotes de 1,000, filtrando `organizacion_id = orgId`, `estado = 'activo'` y `nombre ILIKE '%POR CONFIRMAR%'`.
- Muestra folio, cantidad de equipos activos en el proyecto, origen, cliente, fecha de pedido y enlace directo a `/proyectos/:id` ("Ver proyecto").
- Además, `revisar_columnas.py` detectó dos columnas inexistentes heredadas en `productos` (`codigo` y `categoria`); se corrigió el `select` a columnas reales (`id, nombre, tipo_item, categoria_id, unidad, costo, precio_unitario, categoria_rel:categorias_producto(id, nombre)`).

---

## 5. Verificación en Postgres 17 local

Ejecutado contra base local fresca con toda la cadena de migraciones de `main` (hasta `20261203_01_proyectos_pedido.sql`):

1. **`1_antes.sql`** (1 fila): `ordenes_activas_actuales = 7`, `proyectos_actuales = 7`, `equipos_a_cargar = 102`, `proyectos_que_se_crearian = 62`, `proyectos_por_confirmar_a_crear = 31`.
2. **`2_carga.sql` (corrida 1)**: `62 proyectos creados (0 reutilizados), 102 equipos insertados (0 omitidos), 39 clientes nuevos.`
3. **`2_carga.sql` (corrida 2 — idempotencia)**: `0 proyectos creados (62 reutilizados), 0 equipos insertados (102 omitidos), 0 clientes nuevos.`
4. **`3_verificar.sql`** (1 fila): `total_lote = 102`, `proyectos_del_lote = 62`, `equipos_del_lote_sin_proyecto_debe_ser_0 = 0`, `proyectos_con_clientes_mezclados_debe_ser_0 = 0`, `folios_proyecto_duplicados_debe_ser_0 = 0`, `equipos_sin_fases_debe_ser_0 = 0`, `proyectos_por_confirmar = 31`, `ordenes_previas_intactas = 7`.
5. **Grupos verificados en BD**:
   - `PRY-0008 | GERMAIN RAMIREZ SALAZAR — 4 Plataformas + 2 Dollys | 2026-02-09 | 6 equipos`
   - `PRY-0012 | RIFA DIC 2026 (3 equipos) | 2026-10-27 | 3 equipos`
6. **Folio consecutivo tras la carga**: al insertar un nuevo equipo manual (`POST-CARGA-001`), el trigger creó `PRY-0070` sin colisión (7 previos + 62 del lote = 69 → `PRY-0070`).
7. **Corte a mitad y reanudación** (base separada con 1 proyecto + 1 equipo del grupo `GERMAIN` insertados previamente): al correr `2_carga.sql` completó `61 proyectos creados (1 reutilizados), 101 equipos insertados (1 omitidos)` y `3_verificar.sql` reportó los mismos 62 proyectos y 102 equipos, con 0 duplicados.
8. **`4_deshacer.sql` con 1 equipo con actividad** (`proyecto_facturas_cliente` ligado al renglón #1): `101 equipos borrados (1 conservados), 61 proyectos borrados (1 conservados), 38 clientes limpiados`; listó al final el equipo conservado (`1-GRS090226-1`, motivo `facturas_cliente`) y su proyecto (`PRY-0006`, motivos `conserva_equipos, tiene_facturas_cliente`); todos los equipos y proyectos previos quedaron intactos.

---

## 6. Salida de `revisar_columnas.py`

Comando ejecutado contra la base Postgres 17 local (`rev_carga_r2`):

```text
python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/pendientes_completar.ts rev_carga_r2
```

Salida (vacía, exit code 0):

```text

```

---

## 7. Pruebas automatizadas

- `motor/pendientes_completar.test.ts`: 4/4 OK (incluye `proyectos_por_confirmar`, paginación >1000, aislamiento por org, exclusión de no activos y propagación de errores).
- `pendientes_completar_rutas.test.ts`: 2/2 OK (ruta real `GET /pendientes-completar` vía `app.request(...)`, incluyendo `proyectos_por_confirmar` y error 500 cuando falla `proyectos_pedido`).
- `motor/carga_proyectos_agrupacion.test.ts`: 5/5 OK (cliente+fecha, cliente sin fecha → `POR CONFIRMAR`, sin cliente + excepción misma etiqueta/fecha `RIFA DIC 2026`, columna manual `Proyecto`, rechazo de clientes mezclados).

---

## 8. Orden de despliegue en producción

1. Revisar y aprobar PR / `merge` a `main`.
2. En EasyPanel: **Implementar (Rebuild)** de `remolques-api`.
3. En EasyPanel: **Implementar (Rebuild)** de `remolques-web`.
4. En SQL Editor de Supabase (producción):
   - Correr `0_clientes_parecidos.sql` (solo lectura) para validar que no haya parecidos sin resolver contra los clientes reales de producción.
   - Si aparece algún ajuste nuevo, Luis llena `Cliente en sistema` / `Cliente nuevo (nombre corregido)` en el Excel y se regeneran los SQL.
   - Correr `1_antes.sql` y validar el conteo esperado (1 fila).
   - Correr `2_carga.sql`.
   - Correr `3_verificar.sql` y confirmar que todas las columnas `*_debe_ser_0` sean `0`.
   - (Solo en caso de requerir reversión: `4_deshacer.sql`).

---

## 9. Ronda 3 — Resolución de clientes duplicados y correcciones ortográficas

### Qué cambió
- **Columnas opcionales en la hoja `Carga`** (`PROPUESTA_CARGA_2026-11-26.xlsx`):
  - `Cliente en sistema` (precargada con las 12 decisiones de Luis: 10 clientes existentes en producción + 2 uniones dentro del lote `AGUSTIN ANDRADE LOZADA` y `CARLOS CASTILLO HERNANDEZ`). Si un cliente viene de esta columna y ningún otro renglón del lote lo crea, `2_carga.sql` exige que exista en `public.clientes` y aborta con `RAISE EXCEPTION` (con renglón y nombre) sin cargar nada si falta.
  - `Cliente nuevo (nombre corregido)` (precargada con las 7 correcciones ortográficas confirmadas por Luis). Si las dos columnas traen valor en el mismo renglón, el generador falla con error explícito.
  - Los nombres corregidos se aplican al nombre del proyecto y a la etiqueta de cada equipo (conservando sufijos como `(Germain #5)` o `· POR CONFIRMAR`), y se corrigió `Dolly Amaillo` → `Dolly Amarillo`.
- **Nuevo script `0_clientes_parecidos.sql`** (solo lectura, sin extensiones `pg_trgm` ni `fuzzystrmatch`): detecta parecidos por prefijo, ≥2 palabras de ≥3 letras en común o diferencia de 1 sola letra, tanto contra `public.clientes` (`base`) como dentro del mismo lote (`lote`).
- **Nueva hoja `Clientes`** en `PROYECTOS_PROPUESTOS_2026-12-03.xlsx` con la leyenda de instrucciones arriba, nombre extraído, renglones, `Cliente en sistema`, `Cliente nuevo (nombre corregido)` y parecidos dentro del lote.

### Nuevos totales (con el Excel precargado)

| Métrica | Ronda 2 | Ronda 3 |
|---|---:|---:|
| Equipos a cargar | 102 | **102** |
| **Proyectos a crear** | 62 | **60** |
| Proyectos multi-equipo | 21 | **21** |
| Proyectos `POR CONFIRMAR` | 31 | **29** |
| Clientes únicos en el lote | 45 | **39** |
| Clientes existentes empatados (en BD local PG17) | 6 | **12** |
| **Clientes a crear (en BD local PG17)** | 39 | **27** |

### Nombres dejados como están (por confirmar con Leolca)
- `ZOTO/ CUADEO DE USO` (#79)
- `PAPA DE SAUL ORTEGA` (#45)
- `SHOTES` (referencia original en renglones #62–#67 y #86–#88, ligados ya al cliente existente `IRENE YAÑEZ MARQUEZ` según decisión de Luis)

### Salida de `0_clientes_parecidos.sql` en Postgres 17 local

1. **Sin precargar las columnas (verificación de cobertura de los 11 casos de la revisión — 18 filas):**

```text
             nombre_en_carga              |       renglones        |             cliente_parecido             | origen_parecido |       motivo_parecido
------------------------------------------+------------------------+------------------------------------------+-----------------+-----------------------------
 EFREN MUÑOZ                              | 38                     | EFREN MUÑOZ AGUILAR                      | base            | prefijo, palabras_comunes
 FRANCISCO GONZALEZ PINEDA                | 17, 18, 19, 20         | FRANCISCO GONZALEZ                       | base            | prefijo, palabras_comunes
 GENARO GONZALEZ                          | 21, 83                 | GENARO GONZALEZ GUZMAN                   | base            | prefijo, palabras_comunes
 IRENE YAÑEZ                              | 29, 30                 | IRENE YAÑEZ MARQUEZ                      | base            | prefijo, palabras_comunes
 JUAN CARLOS GARRIDO / ALMA LORENA GUERRA | 13                     | ALMA LORENA GUERRA                       | base            | palabras_comunes
 JUAN CARLOS GARRIDO / ALMA LORENA GUERRA | 13                     | DANIELA GARRIDO GUERRA                   | base            | palabras_comunes
 OSCAR ORTEGA D ELA FUENTE                | 37                     | AMANDO ORTEGA DE LA FUENTE               | base            | palabras_comunes
 OSCAR ORTEGA D ELA FUENTE                | 37                     | OSCAR ORTEGA DE LA FUENTE                | base            | palabras_comunes
 RCARDO MARTINEZ                          | 81                     | RICARDO MARTINEZ                         | base            | una_letra
 SHOTES / IRENE YAÑEZ                     | 86, 87, 88             | IRENE YAÑEZ MARQUEZ                      | base            | palabras_comunes
 AGUSTIN ANDADE LOZADA                    | 5, 6                   | AGUSTIN ANDRADE LOZADA                   | lote            | palabras_comunes, una_letra
 CARLOS CASTILLO                          | 80                     | CARLOS CASTILLO HERNANDEZ                | lote            | prefijo, palabras_comunes
 IRENE YAÑEZ                              | 29, 30                 | SHOTES / IRENE YAÑEZ                     | lote            | palabras_comunes
 JUAN CARLOS GARRIDO                      | 7                      | JUAN CARLOS GARRIDO / ALMA LORENA GUERRA | lote            | prefijo, palabras_comunes
 JUAN CARLOS GARRIDO                      | 7                      | Juan Carlos Teoyotl                      | lote            | palabras_comunes
 JUAN CARLOS GARRIDO / ALMA LORENA GUERRA | 13                     | Juan Carlos Teoyotl                      | lote            | palabras_comunes
 RCARDO MARTINEZ                          | 81                     | RICARDO MARTINEZ                         | lote            | una_letra
 SHOTES / IRENE YAÑES                     | 62, 63, 64, 65, 66, 67 | SHOTES / IRENE YAÑEZ                     | lote            | palabras_comunes, una_letra
(18 filas)
```

2. **Con el Excel precargado (`0_clientes_parecidos.sql` versionado):**

```text
 nombre_en_carga | renglones | cliente_parecido | origen_parecido | motivo_parecido
-----------------+-----------+------------------+-----------------+-----------------
(0 filas)
```

### Pruebas adicionales verificadas en Ronda 3
- `1_antes.sql` → `2_carga.sql` × 2 → `3_verificar.sql`: 1ª corrida `60 proyectos, 102 equipos, 27 clientes nuevos`; 2ª corrida `0 proyectos, 0 equipos, 0 clientes nuevos`; todos los `*_debe_ser_0 = 0`.
- `AGUSTIN ANDRADE LOZADA` (3 equipos en 2 proyectos por fecha) y `CARLOS CASTILLO HERNANDEZ` (3 equipos en 2 proyectos por fecha) creados como 1 cliente nuevo cada uno.
- Todos los renglones de `IRENE` y `SHOTES` (11 equipos) ligados al cliente existente `IRENE YAÑEZ MARQUEZ`, agrupados en 2 proyectos (`2026-09-09` con 2 plataformas; sin fecha con 6 góndolas + 3 dollys `· POR CONFIRMAR`).
- `0` nombres de proyecto ni etiquetas conservan escrituras malas de la tabla.
- Renglón con `Cliente en sistema = "CLIENTE INEXISTENTE XYZ"` → `2_carga.sql` abortó con `ERROR: Cliente en sistema no encontrado en la base (renglón #1): "CLIENTE INEXISTENTE XYZ". No se cargó nada.` y los conteos (`ots=5, proys=5, clientes=114`) quedaron idénticos antes y después.
- `4_deshacer.sql` borró `102 equipos, 60 proyectos, 27 clientes` y dejó intactos los datos previos (`ots=5, proys=5, clientes=114`).
- Pruebas Deno (`motor/carga_proyectos_agrupacion.test.ts`): 9/9 OK.


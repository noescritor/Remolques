# Reporte — Bloque "Carga de equipos y Pendientes por completar" (`carga-pendientes-2026-11-28`)

- **Rama:** `carga-pendientes-2026-11-28` (worktree independiente desde `main` `ebdd02f`).
- **Alcance respetado:** sin merge ni push a `main`, sin SQL en producción, sin crear cuentas ni tocar contraseñas, sin tocar E2, sin inventar precios/costos/existencias/datos bancarios.

---

## 1. Parte A — Generador y scripts SQL de carga única

- **Generador reutilizable:** `scripts/generar_carga_equipos.cjs` (lee `PROPUESTA_CARGA_2026-11-26.xlsx`, hojas `Carga`/`Supuestos`/`Resumen`, y permite regenerar si Luis edita el Excel antes de correr).
- **Scripts entregados en `COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/`:**
  1. `1_antes.sql` (solo lectura): conteos actuales, clientes del Excel que se crearían junto con existentes parecidos, y clientes que empatan exacto por nombre normalizado.
  2. `2_carga.sql` (una sola transacción `BEGIN ... COMMIT`, idempotente): carga 102 equipos con `origen = 'manual'`, réplica exacta de `crearOrdenManualMotor` (`lineas_producto`, `obtener_siguiente_produccion()`, iniciales + `tipo_equipo` + `MMYY-1`, `crear_fases_orden`, `actualizar_fase_orden`), marca `caracteristicas.carga_inicial` (`lote`, `renglon`, `marca`, `por_que`, `cliente_creado_en_lote`, `fases_no_empatadas`). No toca órdenes previas ni modifica/fusiona clientes existentes.
  3. `3_verificar.sql` (solo lectura): conteos por línea y estado, totales de marcados y sin cliente, clientes creados en el lote, equipos sin fases (0) y reporte de fases no empatadas.
  4. `4_deshacer.sql`: revierte únicamente equipos del lote sin entregas (`orden_despiece_entregas`), cobros (`pago_aplicaciones`, `equipo_valor_cobranza`, `planes_pago`), calidad (`orden_calidad_inspecciones`) ni cambios posteriores (`orden_cambios`, `cancelada_el`, `plan_tareas`, `historial_fases` posterior); conserva y lista al final los equipos con actividad, y limpia clientes creados por el lote solo si quedan sin referencias.

### Resumen numérico de la propuesta actual
- **Total renglones en Excel:** 111 → **102 se cargan**, **9 no se cargan**.
- **Marcados `POR CONFIRMAR`:** 42.
- **Sin cliente (inventario propio, con etiqueta):** 13 (Tráilas `A-01` a `A-06` y caballos, `Stock #1`, `RIFA DIC 2026` ×3, `Dolly Amaillo`, `Dolly Susp. Alta Rojo`).
- **Distribución por línea:** `plataforma` 53 (51 plataformas + 2 jaulas con `JAULA`), `dolly` 21, `gondola` 18, `traila` 10.

### Lista de fases del plan 19-nov que NO empataron (no se adivinan)
Únicamente **1 equipo (4 fases)**:
- **Renglón #32** — `ADRIAN RIOS FLORES (Adrian Rios (Plataforma))` (línea `plataforma`, medida `7MTS`):
  - `Fase I armado de cuadro: 03/11` (`fase_no_existe_en_linea` — nombre de fase de `traila`, no de `plataforma`)
  - `Fase II ensamble de trabesaños: 11/11` (`fase_no_existe_en_linea`)
  - `Fase IV ensamble de pasamanos: 12/11` (`fase_no_existe_en_linea`)
  - `Fase VII acabados: proceso` (`fase_no_existe_en_linea`)

*(Las demás fases del plan, incluyendo `Tina: Fase IX ensamble de puerta y plafonera: 11/11` en góndola renglón #59, empataron exactamente con `fases_produccion` y se aplican vía `actualizar_fase_orden`).*

### Lista de clientes únicos extraídos del Excel (45) y posibles variantes/typos a revisar con `1_antes.sql`
El empate exacto contra producción ocurre al correr `1_antes.sql` (solo lectura) en Supabase. Al correr `2_carga.sql`, todo cliente que no empate por nombre normalizado se crea sin modificar existentes. Variantes detectadas dentro del propio Excel para que Luis decida antes (editando el Excel) o después en el sistema:
- `AGUSTIN ANDADE LOZADA` (renglones 5, 6) vs `AGUSTIN ANDRADE LOZADA` (renglón 70)
- `CARLOS CASTILLO` (renglón 80) vs `CARLOS CASTILLO HERNANDEZ` (renglones 8, 12)
- `RCARDO MARTINEZ` (renglón 81) vs `RICARDO MARTINEZ` (renglón 39)
- `IRENE YAÑEZ` (renglones 29, 30) vs `SHOTES / IRENE YAÑES` (renglones 62–67) vs `SHOTES / IRENE YAÑEZ` (renglones 86–88)
- `JUAN CARLOS GARRIDO` (renglón 7) vs `JUAN CARLOS GARRIDO / ALMA LORENA GUERRA` (renglón 13)
- Typos visibles en el concentrado: `HERACLIO AMADOR ALRCON` (33, 35), `ISAMEL VARGAS` (102), `JAIROROMERO` (57), `OSCAR ORTEGA D ELA FUENTE` (37), `ZOTO/ CUADEO DE USO` (79).

*(Lista completa de los 45 nombres normalizados incluida en `1_antes.sql`.)*

---

## 2. Parte B — Pantalla "Pendientes por completar"

- **Backend:** nuevo motor `supabase/functions/make-server-feea4382/motor/pendientes_completar.ts` y ruta `GET /pendientes-completar` en `index.ts`.
  - Pagina más allá de 1000 filas mediante `.range(from, to)` (`leerTodasLasPaginas`).
  - Excluye estrictamente equipos cancelados (`.is("cancelada_el", null)` + filtro defensivo).
  - Clasifica las 6 secciones con contador exacto: `por_confirmar`, `sin_cliente`, `sin_fecha_pedido`, `sin_fecha_compromiso`, `sin_modelo_medida` y `productos_sin_costo`.
  - Propaga cualquier error de consulta (HTTP 500 JSON `{ error }`; nunca oculta fallos como listas vacías).
- **Frontend:** `src/app/components/Pendientes/PendientesCompletarPage.tsx`, `src/app/utils/pendientesApi.ts`, ruta `/pendientes-completar` en `App.tsx` y entrada `"Pendientes"` en `ModernLayout.tsx`.
  - Solo lectura + enlaces a `/ordenes-trabajo`, `/tablero-produccion` y `/productos`.
  - Botón `"Confirmar"` en equipos `"POR CONFIRMAR"` que llama a `PUT /produccion/ordenes/:id/planeacion` quitando únicamente `"· POR CONFIRMAR"` de la etiqueta (con bloqueo de doble clic).
  - Si la consulta falla, muestra tarjeta de error con botón **"Reintentar"** (nunca "sin pendientes" ni `.catch(() => [])`).
  - Diseño Moodboard Kit 3.0 con tokens semánticos (`bg-card`, `bg-background`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`), usable a 320 px.

---

## 3. Parte C — Puerta de verificación (`scripts/verificar.mjs`)

- `pruebasDeno()` en `scripts/verificar.mjs` ahora descubre y ejecuta también las pruebas de rutas HTTP en `supabase/functions/make-server-feea4382/*.test.ts` (`cuentas_permisos_rutas.test.ts` y `pendientes_completar_rutas.test.ts`) con `--allow-read --allow-env --allow-net --no-check`, tanto en la fase 6 como en el checkout limpio de `HEAD` (fase 9).

---

## 4. Evidencia de pruebas

1. **PostgreSQL 17 real (cadena completa de 22 migraciones hasta `20261127_02`):**
   - `1_antes.sql` OK; `2_carga.sql` 1ra vez → `102 insertados, 0 omitidos, 38 clientes nuevos creados` (empató `Genaro González` existente sin modificarlo ni duplicarlo); `3_verificar.sql` → `102` en lote, `42` por confirmar, `13` sin cliente, `0` sin fases, `12` órdenes previas intactas, `fases_no_empatadas` solo renglón #32.
   - `2_carga.sql` 2da vez → `0 insertados, 102 omitidos, 0 clientes nuevos creados`.
   - Prueba diferencial contra `crearOrdenManualMotor` + aislamiento de 2da organización + folios únicos sin choques con existentes ni con altas posteriores (`obtener_siguiente_produccion()`): **OK**.
   - `4_deshacer.sql` con 1 equipo modificado en `orden_cambios`: borró 101, conservó y listó exactamente renglón #1 (`cambios_registrados`), mantuvo intactas las 12 órdenes previas; segundo `4_deshacer.sql` + recarga limpia con `2_carga.sql` → `102 insertados` sin choques.
2. **Pruebas Deno + rutas HTTP reales:** `motor/pendientes_completar.test.ts` (4/4) y `pendientes_completar_rutas.test.ts` (2/2, incluyendo paginación >1000 filas y error 500) + `cuentas_permisos_rutas.test.ts` (8/8).
3. **Pruebas de mutación (`scripts/dev/test_carga_y_pendientes_mutaciones.cjs`):** **12/12 mutaciones muertas, 0 vivas** (7/7 en `generar_carga_equipos.cjs`, 4/4 en `motor/pendientes_completar.ts`, 1/1 en `index.ts`).
4. **Verificación final:** `node scripts/verificar.mjs --limpio` → **TODO OK (11/11 comprobaciones)**.

---

## 5. Acciones manuales pendientes para despliegue
1. Aprobar merge de `carga-pendientes-2026-11-28` a `main`.
2. Hacer **Rebuild** de `remolques-api` y después de `remolques-web` en EasyPanel.
3. En el SQL Editor de Supabase (cuando Luis decida cargar): correr `1_antes.sql` (revisar), `2_carga.sql` y `3_verificar.sql` de `COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/`.

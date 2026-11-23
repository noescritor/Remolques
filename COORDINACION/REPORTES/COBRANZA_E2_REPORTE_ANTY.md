# Reporte de Implementación — Bloque E2 (Seguimiento de cobranza y cartera vencida)

**Rama:** `cobranza-e2-2026-11-23`  
**Worktree:** `C:\Users\luisa\Downloads\proyectos_antygravity\Remolques_cobranza_e2`  
**Base (`main`):** `350ae22`  

---

## §0. Hallazgos previos a la migración

- **(a) Convivencia de plan de cotización y planes por equipo:** En `planes_pago` pueden convivir activos un plan a nivel cotización (`orden_trabajo_id IS NULL`) y planes por equipo (`orden_trabajo_id IS NOT NULL`). Dado que el primero imputa con los cobros de la cotización y el segundo con `v_cobranza_equipo.cobrado_equipo`, la suma de `monto_pendiente` de los planes activos **puede exceder** `v_cobranza_cotizacion.saldo`. Para preservar siempre el invariante `vencido + por_vencer + sin_fecha = saldo`, tanto `v_cartera_cotizacion` (SQL) como `repartirSaldoEnTresPartes` (TS) ordenan las parcialidades pendientes de más antigua a más lejana (`fecha_vencimiento ASC, numero ASC, parcialidad_id ASC`), recortan el exceso empezando por las de vencimiento más lejano y activan la bandera visible `anomalia_plan_excede_saldo = true`.
- **(b) Fecha de aprobación de cotización:** `cotizaciones` no cuenta con columna `fecha_aprobacion`; únicamente tiene `firma_fecha` (portal público, actualmente `NULL` en los 9 registros `Aprobada`/`Pagada` locales) y `fecha` (`date NOT NULL`). Por ello se usa `COALESCE((c.firma_fecha AT TIME ZONE 'America/Mexico_City')::date, c.fecha)`.
- **(c) Cotizaciones `Aprobada`/`Pagada` en BD local (`remolques`):**
  - `Aprobada`: **8** (0 con plan, 8 sin plan).
  - `Pagada`: **1** (0 con plan, 1 sin plan).

---

## 1. Qué se construyó (archivos y alcance)

### Base de datos (`supabase/migrations/20261124_01_cobranza_e2.sql`)
- Tabla `cobranza_seguimientos` (solo alta + anulación, sin `UPDATE`/`DELETE` directo por RLS) con CHECKs de `medio`, `resultado`, `estado`, promesa completa (`promesa_fecha` + `promesa_monto > 0`), trigger `trg_validar_cobranza_seguimiento` (valida pertenencia de cliente/cotización/orden a la misma organización y fecha de contacto ≤ hoy + 1 día MX), e índices por `(organizacion_id, cliente_id, fecha_contacto DESC, id DESC)`.
- Vistas `v_cartera_parcialidades` y `v_cartera_cotizacion` (`security_invoker = true`), construidas sobre `v_plan_parcialidades_estado` y `v_cobranza_cotizacion` sin recalcular FIFO (CTE `cob_cot AS MATERIALIZED` para desempeño óptimo), con `origen = 'cotizacion'` preparado para futuras fuentes (`origen = 'reparacion'` en D2).
- Funciones atómicas `SECURITY DEFINER` (`GRANT EXECUTE ... TO service_role`): `registrar_seguimiento_cobranza` y `anular_seguimiento_cobranza` (idempotente con `FOR UPDATE` y motivo obligatorio).
- Verificadores: `docs/cobranza/verificacion_E2.sql`, `docs/cobranza/contrato_esquema_real_E2.sql` y `docs/cobranza/prueba_diferencial_cartera_E2.mjs`.

### Backend (`motor/cartera.ts`, `index.ts` y limpieza E1 §5)
- Rutas nuevas: `GET /cartera` (`?solo_vencidos=1&q=&bucket=`), `GET /cartera/cliente/:clienteId`, `GET /cobranza/seguimientos` (`?cliente_id=`), `POST /cobranza/seguimientos`, `POST /cobranza/seguimientos/:id/anular`.
- Lecturas paginadas en bloques de 1,000 filas con desempate estable por `id` / `parcialidad_id` / `cotizacion_id`.
- **Limpieza menor heredada de E1 (§5):**
  1. `PUT /planes-pago/:id` con `{activo: true}` en conflicto (`23505`) devuelve `409 plan_activo_existente`.
  2. Validación previa de `monto` numérico en `registrarCobro` y aplicaciones (devuelve `400`, nunca `22P02` crudo).
  3. `CotizacionDetalle.tsx` espera `onCrearPago` y conserva lo capturado si el servidor rechaza el cobro.
  4. `guardarValorEquipo` volvió a `upsert(..., { onConflict: "orden_trabajo_id" })`.

### Frontend
- Utilidades puras `src/app/utils/cartera.ts`: `bucketAntiguedad`, `repartirSaldoEnTresPartes`, `estadoPromesa`, `diasSinContacto`, `ordenarCartera`, `agruparCarteraPorCliente`, `traducirErrorCobranza` (reutilizando `hoyMexicoIso` y `redondear2` de `cobros.ts`).
- Componentes en `src/app/components/Cobros/`: `carteraApi.ts`, `CarteraVencidaView.tsx` (tarjetas, 4 buckets, filtros, exportación `.xlsx` con `xlsx`), `ClienteCarteraSheet.tsx` (panel lateral con desglose por cotización/equipo, parcialidades vencidas con icono + días de atraso, bitácora con anulados tachados y reutilización de `RegistrarCobroModal`), `RegistrarSeguimientoModal.tsx` (alto fijo con scroll interno, `guardandoRef`, preserva datos en error).
- Integración en `Finanzas/CuentasPorCobrar.tsx` (pestañas `Por cobrar` y `Cartera vencida` sin alterar la lista actual) y `ModernLayout.tsx` (insignia no bloqueante con `clientes_con_vencido` en `Cuentas x Cobrar`; si falla la consulta no se muestra).

---

## 2. Verificación y evidencia

- **Migración idempotente en PostgreSQL 17 (`test_cobranza_e2`, ya eliminada):** aplicada 2 veces con `ON_ERROR_STOP=1`.
- **No regresión de vistas E1 (MD5 idénticos antes y después):**
  - `vista_saldo_cliente`: `c5783bf48117d727db0cced5640b831a` (igual = True).
  - `v_cobranza_cotizacion`: `b6c0e461c6960e04925bf5fd8afce6f7` (igual = True).
- **Verificadores SQL:** `verificacion_E2.sql` → `VERIFICACION_E2_OK` (incluye RLS `authenticated` de otra org); `contrato_esquema_real_E2.sql` → `CONTRATO_ESQUEMA_REAL_E2_OK`.
- **Concurrencia en 2 sesiones paralelas (`anular_seguimiento_cobranza`):** 1 anulación efectiva (`ya_anulado: false`, `"Motivo 1"`) y 1 idempotente (`ya_anulado: true`, `"Motivo 1"`).
- **Prueba diferencial obligatoria (`docs/cobranza/prueba_diferencial_cartera_E2.mjs`):** `escenarios=350, parcialidades=740, divergencias=0` (invariante `vencido + por_vencer + sin_fecha = saldo` 100 % cumplido).
- **Pruebas Deno:**
  - `cartera_utils.test.ts`: 7/7 pasan.
  - `motor/cartera.test.ts`: 5/5 pasan (incluye paginación >1,000 filas, aislamiento por org y limpieza §5).
  - Mutaciones sobre `src/app/utils/cartera.ts` (`mutar_e2.cjs`): **10/10 mutantes matados, 0 vivos**.
  - Total Deno en `verificar.mjs --limpio`: **415 pasan, 0 fallan** (antes: 403).
- **Browser E2E (Chrome headless + Postgres real `test_cobranza_e2` + API Deno + Vite):**
  - `E2E_COBRANZA_E2_OK` (`consoleErrorsCount: 0, dialogsCount: 0`): insignia en menú (`1`), corte de API en carga + `Reintentar`, 4 buckets + `Por vencer` + `Sin fecha`, filtro `Solo con saldo vencido`, exportación Excel, panel del cliente, seguimiento con corte en POST preservando nota + doble clic, anulación con motivo, cobro desde el panel bajando cartera sin recargar (`$80,000` → `$70,000`) y responsive 768 / 375 px sin scroll horizontal.
  - Capturas en `COORDINACION/EVIDENCIA/cobranza_e2_01..05_*.png`.
- **Integridad de precios y dinero E1:** `git diff --stat main..HEAD` no toca `registrar_cobro`, `anular_cobro`, `guardar_plan_pago`, `receta_base`, `costos_modelo`, `procesos_manufactura`, `opcion_costos`, `productos`, ni totales de cotización.

---

## 3. Despliegue (orden obligatorio tras aprobación)

1. **SQL Editor de Supabase:** ejecutar `supabase/migrations/20261124_01_cobranza_e2.sql` (idempotente).
2. **EasyPanel — `remolques-api`:** hacer **Rebuild**.
3. **EasyPanel — `remolques-web`:** hacer **Rebuild**.

**Qué pasa si falta una pieza:**
- *API nuevo sin migración:* las rutas `/cartera*` y `/cobranza/seguimientos*` devolverán error 500 por tablas/vistas inexistentes (`v_cartera_cotizacion`, `cobranza_seguimientos`), mientras la pestaña `Por cobrar` y E1 seguirán operando.
- *Web nuevo con API viejo:* la insignia del menú no se mostrará (silencioso por diseño) y la pestaña `Cartera vencida` mostrará el aviso de error con `Reintentar`; la pestaña `Por cobrar` seguirá operando.

---

## 4. Preguntas abiertas para Luis (no decididas aquí)

1. ¿Cuántos días de crédito aplican a un saldo sin plan de pagos? Hoy se muestra aparte como "Sin fecha pactada", no vencido.
2. ¿Quién captura los seguimientos (cobranza, ventas, Luis)? ¿Hace falta registrar y filtrar por el usuario que contactó?
3. ¿Los adeudos actuales de la hoja de Excel (sobre todo reparaciones) se capturan manualmente cuando exista D2 o se importan? E2 cubre equipos nuevos (`origen: 'cotizacion'`); la bitácora ya permite registrar seguimientos para cualquier cliente.
4. ¿Se necesita enviar recordatorios automáticos por WhatsApp/correo desde el sistema? E2 solo registra, no envía mensajes.

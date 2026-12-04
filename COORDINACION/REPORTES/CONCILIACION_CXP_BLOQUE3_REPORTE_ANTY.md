# Reporte Anty — Conciliación de Proveedores CxP (Bloque 3)

**Fecha:** 2026-12-02  
**Rama:** `conciliacion-cxp-bloque3-2026-12-02` (base `main` `63a9c76`)  
**Alcance:** Entregables A–F de `PROMPT_ANTY_CONCILIACION_CXP_BLOQUE3_2026-12-02.md` (respaldos de notas de remisión, anticipos, devoluciones sin nota de crédito, pagos en efectivo con folio y receptor, carga 2025→2026 y ajustes reales BBVA/APINTEC F1–F6 con fixtures sintéticos).

---

## 1. Migración SQL y Diagnóstico de Solo Lectura
- **Migración:** `supabase/migrations/20261202_03_conciliacion_cxp_bloque3.sql`
  - **Idempotencia:** ejecutada **2 veces seguidas** en Postgres 17 local sobre toda la cadena CxP (`20261030_01` → `20261102_03` → `20261110_01` → `20261202_01` → `20261202_02` → `20261202_03` × 2) sin errores.
  - **Tablas/columnas nuevas:**
    - `facturas_proveedor.nota_remision_id` + `tipo_documento IN ('factura', 'nota_remision', 'respaldo_nota')` + restricción `chk_facturas_proveedor_respaldo_padre`.
    - `cxp_pagos_proveedor`: `es_anticipo`, `referencia_anticipo`, `recibido_por`; `pagos_factura.recibido_por`.
    - `cxp_devoluciones_proveedor` con RLS habilitado (`organizacion_id = get_current_org_id()`).
  - **RPCs (`SECURITY DEFINER`, `SET search_path = public`, `service_role`-only):**
    - Nuevas: `crear_respaldo_nota`, `vincular_factura_como_respaldo`, `desvincular_respaldo_nota`, `descontar_devolucion_proveedor`, `religar_complementos_huerfanos`.
    - Actualizadas: `registrar_pago_factura`, `registrar_pago_proveedor`, `reaplicar_pago_proveedor`, `asignar_movimiento_bancario`, `registrar_nota_credito`, `aplicar_nota_credito`, `cancelar_nota_credito` (revierte atómicamente devoluciones descontadas a `pendiente`), `convertir_nota_remision_a_factura` (bloquea si ya tiene respaldos + auto-liga REP huérfanos).
- **Diagnóstico de solo lectura:** `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION-B3/diagnostico.sql` (solo `SELECT`: conteo de notas de remisión activas, facturas candidatas a respaldo dentro de ±60 días con la misma regla del reporte de duplicados, y pagos en efectivo sin referencia).

---

## 2. Inventario Completo de Lugares que Calculan Saldo / Deuda y Cobertura de `respaldo_nota`

| Capa | Ubicación | Cómo quedó cubierto `tipo_documento = 'respaldo_nota'` |
|---|---|---|
| SQL Vista | `v_facturas_proveedor_saldo` | `pagado = 0`, `saldo = 0`, `saldo_pendiente = 0`, `notas_credito = 0`, `estado_vencimiento = 'pagada'`; además expone `nota_remision_id`, `facturado_respaldos`, `pagado_sin_factura` y `por_facturar` para notas de remisión. |
| SQL Vista | `v_factura_partidas_saldo` | Join con `facturas_proveedor`; para `respaldo_nota` fuerza `pagado = 0`, `saldo = 0`, `estado = 'Liquidada'`, `notas_credito = 0`. |
| SQL RPC | `registrar_pago_factura` | Rechaza con `error = 'es_respaldo_nota'` (HTTP 409) y mensaje claro para aplicar el pago a la nota. |
| SQL RPC | `registrar_pago_proveedor` | Rechaza `respaldo_nota` en aplicaciones explícitas y los excluye del bucle FIFO (`COALESCE(tipo_documento, 'factura') <> 'respaldo_nota'`). |
| SQL RPC | `reaplicar_pago_proveedor` | Rechaza `respaldo_nota` con `es_respaldo_nota`. |
| SQL RPC | `registrar_nota_credito` / `aplicar_nota_credito` | Rechazan `respaldo_nota` con `es_respaldo_nota`. |
| SQL RPC | `convertir_nota_remision_a_factura` | Rechaza `respaldo_nota` y rechaza convertir 1-a-1 una nota que ya tiene respaldos activos. |
| Backend TS | `motor/conciliacion_cxp.ts` (`obtenerConciliacionGeneralMotor`) | Filtra `tipo_documento !== 'respaldo_nota'` tanto en `facturasRaw` como en `facturasPreviasRaw` (saldo inicial). |
| Backend TS | `motor/conciliacion_cxp.ts` (`obtenerDetalleConciliacionProveedorMotor`) | Excluye `respaldo_nota` de deuda/resumen/saldo inicial y los anida bajo su nota padre en `respaldos[]`. |
| Backend TS | `motor/conciliacion_cxp_bloque2.ts` (`obtenerComplementosPorPedirMotor`) | Omite `tipo_documento === 'respaldo_nota'`. |
| Backend TS | `motor/cuentas_por_pagar.ts` (`obtenerResumenCxp`, `obtenerConciliacionProveedor`, `obtenerReporteFacturacion`) | Excluyen `tipo_documento === 'respaldo_nota'` explícitamente además del `saldo = 0` de la vista. |
| Excel TS | `src/app/utils/conciliacionExcel.ts` (`construirFilasEstadoCuentaExcel`, `construirFilasFacturasGeneralExcel`) | Filtran `tipo_documento !== 'respaldo_nota'`. |

---

## 3. Resumen de Entregables Implementados
- **A. Notas de remisión con respaldos PUE:** `crear_respaldo_nota`, `vincular_factura_como_respaldo`, `desvincular_respaldo_nota`, sugerencia `"Respaldo de la nota X"` en `sugerirNotasRemisionParaXmlMotor`, reporte de posibles duplicados (±60 días) con botón `"Vincular"`, pestaña/modal `"Facturas por pedir"` + exportación a Excel, y desglose por nota (`facturado`, `pagado_sin_factura`, `por_facturar`, respaldos anidados).
- **B. Anticipos:** Checkbox `"Anticipo (no aplicar a facturas)"` + referencia opcional en pago manual y bandeja bancaria; botón `"Dejar como anticipo"` en pagos aplicados; detalle `"aplicado por FIFO"` en auto-asignación bancaria; aviso al guardar nota/factura nueva cuando el proveedor tiene saldo a favor (`"Este proveedor tiene $X a favor (anticipos). ¿Aplicarlo a este documento?"`).
- **C. Devoluciones sin nota de crédito:** Tabla `cxp_devoluciones_proveedor` con RLS, alta desde detalle de proveedor, acciones **Repuesta** (sin mover saldo) y **Descontada** (RPC atómica con nota interna tipo `'devolucion'`; cancelar la nota devuelve la devolución a `'pendiente'` en la misma transacción), hoja `"Devoluciones pendientes"` en Excel de estado de cuenta, contador en conciliación general y propagación estricta de errores (sin `.catch(() => [])`).
- **D. Pagos en efectivo:** Folio del recibo (`referencia`) y quién recibió (`recibido_por`) obligatorios en frontend, motor y RPC (HTTP 400 si falta cualquiera) + aviso fijo `"Sube el recibo al grupo de pagos"`.
- **E. Carga desde 2025:** Fechas 2025 aceptadas en XML/banco, cálculo de `saldo_inicial` al `2026-01-01` validado, y previsualización/importación de 1,500 XMLs en 15 lotes de 100 verificada sin cortes.
- **F. Ajustes reales BBVA/APINTEC (F1–F6, solo fixtures sintéticos):**
  - **F1:** Extractor `extraerDatosConceptoBBVA` para `N06` (`BNET \d{10}`) y `T17` (`00` + 18 dígitos CLABE + beneficiario).
  - **F2:** `huellaMovimientoBancario` incluye dígitos de `cuenta_destino`.
  - **F3:** Códigos no-proveedor BBVA (`S39`, `S40`, `P14`, `X01`, `B89`, `G30`) editables por banco + lista `cuentas_propias` en Ajustes (`"Traspaso entre cuentas propias"`) + abonos siempre ignorados.
  - **F4:** `emparejarPagosRepConPagos` empareja por proveedor + monto exacto + fecha (±3 días), ignorando `NumOperacion`.
  - **F5:** Auto-ligado de REP huérfanos al importar/convertir/respaldar factura + botón `"Volver a ligar complementos"`.
  - **F6:** `auditarParcialidadesRep` detecta huecos de `NumParcialidad` (`"Falta el complemento de la parcialidad X"`) y descuadres `ImpSaldoAnt` vs `ImpSaldoInsoluto` anterior en `"Complementos por pedir"` y detalle del proveedor.

---

## 4. Verificación Ejecutada
1. **Postgres 17 local:**
   - Cadena completa de migraciones + `20261202_03_conciliacion_cxp_bloque3.sql` **2 veces** (idempotente) + `diagnostico.sql` + verificación de RLS y permisos `service_role`-only.
   - Casos reales verificados en SQL: **Caso Jairo** (nota $50k, pagos $15k+$20k, respaldos $15k+$20k → deuda $15k, rechazo de 3er respaldo $20k, rechazo de pago y NC sobre respaldo), **Anticipo** ($14k sin tocar factura vieja $10k → aplicado a nota nueva $50k → saldo $36k), **Devolución** ($49,440 − $3,000 descontada → cancelar NC revierte atómicamente a `pendiente` y $49,440), **Vincular** (rechaza con pagos activos con mensaje exacto, vincula sin pagos y saca de deuda), **Efectivo** (rechaza sin folio o sin receptor) y **F5** (re-ligado de REP huérfano).
2. **Pruebas Deno:** `conciliacion_cxp_bloque3.test.ts` (12/12) + `conciliacion_cxp_bloque2.test.ts` (14/14) + `conciliacion_cxp.test.ts` (12/12) → **38/38 OK**.
3. **Verificador completo (`node scripts/verificar.mjs --limpio`):** 11/11 en verde (registrado tras el commit final).

---

## 5. Ronda 2 — Correcciones R1 a R5 (sobre `44e8a0c`)

Atendiendo `COORDINACION/REVISIONES/CONCILIACION_CXP_BLOQUE3_REVISION_CLAUDE.md`:

- **R1 (`guardar_factura_con_partidas` + `cuentas_por_pagar.ts`):** Al editar una factura `tipo_documento = 'respaldo_nota'`, bloquea la nota padre (`FOR UPDATE`), exige mismo proveedor y moneda de la nota y valida que `importe <= nota.importe - otros_respaldos_vigentes`; rechaza con `"El respaldo excede lo pendiente por facturar de la nota"` (mapeado a HTTP 409 en `guardarFacturaConPartidasMotor`).
- **R2 (`guardar_factura_con_partidas` + `cuentas_por_pagar.ts`):** Al editar una `nota_remision` con respaldos vigentes, exige `importe >= facturado_respaldos` (además del candado de pagado + notas) y no permite cambiar proveedor/moneda mientras tenga respaldos; rechaza con `"El importe de la nota no puede ser menor a lo ya facturado en respaldos"` (mapeado a HTTP 409).
- **R3 (`obtenerResumenCxp` y `obtenerReporteFacturacion` en `cuentas_por_pagar.ts`):** La decisión de corte de paginación (`rawRows.length < BATCH`) usa el lote **sin filtrar** antes de descartar `respaldo_nota`, evitando cortes prematuros cuando un lote de 1,000 contiene respaldos. Se revisaron todos los demás ciclos por lotes (`cargarTodosEnLotes*`): todos acumulan el lote crudo antes de filtrar.
- **R4 (`importarMovimientosBancariosMotor` en `conciliacion_cxp_bloque2.ts`):** Lee las cuentas propias desde `ajustes.data.cuentas_propias` (tabla real `ajustes` por `id = orgId`, igual que `obtenerRfcOrganizacion`), propagando cualquier error de BD en `ajustes` o `cxp_mapeos_banco` sin tragarlo. Mock actualizado a la forma real de `ajustes`.
- **R5 (`cancelarFactura` en `cuentas_por_pagar.ts`):** Rechaza con HTTP 409 `"Desvincula las facturas de respaldo antes de cancelar la nota"` cuando la `nota_remision` tiene respaldos vigentes, y propaga cualquier error al consultar respaldos sin permitir la cancelación.

### Verificación Ronda 2
- **Postgres 17 local:** migración `20261202_03_conciliacion_cxp_bloque3.sql` ejecutada **2 veces** (idempotente + permisos `service_role`-only en `guardar_factura_con_partidas`); **R1** (respaldo 20k en nota 50k con otro de 15k: editar a 90k → rechazado, a 35k → pasa, cambiar proveedor → rechazado) y **R2** (nota 50k con respaldo 30k sin pagos: bajar a 20k → rechazado, a 30k → pasa).
- **Deno (`conciliacion_cxp_bloque3.test.ts`):** 4 pruebas nuevas (`B3-R2-R1/R2`, `B3-R2-R3` con 1,500 filas → 1,499, `B3-R2-R4` con `ajustes.data.cuentas_propias` + falla inyectada, `B3-R2-R5` con 409 + falla inyectada + cancelar tras desvincular) → 16/16 OK.
- **`node scripts/verificar.mjs --limpio`:** 11/11 TODO OK.

# Reporte: Conciliación de Proveedores CxP — Bloque 2

**Fecha:** 2026-12-02  
**Rama:** `conciliacion-cxp-bloque2-2026-12-02` (base `31f13bb`, Ronda 2 aprobada)  
**Estado:** Completo, verificado en Postgres 17 local y `node scripts/verificar.mjs --limpio` en verde. Sin merge ni push a `main` y sin escrituras en producción.

---

## 1. Resumen de lo implementado

### A. Notas de crédito, descuentos y devoluciones (sin meterlas en `pagos_factura`)
- **Migración:** `supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql` (aditiva e idempotente, RLS habilitado en las 6 tablas nuevas).
  - Tablas: `cxp_notas_credito`, `cxp_notas_credito_aplicaciones`, `cxp_notas_credito_partidas`.
  - RPCs atómicas (`SECURITY DEFINER`, `EXECUTE` restringido a `service_role`): `registrar_nota_credito`, `aplicar_nota_credito`, `cancelar_nota_credito` (con bloqueo `FOR UPDATE`, repartición automática en el orden de las partidas, prohibición de saldo negativo y restauración completa al cancelar).
- **Motor:** `parsearNotaCreditoXML` + `importarNotasCreditoXMLMotor` en `motor/conciliacion_cxp_bloque2.ts` para XML tipo `E` (CFDI 3.3 y 4.0), amarrando `CfdiRelacionados/CfdiRelacionado@UUID` (`TipoRelacion` `01` = nota de crédito, `03` = devolución); si no coincide ninguna factura queda `"sin factura"` para asignar a mano.
- **Conciliación:** columna aparte **"Notas de crédito"** en tabla por proveedor, pie de totales MXN/USD, tabla mensual y Excel. Fórmula: `saldo = saldo_inicial + facturado - pagado - notas_credito` (y `saldo_inicial` descuenta notas anteriores al rango). El estado fiscal y la alerta de diferencia REP siguen comparando **solo contra pagos reales**, nunca contra notas de crédito.

### B. Pagos desde estado de cuenta del banco (BBVA y HSBC)
- Tablas nuevas: `proveedor_cuentas_bancarias`, `cxp_mapeos_banco` y `cxp_movimientos_bancarios`.
- Importación de Excel/CSV con mapeo configurable por banco (Fecha, Cargo/Importe, Abono opcional, Concepto, Cuenta destino, Referencia/Folio, Cuenta retiro), guardado por banco para siguientes cargas.
- Ignora abonos (solo cargos > 0), deduplica por `banco + fecha + importe + referencia + cuenta_retiro`, y se envía en lotes de 50 con progreso (`importarPagosEnLotes`).
- Asignación automática por cuenta destino (exacta o últimos 10 dígitos) o por nombre/razón social/RFC único en concepto; el resto va a la bandeja **"Movimientos por asignar"** (permite elegir proveedor + guardar cuenta en el proveedor, o marcar **"No es proveedor"**).
- Cada movimiento asignado registra el pago mediante `registrar_pago_proveedor` (FIFO + saldo a favor) y guarda su `pago_proveedor_id`.

### C. Notas de remisión que después se vuelven factura
- Columna aditiva `facturas_proveedor.tipo_documento` (`'factura' | 'nota_remision'`, default `'factura'`), selector en captura manual (`CxpFacturasTab.tsx`).
- En conciliación cuenta como deuda igual que una factura; en estado fiscal sale como **"Nota (sin CFDI)"** (`nota_sin_cfdi`), no como PPD sin complemento.
- `sugerirNotasRemisionParaXmlMotor`: al subir un XML tipo `I`, sugiere notas de remisión del mismo proveedor sin UUID con importe igual o igual + 16% IVA y fecha cercana (±45 días).
- RPC `convertir_nota_remision_a_factura`: convierte el mismo registro a factura CFDI conservando su ID y todos sus pagos; si cambia el importe (ej. + IVA), pide confirmación en UI y reasigna los pagos y notas vigentes a las nuevas partidas en la misma transacción.

### D. Complementos por pedir
- `obtenerComplementosPorPedirMotor` + `GET /cxp/conciliacion/complementos-por-pedir` + modal y exportación Excel (`ModalComplementosPorPedir`): lista facturas PPD pagadas sin REP pasado el día 5 y facturas con diferencia en REP, con columnas Proveedor, RFC, Folio, UUID, Pagos, Total en REP, Diferencia, Fecha límite y acción **"Pedir complemento al proveedor"**.
- Mensajes claros al rechazar XML no tipo `P` en el importador de REP (e.g. tipo `I` factura o tipo `E` nota de crédito) y tipo `P`/`E` en el importador de facturas.

### E. Excel y estado de cuenta del proveedor
- `src/app/utils/conciliacionExcel.ts`:
  - **Estado de cuenta por proveedor:** fila `SALDO INICIAL`, movimientos en orden de fecha (facturas, notas de crédito, pagos) y fila `TOTALES`, con las columnas exactas: `No. de factura`, `Fecha`, `Importe`, `Pagado`, `Notas de crédito`, `Saldo por pagar`, `Saldo acumulado`.
  - **Excel general:** agrega la hoja `Facturas` con todas las facturas del rango (`Proveedor`, `RFC`, `Moneda`, `No. de factura`, `Fecha`, `Importe`, `Pagado`, `Notas de crédito`, `Saldo por pagar`).
- En el detalle del proveedor se reutiliza `estados_cuenta_proveedor` (`POST /cxp/proveedores/:id/estados-cuenta` y `GET /cxp/proveedores/:id/conciliacion`) para capturar el saldo del estado de cuenta del proveedor a una fecha y mostrar la diferencia inmediata contra el saldo del sistema.

---

## 2. Lista completa de lugares donde cambió el cálculo de saldo

### En SQL (`supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql`)
1. `v_facturas_proveedor_saldo`: agrega `notas_credito` y `tipo_documento`; `saldo` y `saldo_pendiente` ahora son `importe - pagado - notas_credito`; `estado_vencimiento` marca `'pagada'` cuando `pagado + notas_credito >= importe`.
2. `v_factura_partidas_saldo`: agrega `notas_credito` sumando `cxp_notas_credito_partidas` vigentes junto con `pagos_factura_partidas` vigentes en `saldo` y `estado`.
3. `registrar_pago_factura`: `v_saldo := v_factura.importe - v_pagado - v_notas` (evita saldo negativo si la factura tiene nota de crédito).
4. `anular_pago_factura`: recalcula `v_saldo_restante` directamente desde `v_facturas_proveedor_saldo.saldo`.
5. `registrar_pago_proveedor`: el recorrido FIFO calcula `v_saldo := v_fac.importe - v_pagado - v_notas`.

### En TypeScript
6. `src/app/utils/cuentasPorPagar.ts`: `saldoFactura(...)` y `saldoAFecha(...)` aceptan y descuentan notas de crédito vigentes (retrocompatible).
7. `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`:
   - `obtenerConciliacionProveedor`: consulta `cxp_notas_credito_aplicaciones` vigentes `<= fechaCorte` y las resta en `saldoAFecha` y `facturasAbiertas`.
   - `obtenerDashboardAntiguedad` y `listarFacturas`: leen `v_facturas_proveedor_saldo.saldo`, heredando automáticamente las notas descontadas.
8. `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`:
   - `obtenerConciliacionGeneralMotor` y `obtenerDetalleConciliacionProveedorMotor`: descuentan `cxp_notas_credito` vigentes tanto en el rango como antes del rango (`saldo_inicial`, `saldo`, `por_mes`, `totales_generales`, `resumen`).

---

## 3. Verificación realizada

### Postgres 17 local (instancia real)
- Migración `20261202_02_conciliacion_cxp_bloque2.sql` corrida **2 veces seguidas**: `OK` (idempotente, 0 errores, 6/6 tablas nuevas con RLS habilitado).
- **A1:** Factura `1,160` (`Lamina` 1,000 + IVA 160) con nota de `160` → `v_facturas_proveedor_saldo`: `saldo=1000.00, pagado=0.00, notas_credito=160.00`; `v_factura_partidas_saldo`: `saldo=1000.00, pagado=0.00, notas_credito=160.00`.
- **A3:** Nota de `1,200` sobre saldo `1,000` → rechazada (`excede_saldo`).
- **A2:** Cancelar nota → factura y partida regresan a `1,160.00`.
- **A4:** Nota de `160` + pago FIFO de `1,200` → FIFO aplica `1,000.00` (deja `200.00` saldo a favor), factura y partida en `0.00`.
- **C1/C2/C3:** Nota de remisión `$49,440` con anticipos `$20,000 + $18,000` → saldo `$11,440.00`; conversión a factura CFDI de `$57,350.40` (+ IVA) → conserva `$38,000.00`, saldo `$19,350.40` y partida `Acero` cuadrada (`pagado=38000.00, saldo=19350.40`); conversión a igual importe `$10,000` con pago `$4,000` → conserva `$4,000.00`, saldo `$6,000.00` y partida cuadrada.

### Pruebas Deno y `verificar.mjs --limpio`
- `motor/conciliacion_cxp_bloque2.test.ts`: **6/6 pasan** (notas de crédito, XML tipo E con 2 UUID, conciliación con notas antes/en rango y REP sin diferencia, banco BBVA 300 cargos en lotes + asignación auto/bandeja + reimportar 0 nuevos + abonos ignorados, nota de remisión $49,440 + conversión, complementos por pedir y columnas exactas del Excel).
- `node scripts/verificar.mjs --limpio`: confirmado **11/11 TODO OK**.

---

## 4. Orden de despliegue (cuando Luis apruebe)
1. Correr `supabase/migrations/20261202_01_conciliacion_cxp.sql` (si no se corrió aún).
2. Correr `supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql` en el SQL Editor de Supabase.
3. Hacer **Rebuild** de `remolques-api` en EasyPanel.
4. Hacer **Rebuild** de `remolques-web` en EasyPanel.
5. Capturar el RFC de la empresa en **Ajustes** antes de importar XML de REP o Notas de Crédito tipo E.


---

## Ronda 2 — Correcciones a la revisión de Claude (sobre `09aec77`)

### D1 y D2. `guardar_factura_con_partidas` con notas de crédito activas y anuladas
- En `supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql` se actualizó `guardar_factura_con_partidas`:
  - **D1:** Trata las notas de crédito activas asignadas a partidas igual que los pagos activos (permite partidas idénticas; si no, rechaza con `"Cancela las notas de crédito aplicadas antes de modificar las partidas"`). Antes de borrar partidas, limpia las filas de `cxp_notas_credito_partidas` de aplicaciones/notas anuladas para evitar violación de `cxp_notas_credito_partidas_partida_id_fkey`.
  - **D2:** Los candados de importe (`nuevo_total_menor_que_pagado`), moneda y proveedor ahora validan contra `pagado + notas_credito` vigentes (imposible dejar saldo negativo).

### D3. Nota de crédito sin proveedor hereda proveedor único de las facturas
- En `registrar_nota_credito` y `aplicar_nota_credito` (SQL y fallback TS): si `proveedor_id` es `NULL` y hay aplicaciones, toma el proveedor de la primera factura, exige que todas las facturas aplicadas sean del mismo proveedor y guarda `proveedor_id` en `cxp_notas_credito` para que la conciliación siempre cuadre con la suma de saldos de facturas.

### D4. Bloqueo de cancelación de factura con notas activas
- `cancelarFactura` (`motor/cuentas_por_pagar.ts`) consulta `cxp_notas_credito_aplicaciones` vigentes y bloquea con HTTP 409: `"Cancela o reasigna las notas de crédito antes de cancelar la factura"`.

### D5, D6 y D7. Importador y bandeja bancaria (BBVA / HSBC)
- **D5:** Cuando falta referencia, `huellaMovimientoBancario` agrega el número de ocurrencia (`#1`, `#2`, …) dentro del archivo (calculado también en `CxpConciliacionBloque2Modales.tsx` sobre el archivo completo antes de partir en lotes), y la referencia de respaldo del pago usa `${banco}-${movimiento_id}` para que dos transferencias legítimas iguales el mismo día no choquen y reimportar el mismo archivo dé 0 nuevos.
- **D6:** `importarMovimientosBancariosMotor` guarda primero el movimiento como `pendiente`, luego registra el pago y al final lo marca `asignado` vía la nueva RPC atómica `asignar_movimiento_bancario` (con bloqueo `FOR UPDATE` sobre `cxp_movimientos_bancarios` que evita doble clic). Si falla guardar el movimiento, nunca queda un pago huérfano.
- **D7:** `listarMovimientosBancariosMotor` usa `cargarTodosEnLotesB2` (lotes de 1,000) en lugar de `.limit(500)`.

### D8. Sin errores tragados en conciliación
- Se eliminaron los 4 `.catch(() => [])` en las consultas a `cxp_notas_credito` en `obtenerConciliacionGeneralMotor` y `obtenerDetalleConciliacionProveedorMotor` (`motor/conciliacion_cxp.ts`).

### Verificación Ronda 2
- **Postgres 17 local:** migración `20261202_02_conciliacion_cxp_bloque2.sql` corrida **2 veces seguidas** (`OK`); D1a rechaza con `"Cancela las notas de crédito aplicadas antes de modificar las partidas"`; D2 rechaza bajar importe a 100 con nota de 160; D1b tras cancelar nota permite editar partidas (`ok = true`); D3 guarda `proveedor_id` en la nota y rechaza mezcla de proveedores (`proveedor_distinto`); D6 bloquea doble clic (`ya_asignado`).
- **Pruebas Deno (`conciliacion_cxp_bloque2.test.ts`):** 11/11 pasan (incluyendo `B2-R2-D3/D4`, `B2-R2-D5`, `B2-R2-D6`, `B2-R2-D7` con 700 pendientes y `B2-R2-D8`).
- **`node scripts/verificar.mjs --limpio`:** 11/11 TODO OK.


---

## Ronda 3 — Correcciones finales (R1, R2, R3 sobre `8d63d7c`)

- **R1 (`guardarFacturaConPartidasMotor` en `motor/cuentas_por_pagar.ts`):** reconoce `notas_asignadas_activas` devolviendo HTTP 409 con `"Cancela las notas de crédito aplicadas antes de modificar las partidas"`, y actualiza los textos de moneda, proveedor e importe para mencionar `"pagos o notas de crédito"` / `"lo ya pagado o acreditado con notas"`.
- **R2 (`cancelarFactura` en `motor/cuentas_por_pagar.ts`):** si falla la consulta a `cxp_notas_credito_aplicaciones`, propaga el error y no ejecuta el `UPDATE` de cancelación.
- **R3 (`importarMovimientosBancariosMotor` en `motor/conciliacion_cxp_bloque2.ts`):** si el movimiento ya quedó guardado como `pendiente` y falla la asignación automática, se cuenta en `en_bandeja` (no en `errores` ni en `duplicados`) y se devuelve en `detalles` con `estado: "pendiente"`, `movimiento_id` y `motivo`.
- **Pruebas Deno (`conciliacion_cxp_bloque2.test.ts`):** 14/14 pasan (incluyendo `B2-R3-R1`, `B2-R3-R2` y `B2-R3-R3`).
- **`node scripts/verificar.mjs --limpio`:** 11/11 TODO OK.

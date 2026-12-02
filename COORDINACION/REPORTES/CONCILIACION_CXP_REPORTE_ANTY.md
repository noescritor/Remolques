# Reporte — Conciliación de Proveedores, Pagos sin Factura y Complementos de Pago (REP)

- **Rama:** `conciliacion-cxp-2026-12-02` (creada desde `origin/main` en `23ffde1`, worktree `Remolques_conciliacion_cxp`)
- **Migración SQL:** `supabase/migrations/20261202_01_conciliacion_cxp.sql` (idempotente y 100% aditiva; **no** ejecutada en producción)
- **Diagnóstico de solo lectura previo:** `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql`
- **Alcance respetado:** Sin merge ni push a `main`, sin SQL en producción, sin crear cuentas ni tocar contraseñas.

---

## Orden de despliegue recomendado

1. **Antes de la migración (solo lectura):** correr `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql` en el SQL Editor de Supabase para fotografiar facturas por año, cuántas tienen XML y cuántas son PUE/PPD.
2. **SQL primero:** correr `supabase/migrations/20261202_01_conciliacion_cxp.sql` en el SQL Editor de Supabase (crea las tablas nuevas con RLS y agrega columnas nullable `pagos_factura.pago_proveedor_id` y `facturas_proveedor.metodo_pago_manual` sin tocar ningún registro existente).
3. **Rebuild de `remolques-api`** en EasyPanel.
4. **Rebuild de `remolques-web`** en EasyPanel.

**Por qué SQL primero:** las nuevas rutas `/cxp/conciliacion`, `/cxp/pagos-proveedor*` y `/cxp/rep/importar` consultan las tablas `cxp_pagos_proveedor` y `cxp_complementos_pago*` y las columnas aditivas. Como la migración es 100% aditiva e idempotente, es completamente segura mientras sigue corriendo el backend actual.

---

## Qué se hizo con `pagos_proveedor` (y `estados_cuenta_proveedor`)

- **`pagos_proveedor` (NO se tocó ni se cruzó):** en el código (`index.ts` y `motor/proveedores_pagos.ts`), `pagos_proveedor` pertenece al módulo legado de **Compras a Proveedor** (`compras_proveedor` — pestaña "Compras"). No tiene relación con `facturas_proveedor` ni con `v_facturas_proveedor_saldo`, y no tiene columna de moneda. Mezclarla con los pagos de CxP duplicaría o distorsionaría saldos de facturas. Por eso los pagos al proveedor de CxP viven en su propia tabla `cxp_pagos_proveedor`, ligada a `pagos_factura` vía `pago_proveedor_id`, manteniendo `pagos_proveedor` intacta para el módulo de Compras.
- **`estados_cuenta_proveedor` y `/cxp/proveedores/:id/conciliacion` (se preservaron sin duplicar):** se conservaron intactos dentro de `CxpConciliacionTab.tsx` bajo el conmutador **"Estado de Cuenta y Crédito"**, junto a la nueva vista principal **"Conciliación Enero a la Fecha y REP"**.

---

## Supuestos que la contadora debe confirmar

1. **RFC de la organización para validar REP:** el servidor busca primero `ajustes.data.rfc` (o `rfc_empresa`) y, si no está capturado en Ajustes, usa como respaldo el `rfc_receptor` mayoritario registrado en `facturas_proveedor_cfdi`. Conviene confirmar que el RFC oficial de Leolca esté capturado en Ajustes para evitar falsos rechazos o aceptar un RFC equivocado si una organización aún no tiene XMLs de facturas.
2. **Orden de aplicación automática (FIFO):** los pagos al proveedor sin selección manual se aplican a las facturas abiertas del mismo proveedor y misma moneda ordenadas por `fecha_vencimiento ASC, fecha_emision ASC, id ASC`. Cualquier sobrante queda como **saldo a favor** del proveedor.
3. **Criterio de duplicado en importación Excel/CSV:** mismo `(proveedor, fecha, monto, referencia)` (y en BD un índice único parcial adicional cuando `referencia` no está vacía). Si hay dos transferencias idénticas el mismo día por el mismo monto sin referencia, la segunda se marcará como repetida en la importación Excel para evitar duplicar al re-subir la hoja; siempre conviene incluir la clave de rastreo/referencia bancaria.
4. **Criterio de tolerancia fiscal:** una factura PPD se considera **cerrada** cuando algún `DoctoRelacionado` deja `ImpSaldoInsoluto <= 0.01`, y la alerta de **diferencia REP** se activa cuando `|pagado_sistema - pagado_rep| > 0.05` (para absorber redondeos de centavos).
5. **Plazo del día 5:** la alerta `PPD pagada sin complemento` se dispara cuando la factura ya está pagada en el sistema, no tiene ningún REP y la fecha actual es **posterior al día 5 del mes siguiente** a la fecha del último pago (ej. pagada el 20 de enero → alerta a partir del 6 de febrero).
6. **Pagos anteriores a enero / saldo inicial:** la conciliación calcula `facturado - pagado` estrictamente dentro del rango seleccionado (`desde` a `hasta`, por omisión `1 de enero` a hoy). Si hubiera saldos arrastrados del año anterior que deban sumarse como saldo inicial de enero, conviene confirmarlo con la contadora.

---

## Reproducción previa a la corrección

- **XML tipo P:** `cfdi_parser.ts` rechazaba explícitamente `TipoDeComprobante="P"` con `"Complemento para recepción de pagos, no importado como factura de proveedor"`.
- **Pago sin factura:** `pagos_factura.factura_id` es `NOT NULL` y `registrarPago` devolvía `404 Factura no encontrada` sin `factura_id`.

---

## Pruebas ejecutadas

- **`motor/conciliacion_cxp.test.ts` (6/6 OK):**
  1. Facturas de `70k`, `80k`, `100k` y `200k` + pagos de `50k`, `30k` y `100k` → saldo `270k` con aplicación FIFO exacta a las más antiguas.
  2. Pago mayor a todo lo abierto (`130k` sobre `100k`) → `30k` saldo a favor; reaplicación a mano (`50k` a segunda factura, `80k` a favor); MXN y USD estrictamente separados; anulación restaura todos los saldos.
  3. Importación Excel/CSV con errores (proveedor inexistente, monto `0`, fecha inválida) y re-importación de la misma hoja sin duplicar.
  4. REP reales con estructura SAT (Pagos 2.0 CFDI 4.0 con dos `DoctoRelacionado` → una `ppd_cerrada` y una `ppd_parcial`, + Pagos 1.0 CFDI 3.3): mismo REP dos veces no duplica, receptor ajeno rechazado, y factura que no está en el sistema visible como `"Complemento de factura que no está en el sistema"`.
  5. Estado fiscal (`pue`, `ppd_cerrada`, `ppd_parcial`, `ppd_sin_complemento`, `sin_xml` + marcado manual), alerta día 5 (`2026-02-05` false → `2026-02-06` true) y alerta de diferencia REP.
  6. Conciliación con **1,050 facturas** + factura cancelada de `999,999`: lotes >1000 sin truncar totales, paginado por proveedor, canceladas fuera y saldo acumulado mensual exacto.
- **Migración en Postgres 17 local:**
  - `diagnostico.sql` ejecutado antes de la migración OK.
  - `20261202_01_conciliacion_cxp.sql` ejecutada **dos veces** sin errores ni duplicados.
  - Saldos de `v_facturas_proveedor_saldo` idénticos antes y después (`F-1:40000.00:60000.00, F-2:0.00:80000.00`).
  - RLS habilitado (`true`) en las 4 tablas nuevas.
- **`node scripts/verificar.mjs --limpio`:** confirmado 11/11 OK en worktree y en checkout limpio (`git archive`).

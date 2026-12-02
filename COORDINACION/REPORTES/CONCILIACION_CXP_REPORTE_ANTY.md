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


---

## Ronda 2 — Correcciones a la revisión de Claude (sobre `9af836a`)

### D1. Pagos al proveedor por funciones SQL (RPC) atómicas
- Se agregaron en `supabase/migrations/20261202_01_conciliacion_cxp.sql` las RPCs transaccionales (`SECURITY DEFINER`, `EXECUTE` restringido a `service_role`):
  - `registrar_pago_proveedor`: bloquea proveedor y facturas (`FOR UPDATE`), exige `tipo_cambio > 0` en `USD`, llama a `registrar_pago_factura` (creando `pagos_factura_partidas` automáticamente) y vincula `pago_proveedor_id`. Ante cualquier error revierte toda la transacción vía sub-bloque `EXCEPTION`.
  - `reaplicar_pago_proveedor`: en una sola transacción anula las aplicaciones previas con `anular_pago_factura` y crea las nuevas con `registrar_pago_factura`. Si falla a la mitad, revierte todo conservando intactas las aplicaciones originales.
  - `anular_pago_proveedor`: en una sola transacción anula todas las aplicaciones con `anular_pago_factura` y marca el pago maestro anulado.
- Las rutas de mutación en `index.ts` pasan `getServiceClient()` al motor para ejecutar estas RPCs.
- **Pruebas en Postgres 17 local:**
  - Migración corrida **2 veces seguidas**: `OK` (idempotente, 0 errores).
  - Factura con partidas (`Lamina` \$1,000 + IVA \$160 = \$1,160) pagada por `registrar_pago_proveedor` → `v_facturas_proveedor_saldo.saldo = 0.00` y `v_factura_partidas_saldo.saldo = 0.00`.
  - Reaplicación con 2da factura inexistente → `exito = false`, `factura_no_encontrada`, el pago mantiene su aplicación activa (`1`) y la partida sigue en `saldo = 0.00`.
  - `anular_pago_proveedor` → factura y partida vuelven a saldo `1,160.00`.
  - Dos pagos simultáneos de \$800 (`CONC-1` y `CONC-2`) en dos sesiones concurrentes contra la factura de \$1,160 → el primero aplica \$800 y el segundo \$360 + \$440 de saldo a favor; factura y partida quedan en `0.00` (nunca negativo).
  - Pago en `USD` sin tipo de cambio → rechazado con `tipo_cambio_requerido` y `0` filas insertadas.

### D2. Complementos (REP): todo o nada por archivo
- Se agregó la RPC `guardar_complemento_pago_rep` en la migración (inserta cabecera + todos los `<Pago>` + todos los `<DoctoRelacionado>` en una sola transacción; si falla cualquier nodo revierte todo).
- En `importarComplementosPagoMotor`, cada archivo del lote corre en su propio `try/catch` (un archivo malo no detiene al resto) y en modo sin RPC limpia cabecera/pagos/doctos si falla.
- **Pruebas:** tanto en Postgres 17 (falla por `monto = -10` en el 2do `Pago` → `0` cabeceras huérfanas y reintento exitoso con `2` pagos) como en Deno (`R2-D2`, falla inyectada en el 2do `Pago` → `rechazados = 1`, el 2do archivo bueno sí se importa, `0` cabeceras huérfanas y al reintentar entra limpio sin salir duplicado).

### D3. RFC de la empresa obligatorio para validar receptor
- Se agregó el campo **RFC de la Empresa** (`ajustes.rfc`) en `AjustesForm.tsx` (tarjeta *Información de la Empresa*, con validación de 12–13 caracteres alfanuméricos en mayúsculas) y en `src/app/types/index.ts`.
- En `importarComplementosPagoMotor`, si `obtenerRfcOrganizacion` no encuentra RFC ni en Ajustes ni en `facturas_proveedor_cfdi`, rechaza la importación con HTTP 400 y el mensaje exacto: `"Captura el RFC de la empresa en Ajustes para importar complementos"`.
- **Prueba Deno `R2-D3`:** verificada con ajustes sin RFC y sin CFDIs.

### D4. Saldo inicial del rango
- `obtenerConciliacionGeneralMotor` y `obtenerDetalleConciliacionProveedorMotor` cargan (en lotes de 1,000) facturas no canceladas con `fecha_emision < desde` y pagos no anulados (`cxp_pagos_proveedor` y `pagos_factura` directos) con `fecha_pago < desde`.
- `saldo = saldo_inicial + facturado - pagado`; el acumulado mensual arranca en `totales_generales[moneda].saldo_inicial` y cuadra con el saldo final.
- Se muestra en pantalla (tabla por proveedor, totales generales MXN/USD y tabla mensual) y en las dos hojas del Excel exportado.
- **Prueba Deno `R2-D4`:** factura de diciembre (\$100,000) pagada en enero (\$100,000) con rango de enero → `saldo_inicial = 100,000`, `facturado = 0`, `pagado = 100,000`, `saldo = 0`, acumulado mensual arranca en `100,000` y cierra en `0`.

### D5. Importar pagos por lotes
- Se extrajo `importarPagosEnLotes` (`src/app/utils/conciliacionLotes.ts`, `TAMANO_LOTE_IMPORTACION_PAGOS = 50`) y se conectó en `CxpConciliacionContablePanel.tsx` con barra de progreso y contador `"X de Y"`.
- **Prueba Deno `R2-D5`:** 300 renglones en 6 lotes de 50, progreso `0..300 de 300`, 300 importados, y reintento seguro con 300 repetidos y 0 duplicados.

### Menores
- **Filtro de estado fiscal en UI:** cuando hay filtro fiscal activo, se muestra un aviso explicativo y se ocultan (`—`) `Saldo inicial`, `Pagado`, `Saldo final` y `Saldo a favor` por proveedor y en totales (y en el Excel).
- **`diagnostico.sql` y diagnóstico final de migración:** usan `LEFT JOIN LATERAL (... LIMIT 1)` para contar cada factura exactamente una vez aunque empate con dos filas en `facturas_proveedor_cfdi` (probado en Postgres 17 local: 1 factura con 2 CFDIs → `total_facturas = 1`).
- **Proveedores con RFC compartido en REP:** `importarComplementosPagoMotor` selecciona hasta 10 coincidencias y elige el proveedor activo o el primero (prueba Deno `R2-Menor`).

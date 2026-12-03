# Reporte — Arreglo urgente: `recibido_por` en pagos en Efectivo (Cuentas por Pagar)

**Fecha:** 2026-12-03  
**Rama:** `pago-efectivo-recibido-por-2026-12-03` (base `main` `aee2d7a`)  
**Alcance:** Solo frontend + pruebas. El API (`motor/cuentas_por_pagar.ts`) y la base de datos (`registrar_pago_factura`) no requirieron cambios.

---

## 1. Problema y causa raíz
Al intentar registrar un pago en **Efectivo** desde el botón **Pagar** en `CxpFacturasTab.tsx` (modal *"Registrar Abono / Pago a Factura"*), el API devolvía HTTP `400`: `"Para pagos en efectivo debes indicar quién recibió el dinero"`. El Bloque 3 de conciliación volvió obligatorio `recibido_por` (y `referencia` como folio del recibo) en `POST /cxp/facturas/:id/pagos`, pero ese modal no pedía ni enviaba `recibido_por`.

---

## 2. Cambios realizados
- **[src/app/utils/cxpPagoPayload.ts](../../src/app/utils/cxpPagoPayload.ts):** utilidad pura `validarYConstruirPayloadPagoFactura` y `esMetodoEfectivo`:
  - Cuando `metodo_pago === 'Efectivo'`, valida antes de enviar con los mismos mensajes del API:
    - Referencia vacía → `"Para pagos en efectivo el folio del recibo es obligatorio"`
    - `recibido_por` vacío → `"Para pagos en efectivo debes indicar quién recibió el dinero"`
  - Incluye `recibido_por` en el payload únicamente cuando `metodo_pago` es `Efectivo` (tanto en modo abono libre como por partidas). Para cualquier otro método, omite `recibido_por`.
- **[src/app/components/Finanzas/CxpFacturasTab.tsx](../../src/app/components/Finanzas/CxpFacturasTab.tsx):**
  - Agrega `recibido_por` al estado `formPago`, limpiándolo al abrir el modal, al cerrar el modal (Cancelar, overlay o tras guardar) y al cambiar el método de pago fuera de `Efectivo`.
  - Cuando `metodo_pago === 'Efectivo'`, muestra el campo obligatorio **"Recibió (nombre) \*"** y cambia la etiqueta de referencia a **"Folio del recibo \*"** (placeholder `Ej. REC-2026-001`). Para otros métodos, oculta el campo y conserva `"Referencia / Rastreo"`.
  - Usa `validarYConstruirPayloadPagoFactura` en ambos modos de envío (por partidas y abono libre).
  - En el detalle expandido (**Historial de Pagos de la Factura**), muestra `Recibió: <nombre>` debajo de la referencia cuando `p.recibido_por` viene poblado.
- **Verificación de [CuentasPorPagarMain.tsx](../../src/app/components/Finanzas/CuentasPorPagarMain.tsx):** `handleRegistrarPago` envía `JSON.stringify(payload)` directamente a `POST /cxp/facturas/:id/pagos` sin filtrar ni omitir `recibido_por`.

---

## 3. Auditoría de otros formularios en `src/`
Se revisaron todas las apariciones de `Efectivo` y rutas de pagos a proveedores en `src/`:
- **`CxpConciliacionContablePanel.tsx`**: ya pedía `recibido_por` y validaba folio de recibo y nombre en `forma_pago === 'efectivo'` (sin cambios).
- **`CuentasPorPagar.tsx`**: es la pestaña legacy de pagos por órdenes de compra (`POST /pagos-proveedor` → tabla `pagos_proveedor`), que no utiliza `recibido_por` ni pasa por `registrar_pago_factura` (sin cambios).
- **`RegistrarCobroModal.tsx` / `CuentasPorCobrar.tsx` / `CotizacionDetalle.tsx`**: corresponden a cobros de clientes, no a pagos de proveedores.

---

## 4. Pruebas agregadas
- **[src/app/utils/cxpPagoPayload.test.ts](../../src/app/utils/cxpPagoPayload.test.ts):** valida que con `Efectivo` exige folio y `recibido_por` y los incluye en el payload (libre y por partidas), y que con `Transferencia` NO manda `recibido_por`.
- **[supabase/functions/make-server-feea4382/motor/pago_efectivo_recibido_por.test.ts](../../supabase/functions/make-server-feea4382/motor/pago_efectivo_recibido_por.test.ts):** prueba contra `registrarPago` (`POST /cxp/facturas/:id/pagos`): con `Efectivo`, referencia y `recibido_por` pasa y envía `p_recibido_por` a `registrar_pago_factura`; sin `recibido_por` responde `400` con el mensaje exacto.

---

## 5. Despliegue
Sin migración SQL ni cambios en el API. Al aprobar el merge a `main`:
- **Solo Rebuild de `remolques-web` en EasyPanel.**

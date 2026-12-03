# Reporte — Pendientes menores de CxP y Proyectos

**Fecha:** 2026-12-03  
**Rama:** `pendientes-menores-2026-12-03` (base `main` `c6944ff`)  
**Alcance:** 4 pendientes menores de CxP y Proyectos, todos probados de punta a punta por las rutas reales (`app.request(...)`). Sin migración SQL.

---

## 1. "Recibió" en el historial de pagos y pestaña Abonos (CxP)
- **[motor/cuentas_por_pagar.ts](../../supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts):**
  - Agregado `recibido_por` al `.select(...)` de `pagos_factura` en `listarFacturas` (hidratación de pagos de cada factura).
  - Agregado `recibido_por` a `SELECT_PAGOS` en `listarPagos` (`GET /cxp/pagos`).
- **[CxpPagosTab.tsx](../../src/app/components/Finanzas/CxpPagosTab.tsx):**
  - La pestaña **Abonos** (`GET /cxp/pagos`) ahora muestra `Recibió: <nombre>` en la columna *Método / Ref* cuando `p.recibido_por` viene poblado, y lo incluye en el buscador local.
- **Pruebas:** `GET /cxp/facturas` y `GET /cxp/pagos` validan el `select` contra el esquema real de `pagos_factura` y confirman que ambos devuelven `recibido_por: "Angel"`.

---

## 2. Desasociar una compra que viene de una cotización (Proyectos)
- **[motor/proyectos.ts](../../supabase/functions/make-server-feea4382/motor/proyectos.ts):**
  - En `asociarCompraProyectoMotor`, se consulta también `cotizacion_id` de `compras_proveedor`.
  - Si `desasociar: true` y `compra.cotizacion_id` existe, responde HTTP `409` con `codigo: "compra_por_cotizacion"` y el mensaje `"Esta compra viene de una cotización del proyecto. Para quitarla, quita la cotización de la orden de compra."` sin ejecutar ningún `UPDATE`.
- **[ProyectoDetallePage.tsx](../../src/app/components/Proyectos/ProyectoDetallePage.tsx):**
  - En la lista de compras del proyecto, las compras con `cotizacion_id` muestran el badge **"Por cotización"** (con tooltip explicando el motivo) y ocultan el botón **"Desasociar"**. Las compras sin `cotizacion_id` en proyectos activos mantienen el botón **"Desasociar"**.
- **Pruebas:** `POST /proyectos/:id/compras` con `desasociar: true` → `409 compra_por_cotizacion` sin PATCH para compra con cotización; `200 asociada: false` con PATCH `proyecto_id: null` para compra sin cotización.

---

## 3. Detalles de la bitácora y fechas en Proyectos
- **[motor/proyectos.ts](../../supabase/functions/make-server-feea4382/motor/proyectos.ts):**
  - En `obtenerBitacoraProyectoMotor`, los eventos de `cotizacion_eventos` usan el `folio` de la cotización (del mapa construido con `cotRes.data`) en lugar de `ce.cotizacion_id`.
- **[ProyectoDetallePage.tsx](../../src/app/components/Proyectos/ProyectoDetallePage.tsx):**
  - Agregado `formatearFecha` (`es-MX`, UTC para evitar desplazamientos de día, formato `23 oct 2026`).
  - Aplicado a todas las fechas que salían crudas en el detalle del proyecto: `pre.fecha` (presupuestos), `cot.fecha` (cotizaciones), `proyecto.fecha_pedido`, `eq.fecha_compromiso`, `fp.fecha_emision` y `fc.fecha_emision`.
- **Pruebas:** `GET /proyectos/:id/bitacora` devuelve `Cotización COT-2026-009` en lugar del UUID.

---

## 4. Importar pagos en efectivo desde Excel (CxP, conciliación)
- **[motor/conciliacion_cxp.ts](../../supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts):**
  - Agregado `recibido_por` a `FilaImportacionPagoInput` y `FilaPrevisualizacionPago`.
  - En `previsualizarImportacionPagosMotor`, cuando `forma_pago` es `efectivo`, valida `referencia` (folio del recibo) y `recibido_por` (columna `Recibió`), marcando la fila como `error` con mensaje claro desde la previsualización.
  - En `importarPagosProveedorMotor`, pasa `recibido_por: f.recibido_por` a `registrarPagoProveedorMotor`.
- **[CxpConciliacionContablePanel.tsx](../../src/app/components/Finanzas/CxpConciliacionContablePanel.tsx):**
  - Lectura de la columna `Recibió` (`['recibio', 'recibido_por', 'recibido por']`) al mapear filas del Excel/CSV y actualización de la descripción del modal. (No existe plantilla descargable de Excel de pagos en el proyecto.)
- **Pruebas:** `POST /cxp/pagos-proveedor/importar/previsualizar` e `/importar`: fila en efectivo con `Recibió` y folio se valida y llega a la RPC `registrar_pago_proveedor` con `p_recibido_por: "Luis"`; fila en efectivo sin `Recibió` sale como `error` en previsualización y no se importa; transferencia sigue igual.

---

## 5. Verificación de columnas reales (`revisar_columnas.py` contra `rev_proy`)
```text
$ python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts rev_proy
(salida vacía — 0 columnas inexistentes)

$ python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/proyectos.ts rev_proy
(salida vacía — 0 columnas inexistentes)
```

---

## 6. Despliegue (al aprobar merge a `main`)
- Sin migración SQL.
- En EasyPanel: **Rebuild `remolques-api`** primero, luego **Rebuild `remolques-web`**.

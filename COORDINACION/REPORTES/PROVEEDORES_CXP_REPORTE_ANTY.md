# Reporte — Bloque URGENTE "Proveedores y Cuentas por Pagar" (`proveedores-cxp-2026-11-27`)

- **Rama:** `proveedores-cxp-2026-11-27` (worktree independiente desde `main` `ebdd02f`, separado de `carga-pendientes-2026-11-28`).
- **Migración idempotente:** `supabase/migrations/20261127_03_proveedores_cxp.sql` (copiada también en `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/2_proveedores_cxp.sql` junto con `3_verificar.sql`).
- **Alcance respetado:** sin merge ni push a `main`, sin SQL en producción, sin crear cuentas ni tocar contraseñas, sin tocar E2, sin fusionar proveedores, sin marcar facturas como pagadas, sin borrar datos y sin ligar compras con facturas.

---

## 1. Cambios implementados (Puntos 1 a 7)

### Punto 1 — Facturas capturadas que no se ven
- **`listarFacturas` (`motor/cuentas_por_pagar.ts`) y `GET /cxp/facturas` (`index.ts`):**
  - Consulta ahora sobre `v_facturas_proveedor_saldo` (que ya incluye `saldo` y `pagado`) con `{ count: "exact" }`.
  - Todos los filtros (`proveedor_id`, `estado`, `moneda`, `vencidas`, `desde`, `hasta`) y la búsqueda (`busqueda` por `folio`, `concepto` y nombre/razón social/RFC de proveedor) se aplican **en la base de datos ANTES de paginar**.
  - **Orden por defecto:** `created_at DESC, id DESC` (capturadas más recientes primero), con opción `orden=vencimiento` (`fecha_vencimiento ASC, id ASC`).
  - **Paginación real:** `page`, `page_size` (default 50, máx 200), devolviendo `{ facturas, total, page, page_size, total_pages, truncado: false }`.
- **Frontend (`CuentasPorPagarMain.tsx` + `CxpFacturasTab.tsx`):**
  - Controles de paginación real (`"Mostrando 51-100 de 981 facturas"`, Anterior / Siguiente) y selector de orden (`Más recientes primero` / `Por vencimiento`).
  - Al guardar una factura nueva, se muestra inmediatamente en la página 1 resaltada visualmente (`facturaRecienCreadaId`), sin importar su fecha de vencimiento.
  - Eliminado el aviso antiguo de truncado a 500 que invitaba a usar filtros locales.

### Punto 2 — Totales, listas cortadas y auditoría de otros listados
- **`obtenerReporteFacturacion` (`motor/cuentas_por_pagar.ts` + `CxpReporteFacturacionTab.tsx`):**
  - Lee **todas** las coincidencias en lotes de 1000 (`.range()`), igual que `obtenerResumenCxp`, para que `totales_mxn`, `totales_usd`, `equivalente_pesos` y `saldo_equivalente_pesos` sumen sobre el 100% de las coincidencias.
  - La tabla pagina en el servidor (`page`, `page_size=50`), y **Exportar CSV** solicita `?exportar=1` para descargar el 100% completo sin truncar.
- **Pestaña Abonos (`listarPagos` + `CxpPagosTab.tsx`):**
  - Eliminado el corte fijo en 200; ahora pagina en el servidor (`page`, `page_size=50`, `busqueda`, `solo_validos`) con total real.
- **Auditoría de otros listados de CxP y Proveedores:**
  - `GET /proveedores` (`listarProveedoresMotor`): ahora pagina en lotes de 1000 para no quedar sujeto al límite por defecto de PostgREST.
  - `GET /pagos-proveedor` (`listarPagosProveedorMotor`): ahora filtra en SQL por `organizacion_id` y pagina en lotes de 1000.
  - `obtenerResumenCxp`: ya paginaba en lotes de 1000 (confirmado intacto).
  - `listarTiposCambio` (`limite = 60`), `listarEstadosCuentaProveedor` (`limite = 24` por proveedor) y `obtenerConciliacionProveedor` (consulta puntual de 1 proveedor) no presentan corte riesgoso con el volumen actual; se dejan documentados.

### Punto 3 — Navegación
- Corregido en `ProveedoresList.tsx`: `/cuentas-por-pagar?tab=facturas` y `/cuentas-por-pagar?tab=facturas&proveedor=...` → **`/cxp?tab=facturas`** y **`/cxp?tab=facturas&proveedor=...`**.
- `CuentasPorPagarMain.tsx` lee `?proveedor=` de la URL, sincroniza `proveedorFiltro` y consulta directamente al servidor.
- Nueva prueba automatizada `src/app/utils/rutas_navegacion.test.ts` (ejecutada en `verificar.mjs`): verifica que **ninguna** llamada `navigate(...)` en `src/app/` apunte fuera de las `<Route>` declaradas en `App.tsx`.

### Punto 4 — Proveedores
- Nuevo motor `motor/proveedores_pagos.ts` conectado a `GET/POST/PUT/DELETE /proveedores`:
  - `PUT /proveedores/:id` y `DELETE /proveedores/:id` filtran estrictamente por `organizacion_id` y responden **404** si no afectan ninguna fila.
  - `DELETE /proveedores/:id` cuenta `facturas_proveedor` y `estados_cuenta_proveedor`; si hay alguno responde **409** con mensaje claro y los conteos (y mapea `23503` a 409; nunca texto crudo de Postgres).
- Columna `activo BOOLEAN NOT NULL DEFAULT true` en `public.proveedores` (`20261127_03_proveedores_cxp.sql`).
- `ProveedoresList.tsx`:
  - Crear, editar y borrar hacen `await`, bloquean doble clic, muestran `toast.error` con el mensaje del servidor y **no cierran el modal si falla**.
  - Botón **Desactivar / Reactivar** + filtro `"Mostrar inactivos"` (conserva historial y saca inactivos del selector de captura de nueva factura en `CxpFacturasTab`).
  - Confirmación de borrado informa explícitamente lo que se pierde (precios de materiales y equivalencias de factura en cascada; compras sin proveedor).

### Punto 5 — Importar XML (`CxpCfdiModal.tsx`)
- Nunca muestra éxito cuando `importadas === 0`.
- Si `importadas === 0` o algún archivo falló/fue repetido, **no cierra el modal** y muestra la tabla detallada por archivo (`detalles`: Importada / Repetida / Error + motivo).

### Punto 6 — Posible factura repetida y doble mensaje de éxito
- `verificarPosibleFacturaDuplicada` en `motor/cuentas_por_pagar.ts` (llamada desde `crearFactura` y `guardarFacturaConPartidasMotor` en alta manual sin UUID): si existe factura no cancelada del mismo proveedor, moneda e importe con fecha de emisión dentro de ±7 días, responde **409** (`codigo: "posible_factura_duplicada"`, `coincidencias: [...]`).
- `CxpFacturasTab.tsx`: muestra diálogo con la(s) factura(s) similar(es) y pide confirmación (`confirmo_duplicado: true`).
- Eliminado el doble `toast.success` al crear/actualizar factura (ahora solo `CuentasPorPagarMain` lo emite una vez).

### Punto 7 — Pagos por compras (`pagos_proveedor`)
- Reproducida la falla original en PG 17 real: la política RLS de `pagos_proveedor` rechaza con `42501` cualquier `INSERT` sin `organizacion_id`.
- `POST /pagos-proveedor` (`crearPagoProveedorMotor`): valida `compra_id`, `monto > 0`, `metodo_pago` y pertenencia de la compra a la organización; **inyecta `organizacion_id` y `usuario_id` siempre desde el servidor**.
- `GET /pagos-proveedor` (`listarPagosProveedorMotor`): filtra directamente en la consulta con `.eq("organizacion_id", orgId)` (eliminada la lectura global con `service_role` + filtro en memoria).
- `CuentasPorPagar.tsx`: bloquea doble clic y muestra `toast.error` con el detalle si falla.

---

## 2. Evidencia de pruebas

1. **PostgreSQL 17 real (cadena completa de 23 migraciones + `20261127_03_proveedores_cxp.sql` ×2):**
   - Sembradas **1,050 facturas** en 2 organizaciones (1,020 en Org A + 30 en Org B):
     - La factura `#1020` (recién capturada, vencimiento `2027-12-31`) aparece en posición `#1` con orden `recientes`.
     - La búsqueda en BD encuentra la `#981` (`FAC-0981` / `CONCEPTO ESPECIAL 981`).
     - Suma por lotes de 1000 (`102510.00`) == `SUM(importe)` directo en SQL en Org A (aislada de Org B).
     - Borrado de proveedor con facturas bloqueado (`23503`), desactivar/reactivar OK, borrado sin historial OK.
     - RLS real de `pagos_proveedor`: `INSERT` sin `organizacion_id` falla `42501` (reproducción); con `organizacion_id` y `usuario_id` del servidor pasa OK.
2. **Pruebas de rutas HTTP reales (`proveedores_cxp_rutas.test.ts` + `cuentas_permisos_rutas.test.ts`):** incluidas en `scripts/verificar.mjs` (`--allow-read --allow-env --allow-net --no-check`), **13/13 rutas pasan** (5 nuevas + 8 previas).
3. **Prueba de navegación (`src/app/utils/rutas_navegacion.test.ts`):** 0 rutas huérfanas en `navigate(...)`.
4. **Pruebas de mutación (`scripts/dev/test_proveedores_cxp_mutaciones.cjs`):** **11/11 mutaciones muertas, 0 vivas** (5/5 en `motor/cuentas_por_pagar.ts` + 6/6 en `motor/proveedores_pagos.ts`).
5. **Verificación final:** `node scripts/verificar.mjs --limpio` → **TODO OK (11/11 comprobaciones)**.

---

## 3. Acciones manuales pendientes para despliegue
1. Aprobar merge de `proveedores-cxp-2026-11-27` a `main`.
2. Ejecutar `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/2_proveedores_cxp.sql` (idéntico a `supabase/migrations/20261127_03_proveedores_cxp.sql`) en el SQL Editor de Supabase y confirmar con `3_verificar.sql` (**antes** del Rebuild).
3. Hacer **Rebuild** de `remolques-api` y después de `remolques-web` en EasyPanel.

---

## 4. Ronda 2 — Corrección de D1 a D9 (`PROMPT_ANTY_PROVEEDORES_CXP_R2_2026-11-28.md`)

Todas las fallas fueron reproducidas previamente con `COORDINACION/REVISIONES/arnes_revision_proveedores/repro_claude.ts` antes de corregir:

1. **D1 (XML — forma real del motor):** Nuevo helper `interpretarResultadoImportacionCfdi` (`src/app/utils/cxpPantallaHelpers.ts`) conectado a `CxpCfdiModal.tsx`. Lee los campos reales que devuelve `importarCFDIsMotor` (`ok`, `error`, `ya_importado`, `uuid_fiscal`, `folio`, `factura_id`) y mapea el nombre del archivo por posición con `candidatos`. Con 1 importada y 1 fallida ya no muestra éxito ni cierra el modal, y pinta correctamente cada fila (`Importada`, `Repetida` o `Error` con motivo).
2. **D2 (Confirmar repetida):** `construirPayloadConfirmarDuplicado(payloadEnvio)` reenvía exactamente el mismo `payloadEnvio` completo (`subtotal`, `impuestos_trasladados`, `impuestos_retenidos`, `descuento`, `partidas`) + `confirmo_duplicado: true`.
3. **D3 (Búsqueda por RFC / razón social):** Eliminado el segundo filtrado local en `CxpFacturasTab.tsx` (`const facturasFiltradas = facturas;`); la tabla muestra exactamente lo filtrado y paginado por el servidor.
4. **D4 (Aviso de repetida con >20 candidatas):** `verificarPosibleFacturaDuplicada` filtra ahora `importe` (`gte`/`lte` ±0.01) directamente en la consulta SQL antes de `.limit(20)` y propaga cualquier error de consulta en lugar de ignorarlo. Confirmado con `repro_claude.ts` (`con 25 facturas más: avisó (posible_factura_duplicada)`) y prueba de ruta + mutación `C6`.
5. **D5 (Factura nueva siempre visible + selección desde Resumen):** `calcularFiltrosTrasCrearFactura` en `CuentasPorPagarMain.tsx` limpia los filtros activos que ocultarían la factura recién creada (y elimina `?proveedor=` del URL si se limpió), forzando `orden='recientes'` y `page=1`. `handleSeleccionarProveedorParaFacturas` ahora actualiza `?proveedor=` en `searchParams` y reinicia `page=1` para no regresar al proveedor previo del URL.
6. **D6 (Debounce + descarte de respuestas viejas):** Agregado debounce de 300 ms + `AbortController` y contador de secuencia (`reqIdRef`) en `CuentasPorPagarMain.tsx` (Facturas), `CxpPagosTab.tsx` (Abonos) y `CxpReporteFacturacionTab.tsx` (Reporte).
7. **D7 (Inactivos fuera de selectores):** Filtrados proveedores inactivos (`p.activo !== false`) en `GenerarRequisicionModal.tsx` y `CxpConciliacionTab.tsx`.
8. **D8 (`3_verificar.sql` en una sola tabla):** Reescrito como una sola consulta `SELECT ... UNION ALL ...` con columna `ok` (5 filas, todas `ok = t` verificadas en PG 17 real).
9. **D9 (Búsqueda de Abonos >200 facturas y errores no ignorados):** `listarPagos` ahora recolecta todas las facturas coincidentes en lotes de 1000 y consulta abonos en bloques de 200 sin truncar en 200 facturas; `listarFacturas` y `listarPagos` propagan errores de `provsMatch`, `facturas_proveedor` y `pagosData`.

### Pruebas Ronda 2
- `src/app/utils/cxpPantallaHelpers.test.ts` (**4/4 pasan**): D1 (invocando `importarCFDIsMotor` real), D2, D3 y D5.
- `supabase/functions/make-server-feea4382/proveedores_cxp_rutas.test.ts` (**7/7 pasan**): incluye D4 con 25 otras facturas en ±7 días, D3 búsqueda por RFC y D9 búsqueda de Abonos con 220 facturas coincidentes.
- `scripts/dev/test_proveedores_cxp_mutaciones.cjs`: **12/12 mutaciones muertas, 0 vivas**.
- `3_verificar.sql` en PG 17 real: 1 tabla, 5 filas, `ok = t` en todas.
- `node scripts/verificar.mjs --limpio`: **TODO OK (11/11 comprobaciones)**.

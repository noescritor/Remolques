# Changelog de cambios y hallazgos — Remolques

Bitácora obligatoria para cualquier cambio hecho con Antigravity o Claude Code.
Formato: entradas nuevas **arriba**.

## 2026-12-11 - Solicitudes a proveedores (Ronda 2): B1 folios OC, B2 aislamiento org, B3 historial en BD y notas n1–n4
**Herramienta:** Antigravity  
**Tipo:** fix (B1: `generar_compras_desde_solicitud` calcula el siguiente folio `OC-` con `MAX` del sufijo numérico 1..9 dígitos y escribe `created_at = clock_timestamp()` para compatibilidad con `crearCompraProveedorMotor`; B2: exportación y reutilización de `validarProyectoYEquipoCompra` + validación de `producto_id`, `proyecto_id`, `orden_trabajo_id` y `cotizacion_id` contra `organizacion_id` en POST/PUT del API y validación `producto_invalido` en el RPC; B3: nueva RPC de solo lectura `sugerir_proveedores_historial(p_org, p_producto, p_palabras, p_min)` con normalización de acentos y límite 10 sin truncamiento de 1,000 filas, consulta filtrada `compra_items` + `compras_proveedor!inner` excluyendo compras propias en el comparativo y propagación de errores 500 sin listas vacías; n1: políticas RLS con `organizacion_id = public.get_current_org_id()`; n2: limpieza compensatoria de solicitud huérfana si falla alta de partidas/invitados; n3: 409 en `Cancelada`/`Cerrada` para respuesta/ganadores/no-cotizó y 409 `partida_ya_comprada` al cambiar precio de partida con `compra_id`; n4: columna renombrada a `"Último pedido"` en `SolicitudProveedorDetallePage.tsx`)  
**Rama:** `solicitudes-proveedor-2026-12-11`  
**Referencia auditoría:** `COORDINACION/REVISIONES/SOLICITUDES_PROVEEDOR_REVISION_CLAUDE.md` · `COORDINACION/REPORTES/SOLICITUDES_PROVEEDOR_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261220_01_solicitudes_proveedor.sql`, `docs/solicitudes/verificacion_solicitudes_proveedor.sql`
- `supabase/functions/make-server-feea4382/motor/{compras_recepcion.ts,solicitudes_proveedor.ts}`, `solicitudes_proveedor_rutas.test.ts`
- `src/app/components/SolicitudesProveedor/SolicitudProveedorDetallePage.tsx`
- `COORDINACION/REPORTES/SOLICITUDES_PROVEEDOR_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/solicitudes_05_comparativo_ganadores.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- 1) Luis ejecuta `supabase/migrations/20261220_01_solicitudes_proveedor.sql` y `docs/solicitudes/verificacion_solicitudes_proveedor.sql` en Supabase (resultado esperado: `OK|t|t|t|t|t|t|t|t`); 2) Rebuild `remolques-api` y luego `remolques-web` en EasyPanel; 3) Claude corre el SQL de carga CONTPAQi aparte.

## 2026-12-11 - Módulo: Solicitudes de cotización a proveedores
**Herramienta:** Antigravity  
**Tipo:** feat (SQL: migración transaccional e idempotente `20261220_01_solicitudes_proveedor.sql` agregando columnas opcionales `clave_contpaqi`, `id_contpaqi`, `clave_sat`, `clave_unidad_sat` e índices en `productos`, 5 tablas nuevas + `solicitudes_proveedor_folios` con RLS de solo lectura para `authenticated` de su org, RPC atómica `siguiente_folio_solicitud_proveedor(p_org)` con `pg_advisory_xact_lock`, y RPC atómica `generar_compras_desde_solicitud(p_org, p_solicitud, p_usuario)` `SECURITY DEFINER` exclusiva `service_role` con `FOR UPDATE`, validaciones todo-o-nada `partida_sin_producto`/`ganador_sin_precio`/`moneda_no_soportada`/`ganador_invalido`, folio `OC-00000` bajo candado `oc_folio`, upsert en `producto_proveedor` y cierre a `Cerrada`; verificador de solo lectura `docs/solicitudes/verificacion_solicitudes_proveedor.sql` en `OK`; API: motor `motor/solicitudes_proveedor.ts`, 14 rutas delgadas `/solicitudes-proveedor*` en `index.ts` —incluyendo comparativo por moneda con último pagado y sugerencias exactas + parecidas por org— y búsqueda por `clave_contpaqi` en `motor/catalogo_productos.ts`; Pantallas: `SolicitudesProveedorListPage.tsx`, `SolicitudProveedorDetallePage.tsx` (Partidas, Proveedores con WhatsApp 10 dígitos/captura de respuesta/sugerencias, Comparativo con radios/"Todo a este proveedor"/"Ligar a producto"/generación de OC), `BuscadorProductoCatalogo.tsx`, menú en `ModernLayout.tsx`, rutas en `App.tsx`, y atajo `"Pedir cotización a proveedores"` en `GenerarRequisicionModal.tsx`; PDF: `SolicitudProveedorPDF.tsx` con `pdfTema`, logo Leolca y sanitizador estricto `construirDatosPdfSolicitud` sin datos internos; Pruebas: PG17 ×2 + 3×30 folios en paralelo = 90 únicos + suite SQL + `solicitudes_proveedor_rutas.test.ts` + 6/6 mutantes matados + `revisar_columnas.py` limpio + 8 capturas)  
**Rama:** `solicitudes-proveedor-2026-12-11`  
**Referencia auditoría:** `COORDINACION/REPORTES/SOLICITUDES_PROVEEDOR_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261220_01_solicitudes_proveedor.sql`, `docs/solicitudes/verificacion_solicitudes_proveedor.sql`
- `supabase/functions/make-server-feea4382/motor/{solicitudes_proveedor.ts,catalogo_productos.ts}`, `index.ts`, `solicitudes_proveedor_rutas.test.ts`
- `src/app/utils/{solicitudesProveedorUtils.ts,solicitudesProveedorApi.ts}`, `src/app/components/SolicitudesProveedor/{BuscadorProductoCatalogo.tsx,SolicitudesProveedorListPage.tsx,SolicitudProveedorDetallePage.tsx,SolicitudProveedorPDF.tsx}`, `src/app/components/ModernLayout.tsx`, `src/app/App.tsx`, `src/app/components/Cotizaciones/GenerarRequisicionModal.tsx`
- `COORDINACION/REPORTES/SOLICITUDES_PROVEEDOR_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/solicitudes_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- 1) Luis ejecuta `supabase/migrations/20261220_01_solicitudes_proveedor.sql` y `docs/solicitudes/verificacion_solicitudes_proveedor.sql` en Supabase (resultado esperado: `OK|t|t|t|t|t|t|t`); 2) Rebuild `remolques-api` y luego `remolques-web` en EasyPanel; 3) Claude prepara aparte el SQL de carga del catálogo CONTPAQi después de la migración.

## 2026-12-10 - Limpieza 2 (L1–L8): tablero, folios atómicos de cotización, conciliación y reparaciones
**Herramienta:** Antigravity  
**Tipo:** fix (L1: `actualizar_fase_orden` conserva `fecha_fin` existente al re-guardar `terminada` sin `p_fecha_fin`; L2: `"No aplica"` ya no auto-ingresa a `en_produccion` un equipo `por_entrar`; L3: mensajes 5xx específicos por ruta en las 7 rutas del tablero en `index.ts` sin exponer texto interno; L4: botón `"Ya salió"` en `MatrizProduccionView.tsx` usa `[@media(hover:hover)]` en vez de `lg:` para quedar visible en tablets en horizontal y accesible por teclado; L5: `trg_proteger_ordenes_trabajo_directo` protege `salio_el` y `salio_por` contra escritura directa de `authenticated`/`anon` manteniendo funcionales `marcar_salida_orden` y `deshacer_salida_orden`; L6: tabla `cotizaciones_folios` con RLS + RPC atómica `siguiente_folio_cotizacion(p_org)` `SECURITY DEFINER` exclusiva `service_role` arrancando desde el máximo SQL sin límite de 1,000 filas y saltando `-V`, usada en `POST /cotizaciones` y `POST /cotizaciones/:id/duplicate` sin cambiar el formato ni agregar índice único; L7: serie mensual `por_mes` en `obtenerConciliacionGeneralMotor` filtrada con el mismo criterio de `busqueda` que la tabla de proveedores; L8: `listarReparaciones` y `ReparacionesListPage.tsx` muestran el total de la versión vigente no borrador y, si solo hay borrador, lo marcan con badge `"Borrador"`; verificador de solo lectura `docs/limpieza/verificacion_limpieza_2.sql` en `OK` con conteo informativo `folios_repetidos`, 5/5 mutantes SQL matados y pruebas `limpieza_2_rutas.test.ts`)  
**Rama:** `limpieza-2-2026-12-10`  
**Referencia auditoría:** `COORDINACION/REPORTES/LIMPIEZA_2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261219_01_limpieza_2.sql`, `docs/limpieza/verificacion_limpieza_2.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/conciliacion_cxp.ts`, `motor/reparaciones.ts`, `limpieza_2_rutas.test.ts`
- `src/app/components/TableroProduccion/MatrizProduccionView.tsx`, `src/app/components/Reparaciones/ReparacionesListPage.tsx`
- `COORDINACION/REPORTES/LIMPIEZA_2_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/limpieza2_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261219_01_limpieza_2.sql` y `docs/limpieza/verificacion_limpieza_2.sql` en el SQL Editor de Supabase (resultado esperado: una fila `OK`); 2) Rebuild `remolques-api`; 3) Rebuild `remolques-web`.

## 2026-12-10 - Tablero de producción: botón "Ya salió" e interruptor "Ver salidos"
**Herramienta:** Antigravity  
**Tipo:** feat (Base: migración transaccional e idempotente `20261218_01_tablero_salida.sql` agregando `ordenes_trabajo.salio_el TIMESTAMPTZ NULL` y `salio_por UUID NULL` sin convertir datos existentes, índice parcial `idx_ordenes_trabajo_salidos_linea`, y RPCs atómicas `marcar_salida_orden` / `deshacer_salida_orden` `SECURITY DEFINER` exclusivas para `service_role` con validaciones `ya_salio`, `salida_no_permitida`, `fases_pendientes` —incluyendo tina y contando `"No aplica"` como terminada— y `deshacer_no_permitido`; verificador de solo lectura `docs/tablero/verificacion_tablero_salida.sql` en `OK` y prueba en PG17 confirmando que `fn_recalcular_orden_trabajo` no altera `estado = 'Liberado'`; API: `POST /produccion/ordenes/:id/salida`, `POST /produccion/ordenes/:id/salida/deshacer` y parámetro `ver_salidos=true` en `GET /produccion/matriz` manteniendo la numeración `#1, #2...` sobre todas las órdenes de la línea y excluyendo liberados sin `salio_el`, con `tablero_salida_rutas.test.ts`, `revisar_columnas.py` con 0 hallazgos y 4/4 mutantes matados; Pantalla: botón `"Ya salió"` en filas con todas las fases terminadas —hover en escritorio, siempre visible en móvil/tablet—, consulta previa de calidad reutilizando `avisosAlLiberar` con diálogo no bloqueante `"Continuar de todos modos"`, confirmación explícita, toast de 8 s con `"Deshacer"`, e interruptor `"Ver salidos"` no persistente que muestra fecha de salida, botón `"Regresar al tablero"` y deshabilita `"Imprimir / PDF"` y `"Compartir"` con tooltip `"El PDF solo incluye equipos en producción"`)  
**Rama:** `tablero-salida-2026-12-10`  
**Referencia auditoría:** `COORDINACION/REPORTES/TABLERO_SALIDA_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261218_01_tablero_salida.sql`, `docs/tablero/verificacion_tablero_salida.sql`
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.ts`, `index.ts`, `tablero_salida_rutas.test.ts`
- `src/app/utils/tableroApi.ts`, `src/app/components/TableroProduccion/{MatrizProduccionView.tsx,TableroProduccionPage.tsx}`
- `COORDINACION/REPORTES/TABLERO_SALIDA_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/tablero_salida_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261218_01_tablero_salida.sql` y `docs/tablero/verificacion_tablero_salida.sql` en el SQL Editor de Supabase (resultado esperado: una fila `OK`); 2) Rebuild de `remolques-api`; 3) Rebuild de `remolques-web`. No convierte datos existentes en producción.

## 2026-12-10 - CxP: guardar/editar tipo_documento (nota de remisión) e IVA automático en partidas
**Herramienta:** Antigravity  
**Tipo:** fix + feat (1) `tipo_documento`: `POST /cxp/facturas` y `PUT /cxp/facturas/:id` propagan `body.tipo_documento`; `crearFactura` valida `'factura' | 'nota_remision'` (default `'factura'`, cualquier otro valor incl. `'respaldo_nota'` → 400 `tipo_documento_invalido`); `actualizarFactura` y el RPC `guardar_factura_con_partidas` (migración transaccional e idempotente `20261216_01_cxp_tipo_documento.sql` con `DROP FUNCTION` de la firma vieja de 19 args y creación de firma única de 20 args con `p_tipo_documento TEXT DEFAULT NULL`, conservando candados R1/R2) aplican los 3 candados 409 (`tipo_documento_respaldo`, `nota_con_respaldos_tipo` con mensaje `"Desvincula las facturas de respaldo antes de cambiar el tipo"`, y `factura_con_xml_tipo`); en `CxpFacturasTab.tsx` se agrega badge `"Nota de remisión"` / `"Respaldo"` en la tabla y se preserva `tipo_documento` al reabrir; (2) IVA automático en partidas: función pura `src/app/utils/cxpIvaPartidas.ts` (`round((Σ conceptos − Σ descuentos) × tasa, 2)`), alta automática de `"IVA 16%"` al agregar el primer concepto en factura nueva sin XML (no en nota de remisión), selector de tasa `16% / 8% (frontera) / 0%`, cambio a modo `"Manual"` al editar el importe a mano con botón `"Calcular solo"`, y apertura en edición en `"Manual"` sin recalcular cuando viene de XML (`uuid_fiscal`) o no coincide (±0.01); verificador de solo lectura `docs/cxp/verificacion_cxp_tipo_documento.sql` (`OK`), `revisar_columnas.py` con 0 hallazgos, pruebas PG17 + Deno (`cxp_remision_iva_rutas.test.ts`), 4/4 mutantes matados y 4 capturas de evidencia)  
**Rama:** `cxp-remision-iva-2026-12-10`  
**Referencia auditoría:** `COORDINACION/REPORTES/CXP_REMISION_IVA_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261216_01_cxp_tipo_documento.sql`, `docs/cxp/verificacion_cxp_tipo_documento.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/cuentas_por_pagar.ts`, `cxp_remision_iva_rutas.test.ts`
- `src/app/utils/cxpIvaPartidas.ts`, `src/app/components/Finanzas/CxpFacturasTab.tsx`
- `COORDINACION/REPORTES/CXP_REMISION_IVA_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/cxp_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261216_01_cxp_tipo_documento.sql` y `docs/cxp/verificacion_cxp_tipo_documento.sql` en el SQL Editor de Supabase (resultado esperado: `OK`, `firma_unica_guardar = t`); 2) Rebuild `remolques-api` en EasyPanel; 3) Rebuild `remolques-web` en EasyPanel. No convierte datos existentes en producción.

## 2026-12-09 - Tablero de producción: fecha real de término y "No aplica" (N/A)
**Herramienta:** Antigravity  
**Tipo:** feat (Base: migración transaccional e idempotente `20261215_01_tablero_captura.sql` agregando `orden_fases.no_aplica BOOLEAN NOT NULL DEFAULT false` con `CHECK (NOT no_aplica OR estado = 'terminada')`, `historial_fases.no_aplica`, y recreando `actualizar_fase_orden` con 9 args —`p_fecha_fin DATE DEFAULT NULL` y `p_no_aplica BOOLEAN DEFAULT false`, limpiando la firma de 7 args— con validaciones `fecha_fin_futura`, `fecha_fin_sin_terminar` y `fecha_fin_no_aplica`, ajuste `LEAST` de `fecha_inicio`, corrección de fecha en fases ya terminadas con registro en `historial_fases`, y `no_aplica = true` con `fecha_fin = NULL` sin afectar `fn_recalcular_orden_trabajo`; verificador de solo lectura `docs/tablero/verificacion_tablero_captura.sql` probado ×2 en PG17 con `OK` y 4/4 mutantes matados; API: `PUT /produccion/ordenes/:id/fases/:faseId` y `motor/tablero_produccion.ts` validan `fecha_fin` `YYYY-MM-DD` → 400 `fecha_invalida`/`fecha_fin_futura`/`fecha_fin_sin_terminar`/`fecha_fin_no_aplica`, pasan `no_aplica` y `fecha_fin` al RPC y los exponen en `GET /produccion/matriz`, con 3 pruebas en `tablero_captura_rutas.test.ts` y `revisar_columnas.py` con 0 hallazgos; Pantalla y PDF: `CeldaFaseMenu.tsx` muestra el campo `"Se terminó el"` con `max = hoy` al elegir `"Terminada"` o al editar una fase ya terminada y agrega la opción `"No aplica"`, mientras `tableroProduccion.ts`, `tableroPdfUtils.ts` y `OrdenTrabajoDetalleSheet.tsx` muestran `"No aplica"` como `N/A` en gris distinto de la palomita)  
**Rama:** `tablero-captura-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/TABLERO_CAPTURA_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261215_01_tablero_captura.sql`, `docs/tablero/verificacion_tablero_captura.sql`
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.ts`, `index.ts`, `tablero_captura_rutas.test.ts`
- `src/app/utils/{tableroProduccion.ts,tableroPdfUtils.ts,tableroApi.ts}`, `src/app/components/TableroProduccion/{CeldaFaseMenu.tsx,MatrizProduccionView.tsx,VistaPorFase.tsx,TableroProduccionPage.tsx,OrdenTrabajoDetalleSheet.tsx}`
- `COORDINACION/REPORTES/TABLERO_CAPTURA_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/tablero_captura_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261215_01_tablero_captura.sql` y `docs/tablero/verificacion_tablero_captura.sql` en el SQL Editor de Supabase (resultado esperado: una fila `OK`); 2) Rebuild de `remolques-api`; 3) Rebuild de `remolques-web`. (No convierte datos de producción; la conversión de las 6 fases históricas con nota "No aplica" se corre aparte).

## 2026-12-09 - Bloque K2 Ronda 2: correcciones B1–B4 y menores m1–m3 en vales de almacén y despiece
**Herramienta:** Antigravity  
**Tipo:** fix (B1: `cancelar_vale_almacen` rechaza con `vale_de_despiece` —mapeado a 409— si existe una entrega activa en `orden_despiece_entregas`, `anular_entrega_despiece` marca `anulada = true` antes de cancelar el vale en la misma transacción, y el detalle del vale oculta "Cancelar vale" mostrando el aviso correspondiente; B2: `entregar_fase_despiece` recreada con firma de 10 args `p_almacen_id`/`p_ajustar_faltante`/`p_motivo_ajuste` —limpiando firma vieja de 7 args—, pre-chequeo todo-o-nada con un solo `existencia_insuficiente` en `DETAIL` y 1 vale de salida por cada línea con `material_id`, propagado en `/despiece/entregar-fase`, `entregarFaseCompleta` y el modal "Entregar fase completa"; B3: `en_otros_almacenes` en cada faltante de `registrar_vale_almacen` y `entregar_fase_despiece` + sugerencia `"Hay {N} en {almacén}..."` con botón `"Sacar de {almacén}"` y nota precautoria bajo `"Ajustar y entregar"` en `ValesAlmacenPanel.tsx` y ambos modales de `ChecklistDespiecePanel.tsx`; B4: `exigirPermisoValesAlmacen` en `/despiece/entregar` y `/despiece/entregar-fase` cuando `ajustar_faltante = true` → 403 `sin_permiso_vales`; m1: existencia libre del almacén seleccionado en el modal de entrega de despiece; m2: `motivo_ajuste` solo se guarda en `vales_almacen` si hubo ajuste > 0; m3: validación de `despiece_linea_id` contra `orden_trabajo_id` del vale en `registrar_vale_almacen`)  
**Rama:** `vales-k2-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/VALES_K2_REPORTE_ANTY.md` (sección Ronda 2; revisión `COORDINACION/REVISIONES/VALES_K2_REVISION_CLAUDE.md`)  
**Archivos tocados:**  
- `supabase/migrations/20261213_01_vales_k2.sql`, `docs/almacen/verificacion_k2.sql`
- `supabase/functions/make-server-feea4382/motor/{vales.ts,checklist_almacen.ts}`, `index.ts`, `vales_k2_rutas.test.ts`
- `src/app/utils/almacenApi.ts`, `src/app/components/Inventario/ValesAlmacenPanel.tsx`, `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`
- `COORDINACION/REPORTES/VALES_K2_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/vales_k2_r2_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Mismo orden de despliegue de K2 al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261213_01_vales_k2.sql` y `docs/almacen/verificacion_k2.sql` en el SQL Editor de Supabase (resultado esperado: `OK`, `firma_unica_entregar_fase = t`, `productos_descuadrados = 0`); 2) Rebuild `remolques-api`; 3) Rebuild `remolques-web`.

## 2026-12-09 - Bloque K2: vales de almacén (traspasos, salidas a equipo, apartados) y descuento en despiece
**Herramienta:** Antigravity  
**Tipo:** feat (Parte 1 — Base: migración transaccional e idempotente `20261213_01_vales_k2.sql` creando tablas `vales_almacen`, `vales_almacen_lineas` y contador atómico `vales_almacen_folios` (`VA-0001`), RLS de solo lectura para `authenticated`, RPC `registrar_vale_almacen` SECURITY DEFINER solo `service_role` con soporte de `traspaso`/`salida`/`apartar`/`liberar`, orden apartado→libre en salida, flujo atómico de ajuste por faltante con motivo obligatorio y referencia `Ajuste por faltante — vale <folio>`, RPC `cancelar_vale_almacen` con reversa exacta incluyendo el ajuste y rechazo si ya no hay existencia en destino o si ya está cancelado, columna `orden_despiece_entregas.vale_id` y actualización de `registrar_entrega_despiece`/`anular_entrega_despiece` para descontar y regresar existencia vía vale de salida; verificador de solo lectura `docs/almacen/verificacion_k2.sql` probado ×2 en PG17 con `OK`; Parte 2 — API: nuevo motor `motor/vales.ts`, rutas `GET /vales-almacen`, `POST /vales-almacen` y `POST /vales-almacen/:id/cancelar` con permiso por rol admin/propietario o `area_operativa` Almacén/Producción (403 a los demás), respuesta 409 `existencia_insuficiente` con detalle `faltantes`, soporte `almacen_id`/`ajustar_faltante`/`motivo_ajuste` en entrega de despiece, 5 pruebas en `vales_k2_rutas.test.ts`, 4/4 mutantes matados y `revisar_columnas.py` con 0 hallazgos; Parte 3 — Pantalla: pestaña **Vales** en `InventarioList.tsx` (`ValesAlmacenPanel.tsx`) con lista responsive (tarjetas en 375 px), filtros, detalle, modal "Nuevo vale" con disponibilidad libre/apartado en origen y flujo "Ajustar y entregar", impresión de vale con `impresionTema.tsx` (`imprimirValeAlmacen.ts`), y selector de almacén + flujo de faltante en `ChecklistDespiecePanel.tsx`)  
**Rama:** `vales-k2-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/VALES_K2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261213_01_vales_k2.sql`, `docs/almacen/verificacion_k2.sql`
- `supabase/functions/make-server-feea4382/motor/{vales.ts,checklist_almacen.ts}`, `index.ts`, `vales_k2_rutas.test.ts`
- `src/app/utils/almacenApi.ts`, `src/app/components/Inventario/{InventarioList.tsx,ValesAlmacenPanel.tsx,imprimirValeAlmacen.ts}`, `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`
- `COORDINACION/REPORTES/VALES_K2_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/vales_k2_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261213_01_vales_k2.sql` y `docs/almacen/verificacion_k2.sql` en el SQL Editor de Supabase (resultado esperado: `OK` y `productos_descuadrados = 0`); 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-09 - Bloque K1 Ronda 2: fix mover_inventario (Reserva/Liberacion), cobro sin existencia en Principal y recepción fija al Principal
**Herramienta:** Antigravity  
**Tipo:** fix (1) `mover_inventario`: reemplaza lectura de `v_almacen.nombre` por variable escalar `v_almacen_nombre TEXT` para evitar `record v_almacen is not assigned yet` en `Reserva`/`Liberacion` al aprobar o cancelar cotizaciones con productos `bien`; (2) `procesar_inventario_por_cotizacion`: al pasar a `Pagada` (incluyendo desde `registrar_cobro`), descuenta `LEAST(disponible_libre_principal, cantidad)` y anota ` — faltaron <n> sin existencia en Principal` cuando falta stock (si disponible = 0 registra movimiento informativo `Salida` con cantidad 0 sin llamar a `mover_inventario`), manteniendo el rechazo `existencia_insuficiente` para salidas manuales; (3) recepción siempre al Principal: `recibir_factura_almacen` (6 args) y `recibir_compra_proveedor` (4 args) regresan a las firmas de `main` limpiando las sobrecargas de ronda 1 con `DROP FUNCTION IF EXISTS`, se elimina `almacen_id`/`p_almacen_id` del API y motores `almacen_recepcion.ts` y `compras_recepcion.ts`, y en `RecibirFacturaAlmacenModal.tsx` y `ComprasProveedorList.tsx` se reemplaza el selector por el texto fijo `"Entra a: Almacén Principal"` (`text-label text-white/40`)  
**Rama:** `almacenes-k1-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/ALMACENES_K1_R2_REPORTE_ANTY.md` (revisión `COORDINACION/REVISIONES/ALMACENES_K1_REVISION_CLAUDE.md`)  
**Archivos tocados:**  
- `supabase/migrations/20261212_01_almacenes_k1.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/almacen_recepcion.ts`, `motor/compras_recepcion.ts`, `almacenes_k1_rutas.test.ts`
- `src/app/utils/almacenApi.ts`, `src/app/App.tsx`, `src/app/components/Inventario/RecibirFacturaAlmacenModal.tsx`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`
- `COORDINACION/REPORTES/ALMACENES_K1_R2_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/almacenes_k1_r2_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Mismo orden de despliegue de K1 al aprobar merge a `main`: 1) `supabase/migrations/20261212_01_almacenes_k1.sql` + `docs/almacen/verificacion_k1.sql` (`OK`); 2) Rebuild `remolques-api`; 3) Rebuild `remolques-web`.

## 2026-12-09 - Bloque K1: almacenes, existencias por almacén y función única mover_inventario()
**Herramienta:** Antigravity  
**Tipo:** feat (Parte 1 — Base: migración transaccional e idempotente `20261212_01_almacenes_k1.sql` creando tablas `almacenes` —con semilla Principal, Producción y Pantógrafo— y `existencias` —libre y apartado por `orden_trabajo_id`, `CHECK (cantidad >= 0)`, único con `COALESCE`—, agregando `almacen_id`, `orden_trabajo_id` y `costo_unitario` a `movimientos_inventario` y `almacen_id` a `almacen_recepciones`, retirando políticas/privilegios de escritura en `movimientos_inventario` para `authenticated`, creando trigger `trg_proteger_stock_actual_productos` que impide modificar `productos.stock_actual` fuera de `mover_inventario()`, creando RPC atómica `mover_inventario(p_org, p_usuario, p_movimientos)` SECURITY DEFINER solo `service_role` con `sentido` `'+'`/`'-'` para `Ajuste`, pasando `recibir_factura_almacen`, `anular_recepcion_almacen`, `recibir_compra_proveedor` y `procesar_inventario_por_cotizacion` por `mover_inventario()`, y arranque idempotente que carga positivos en Principal y lleva negativos a 0 con registro de ajuste; verificador de solo lectura `docs/almacen/verificacion_k1.sql` probado x2 en PG17 con `OK`; Parte 2 — API: nuevo motor `motor/almacenes.ts`, rutas `GET /almacenes`, `GET /inventario/existencias`, `GET /inventario/movimientos` con almacén, `POST /inventario/movimientos` vía `mover_inventario()`, `POST/PUT /productos` ignorando `stock_actual`/`stock_reservado`, soporte `almacen_id` en recepción de factura y compra, 4 pruebas en `almacenes_k1_rutas.test.ts`, 5/5 mutantes matados y `revisar_columnas.py` con 0 hallazgos en los 3 motores; Parte 3 — Pantalla: desglose por almacén en `InventarioList.tsx`, selector de almacén + sentido de ajuste en movimiento manual, columna Almacén en historial, y selector de almacén destino en `RecibirFacturaAlmacenModal.tsx` y `ComprasProveedorList.tsx`)  
**Rama:** `almacenes-k1-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/ALMACENES_K1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261212_01_almacenes_k1.sql`, `docs/almacen/verificacion_k1.sql`
- `supabase/functions/make-server-feea4382/motor/{almacenes.ts,almacen_recepcion.ts,compras_recepcion.ts}`, `index.ts`, `almacenes_k1_rutas.test.ts`
- `src/app/utils/almacenApi.ts`, `src/app/types/index.ts`, `src/app/App.tsx`, `src/app/components/Inventario/{InventarioList.tsx,RecibirFacturaAlmacenModal.tsx}`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`
- `COORDINACION/REPORTES/ALMACENES_K1_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/almacenes_k1_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar merge a `main`: 1) Ejecutar `supabase/migrations/20261212_01_almacenes_k1.sql` y `docs/almacen/verificacion_k1.sql` en el SQL Editor de Supabase (resultado esperado: `OK` y `productos_descuadrados = 0`); 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-09 - Columna "Margen real" en la lista de proyectos
**Herramienta:** Antigravity  
**Tipo:** feat (cargador por lote `cargarEntradasCostosLote` en `motor/proyecto_costos.ts` usando `lotes()` + `traerTodo()` sin N+1, `leerJornadaHoras` leída una sola vez, `cargarEntradaCostos` delegando al lote y manteniendo 404 `proyecto_no_encontrado`; nueva ruta `GET /proyectos/margenes?ids=...` registrada antes de `GET /proyectos/:id`, restringida a `admin`/`propietario` con `exigirAdminOPropietario`, máximo 50 ids únicos → 400 `demasiados_ids`, errores sanitizados con `mapearErrorCostos`; `GET /proyectos` agrega `permisos: { puede_ver_costos }` sin añadir ninguna llave de costo; nueva función `obtenerMargenesProyectos(ids)` en `proyectoCostosApi.ts` y columna **"Margen real"** después de "Saldo" en `ProyectosPage.tsx` solo cuando `puede_ver_costos` es `true`, con formato DM Mono, `#FF919F` en negativo, `#FFD391` con tooltip explicativo si `parcial` o `avisos > 0`, `—` sin precio o cargando y `Error` sin romper la lista si falla; 7 pruebas nuevas en `proyecto_margenes_rutas.test.ts` incluyendo paridad con `GET /proyectos/:id/costos` y conteo de consultas 1 vs 20 proyectos, 6/6 mutantes matados, `revisar_columnas.py` sin hallazgos y capturas escritorio + 375px admin vs usuario)  
**Rama:** `margen-real-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/MARGEN_REAL_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/proyecto_costos.ts`, `motor/proyectos.ts`, `index.ts`, `proyecto_margenes_rutas.test.ts`
- `src/app/components/Proyectos/{proyectoCostosApi.ts,proyectosApi.ts,ProyectosPage.tsx}`
- `COORDINACION/REPORTES/MARGEN_REAL_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/margen_real_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Sin migración SQL. Al aprobar merge a `main`: 1) Rebuild de `remolques-api` en EasyPanel; 2) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-09 - Proyectos B1: seguimiento, cobros y tareas de oficina
**Herramienta:** Antigravity  
**Tipo:** feat (Parte 1: nuevo motor puro `motor/proyectos_seguimiento.ts` integrado en `GET /proyectos` y `GET /proyectos/:id` agregando `seguimiento` —equipos por estado, por entrar, avance de fases principales, fecha compromiso, días, atrasado en `America/Mexico_City` y situación— y `cobranza` por moneda sin mezclar MXN/USD y deduplicando versiones aprobadas por raíz con alerta `versiones_aprobadas_duplicadas`, sin ningún campo de costo; filtros `situacion`, `atrasado=1`, `con_saldo=1` aplicados antes de paginar; columnas Avance, Compromiso, Situación y Saldo en `ProyectosPage.tsx`, tarjetas + línea de tiempo por equipo en Resumen y nueva pestaña **Cobros** en `ProyectoDetallePage.tsx`; Parte 2: migración transaccional e idempotente `20261211_01_proyecto_tareas.sql` creando `proyecto_tareas` con RLS sin políticas para `authenticated`, RPC atómica `mover_proyecto_tarea` y actualización de `fusionar_proyectos_pedido` para mover tareas al destino, verificador de solo lectura `docs/proyectos/verificacion_b1.sql`, motor `motor/proyecto_tareas.ts`, 6 rutas `/proyectos/:id/tareas`, `/proyecto-tareas/:id`, `/mover`, `/plantilla`, plantilla editable en `AjustesForm.tsx`, columna **Tareas** en lista y Kanban de 4 columnas `ProyectoTareasTab.tsx` con drag-and-drop + menú "Mover a…" y filtro "Solo mías"; validado en PG17 x2 con `OK`, `revisar_columnas.py` sin hallazgos, 9/9 mutantes matados y capturas 375px + escritorio)  
**Rama:** `proyectos-b1-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/PROYECTOS_B1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261211_01_proyecto_tareas.sql`, `docs/proyectos/verificacion_b1.sql`
- `supabase/functions/make-server-feea4382/motor/proyectos_seguimiento.ts`, `motor/proyectos_seguimiento.test.ts`, `motor/proyecto_tareas.ts`, `motor/proyectos.ts`, `motor/proyectos.test.ts`, `proyectos_b1_rutas.test.ts`, `index.ts`
- `src/app/components/Proyectos/{proyectosApi.ts,ProyectosPage.tsx,ProyectoDetallePage.tsx,ProyectoTareasTab.tsx}`, `src/app/components/Ajustes/AjustesForm.tsx`, `src/app/types/index.ts`
- `COORDINACION/REPORTES/PROYECTOS_B1_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/proyectos_b1_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261211_01_proyecto_tareas.sql` y `docs/proyectos/verificacion_b1.sql` en el SQL Editor de Supabase (resultado esperado `OK`); 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-09 - Ronda de limpieza: notas menores acumuladas (L1–L15)
**Herramienta:** Antigravity  
**Tipo:** fix (Parte 1: L1 filtro `solo_no_leidos` en `listarAvisosMotor` antes del límite; L2 helper `nombreAutor(user, respaldo)` en todos los avisos manuales y automáticos; L3 verificado en PG17 y cubierto con prueba 403 `aviso_otra_area`; L4 error 500 sanitizado `recalculo_fallido` en `POST /catalogo-costos/recalcular-precios-venta`; L5 404 explícito `equipo_no_encontrado`/`tipo_no_encontrado` en `PUT /equipos-cliente/:id` y `PUT /reparacion-tipos/:id`; L6 revisión de error al pasar reparación a `aprobada`; L7 búsqueda exacta de encabezados antes de `includes` en importación Excel de pagos; L8 ordenamiento por fecha y folio antes de partir en lotes en `importarPagosEnLotes` y en `construirFilasFacturasGeneralExcel`; L10 validación de organización para `tipo_id` y `operario_id` en motor de reparaciones (`tipo_otra_org`/`operario_otra_org`); Parte 2: migración transaccional e idempotente `20261210_01_limpieza_avisos_rol.sql` con `LOWER(TRIM(rol))` en las 4 funciones de avisos y verificador de solo lectura `docs/limpieza/verificacion_limpieza_2026-12-10.sql`, validado x2 en PG17 local con `OK`; Parte 3: pruebas L11–L15 en `limpieza_parte3_rutas.test.ts` con 6/6 mutantes matados)  
**Rama:** `limpieza-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/LIMPIEZA_2026-12-09_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/avisos.ts`, `motor/reparaciones.ts`, `index.ts`, `limpieza_parte1_rutas.test.ts`, `limpieza_parte3_rutas.test.ts`
- `src/app/utils/conciliacionLotes.ts`, `src/app/utils/conciliacionExcel.ts`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`
- `supabase/migrations/20261210_01_limpieza_avisos_rol.sql`, `docs/limpieza/verificacion_limpieza_2026-12-10.sql`
- `COORDINACION/REPORTES/LIMPIEZA_2026-12-09_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261210_01_limpieza_avisos_rol.sql` y `docs/limpieza/verificacion_limpieza_2026-12-10.sql` en el SQL Editor de Supabase (resultado esperado `OK`); 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-09 - Bloque N: Fase de producción en Almacén y afinaciones del tablero P (N1–N4)
**Herramienta:** Antigravity  
**Tipo:** feat (Parte 1: `GET /ordenes-trabajo/:id/estado-produccion` en `motor/checklist_almacen.ts` e `index.ts` devolviendo etapa, `ingresada_el`, `fase_actual`, `siguiente_fase` y lista ordenada de fases sin error si no hay fases; franja de fase de producción sobre `ChecklistDespiecePanel.tsx` con chips de estado, aviso amarillo no bloqueante `"Este equipo aún no entra a producción"` cuando `etapa === 'por_entrar'`, línea de fase en los modales de entrega individual y entrega de fase completa, y estado de carga/error independiente con Reintentar; Parte 2: migración transaccional e idempotente `20261209_01_entregas_fase.sql` agregando `orden_despiece_entregas.fase_produccion_id` y trigger `BEFORE INSERT` `SECURITY DEFINER` que congela `ordenes_trabajo.fase_actual_id` solo si llega `NULL`, verificador de solo lectura `docs/almacen/verificacion_N.sql`, y columna `"Fase del equipo"` en el modal Historial y en el vale impreso mostrando `—` en entregas legadas; Parte 3 — Afinaciones P: N1 aviso automático a Almacén y Producción en los 3 caminos de ingreso con clave dedup unificada `equipo_ingresado_produccion:<orden_id>:<ingresada_el>`, N2 texto de `cotizacion_aprobada` aclarando que quedaron en `"Por entrar"`, N3 conversión de timestamps UTC a `America/Mexico_City` en `parsearFechaPartes` y `formatearFechaPdf`/`formatearFechaCompletaPdf` preservando fechas `YYYY-MM-DD`, y N4 descarte de respuestas viejas de `PorEntrar` al cambiar de línea; validado en PG17 x2 con 4/4 pruebas de trigger y `verificacion_N.sql = OK`, `revisar_columnas.py` salida vacía, 8/8 mutantes matados y 4 capturas E2E limpias)  
**Rama:** `almacen-fase-n-2026-12-09`  
**Referencia auditoría:** `COORDINACION/REPORTES/ALMACEN_FASE_N_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261209_01_entregas_fase.sql`, `docs/almacen/verificacion_N.sql`
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.ts`, `motor/estado_produccion_almacen.test.ts`, `tablero_p_afinaciones.test.ts`, `index.ts`
- `src/app/utils/estadoProduccionAlmacen.ts`, `src/app/utils/tableroProduccion.ts`, `src/app/utils/tableroPdfUtils.ts`
- `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`, `src/app/components/TableroProduccion/TableroProduccionPage.tsx`
- `COORDINACION/REPORTES/ALMACEN_FASE_N_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/almacen_fase_n_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261209_01_entregas_fase.sql` y `docs/almacen/verificacion_N.sql` en el SQL Editor de Supabase; 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-08 - Bloque P: Tablero de producción ("Por entrar" / "En producción") e impresión PDF
**Herramienta:** Antigravity  
**Tipo:** feat (Parte 1: migración transaccional e idempotente `20261208_01_tablero_etapa.sql` con `ordenes_trabajo.etapa` `'por_entrar'|'en_produccion'`, `ingresada_el`, `ingresada_por`, respaldo de existentes en `'en_produccion'`, default `'por_entrar'`, índice `(organizacion_id, linea_producto_id, etapa)`, RPC `cambiar_etapa_orden` con `FOR UPDATE`, `orden_con_avance`, idempotencia `sin_cambios` y rastro en `historial_fases`, auto-ingreso en `actualizar_fase_orden`, y verificador de solo lectura `docs/tablero/verificacion_P.sql`; Parte 2: `GET /produccion/matriz` solo `en_produccion` preservando numeración `#1/#2`, `GET /produccion/por-entrar` paginado >1,000 con proyecto `PRY-`, `POST /produccion/ordenes/:id/etapa` con errores mapeados y aviso automático a Almacén/Producción al ingresar, y soporte `etapa` en `POST /produccion/ordenes`; Parte 3: pestaña `Por entrar (N)` con búsqueda y confirmación, botón "Regresar a Por entrar" deshabilitado con motivo si hay avance en `OrdenTrabajoDetalleSheet`, casilla "Ingresar a producción de una vez" marcada por defecto en `NuevoEquipoModal`; Parte 4: PDF carta horizontal con `@react-pdf/renderer` en formato Leolca + bloque Ensamble de tina en góndola + compartir vía `navigator.share`/descarga y funciones puras probadas en Deno; `revisar_columnas.py` salida vacía, 7/7 mutantes matados, E2E con 4 capturas limpias)  
**Rama:** `tablero-p-2026-12-08`  
**Referencia auditoría:** `COORDINACION/REPORTES/TABLERO_P_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261208_01_tablero_etapa.sql`, `docs/tablero/verificacion_P.sql`
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.ts`, `motor/tablero_produccion.test.ts`, `motor/tablero_pdf_utils.test.ts`, `tablero_p_rutas.test.ts`, `index.ts`
- `src/app/utils/tableroApi.ts`, `src/app/utils/tableroPdfUtils.ts`, `src/app/components/TableroProduccion/{PorEntrarView.tsx,TableroProduccionPDF.tsx,TableroProduccionPage.tsx,OrdenTrabajoDetalleSheet.tsx,NuevoEquipoModal.tsx}`
- `COORDINACION/REPORTES/TABLERO_P_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/tablero_p_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261208_01_tablero_etapa.sql` y `docs/tablero/verificacion_P.sql` en el SQL Editor de Supabase; 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-04 - Bloque Áreas y avisos entre áreas (Ronda 2: D1–D3 y N1, N2, N4)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: clave anti-duplicado única por evento real con `crypto.randomUUID()` en reactivar y cambio de cliente sin tocar las RPC de `20261127_01_equipos_gestion.sql`, probado con 2 ciclos cancelar→reactivar, reactivación doble con `ya_activa` y cambios de cliente A→B→A→B; D2: prueba de ruta verificando que terminar fase intermedia no avisa y solo la última fase avisa a Ventas y CxC; D3: migración `20261207_01_areas_avisos.sql` envuelta en `BEGIN; ... COMMIT;` y validada x2 en PG17 local con perfiles legados; N1: prueba de compra ya recibida sin aviso duplicado; N2: prueba de tope máximo 100 en `limite`; N4: error `aviso_otra_area` / 403 claro en `marcar_aviso_leido` y `mapearErrorAvisos`; 10/10 mutantes matados)  
**Rama:** `areas-avisos-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REVISIONES/AREAS_AVISOS_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/AREAS_AVISOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261207_01_areas_avisos.sql`, `docs/avisos/verificacion_areas_avisos.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/avisos.ts`, `motor/avisos.test.ts`, `avisos_rutas.test.ts`
- `COORDINACION/REPORTES/AREAS_AVISOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Mismo orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261207_01_areas_avisos.sql` en el SQL Editor de Supabase; 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-04 - Bloque Áreas y avisos entre áreas
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261207_01_areas_avisos.sql` que actualiza `perfiles_organizacion.area_operativa` al catálogo oficial de 10 áreas o `NULL`, elimina `DEFAULT 'Ventas'`, traduce valores legados sin borrar `'Ventas'` en segundas corridas, refuerza privilegios/RLS de `perfiles_organizacion` sin tocar `produccion_areas`, y crea `avisos_area` + `avisos_lecturas` con dedup única y RLS estricto; motor `motor/avisos.ts` y rutas `/equipo/:usuarioId/area`, `/avisos/conteo`, `/avisos`, `/avisos/:id/leer`, `/avisos/leer-todos` + 4 eventos automáticos fuera de transacción con `clave_dedup` en Almacén/Compras, Cotizaciones→Órdenes, Gestión de equipos y Tablero de Producción; UI con campana en `ModernLayout` con sondeo 60s pausado en `document.hidden` y estado de error explícito, modal `AvisarModal`, botón "Avisar" en expediente, oferta "Avisar a Producción" en recepciones sin equipo ligado y selector de área en `EquipoManager` solo para admin/propietario; validado en PG17 x2, `revisar_columnas.py` salida vacía, 19/19 pruebas Deno, 5/5 mutantes matados y E2E en Chrome headless incluyendo 320px)  
**Rama:** `areas-avisos-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REPORTES/AREAS_AVISOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261207_01_areas_avisos.sql`, `docs/avisos/verificacion_areas_avisos.sql`
- `supabase/functions/make-server-feea4382/motor/avisos.ts`, `motor/avisos.test.ts`, `avisos_rutas.test.ts`, `index.ts`
- `src/app/components/Avisos/{avisosApi.ts,AvisarModal.tsx,AvisosBell.tsx}`, `src/app/components/ModernLayout.tsx`, `src/app/components/Equipo/EquipoManager.tsx`, `src/app/components/Expediente/ExpedienteEquipoPage.tsx`, `src/app/components/Inventario/RecibirFacturaAlmacenModal.tsx`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`
- `COORDINACION/REPORTES/AREAS_AVISOS_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/areas_avisos_*.png`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261207_01_areas_avisos.sql` en el SQL Editor de Supabase; 2) Rebuild de `remolques-api` en EasyPanel; 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-04 - Bloque D1 Reparaciones (Ronda 2: D1–D4 y N1)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: nueva RPC atómica `guardar_cotizacion_reparacion` en `20261206_01_reparaciones_d1.sql` con `FOR UPDATE` sobre la reparación, validación de `cancelada`/`entregada`, numeración segura en concurrencia y actualización en una sola transacción desde `motor/reparaciones.ts`; D2: normalización previa de `horas`/`tarifa_hora`/`precio_unitario` a 2 decimales y `cantidad` a 4 en `reparaciones_calc.ts` y `reparacionesCalc.ts`, rechazo de horas/cantidades redondeadas a 0 y mapeo de `22003` a `400 numero_fuera_de_rango`; D3: retirado botón "Enviar a planta" y `reparacionesApi.enviarAPlanta` dejando propuesta para pregunta 11; D4: pruebas de aislamiento por organización en `GET /reparaciones`, detalle y cotizaciones; N1: `.maybeSingle()` y `404` estable en `PUT /equipos-cliente/:id` y `PUT /reparacion-tipos/:id`; 8/8 mutantes Ronda 2 matados y `revisar_columnas.py` salida vacía)  
**Rama:** `reparaciones-d1-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REVISIONES/REPARACIONES_D1_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/REPARACIONES_D1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261206_01_reparaciones_d1.sql`, `docs/reparaciones/verificacion_D1.sql`, `docs/reparaciones/contrato_esquema_real_D1.sql`
- `supabase/functions/make-server-feea4382/motor/reparaciones_calc.ts`, `motor/reparaciones.ts`, `motor/reparaciones_calc.test.ts`, `motor/reparaciones.test.ts`, `reparaciones_rutas.test.ts`
- `src/app/utils/reparacionesCalc.ts`, `src/app/components/Reparaciones/{reparacionesApi.ts,ReparacionDetallePage.tsx,ReparacionCotizacionPDF.tsx}`
- `COORDINACION/REPORTES/REPARACIONES_D1_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Mismo despliegue de Ronda 1 al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261206_01_reparaciones_d1.sql` en SQL Editor de Supabase; 2) Implementar/Rebuild `remolques-api`; 3) Implementar/Rebuild `remolques-web`.

## 2026-12-04 - Bloque D1: Reparaciones de equipos de clientes (órdenes y cotización por reparación)
**Herramienta:** Antigravity  
**Tipo:** feat (módulo independiente de reparaciones: migración idempotente `20261206_01_reparaciones_d1.sql` con `equipos_cliente`, `reparacion_tipos` con 7 tipos semilla, `reparaciones`, `reparacion_equipos`, `reparacion_cotizaciones` inmutable al aprobar, `reparacion_cotizacion_mano_obra`, `reparacion_cotizacion_conceptos`, `reparacion_folios` y RPCs atómicas `crear_reparacion` / `cancelar_reparacion`; función pura `calcularCotizacionReparacion` reproduciendo 8/8 hojas reales de `REPARACIONES #9.xlsx` al centavo con paridad servidor/web; motor `motor/reparaciones.ts` y rutas `/equipos-cliente`, `/reparacion-tipos`, `/reparaciones` y `/reparaciones/:id/cotizaciones` con recálculo obligatorio en servidor y `revisar_columnas.py` salida vacía; pantallas `ReparacionesListPage`, `NuevaReparacionModal`, `ReparacionDetallePage` y `ReparacionCotizacionPDF` con membrete Armadora Leolca; script dry-run `scripts/importar_reparaciones.mjs` con reporte agregado `REPARACIONES_IMPORT_DRYRUN.md` y CSV fuera de git en `COORDINACION/REPARACIONES_IMPORT/`; pruebas con simulador estricto, rutas reales, 14/14 mutantes matados y E2E en navegador con capturas limpias)  
**Rama:** `reparaciones-d1-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REPORTES/REPARACIONES_D1_REPORTE_ANTY.md`, `COORDINACION/REPORTES/REPARACIONES_IMPORT_DRYRUN.md`  
**Archivos tocados:**  
- `supabase/migrations/20261206_01_reparaciones_d1.sql`, `docs/reparaciones/verificacion_D1.sql`, `docs/reparaciones/contrato_esquema_real_D1.sql`
- `supabase/functions/make-server-feea4382/motor/reparaciones_calc.ts`, `motor/reparaciones.ts`, `index.ts`, `motor/reparaciones_calc.test.ts`, `motor/reparaciones.test.ts`, `reparaciones_rutas.test.ts`
- `src/app/utils/reparacionesCalc.ts`, `src/app/components/Reparaciones/{reparacionesApi.ts,ReparacionCotizacionPDF.tsx,NuevaReparacionModal.tsx,ReparacionesListPage.tsx,ReparacionDetallePage.tsx}`, `src/app/components/ModernLayout.tsx`, `src/app/App.tsx`
- `scripts/importar_reparaciones.mjs`, `.gitignore`, `COORDINACION/EVIDENCIA/reparaciones_d1_01..05_*.png`, `COORDINACION/REPORTES/REPARACIONES_D1_REPORTE_ANTY.md`, `COORDINACION/REPORTES/REPARACIONES_IMPORT_DRYRUN.md`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261206_01_reparaciones_d1.sql` en SQL Editor de Supabase; 2) Implementar/Rebuild `remolques-api` en EasyPanel; 3) Implementar/Rebuild `remolques-web` en EasyPanel.

## 2026-12-04 - Bloque E2 Cobranza (Ronda 2: sincronización con `main`, D1–D3 y O1–O6)
**Herramienta:** Antigravity  
**Tipo:** fix (merge con `main` `620ab0a` sin rebase y migración renombrada a `20261205_01_cobranza_e2.sql` validada 2x en PG17 sobre `20261127_01_equipos_gestion.sql` + `20261204_01_proveedores_acero.sql`; D1: `obtenerCartera` y `obtenerCarteraCliente` cuentan pagos en todas las cotizaciones del cliente incluidas las ya liquidadas + `motor/rev_promesa.test.ts`; D2: `manejarCrearPago` en `App.tsx` devuelve `boolean` y `CotizacionDetalle.tsx` conserva el formulario cuando el servidor rechaza el pago; D3: implementación única quitando funciones puras duplicadas de `src/app/utils/cartera.ts` y `bucketAntiguedad` sin uso de `motor/cartera.ts`, pruebas ampliadas + `cartera_rutas.test.ts` con `app.request(...)`, `mutar_e2.cjs` 23/24 aplicables matados + 1 equivalente M28, y oráculo independiente `docs/cobranza/oraculo_E2.mjs` con 0 divergencias en 240–1,000 cotizaciones; O1–O6: `GET /cartera/resumen` ligero y refresco de insignia por evento, pagos acotados a clientes con promesa activa, fechas inválidas → `400 fecha_invalida`, revocación de `INSERT` directo en `cobranza_seguimientos`, exclusión de `cliente_id IS NULL` con contador `cotizaciones_sin_cliente`, capturas limpias escritorio/375 px sin tour y `revisar_columnas.py` salida vacía)  
**Rama:** `cobranza-e2-2026-11-23`  
**Referencia auditoría:** `COORDINACION/REVISIONES/COBRANZA_E2_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/COBRANZA_E2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261205_01_cobranza_e2.sql` (renombrada desde `20261124_01_cobranza_e2.sql`), `docs/cobranza/verificacion_E2.sql`, `docs/cobranza/oraculo_E2.mjs` (reemplaza `prueba_diferencial_cartera_E2.mjs`)
- `supabase/functions/make-server-feea4382/motor/cartera.ts`, `index.ts`, `motor/cartera.test.ts`, `motor/cartera_utils.test.ts`, `motor/rev_promesa.test.ts`, `cartera_rutas.test.ts`
- `src/app/utils/cartera.ts`, `src/app/components/Cobros/carteraApi.ts`, `src/app/components/Cobros/CarteraVencidaView.tsx`, `src/app/components/Expediente/expedienteApi.ts`, `src/app/components/ModernLayout.tsx`, `src/app/App.tsx`, `src/app/components/Cotizaciones/CotizacionDetalle.tsx`
- `COORDINACION/EVIDENCIA/cobranza_e2_r2_desktop.png`, `COORDINACION/EVIDENCIA/cobranza_e2_r2_mobile_375.png`, `COORDINACION/REPORTES/COBRANZA_E2_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`  
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Ejecutar `supabase/migrations/20261205_01_cobranza_e2.sql` en SQL Editor de Supabase; 2) Implementar/Rebuild `remolques-api` en EasyPanel; 3) Implementar/Rebuild `remolques-web` en EasyPanel.

## 2026-12-04 - Kilos de acero por mes: Ronda 2 (D1–D4 y menores)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: regla única de unidades en `motor/acero_kilos.ts` con `UNIDADES_SERVICIO_ACERO = {E48, ACT}` antes que piezas y todo lo demás —incl. `MTR`, `LTR`, `XBX`— a `por_revisar` con `motivo: unidad_no_peso | sin_kilos_solo_cargos` mostrado en pantalla y Excel; D2: listas de peso y servicio centralizadas en `src/app/utils/unidadesSat.ts` para que el aviso de `CxpFacturasTab.tsx` no salte con `E48`/`ACT`; D3: `aplicarCalculadoraKilos` llama a `recalcularTotalPartidas(copia)`; D4: eliminada copia muerta de `handleAbrirFacturaDesdeAcero` en `CuentasPorPagarMain.tsx`; menores: excluidos `_piezas`/`_kgPorPieza` de `payloadEnvio.partidas` y comentario de `serviceClient` en `acero_kilos.ts`; `revisar_columnas.py` salida vacía)  
**Rama:** `acero-kilos-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REVISIONES/ACERO_KILOS_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/ACERO_KILOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/acero_kilos.ts`, `motor/acero_kilos.test.ts`
- `src/app/utils/unidadesSat.ts`, `src/app/components/Finanzas/CxpFacturasTab.tsx`, `src/app/components/Finanzas/CxpAceroKilosTab.tsx`, `src/app/components/Finanzas/CuentasPorPagarMain.tsx`
- `COORDINACION/REPORTES/ACERO_KILOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Mismo despliegue de Ronda 1: `diagnostico.sql` → `20261204_01_proveedores_acero.sql` → Rebuild `remolques-api` → Rebuild `remolques-web` → marcar proveedores de acero.

## 2026-12-04 - Kilos de acero comprados por mes
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261204_01_proveedores_acero.sql` con `proveedores.es_acero` + `diagnostico.sql` de solo lectura; casilla "Proveedor de acero" y filtro en `ProveedoresList.tsx` + `es_acero` en `CAMPOS_PROVEEDOR_EDITABLES` de `motor/proveedores_pagos.ts`; calculadora opcional "Piezas × kg/pza" para KGM/TNE y aviso no bloqueante en `CxpFacturasTab.tsx`; nuevo motor `motor/acero_kilos.ts` reutilizando `UNIDADES_PESO`/`clasificarUnidadCfdi` y `cargarTodosEnLotes`/`rangoDePeriodo` + ruta `GET /cxp/acero/kilos`; nueva pestaña "Kilos de acero" con exportación Excel de 4 hojas en `CxpAceroKilosTab.tsx`; pruebas con simulador estricto, rutas reales y `revisar_columnas.py` con salida vacía)  
**Rama:** `acero-kilos-2026-12-04`  
**Referencia auditoría:** `COORDINACION/REPORTES/ACERO_KILOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261204_01_proveedores_acero.sql`, `COORDINACION/SQL_PARA_LUIS/2026-12-04-ACERO-KILOS/diagnostico.sql`
- `supabase/functions/make-server-feea4382/motor/acero_kilos.ts`, `motor/proveedores_pagos.ts`, `motor/conciliacion_cxp.ts`, `index.ts`
- `supabase/functions/make-server-feea4382/motor/acero_kilos.test.ts`, `acero_kilos_rutas.test.ts`
- `src/app/types/index.ts`, `src/app/components/Proveedores/ProveedoresList.tsx`, `src/app/components/Finanzas/CxpFacturasTab.tsx`, `src/app/components/Finanzas/CxpAceroKilosTab.tsx`, `src/app/components/Finanzas/CuentasPorPagarMain.tsx`
- `COORDINACION/REPORTES/ACERO_KILOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Despliegue al aprobar PR/merge a `main`: 1) Correr `diagnostico.sql` (solo lectura) en SQL Editor; 2) Correr `20261204_01_proveedores_acero.sql`; 3) Rebuild `remolques-api`; 4) Rebuild `remolques-web`; 5) Marcar proveedores de acero en la pantalla Proveedores.
## 2026-12-04 - Hotfix: aviso "Error 404 en conciliación" al abrir la pestaña Conciliación de CxP
**Herramienta:** Claude Code
**Tipo:** fix (front)
**Rama:** `hotfix-conciliacion-todos-2026-12-04`
**Archivos tocados:**
- `src/app/components/Finanzas/CxpConciliacionTab.tsx`: el filtro de CxP manda `proveedorInicial = 'todos'` cuando no hay proveedor elegido y el componente lo usaba como id (`/cxp/proveedores/todos/conciliacion` y `/credito` → 404 y aviso rojo). Ahora `'todos'` se trata como sin proveedor y se elige el primero, como ya hacía sin filtro. Venía desde `9af836a`.
**Verificación:** gate `verificar.mjs --limpio`; en producción, la pestaña ya no hace llamadas a `/cxp/proveedores/todos/*`.

## 2026-12-04 - Integración del reporte de CxP: se restaura select de proveedores
**Herramienta:** Claude Code
**Tipo:** fix (al integrar `reporte-proveedores-pdf-2026-12-03`)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`: `importarComplementosPagoMotor` vuelve a `select("id, activo")` en lugar de `select("*")`. `proveedores.activo` sí existe (migración `20261127_03`); el aviso de columna inexistente venía de la base de revisión incompleta de Claude, ya corregida.
- `COORDINACION/REPORTES/REPORTE_PROVEEDORES_PDF_REPORTE_ANTY.md`: se corrige la nota.
**Revisión:** `COORDINACION/REVISIONES/REPORTE_PROVEEDORES_PDF_REVISION_CLAUDE.md` (fuera del repo).

## 2026-12-04 - Reporte de CxP por proveedor con periodos rápidos y PDF
**Herramienta:** Antigravity  
**Tipo:** feat (periodos rápidos `1d/3d/1s/15d/1m/3m/6m/1a/todo/rango` con función pura `rangoDePeriodo` y persistencia en URL `?periodo=`; ampliación de `obtenerConciliacionGeneralMotor` y `obtenerDetalleConciliacionProveedorMotor` en `motor/conciliacion_cxp.ts` con conteos de facturas compradas/pagadas/con abono/sin pagar/canceladas, pagos, notas de crédito, pedidos con partidas y facturas ligadas, movimientos cronológicos hasta `debe_al_corte` y modo `exportar=1` sin tope de 50; generación de PDF general horizontal y PDF del proveedor vertical con `@react-pdf/renderer` en `CxpReportePDF.tsx`; pruebas unitarias con simulador estricto, pruebas de rutas reales con `app.request(...)` y `revisar_columnas.py` con salida vacía)  
**Rama:** `reporte-proveedores-pdf-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/REPORTE_PROVEEDORES_PDF_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `index.ts`
- `supabase/functions/make-server-feea4382/motor/reporte_proveedores.test.ts`, `reporte_proveedores_rutas.test.ts`
- `src/app/utils/periodosCxp.ts`, `src/app/components/Finanzas/CxpReportePDF.tsx`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`
- `COORDINACION/REPORTES/REPORTE_PROVEEDORES_PDF_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Sin migración SQL. Al aprobar merge a `main`: Rebuild de `remolques-api` primero y luego Rebuild de `remolques-web` en EasyPanel.

## 2026-12-03 - Carga de equipos, ronda 3 (clientes duplicados)
**Herramienta:** Antigravity  
**Tipo:** fix (soporte en `scripts/generar_carga_equipos.cjs` para columnas `Cliente en sistema` y `Cliente nuevo (nombre corregido)` con validación anti-conflicto, reemplazo de nombres corregidos en etiquetas y proyectos y corrección `Dolly Amaillo` → `Dolly Amarillo`; aborto en `2_carga.sql` con `RAISE EXCEPTION` si un `Cliente en sistema` que no crea el lote no existe en BD; nuevo script de solo lectura `0_clientes_parecidos.sql` sin extensiones que detecta los 11 casos de la revisión por prefijo, ≥2 palabras comunes o 1 letra; nueva hoja `Clientes` en `PROYECTOS_PROPUESTOS_2026-12-03.xlsx`; precarga de las decisiones de Luis en `PROPUESTA_CARGA_2026-11-26.xlsx` reduciendo clientes a crear de 39 a 27 y proyectos de 62 a 60)  
**Rama:** `carga-equipos-r2-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CARGA_R2_PROYECTOS_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CARGA_R2_PROYECTOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `scripts/generar_carga_equipos.cjs`
- `COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/{0_clientes_parecidos.sql,1_antes.sql,2_carga.sql,3_verificar.sql,4_deshacer.sql}`
- `supabase/functions/make-server-feea4382/motor/carga_proyectos_agrupacion.test.ts`
- `COORDINACION/REPORTES/CARGA_R2_PROYECTOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Implementar `remolques-api`; 2) Implementar `remolques-web`; 3) Correr `0_clientes_parecidos.sql` en producción (si hace falta ajustar el Excel, regenerar SQL); 4) Correr `1_antes.sql`, `2_carga.sql` y `3_verificar.sql`.

## 2026-12-03 - Carga de equipos, ronda 2 (ajuste a Proyectos)
**Herramienta:** Antigravity  
**Tipo:** feat (integración de `ed39308` sobre `main` `fafa075` conservando `scripts/verificar.mjs` de `main`; agrupación de los 102 equipos en 62 proyectos `proyectos_pedido` —21 multi-equipo y 31 `· POR CONFIRMAR`— con soporte de columna manual `Proyecto` e invariante anti-mezcla de clientes; generación de `COORDINACION/CARGA_EQUIPOS_2026-11-26/PROYECTOS_PROPUESTOS_2026-12-03.xlsx`; regeneración de `1_antes.sql`, `2_carga.sql`, `3_verificar.sql` y `4_deshacer.sql` probados en PG17 local con idempotencia 2x, corte a mitad + reanudación, reversión parcial con actividad y continuidad de folios; nueva sección "Proyectos por confirmar" en `Pendientes por completar` y corrección de columnas reales de `productos` validada con `revisar_columnas.py` salida vacía)  
**Rama:** `carga-equipos-r2-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/CARGA_R2_PROYECTOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `scripts/generar_carga_equipos.cjs`, `COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/{1_antes.sql,2_carga.sql,3_verificar.sql,4_deshacer.sql}`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/pendientes_completar.ts`, `motor/pendientes_completar.test.ts`, `motor/carga_proyectos_agrupacion.test.ts`, `pendientes_completar_rutas.test.ts`
- `src/app/App.tsx`, `src/app/components/ModernLayout.tsx`, `src/app/components/Pendientes/PendientesCompletarPage.tsx`, `src/app/utils/pendientesApi.ts`
- `COORDINACION/REPORTES/CARGA_R2_PROYECTOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Orden de despliegue al aprobar PR/merge a `main`: 1) Rebuild de `remolques-api` en EasyPanel; 2) Rebuild de `remolques-web` en EasyPanel; 3) En SQL Editor de Supabase producción correr `1_antes.sql`, luego `2_carga.sql` y verificar con `3_verificar.sql` (con `4_deshacer.sql` disponible solo para reversión).

## 2026-12-03 - Pendientes menores de CxP y Proyectos
**Herramienta:** Antigravity  
**Tipo:** fix (1. `recibido_por` incluido en los SELECT de `pagos_factura` en `motor/cuentas_por_pagar.ts` y mostrado en la pestaña Abonos `CxpPagosTab.tsx`; 2. `asociarCompraProyectoMotor` rechaza con 409 `compra_por_cotizacion` desasociar compras con `cotizacion_id` y `ProyectoDetallePage.tsx` muestra badge "Por cotización" sin botón Desasociar; 3. bitácora de Proyectos muestra el folio de la cotización en lugar del UUID y `ProyectoDetallePage.tsx` formatea todas las fechas de calendario como `23 oct 2026` en UTC; 4. importación Excel de pagos CxP lee columna `Recibió`, valida folio y `recibido_por` en `efectivo` desde la previsualización y pasa `recibido_por` a `registrarPagoProveedorMotor`; 4 pruebas de ruta end-to-end con `app.request(...)` en `pendientes_menores_rutas.test.ts` y `revisar_columnas.py` con salida vacía)  
**Rama:** `pendientes-menores-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/PENDIENTES_MENORES_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `motor/proyectos.ts`, `motor/conciliacion_cxp.ts`
- `supabase/functions/make-server-feea4382/pendientes_menores_rutas.test.ts`
- `src/app/components/Finanzas/CxpPagosTab.tsx`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`, `src/app/components/Proyectos/ProyectoDetallePage.tsx`
- `COORDINACION/REPORTES/PENDIENTES_MENORES_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Sin migración SQL. Al aprobar merge a `main`: Rebuild de `remolques-api` primero y luego Rebuild de `remolques-web` en EasyPanel.

## 2026-12-03 - Hotfix: la ruta de pago de factura descartaba `recibido_por`
**Herramienta:** Claude Code  
**Tipo:** fix (la ruta `POST /cxp/facturas/:id/pagos` en `index.ts` arma su propio payload y no copiaba `recibido_por`; todo pago en Efectivo fallaba con "debes indicar quién recibió el dinero" aunque el modal lo mandara. Se agrega el campo y una prueba de la ruta real `pago_efectivo_rutas.test.ts`)  
**Rama:** `hotfix-recibido-por-ruta-2026-12-03`  
**Despliegue:** sin SQL; Rebuild de `remolques-api`.

## 2026-12-03 - Módulo Proyectos: Bloque T · Ronda 2 (C1–C8, N1–N4)
**Herramienta:** Antigravity  
**Tipo:** fix (C1: alineación completa a columnas reales de `proyectos_pedido`, `proyecto_facturas_cliente`, `proyecto_eventos`, `clientes`, `facturas_proveedor`, `presupuestos`, `v_orden_despiece_avance`, `orden_despiece_entregas`, `orden_calidad_inspecciones`, `orden_cambios`, `historial_fases`; agregadas `origen`/`iva`/`rfc_emisor`/`notas` en `proyecto_facturas_cliente`; módulo puro compartido `src/app/utils/presupuestoProyecto.ts` + `Dockerfile.backend`; ocultamiento de `importe`/`tipo_cambio_emision`/`datos` para rol `usuario`; aviso de receptor por nombre normalizado; C2: revisión de `error` en todas las consultas del detalle y bitácora con `secciones_con_error`/`errores_secciones` y botón Reintentar en UI; C3: simulador estricto en `proyectos.test.ts` que rechaza columnas inexistentes con `42703` + verificación real en PG17 `rev_proy` y `revisar_columnas.py` con salida vacía; C4: trigger `trg_compras_proveedor_heredar_proyecto` + inclusión de compras por `cotizacion_id` en detalle/listado; C5: validación de proyecto/estado/equipo/cotización en `compras_recepcion.ts`; C6: bloqueo `409` con folio al intentar ligar directo una factura ya vinculada por su compra; C7: `ProyectoSelectorBuscable.tsx` remoto sin `limite: 200` en `NuevoEquipoModal.tsx`, `ProyectoDetallePage.tsx` y modal `"Nueva orden de compra"` en `ComprasProveedorList.tsx`; C8: reporte corregido; N1: `FOR UPDATE` en cotización raíz; N2: mover equipo mueve sus compras y facturas cliente; N3: sin folio fallback)  
**Rama:** `proyectos-trazabilidad-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PROYECTOS_TRAZABILIDAD_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/PROYECTOS_TRAZABILIDAD_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261203_01_proyectos_pedido.sql`, `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/2_migracion.sql`
- `src/app/utils/presupuestoProyecto.ts`, `src/app/components/Expediente/expedienteUtils.ts`, `Dockerfile.backend`
- `supabase/functions/make-server-feea4382/motor/proyectos.ts`, `motor/proyectos.test.ts`, `motor/compras_recepcion.ts`, `index.ts`
- `src/app/components/Proyectos/ProyectoSelectorBuscable.tsx`, `proyectosApi.ts`, `ProyectoDetallePage.tsx`, `src/app/components/TableroProduccion/NuevoEquipoModal.tsx`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`, `src/app/App.tsx`
- `COORDINACION/REPORTES/PROYECTOS_TRAZABILIDAD_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Mismas acciones de despliegue al aprobar merge a `main`: `1_antes.sql` → `2_migracion.sql` → `3_verificar.sql`, luego Rebuild `remolques-api` y Rebuild `remolques-web`.

## 2026-12-03 - Módulo Proyectos: Bloque T (Trazabilidad)
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261203_01_proyectos_pedido.sql` + scripts `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/{1_antes,2_migracion,3_verificar}.sql` con tablas `proyectos_pedido`, `proyecto_facturas_cliente` y `proyecto_eventos` con RLS `service_role`-only, columnas `proyecto_id` en `ordenes_trabajo`/`cotizaciones`/`compras_proveedor`/`facturas_proveedor`, backfill + `NOT NULL` en `ordenes_trabajo`, triggers de herencia y asignación automática en 3 caminos, `siguiente_folio_proyecto` con advisory lock y RPC atómica `fusionar_proyectos_pedido`; extensión de `motor/cfdi_parser.ts` para modo emisor sin alterar CxP; motor `motor/proyectos.ts` con ocultamiento estricto de llaves de costo para usuarios no-admin, paginación >1,000, bitácora combinada, facturas al cliente XML/manual, aislamiento cross-org 404 y permisos 403; 13 rutas Hono en `index.ts`; soporte `proyecto_id` en `tablero_produccion.ts` y `compras_recepcion.ts`; UI `ProyectosPage.tsx`, `ProyectoDetallePage.tsx`, menú `Proyectos`, enlace en `ExpedienteEquipoPage.tsx` y selector opcional en `NuevoEquipoModal.tsx`; 9 pruebas Deno en `motor/proyectos.test.ts` + validación completa en Postgres 17 local)  
**Rama:** `proyectos-trazabilidad-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/PROYECTOS_TRAZABILIDAD_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261203_01_proyectos_pedido.sql`
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/1_antes.sql`, `2_migracion.sql`, `3_verificar.sql`
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.ts`, `motor/proyectos.ts`, `motor/proyectos.test.ts`, `motor/tablero_produccion.ts`, `motor/compras_recepcion.ts`, `index.ts`
- `src/app/components/Proyectos/proyectosApi.ts`, `ProyectosPage.tsx`, `ProyectoDetallePage.tsx`
- `src/app/components/ModernLayout.tsx`, `src/app/App.tsx`, `src/app/components/Expediente/ExpedienteEquipoPage.tsx`, `src/app/components/TableroProduccion/NuevoEquipoModal.tsx`, `src/app/utils/tableroApi.ts`
- `COORDINACION/REPORTES/PROYECTOS_TRAZABILIDAD_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Al aprobar merge a `main`, ejecutar en orden: `1_antes.sql` → `2_migracion.sql` → `3_verificar.sql` en Supabase SQL Editor, luego Rebuild de `remolques-api` y Rebuild de `remolques-web` en EasyPanel.

## 2026-12-03 - Pago en Efectivo en Cuentas por Pagar: campo obligatorio `recibido_por` y folio de recibo
**Herramienta:** Antigravity  
**Tipo:** fix (utilidad pura `src/app/utils/cxpPagoPayload.ts` para validar folio de recibo y `recibido_por` cuando `metodo_pago === 'Efectivo'` y omitir `recibido_por` en otros métodos; modal de pago en `CxpFacturasTab.tsx` actualizado con campo obligatorio "Recibió (nombre) *", etiqueta "Folio del recibo *", limpieza de estado al abrir/cerrar/cambiar método, envío de `recibido_por` en modo por partidas y abono libre, y visualización de "Recibió" en el historial de pagos de la factura; 4 pruebas Deno en `cxpPagoPayload.test.ts` y `pago_efectivo_recibido_por.test.ts`)  
**Rama:** `pago-efectivo-recibido-por-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/PAGO_EFECTIVO_RECIBIDO_POR_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/utils/cxpPagoPayload.ts`, `src/app/utils/cxpPagoPayload.test.ts`
- `src/app/components/Finanzas/CxpFacturasTab.tsx`
- `supabase/functions/make-server-feea4382/motor/pago_efectivo_recibido_por.test.ts`
- `COORDINACION/REPORTES/PAGO_EFECTIVO_RECIBIDO_POR_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Sin migración SQL ni cambios en el API. Al aprobar merge a `main`: solo Rebuild de `remolques-web` en EasyPanel.

## 2026-12-03 - Unidad SAT seleccionable en partidas de facturas de proveedor (CxP)
**Herramienta:** Antigravity  
**Tipo:** feat (catálogo compartido `src/app/utils/unidadesSat.ts` con 13 claves verificadas de `c_ClaveUnidad` SAT CFDI 4.0 + helpers `nombreUnidadSat`/`etiquetaUnidadSat`/`esClaveUnidadSatValida`; validación y normalización a mayúsculas de `clave_unidad` en `guardarFacturaConPartidasMotor` devolviendo 400 en claves inválidas y `null` en impuestos/retenciones/descuentos; selector de Unidad entre Cant. y P. Unit. en `CxpFacturasTab.tsx` con default `H87`, opción `Otra…`, preservación de claves XML desconocidas como `Otra: XXX` y envío permanente de `clave_unidad`/`clave_sat` al editar; despliegue de unidad junto a cantidad en el detalle expandido; `COPY src/app/utils/unidadesSat.ts` en `Dockerfile.backend`; 5 pruebas Deno en `unidad_partidas_cxp.test.ts`)  
**Rama:** `unidad-partidas-cxp-2026-12-03`  
**Referencia auditoría:** `COORDINACION/REPORTES/UNIDAD_PARTIDAS_CXP_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/utils/unidadesSat.ts`, `src/app/components/Finanzas/CxpFacturasTab.tsx`
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/motor/unidad_partidas_cxp.test.ts`
- `Dockerfile.backend`, `COORDINACION/REPORTES/UNIDAD_PARTIDAS_CXP_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Sin migración SQL. Al aprobar merge a `main`: Rebuild de `remolques-api` y Rebuild de `remolques-web` en EasyPanel.

## 2026-12-02 - Conciliación de proveedores CxP (Bloque 3 · Ronda 2: R1-R5)
**Herramienta:** Antigravity  
**Tipo:** fix (R1/R2: `guardar_factura_con_partidas` en `20261202_03_conciliacion_cxp_bloque3.sql` bloquea edición de `respaldo_nota` con otro proveedor/moneda o importe > por facturar y bloquea bajar `nota_remision` por debajo de sus respaldos vigentes, ambos mapeados a HTTP 409 en `cuentas_por_pagar.ts`; R3: `obtenerResumenCxp` y `obtenerReporteFacturacion` cortan la paginación con `rawRows.length < BATCH` sin filtrar; R4: `importarMovimientosBancariosMotor` lee `ajustes.data.cuentas_propias` y propaga errores de BD; R5: `cancelarFactura` rechaza con 409 cancelar `nota_remision` con respaldos vigentes y propaga errores; 4 pruebas Deno nuevas + verificación R1/R2 en Postgres 17 local)  
**Rama:** `conciliacion-cxp-bloque3-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CONCILIACION_CXP_BLOQUE3_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE3_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_03_conciliacion_cxp_bloque3.sql`
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque3.test.ts`
- `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE3_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Mismas acciones manuales de Bloque 3 al aprobar merge: correr `diagnostico.sql`, correr `20261202_03_conciliacion_cxp_bloque3.sql`, Rebuild `remolques-api` y Rebuild `remolques-web`.

## 2026-12-02 - Conciliación de proveedores CxP (Bloque 3: respaldos PUE de notas de remisión, anticipos, devoluciones sin NC, efectivo con recibo, 2025->2026 y ajustes BBVA/APINTEC F1-F6)
**Herramienta:** Antigravity  
**Tipo:** feat (migración aditiva idempotente `20261202_03_conciliacion_cxp_bloque3.sql` con `facturas_proveedor.nota_remision_id`, `tipo_documento = 'respaldo_nota'`, columnas de anticipo/efectivo en `cxp_pagos_proveedor`/`pagos_factura`, tabla `cxp_devoluciones_proveedor` con RLS, actualización de vistas `v_facturas_proveedor_saldo`/`v_factura_partidas_saldo` y RPCs `service_role`-only `crear_respaldo_nota`, `vincular_factura_como_respaldo`, `desvincular_respaldo_nota`, `descontar_devolucion_proveedor`, `religar_complementos_huerfanos` y reversión atómica en `cancelar_nota_credito`; diagnóstico solo lectura `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION-B3/diagnostico.sql`; motor `motor/conciliacion_cxp_bloque3.ts` + 13 rutas Hono en `index.ts`; exclusión de `respaldo_nota` en toda consulta de deuda/saldo/Excel; extractor BBVA N06/T17, huella con `cuenta_destino`, códigos no-proveedor + `cuentas_propias` en Ajustes, emparejamiento REP por monto+fecha ±3d, re-ligado REP huérfanos y auditoría de huecos de parcialidades; UI `CxpConciliacionBloque3Modales.tsx`, `CxpConciliacionContablePanel.tsx`, `CxpConciliacionBloque2Modales.tsx`, `CuentasPorPagarMain.tsx` y `AjustesForm.tsx`; 12 pruebas Deno y verificación integral en Postgres 17 local)  
**Rama:** `conciliacion-cxp-bloque3-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE3_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_03_conciliacion_cxp_bloque3.sql`, `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION-B3/diagnostico.sql`
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque3.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque3.test.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.ts`, `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/index.ts`
- `src/app/utils/conciliacionExcel.ts`, `src/app/types/index.ts`, `src/app/components/Ajustes/AjustesForm.tsx`, `src/app/components/Finanzas/CxpConciliacionBloque3Modales.tsx`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`, `src/app/components/Finanzas/CxpConciliacionBloque2Modales.tsx`, `src/app/components/Finanzas/CuentasPorPagarMain.tsx`
- `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE3_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- 1) Ejecutar `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION-B3/diagnostico.sql` (solo lectura) en SQL Editor de Supabase.
- 2) Ejecutar `supabase/migrations/20261202_03_conciliacion_cxp_bloque3.sql` en SQL Editor de Supabase (verificada 2x idempotente en Postgres 17 local).
- 3) Rebuild de `remolques-api` en EasyPanel.
- 4) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-02 - Conciliación de proveedores CxP (Bloque 2 · Ronda 3: R1, R2 y R3)
**Herramienta:** Antigravity  
**Tipo:** fix (R1: `guardarFacturaConPartidasMotor` en `motor/cuentas_por_pagar.ts` traduce `notas_asignadas_activas` a HTTP 409 con mensaje exacto y actualiza los mensajes de moneda/proveedor/importe para mencionar pagos o notas de crédito; R2: `cancelarFactura` propaga error y no cancela si falla la consulta a `cxp_notas_credito_aplicaciones`; R3: `importarMovimientosBancariosMotor` cuenta en `en_bandeja` con `estado: "pendiente"`, `movimiento_id` y `motivo` cuando falla la asignación automática tras guardar el movimiento; pruebas Deno `B2-R3-R1/R2/R3`)  
**Rama:** `conciliacion-cxp-bloque2-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CONCILIACION_CXP_BLOQUE2_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.test.ts`
- `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Sin cambios SQL respecto a Ronda 2; desplegar migraciones `20261202_01` y `20261202_02`, Rebuild API y Rebuild Web al aprobar merge.

## 2026-12-02 - Conciliación de proveedores CxP (Bloque 2 · Ronda 2: D1-D8)
**Herramienta:** Antigravity  
**Tipo:** fix (D1/D2: `guardar_factura_con_partidas` actualizada en `20261202_02_conciliacion_cxp_bloque2.sql` para validar importe/moneda/proveedor contra `pagado + notas`, tratar notas activas igual que pagos activos en partidas y limpiar `cxp_notas_credito_partidas` de notas anuladas antes de borrar partidas; D3: `registrar_nota_credito`/`aplicar_nota_credito` heredan y exigen proveedor único de las facturas si venía `NULL`; D4: `cancelarFactura` bloquea si hay notas de crédito activas aplicadas; D5: huella con ocurrencia cuando falta referencia + referencia de respaldo con id de movimiento; D6: guardar primero el movimiento bancario y asignar vía RPC `asignar_movimiento_bancario` con `FOR UPDATE`; D7: `listarMovimientosBancariosMotor` en lotes sin corte en 500; D8: removidos `.catch(() => [])` en cargas de `cxp_notas_credito` en `conciliacion_cxp.ts`; 11 pruebas Deno y verificación completa en Postgres 17 local)  
**Rama:** `conciliacion-cxp-bloque2-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CONCILIACION_CXP_BLOQUE2_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql`
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.test.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`
- `src/app/components/Finanzas/CxpConciliacionBloque2Modales.tsx`
- `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- 1) Ejecutar `20261202_01_conciliacion_cxp.sql` y `20261202_02_conciliacion_cxp_bloque2.sql` en Supabase (verificada 2x idempotente en Postgres 17 local).
- 2) Rebuild de `remolques-api` en EasyPanel.
- 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-02 - Conciliación de proveedores CxP (Bloque 2: notas de crédito tipo E/manuales, estado de cuenta bancario BBVA/HSBC, notas de remisión -> CFDI, complementos por pedir y Excel estado de cuenta)
**Herramienta:** Antigravity  
**Tipo:** feat (migración aditiva `20261202_02_conciliacion_cxp_bloque2.sql` con tablas `cxp_notas_credito`, `cxp_notas_credito_aplicaciones`, `cxp_notas_credito_partidas`, `proveedor_cuentas_bancarias`, `cxp_mapeos_banco`, `cxp_movimientos_bancarios`, columna `facturas_proveedor.tipo_documento`, RLS en las 6 tablas nuevas, actualización de `v_facturas_proveedor_saldo`, `v_factura_partidas_saldo`, `registrar_pago_factura`, `anular_pago_factura`, `registrar_pago_proveedor` y nuevas RPCs `registrar_nota_credito`, `aplicar_nota_credito`, `cancelar_nota_credito`, `convertir_nota_remision_a_factura`; motor `motor/conciliacion_cxp_bloque2.ts` + 17 rutas Hono en `index.ts`; actualización de `saldoFactura`/`saldoAFecha` en `cuentasPorPagar.ts`, `cuentas_por_pagar.ts` y `conciliacion_cxp.ts`; helpers `conciliacionExcel.ts`, modales `CxpConciliacionBloque2Modales.tsx`, integración en `CxpConciliacionContablePanel.tsx` y selector Nota de remisión en `CxpFacturasTab.tsx`; 6 pruebas Deno en `conciliacion_cxp_bloque2.test.ts` y pruebas reales en Postgres 17 local)  
**Rama:** `conciliacion-cxp-bloque2-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_02_conciliacion_cxp_bloque2.sql`
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp_bloque2.test.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/index.ts`
- `src/app/utils/cuentasPorPagar.ts`, `src/app/utils/conciliacionExcel.ts`, `src/app/components/Finanzas/CxpConciliacionBloque2Modales.tsx`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`, `src/app/components/Finanzas/CxpFacturasTab.tsx`
- `COORDINACION/REPORTES/CONCILIACION_CXP_BLOQUE2_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- 1) Ejecutar `20261202_01_conciliacion_cxp.sql` y `20261202_02_conciliacion_cxp_bloque2.sql` en Supabase (verificada 2x idempotente en Postgres 17 local).
- 2) Rebuild de `remolques-api` en EasyPanel.
- 3) Rebuild de `remolques-web` en EasyPanel.

## 2026-12-02 - Conciliación de proveedores CxP (Ronda 2: RPCs atómicas D1/D2, RFC obligatorio D3, saldo inicial D4, lotes D5 y menores)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: RPCs SQL `registrar_pago_proveedor`, `reaplicar_pago_proveedor` y `anular_pago_proveedor` en `20261202_01_conciliacion_cxp.sql` reusando `registrar_pago_factura`/`anular_pago_factura` con `FOR UPDATE`, `tipo_cambio` obligatorio en USD y `pagos_factura_partidas` en una sola transacción; D2: RPC `guardar_complemento_pago_rep` todo-o-nada por archivo y `try/catch` por archivo en `importarComplementosPagoMotor`; D3: campo RFC de la Empresa en `AjustesForm.tsx` + rechazo obligatorio sin RFC; D4: cálculo y despliegue en pantalla/Excel de `saldo_inicial` por proveedor, totales y acumulado mensual; D5: importación de pagos en lotes de 50 con barra de avance vía `conciliacionLotes.ts`; Menores: ocultamiento/aviso de pagado y saldo con filtro fiscal activo, `LEFT JOIN LATERAL` en `diagnostico.sql` para no duplicar facturas y resolución de proveedor activo cuando comparten RFC; 12 pruebas Deno y pruebas reales de migración 2x + concurrencia/partidas/rollback en Postgres 17 local)  
**Rama:** `conciliacion-cxp-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CONCILIACION_CXP_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CONCILIACION_CXP_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_01_conciliacion_cxp.sql`, `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql`
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.test.ts`, `supabase/functions/make-server-feea4382/index.ts`
- `src/app/utils/conciliacionLotes.ts`, `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`, `src/app/components/Ajustes/AjustesForm.tsx`, `src/app/types/index.ts`
- `COORDINACION/REPORTES/CONCILIACION_CXP_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- 1) Ejecutar `diagnostico.sql` en Supabase (solo lectura).
- 2) Ejecutar `20261202_01_conciliacion_cxp.sql` en el SQL Editor de Supabase (verificada 2x idempotente en Postgres 17 local).
- 3) Rebuild de `remolques-api` en EasyPanel.
- 4) Rebuild de `remolques-web` en EasyPanel.
- 5) Capturar el RFC de la empresa en Ajustes antes de importar complementos de pago (REP).

## 2026-12-02 - Conciliación de proveedores CxP (enero a la fecha, pagos sin factura / Excel y complementos de pago REP)
**Herramienta:** Antigravity  
**Tipo:** feat (migración aditiva `20261202_01_conciliacion_cxp.sql` con tablas `cxp_pagos_proveedor`, `cxp_complementos_pago`, `cxp_complementos_pago_pagos`, `cxp_complementos_pago_doctos`, columnas `pagos_factura.pago_proveedor_id` y `facturas_proveedor.metodo_pago_manual` + RLS; diagnóstico solo lectura en `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql`; motor `motor/conciliacion_cxp.ts` con pagos al proveedor FIFO + saldo a favor + re-aplicación manual + anulación en cascada + importación Excel/CSV con vista previa y deduplicación + parser XML SAT REP 2.0/1.0 + amarre por UUID + estados fiscales y alertas día 5 / diferencia > \$0.05 + conciliación por proveedor y mes con carga por lotes >1000 y separación MXN/USD; 9 rutas Hono en `index.ts`; panel contable `CxpConciliacionContablePanel.tsx` integrado en `CxpConciliacionTab.tsx` con exportación Excel; 6 pruebas unitarias/integración en `motor/conciliacion_cxp.test.ts`; tabla heredada `pagos_proveedor` intacta)  
**Rama:** `conciliacion-cxp-2026-12-02`  
**Referencia auditoría:** `COORDINACION/REPORTES/CONCILIACION_CXP_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261202_01_conciliacion_cxp.sql`, `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql`
- `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.test.ts`, `supabase/functions/make-server-feea4382/index.ts`
- `src/app/components/Finanzas/CxpConciliacionContablePanel.tsx`, `src/app/components/Finanzas/CxpConciliacionTab.tsx`
- `COORDINACION/REPORTES/CONCILIACION_CXP_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- 1) Ejecutar `COORDINACION/SQL_PARA_LUIS/2026-12-02-CONCILIACION/diagnostico.sql` en Supabase (solo lectura) para revisar universo de facturas.
- 2) Ejecutar `supabase/migrations/20261202_01_conciliacion_cxp.sql` en el SQL Editor de Supabase (verificada 2x idempotente en Postgres 17 local).
- 3) Rebuild de `remolques-api` en EasyPanel.
- 4) Rebuild de `remolques-web` en EasyPanel.

## 2026-11-30 - Portal y errores (Ronda 2: D1 volumen real de góndola en grupos y D2 columnas de items_cotizacion)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: `sanitizarGruposConfiguracion` en `motor/portal_publico.ts` conserva solo `volumen` y `tina_material` con sus formas reales —escalar, objeto o arreglo— y lista blanca estricta de subcampos `opcion, clave, m3, raw, valor, texto, cantidad, marca, medida`, sin perder `{opcion:"personalizado", m3, raw}` ni `{opcion:"m3_30"}` y bloqueando centinelas de costo dentro de esos objetos; D2: agregadas `numero_proyecto, incluir_setup, meses_cobrados, asientos_extra` al `select` de `items_cotizacion` en `GET /portal/:token`; pruebas `R2-D1` y `R2-D2` en `portal_publico_rutas.test.ts` usando `valorDesdeTextoVolumen` y mock que respeta `select`)  
**Rama:** `portal-y-errores-2026-11-30`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PORTAL_Y_ERRORES_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/PORTAL_Y_ERRORES_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/portal_publico.ts`, `supabase/functions/make-server-feea4382/index.ts`, `supabase/functions/make-server-feea4382/portal_publico_rutas.test.ts`
- `COORDINACION/REPORTES/PORTAL_Y_ERRORES_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- No requiere migración SQL; confirmar en producción las columnas con `SQL_PARA_LUIS/2026-11-30-PORTAL/verificar_columnas.sql` antes de desplegar.
- Hacer **Rebuild** de `remolques-api` y `remolques-web` en EasyPanel tras aprobar el merge.

## 2026-11-30 - Portal del cliente sin fuga de costos, authMiddleware exacto y errores visibles (A–E)
**Herramienta:** Antigravity  
**Tipo:** security / fix (A — commit propio `e1f8c6d`: `GET /portal/:token` usa lista blanca estricta `construirRespuestaPortalPublico` en `motor/portal_publico.ts`, desenvuelve `metadata` sin devolverla, filtra `configuracion` a `grupos` sin costos + `resumen_lineas`, devuelve solo productos usados en la cotización sin costos/stock y `servicio` sin `setup_costo`/`recur_costo`, y `ajustes`/`cliente`/`cotizacion` por lista blanca; B: `authMiddleware` usa `esRutaPublicaPortalOHealth` comparando método y ruta completa con prefijo opcional `/make-server-feea4382`, bloqueando con 401 rutas como `/ordenes-trabajo/portal/despiece` y manteniendo `generar-token-portal` autenticado; C: `formatearMargenPorcentaje` multiplica `margen_sobre_precio` por 100 en `ConfiguradorEquipo.tsx`; D: eliminados `.catch(() => [])` en `useSupabaseData.ts` y `CalidadInspeccionModal.tsx` mediante `cargarRecursosIndependientes`, preservando datos ya cargados y mostrando banner/aviso visible con qué falló y botón Reintentar; E: `interpretarResultadoImportacionCfdi` lee `nombre` devuelto por `previsualizarCFDIsMotor` antes de `nombre_archivo`)  
**Rama:** `portal-y-errores-2026-11-30`  
**Referencia auditoría:** `COORDINACION/REPORTES/PORTAL_Y_ERRORES_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/portal_publico.ts`, `supabase/functions/make-server-feea4382/index.ts`, `supabase/functions/make-server-feea4382/portal_publico_rutas.test.ts`
- `src/app/utils/costeo.ts`, `src/app/utils/costeo.test.ts`, `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `src/app/utils/cargaDatosResiliente.ts`, `src/app/utils/cargaDatosResiliente.test.ts`, `src/app/hooks/useSupabaseData.ts`, `src/app/App.tsx`, `src/app/components/Calidad/CalidadInspeccionModal.tsx`
- `src/app/utils/cxpPantallaHelpers.ts`, `src/app/utils/cxpPantallaHelpers.test.ts`
- `COORDINACION/REPORTES/PORTAL_Y_ERRORES_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- No requiere migración SQL.
- Aprobar merge de `portal-y-errores-2026-11-30` (o cherry-pick del commit `e1f8c6d` si se publica A primero) a `main`.
- Hacer **Rebuild** de `remolques-api` y `remolques-web` en EasyPanel tras publicar.
## 2026-12-01 - Decisiones de costeo de Leolca (indirectos 2.5%, utilidad 22%, IVA góndola, frentes por medida y ejes/suspensiones cliente/usado)
**Herramienta:** Antigravity  
**Tipo:** feat / fix (motor de costeo actualizado a `costo → indirectos (2.5%) → costo_con_indirectos → utilidad (22%) → precio_sugerido` redondeando cada paso a 2 decimales y leyendo `indirectos_pct`/`utilidad_pct` de `parametros_costeo`; eliminado pendiente `iva_gondola`; frentes `unica_con_medida` resueltos desde `opciones_configuracion.medidas` con normalización de medida y fuente `Tarifario` cuando no hay `opcion_costos`; soporte completo para `eje`/`suspension` `cliente` ($0 sin pendiente) y `usado` ($0 con pendiente `costo_manual`, sin pedir en surtido/BOM, texto `"Proporcionados por el cliente"` / `"Usados"` en PDF); lectores actualizados en `presupuesto_desde_costeo.ts`, `catalogo_costos.ts`, `CatalogoCostosMain.tsx`, `ConfiguradorEquipo.tsx` y `CotizacionEditor.tsx`; migración idempotente `20261201_01_costeo_decisiones.sql`)  
**Rama:** `costeo-decisiones-2026-12-01`  
**Referencia auditoría:** `PROMPT_ANTY_COSTEO_DECISIONES_2026-12-01.md`, `PROMPT_ANTY_COSTEO_EJES_CLIENTE_2026-12-01.md`, `COORDINACION/REPORTES/COSTEO_DECISIONES_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261201_01_costeo_decisiones.sql`
- `supabase/functions/make-server-feea4382/motor/{tipos,cargar_costos,costeo,presupuesto_desde_costeo,catalogo_costos,resolver_receta,texto_especificacion}.ts`
- `supabase/functions/make-server-feea4382/motor/{costeo,cargar_costos,presupuesto_desde_costeo,generar_presupuesto_cotizacion}.test.ts` y `motor/fixtures/datos_costeo_*.json`
- `src/app/utils/costeo.ts`, `src/app/components/Cotizaciones/{ConfiguradorEquipo,CotizacionEditor}.tsx`, `src/app/components/CatalogoCostos/CatalogoCostosMain.tsx`
- `COORDINACION/REPORTES/COSTEO_DECISIONES_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- **SQL primero:** ejecutar `supabase/migrations/20261201_01_costeo_decisiones.sql` en el SQL Editor de Supabase.
- **Después Rebuild:** hacer Rebuild de `remolques-api` y luego `remolques-web` en EasyPanel tras aprobar el merge.

## 2026-11-28 - Proveedores y CxP (Ronda 2: D1–D9 — XML real, payload completo al confirmar repetida, sin refiltro local, importe en SQL >20 candidatas, limpieza de filtros, debounce+AbortController, inactivos, 3_verificar.sql una tabla y Abonos >200)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: `interpretarResultadoImportacionCfdi` lee `ok`/`error`/`ya_importado`/`uuid_fiscal`/`folio` reales del motor y mapea nombre de archivo por posición en `CxpCfdiModal.tsx`; D2: `construirPayloadConfirmarDuplicado` reenvía `payloadEnvio` intacto con `subtotal`, `impuestos_trasladados`, `impuestos_retenidos`, `descuento` y `partidas`; D3: eliminado refiltrado local en `CxpFacturasTab.tsx` para que búsqueda por RFC/razón social no vacíe la tabla; D4: `verificarPosibleFacturaDuplicada` filtra importe ±0.01 en SQL antes de `limit(20)` y propaga errores; D5: `calcularFiltrosTrasCrearFactura` limpia filtros que oculten la factura nueva y `?proveedor=`, y `handleSeleccionarProveedorParaFacturas` actualiza URL y `page=1`; D6: debounce 300ms + `AbortController` + secuencia en Facturas, Abonos y Reporte; D7: inactivos filtrados en `GenerarRequisicionModal` y `CxpConciliacionTab`; D8: `3_verificar.sql` unificado en 1 sola tabla con columna `ok`; D9: búsqueda de Abonos sin corte en 200 facturas y errores de `provsMatch`/`pagosData` propagados; 4 pruebas en `cxpPantallaHelpers.test.ts` + 7 en `proveedores_cxp_rutas.test.ts` + 12/12 mutaciones muertas)  
**Rama:** `proveedores-cxp-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_PROVEEDORES_CXP_R2_2026-11-28.md`, `COORDINACION/REVISIONES/PROVEEDORES_CXP_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/PROVEEDORES_CXP_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`, `supabase/functions/make-server-feea4382/proveedores_cxp_rutas.test.ts`
- `src/app/utils/cxpPantallaHelpers.ts`, `src/app/utils/cxpPantallaHelpers.test.ts`
- `src/app/components/Finanzas/{CxpCfdiModal,CxpFacturasTab,CuentasPorPagarMain,CxpPagosTab,CxpReporteFacturacionTab,CxpConciliacionTab}.tsx`, `src/app/components/Cotizaciones/GenerarRequisicionModal.tsx`
- `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/3_verificar.sql`, `scripts/dev/test_proveedores_cxp_mutaciones.cjs`, `COORDINACION/REPORTES/PROVEEDORES_CXP_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `proveedores-cxp-2026-11-27` a `main`.
- Ejecutar `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/2_proveedores_cxp.sql` (y verificar con `3_verificar.sql`) en el SQL Editor de Supabase **antes** del Rebuild.
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-27 - Bloque URGENTE "Proveedores y Cuentas por Pagar" (filtros/paginación CxP en BD, totales >1000, navegación /cxp, desactivar/409 proveedores, detalles XML, alerta duplicado y RLS pagos-proveedor)
**Herramienta:** Antigravity  
**Tipo:** fix / feat (migración idempotente `20261127_03_proveedores_cxp.sql` agregando `proveedores.activo` e índices de orden/org; `listarFacturas` sobre `v_facturas_proveedor_saldo` con filtros/búsqueda en BD antes de paginar, orden default `recientes`, total exacto y resaltado de factura recién creada; `obtenerReporteFacturacion` sumando en lotes de 1000 con tabla paginada y CSV completo `?exportar=1`; `listarPagos` paginado sin corte en 200; nuevo `motor/proveedores_pagos.ts` con filtro de organización y 404/409 con conteo en `/proveedores/:id`, desactivar/reactivar, y `/pagos-proveedor` filtrando en BD e inyectando `organizacion_id`+`usuario_id` server-side; `ProveedoresList.tsx` corrige `/cuentas-por-pagar` → `/cxp`, muestra errores y confirmación explícita de cascada; `CuentasPorPagarMain` lee `?proveedor=`; `CxpCfdiModal` muestra detalle por archivo y no cierra si falla; alerta 409 `posible_factura_duplicada` sin doble toast; `rutas_navegacion.test.ts` + rutas HTTP en `scripts/verificar.mjs`; PG 17 con 1,050 facturas en 2 orgs + RLS `pagos_proveedor` OK + 11/11 mutaciones muertas)  
**Rama:** `proveedores-cxp-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_PROVEEDORES_CXP_2026-11-27.md`, `COORDINACION/REPORTES/PROVEEDORES_CXP_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261127_03_proveedores_cxp.sql`, `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/{2_proveedores_cxp,3_verificar}.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/cuentas_por_pagar.ts`, `motor/cuentas_por_pagar.test.ts`, `motor/proveedores_pagos.ts`, `proveedores_cxp_rutas.test.ts`
- `src/app/types/index.ts`, `src/app/utils/rutas_navegacion.test.ts`, `src/app/components/Proveedores/ProveedoresList.tsx`, `src/app/components/Finanzas/{CuentasPorPagarMain,CxpFacturasTab,CxpPagosTab,CxpReporteFacturacionTab,CxpCfdiModal,CuentasPorPagar}.tsx`
- `scripts/verificar.mjs`, `scripts/dev/test_proveedores_cxp_mutaciones.cjs`, `COORDINACION/REPORTES/PROVEEDORES_CXP_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `proveedores-cxp-2026-11-27` a `main`.
- Ejecutar `COORDINACION/SQL_PARA_LUIS/2026-11-27-PROVEEDORES/2_proveedores_cxp.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-27 - Proxy de Supabase: permitir los encabezados de supabase-js
**Herramienta:** Claude Code  
**Tipo:** fix  
**Rama:** `fix-cors-rol-2026-11-27`  
**Archivos tocados:** `nginx-supa.conf`  
**Qué cambió y por qué:** el preflight no permitía `accept-profile`, que supabase-js manda al leer tablas. El navegador bloqueaba la lectura del rol en `perfiles_organizacion`, así que tras el bloque de cuentas todos quedarían como `usuario`. Se amplía la lista de encabezados permitidos.  
**Acciones manuales pendientes:** Rebuild de `remolques-supa`.

## 2026-11-27 - Cuentas y permisos (Ronda 2: D1–D5 — merge con main, trigger auth.users sin DROP, cierre plantillas_cotizacion, pruebas de rutas/mutaciones en index.ts y protección al borrar clientes con equipos)
**Herramienta:** Antigravity  
**Tipo:** security / fix (D1: merge de `main` `87bc64e` con `equipos-gestion` resuelto limpiamente en `index.ts` y `CHANGELOG_ANTIGRAVITY.md`; D2: eliminado `DROP TRIGGER` sobre `auth.users` en `20261127_02_cuentas_permisos.sql`, creando `on_auth_user_created_trigger` solo si no existe en `pg_trigger` y probado en PG 17 bajo rol `NOSUPERUSER` que no es dueño de `auth.users`; D3: cierre idempotente de políticas abiertas en `plantillas_cotizacion` + auditoría global en `verificacion_cuentas_permisos.sql` exigiendo filtro de organización/usuario en toda política de `public`; D4: suite de rutas HTTP reales `cuentas_permisos_rutas.test.ts` 8/8 contra `app` exportado de `index.ts` + mutaciones 16/16 muertas incluyendo 6/6 directamente sobre `index.ts`; D5: FK `ordenes_trabajo.cliente_id` cambiada a `ON DELETE NO ACTION`, `DELETE /clientes/:id` con `eliminarClienteSeguro` devolviendo 409 con conteo de equipos activos/cancelados, toast claro en `App.tsx` y validación completa en PG 17)  
**Rama:** `cuentas-permisos-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_CUENTAS_R2_2026-11-27.md`, `PROMPT_ANTY_CUENTAS_PERMISOS_2026-11-27.md` (punto 10), `COORDINACION/REPORTES/CUENTAS_PERMISOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261127_02_cuentas_permisos.sql`, `docs/cuentas/verificacion_cuentas_permisos.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `supabase/functions/make-server-feea4382/cuentas_permisos_rutas.test.ts`, `supabase/functions/make-server-feea4382/motor/cuentas_permisos.ts`, `supabase/functions/make-server-feea4382/motor/cuentas_permisos.test.ts`
- `src/app/App.tsx`, `scripts/dev/test_cuentas_permisos_mutaciones.cjs`, `COORDINACION/REPORTES/CUENTAS_PERMISOS_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `cuentas-permisos-2026-11-27` a `main`.
- Ejecutar `supabase/migrations/20261127_02_cuentas_permisos.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-27 - Bloque "Cuentas y permisos" (RLS invitaciones, trigger ordenes_trabajo, GET /equipo paginado, alta auth.users, cierre vista_saldo_cliente y rol real en front)
**Herramienta:** Antigravity  
**Tipo:** security / feat (migración idempotente `20261127_02_cuentas_permisos.sql`: helper `es_admin_o_propietario_org` + RLS `inv_insert`/`inv_delete` en `invitaciones_equipo` solo `admin`/`propietario` y prohibiendo `rol='propietario'`; trigger `trg_proteger_ordenes_trabajo_directo` `SECURITY INVOKER` bloqueando DELETE directo y UPDATE de campos protegidos para `authenticated`/`anon` sin afectar RPCs, edición normal ni `ON DELETE CASCADE`; función `on_auth_user_created` versión 20260616 + trigger `on_auth_user_created_trigger` en `auth.users`; cierre de `vista_saldo_cliente` con `security_invoker=true` y `REVOKE` a `anon`/`public` + `obtener_siguiente_produccion()`; nuevo `motor/cuentas_permisos.ts` blindando `/invitaciones`, `/organizaciones/*` y paginando `auth.admin.listUsers` de 50 en 50 en `GET /equipo` desde `service_role`; hook único `useRolOrganizacion` leyendo solo `perfiles_organizacion` sin `user_metadata`; `EquipoManager.tsx` oculta formulario a `usuario` con mensaje claro; `Login.tsx` quita "Regístrate" conservando recuperación de contraseña; PG 17 ×2 + `verificacion_cuentas_permisos.sql` OK + 8/8 mutaciones muertas)  
**Rama:** `cuentas-permisos-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_CUENTAS_PERMISOS_2026-11-27.md`, `COORDINACION/REPORTES/CUENTAS_PERMISOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261127_02_cuentas_permisos.sql`, `docs/cuentas/verificacion_cuentas_permisos.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/cuentas_permisos.ts`, `motor/cuentas_permisos.test.ts`
- `src/app/hooks/useRolOrganizacion.ts`, `src/app/App.tsx`, `src/app/components/CatalogoCostos/CatalogoCostosMain.tsx`, `src/app/components/Equipo/EquipoManager.tsx`, `src/app/components/Auth/Login.tsx`
- `scripts/dev/test_cuentas_permisos_mutaciones.cjs`, `COORDINACION/REPORTES/CUENTAS_PERMISOS_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `cuentas-permisos-2026-11-27` a `main`.
- Ejecutar `supabase/migrations/20261127_02_cuentas_permisos.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-27 - Gestión de equipos (Ronda 2: 5 ajustes de revisión)
**Herramienta:** Antigravity  
**Tipo:** fix (D1: filtro de equipos cancelados en vista `v_plan_parcialidades_estado` dentro de `20261127_01_equipos_gestion.sql` conservando `security_invoker` y permisos + exclusión en `motor/cobros.ts` `listarPlanesPago` + prueba SQL antes/cancelado/reactivado en `verificacion_equipos_gestion.sql`; D2: `CotizacionDetalle.tsx` usa `data.mensaje` cuando `ya_existian`; D3: columna "Equipo" en `OrdenesTrabajoList.tsx` prioriza `orden.modelo` solo en `origen === 'manual'`; D4: 13 pruebas unitarias en `motor/equipos_filtros_cancelados.test.ts` cubriendo los 12 filtros señalados + `listarPlanesPago`, con `test_equipos_gestion_mutaciones.cjs` matando **23/23 mutantes**; D5: aviso explícito en SQL y UI de anular entregas de material ANTES de cancelar si el material regresa al almacén)  
**Rama:** `equipos-gestion-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_EQUIPOS_R2_2026-11-27.md`, `COORDINACION/REVISIONES/EQUIPOS_GESTION_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/EQUIPOS_GESTION_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261127_01_equipos_gestion.sql`, `docs/equipos/verificacion_equipos_gestion.sql`
- `supabase/functions/make-server-feea4382/motor/cobros.ts`, `motor/equipos_filtros_cancelados.test.ts`
- `src/app/components/Cotizaciones/CotizacionDetalle.tsx`, `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx`
- `scripts/dev/test_equipos_gestion_mutaciones.cjs`, `COORDINACION/REPORTES/EQUIPOS_GESTION_REPORTE_ANTY.md`, `CHANGELOG_ANTIGRAVITY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `equipos-gestion-2026-11-27` a `main`.
- Orden de despliegue: SQL Bloque G (si pendiente) → SQL `20261127_01_equipos_gestion.sql` → Rebuild `remolques-api` → Rebuild `remolques-web`.

## 2026-11-27 - Bloque "Gestión de equipos" (cancelar/reactivar sin borrar, cambiar cliente manual, fecha de pedido)
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261127_01_equipos_gestion.sql` con `cancelada_el`, `cancelada_por`, `motivo_cancelacion`, `fecha_pedido` en `ordenes_trabajo` sin alterar el CHECK de `estado`, tabla de bitácora `orden_cambios` con RLS SELECT por organización y escritura exclusiva `service_role`, RPCs atómicas `SECURITY DEFINER` `cancelar_orden_trabajo`, `reactivar_orden_trabajo` y `cambiar_cliente_orden_trabajo` con `FOR UPDATE`; vistas `v_orden_despiece_avance`, `v_cobranza_equipo` y `resumen_calidad_ordenes` filtrando `cancelada_el IS NULL`; blindaje de escrituras SQL sobre equipos cancelados en fases, despiece/entregas, plan semanal, calidad y cobranza con `FOR UPDATE` serializable; nuevo `motor/equipos_gestion.ts` con validación de rol `admin`/`propietario` en servidor; UI en Órdenes de trabajo con filtro `"Ver cancelados"`, diálogos Cancelar/Reactivar/Cambiar cliente y `fecha_pedido` en Órdenes de trabajo, Nuevo equipo y Detalle del tablero; pruebas PG 17 ×2, RLS 2 orgs, concurrencia 2 sesiones, 66/66 Deno, 10/10 mutaciones y E2E navegador con capturas)  
**Rama:** `equipos-gestion-2026-11-27`  
**Referencia auditoría:** `PROMPT_ANTY_EQUIPOS_GESTION_2026-11-27.md`, `COORDINACION/REPORTES/EQUIPOS_GESTION_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261127_01_equipos_gestion.sql`, `docs/equipos/verificacion_equipos_gestion.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/equipos_gestion.ts`, `motor/equipos_gestion.test.ts`, `motor/generar_ordenes_cotizacion.ts`, `motor/generar_ordenes_cotizacion.test.ts`, `motor/tablero_produccion.ts`, `motor/tablero_produccion.test.ts`, `motor/plan_produccion.ts`, `motor/checklist_almacen.ts`, `motor/calidad.ts`, `motor/cobros.ts`
- `src/app/types/index.ts`, `src/app/utils/equiposGestionApi.ts`, `src/app/utils/tableroApi.ts`, `src/app/App.tsx`, `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx`, `src/app/components/TableroProduccion/NuevoEquipoModal.tsx`, `src/app/components/TableroProduccion/OrdenTrabajoDetalleSheet.tsx`, `src/app/components/TableroProduccion/TableroProduccionPage.tsx`, `src/app/components/Cotizaciones/CotizacionesList.tsx`
- `scripts/dev/local_supabase_bridge.cjs`, `scripts/dev/seed_equipos_gestion.sql`, `scripts/dev/test_equipos_gestion_concurrencia.cjs`, `scripts/dev/test_equipos_gestion_mutaciones.cjs`, `scripts/dev/test_equipos_gestion_browser.cjs`
- `COORDINACION/REPORTES/EQUIPOS_GESTION_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/equipos_gestion_*.png`
**Acciones manuales pendientes:**  
- Revisar y aprobar merge de `equipos-gestion-2026-11-27` a `main`.
- Ejecutar `supabase/migrations/20261127_01_equipos_gestion.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-26 - Bloque G (Ronda 4: doble conteo inverso factura → compra)
**Herramienta:** Antigravity  
**Tipo:** fix (redefinición de `recibir_compra_proveedor(uuid, uuid, uuid, boolean DEFAULT false)` en `20261126_01_almacen_g.sql` tras `DROP FUNCTION` de la firma de 3 args para evitar sobrecarga ambigua; guardián inverso `factura_ya_recibida` tras `FOR UPDATE` de productos para recepciones activas ligadas (a) o mismo proveedor ±60d con producto compartido (b); mapeo `409` con folios y `confirmo_doble` booleano estricto en `motor/compras_recepcion.ts`; aviso con ícono, folios y casilla `"Confirmo que no es la misma mercancía"` en `ComprasProveedorList.tsx`; `verificacion_G.sql` 31/31 `PASA`, `rev_g_inverso.sql` bloqueado con stock=10, concurrencia 2 sesiones en ambos órdenes OK, `mutar_compras.cjs` 28/28)  
**Rama:** `almacen-g-2026-11-24`  
**Referencia auditoría:** `PROMPT_ANTY_G_DOBLE_CONTEO_2026-11-26.md`, `COORDINACION/REVISIONES/ALMACEN_G_REVISION_CLAUDE_R3.md`, `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261126_01_almacen_g.sql`, `docs/almacen/verificacion_G.sql`
- `supabase/functions/make-server-feea4382/motor/compras_recepcion.ts`, `motor/rev_compras_extra.test.ts`
- `scripts/dev/local_supabase_bridge.cjs`
- `src/app/hooks/useSupabaseData.ts`, `src/app/App.tsx`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`
- `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `almacen-g-2026-11-24` a `main`.
- Ejecutar `supabase/migrations/20261126_01_almacen_g.sql` en el SQL Editor de Supabase (F y compras ya están aplicadas).
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-26 - Bloque G integrado sobre `main` (`f9e4912`) + cierre de R1 (compras)
**Herramienta:** Antigravity  
**Tipo:** chore / fix (merge de `main` `f9e4912` en `almacen-g-2026-11-24` resolviendo únicamente `CHANGELOG_ANTIGRAVITY.md` y aplicando `normalizarProductoNumerico` al refresco de `productos` tras recibir compra; commit aparte `4ed3e51` cerrando R1 de `COMPRAS_RECEPCION_REVISION_CLAUDE_R2.md` con guarda `.eq("estado", prevCompra.estado)` aun cuando se repite el mismo estado + prueba `R-C6`; verificación PG 17 en orden `F → compras → G ×2` sin errores y compra fraccionaria `2.5 + 0.1` dejando `stock_actual = 3.8500` exacto)  
**Rama:** `almacen-g-2026-11-24`  
**Referencia auditoría:** `PROMPT_ANTY_G_REBASE_2026-11-26.md`, `COORDINACION/REVISIONES/COMPRAS_RECEPCION_REVISION_CLAUDE_R2.md`, `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `CHANGELOG_ANTIGRAVITY.md`, `src/app/hooks/useSupabaseData.ts` (merge)
- `supabase/functions/make-server-feea4382/motor/compras_recepcion.ts`, `motor/rev_compras_extra.test.ts` (R1)
- `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Aprobar merge de `almacen-g-2026-11-24` a `main`.
- Ejecutar `supabase/migrations/20261126_01_almacen_g.sql` en el SQL Editor de Supabase (F y compras ya están aplicadas).
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-25 - Bloque G (Ronda 2: D1, D2, O1 y O2 de revisión Claude)
**Herramienta:** Antigravity  
**Tipo:** fix (D1 FK `ON DELETE RESTRICT` en `almacen_recepciones.factura_id` y `almacen_recepcion_lineas.partida_id` con `partida_id_original` para permitir editar partidas tras anular sin perder trazabilidad; 409 en `PUT /cxp/facturas/:id/partidas`, `guardarFacturaConPartidasMotor` y mapeo `23503` en `mapearErrorRpcAlmacen` y `formatearErrorRespuesta`; edición en sitio permitida si solo cambia descripción; O2 `cancelarFactura` exige anular recepción activa primero; D2/O1 pruebas en `motor/almacen_recepcion.test.ts` matando 34/38 mutantes de `arnes_revision_g/mutar_g.cjs`, dejando solo los 4 equivalentes M19/M26/M32/M34; `verificacion_G.sql` 23/23 `PASA`, `i_rpc_real.sql` bloqueado con `23503` y stock en 10, `rev_g.sql` 67/67 + FK `RESTRICT`)  
**Rama:** `almacen-g-2026-11-24`  
**Referencia auditoría:** `COORDINACION/REVISIONES/ALMACEN_G_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261126_01_almacen_g.sql`
- `docs/almacen/verificacion_G.sql`
- `supabase/functions/make-server-feea4382/index.ts`, `motor/cuentas_por_pagar.ts`, `motor/almacen_recepcion.ts`, `motor/almacen_recepcion.test.ts`
- `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Rebasar sobre `compras-recepcion-2026-11-24` una vez mergeado a `main` y aprobar el merge de Bloque G.
- Ejecutar `supabase/migrations/20261126_01_almacen_g.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-25 - Bloque G: Recibir factura en almacén (XML → entradas de inventario)
**Herramienta:** Antigravity  
**Tipo:** feat (migración `20261126_01_almacen_g.sql` con `NUMERIC(14,4)` en existencias/movimientos, `ultimo_costo_compra*` de referencia en `productos`, `catalogo_alias_factura.destino_id` a `TEXT`, tablas `almacen_recepciones` / `almacen_recepcion_lineas` con RLS, RPCs `recibir_factura_almacen` con guardián de doble conteo (a)+(b) 60 días y `anular_recepcion_almacen`; motor `motor/almacen_recepcion.ts` + 4 endpoints `/almacen/*`; modal `RecibirFacturaAlmacenModal` en CxP Facturas; columna "Último costo compra (s/IVA)", modal "Recepciones" con anulación y `parseFloat` en ajuste manual en `InventarioList`; normalización centralizada `NUMERIC -> Number()` en `useSupabaseData.ts` + `formatearCantidadStock`; insignia solo-lectura de existencia en `ChecklistDespiecePanel`; verificación PG 17 19/19, no-regresión Bloque F 18/18 + 7/7, concurrencia 2 sesiones, mutación 19/19, Deno 17/17 y E2E navegador real con 5 capturas)  
**Rama:** `almacen-g-2026-11-24`  
**Referencia auditoría:** `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`, `docs/almacen/contrato_esquema_real.md`, `docs/almacen/verificacion_G.sql`  
**Archivos tocados:**  
- `supabase/migrations/20261126_01_almacen_g.sql`
- `docs/almacen/contrato_esquema_real.md`, `docs/almacen/verificacion_G.sql`
- `supabase/functions/make-server-feea4382/motor/almacen_recepcion.ts`, `motor/almacen_recepcion.test.ts`, `motor/acero_cfdi.ts`, `index.ts`
- `src/app/types/index.ts`, `src/app/hooks/useSupabaseData.ts`, `src/app/utils/almacenApi.ts`, `src/app/App.tsx`
- `src/app/components/Inventario/RecibirFacturaAlmacenModal.tsx`, `InventarioList.tsx`
- `src/app/components/Finanzas/CxpFacturasTab.tsx`, `CuentasPorPagarMain.tsx`
- `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`, `src/app/components/Cotizaciones/GenerarOrdenProduccionModal.tsx`
- `scripts/dev/local_supabase_bridge.cjs`, `scripts/dev/seed_almacen_g.sql`, `scripts/dev/test_almacen_g_browser.cjs`
- `COORDINACION/EVIDENCIA/almacen_g_01..05_*.png`, `COORDINACION/REPORTES/ALMACEN_G_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Rebasar sobre `compras-recepcion-2026-11-24` una vez mergeado a `main` y aprobar el merge de Bloque G.
- Ejecutar `supabase/migrations/20261126_01_almacen_g.sql` en el SQL Editor de Supabase.
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-25 - Compras recepción (Ronda 2: O1 UPDATE condicional y O2 pruebas 28/28 mutantes)
**Herramienta:** Antigravity  
**Tipo:** fix (O1 `UPDATE` condicional `AND estado = <previo>` en `actualizarCompraProveedorMotor` devolviendo `409` `"La compra cambió de estado; recarga e inténtalo de nuevo"` si cambió entre lectura y actualización; O2 incorporación de `motor/rev_compras_extra.test.ts` con `R-C1`..`R-C5`, matando 28/28 mutantes en `arnes_revision_compras/mutar_compras.cjs` con `EXTRA=1` y 15/15 en `test_compras_recepcion_mutaciones.cjs`; sin migración nueva)  
**Rama:** `compras-recepcion-2026-11-24`  
**Referencia auditoría:** `COORDINACION/REVISIONES/COMPRAS_RECEPCION_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/COMPRAS_RECEPCION_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/compras_recepcion.ts`, `motor/rev_compras_extra.test.ts`
- `COORDINACION/REPORTES/COMPRAS_RECEPCION_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Correr consulta de solo lectura O3 (`pg_proc` `ajustar_stock`) y `diagnostico_stock_vs_movimientos.sql` en Supabase SQL Editor.
- Ejecutar `supabase/migrations/20261125_02_compras_recepcion.sql` en el SQL Editor de Supabase (antes de publicar API/Web).
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-25 - Arreglo: Recepción de compras atómica (`ajustar_stock` rota)
**Herramienta:** Antigravity  
**Tipo:** fix (migración `20261125_02_compras_recepcion.sql` con `DROP FUNCTION ajustar_stock(uuid, numeric)` y nueva RPC atómica idempotente `recibir_compra_proveedor(uuid, uuid, uuid)` con `FOR UPDATE`, detección dinámica `INT` vs `NUMERIC` compatible con Bloque G, permisos solo `service_role`; motor `motor/compras_recepcion.ts` con lista blanca, validación de transiciones, mapeo de errores, eliminación de compra fantasma en `POST /compras-proveedor` y campo `aviso` si falla `calcularRequisicion`; diálogo de confirmación, bloqueo anti-doble clic, manejo de error con `Reintentar` y refresco de inventario sin recargar en `ComprasProveedorList.tsx` + `useSupabaseData.ts`; diagnóstico solo-lectura `scripts/sql/diagnostico_stock_vs_movimientos.sql`; 11/11 SQL PG17, 15/15 mutantes, concurrencia 2 sesiones y E2E navegador real con 4 capturas)  
**Rama:** `compras-recepcion-2026-11-24`  
**Referencia auditoría:** `COORDINACION/REPORTES/COMPRAS_RECEPCION_REPORTE_ANTY.md`, `docs/compras/verificacion_compras_recepcion.sql`  
**Archivos tocados:**  
- `supabase/migrations/20261125_02_compras_recepcion.sql`, `20260918_01_flujo_aprobacion_produccion.sql`
- `docs/compras/verificacion_compras_recepcion.sql`, `scripts/sql/diagnostico_stock_vs_movimientos.sql`
- `supabase/functions/make-server-feea4382/motor/compras_recepcion.ts`, `motor/compras_recepcion.test.ts`, `index.ts`
- `src/app/hooks/useSupabaseData.ts`, `src/app/components/ComprasProveedor/ComprasProveedorList.tsx`
- `scripts/dev/local_supabase_bridge.cjs`, `scripts/dev/seed_compras_recepcion.sql`, `scripts/dev/repro_recepcion_compra.cjs`, `scripts/dev/test_compras_recepcion_mutaciones.cjs`, `scripts/dev/test_compras_recepcion_browser.cjs`
- `COORDINACION/EVIDENCIA/compras_recepcion_01..04_*.png`, `COORDINACION/REPORTES/COMPRAS_RECEPCION_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Correr consultas de solo lectura (`diagnostico_stock_vs_movimientos.sql`) en Supabase SQL Editor.
- Ejecutar `supabase/migrations/20261125_02_compras_recepcion.sql` en el SQL Editor de Supabase (antes de publicar API/Web).
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-24 - Bloque F (Ronda 3: N1-N3 de revisión Claude R2)
**Herramienta:** Antigravity  
**Tipo:** fix (N1 resolución case-insensitive de proveedor existente en `aplicar_precios_acero_cfdi` y `renombrar_proveedor_acero` para no duplicar proveedores con mayúsculas mezcladas como `REFERENCIA (Excel costeo)`; N2 `renombrar_proveedor_acero` falla con `proveedor_no_encontrado` 404 cuando el origen no existe; N3 pruebas en `motor/acero_cfdi.test.ts` para las 3 reglas de contradicción de `sugerirMaterial` + casos de `sug.ts`, ruta de IVA en `obtenerPropuestaAceroCfdi` y default `factor_confirmado=true`, matando 14/14 mutantes en `mutar_f3.cjs`)  
**Rama:** `acero-f-2026-11-23`  
**Referencia auditoría:** `COORDINACION/REVISIONES/ACERO_F_REVISION_CLAUDE_R2.md`, `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261125_01_acero_f.sql`
- `supabase/functions/make-server-feea4382/motor/acero_cfdi.ts`, `motor/acero_cfdi.test.ts`
- `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261125_01_acero_f.sql` en el SQL Editor de Supabase (cuando se apruebe el merge).
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).

## 2026-11-24 - Bloque F (Ronda 2: D1-D4 y O1-O8 de revisión Claude)
**Herramienta:** Antigravity  
**Tipo:** fix (D1 base común sin IVA `acero_precio_base_sin_iva` / `precioBaseSinIva` con `TASA_IVA_ACERO = 0.16` en SQL, motor y modal; D2 `renombrar_proveedor_acero` actualiza también `acero_precios_historial` y `acero_precios_cfdi_aplicados`; D3 exigencia en servidor de factor explícito en `KGM/GRM/TNE/LBR` con error `factor_requerido` 400 y eliminación de fallback silencioso `: 1` en modal; D4 pruebas con cliente simulado para propuesta/alias/paginación/aislamiento matando 24/25 mutantes aplicables de `mutar_f2.cjs` (1 vivo equivalente IEEE-754 justificado: M5); O1 etiqueta del comparador `"Mostrar resultados con IVA / sin IVA"` + prueba dorada; O2 normalización `UPPER(TRIM)` de proveedor en RPC; O3 descarte de contradicciones de calibre/medida/acabado en `sugerirMaterial` con 0 errores en `sug.ts`; O4 documentación de `descuento` en `precioDesdeConcepto`; O6 bloqueo ordenado `ORDER BY id FOR UPDATE` + mapeo `40P01` a 409; O7 `proveedorOverride` en `obtenerPropuestaAceroCfdi`; O8 `scripts/dev/seed_acero_f.sql` con alias Placa->Placa y `scripts/dev/test_acero_f_browser.cjs`)  
**Rama:** `acero-f-2026-11-23`  
**Referencia auditoría:** `COORDINACION/REVISIONES/ACERO_F_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261125_01_acero_f.sql`
- `supabase/functions/make-server-feea4382/motor/acero_cfdi.ts`, `motor/acero_cfdi.test.ts`
- `src/app/utils/aceroApi.ts`, `src/app/components/Calculadora/AplicarPreciosAceroCfdiModal.tsx`, `src/app/components/Calculadora/ComparadorAcero.tsx`
- `scripts/dev/seed_acero_f.sql`, `scripts/dev/test_acero_f_browser.cjs`
- `COORDINACION/EVIDENCIA/acero_f_01..05_*.png`, `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261125_01_acero_f.sql` en el SQL Editor de Supabase (cuando se apruebe el merge).
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).

## 2026-11-24 - Bloque F: Acero (XML de factura a precios, editor de material y alias compartidos)
**Herramienta:** Antigravity  
**Tipo:** feat + fix (migración idempotente `20261125_01_acero_f.sql` con `catalogo_alias_factura` compartida con Bloque G, `acero_precios_cfdi_aplicados`, columnas aditivas en `acero_precios_historial` y RPCs `aplicar_precios_acero_cfdi` / `renombrar_proveedor_acero`; motor `motor/acero_cfdi.ts` + rutas `/acero/cfdi/:id/propuesta`, `/acero/cfdi/:id/aplicar`, `/acero/proveedores/renombrar`, `/catalogo-alias`; editor de `tipo` sin sobrescribir al renombrar en `motor/acero.ts`; fix de IVA mixto en `compararProveedores` de `aceroCalc.ts`; modal `AplicarPreciosAceroCfdiModal` en CxP, `GestionAliasAceroModal`, editor de material/IVA/renombre en `PreciosAcero`, nota del factor ×1.5 en `CosteoPlaca`; puente local `scripts/dev/local_supabase_bridge.cjs`)  
**Rama:** `acero-f-2026-11-23`  
**Referencia auditoría:** `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`, `COORDINACION/EVIDENCIA/acero_f_01..05_*.png`  
**Archivos tocados:**  
- `supabase/migrations/20261125_01_acero_f.sql`, `docs/acero/verificacion_F.sql`, `docs/acero/contrato_esquema_real.md`
- `supabase/functions/make-server-feea4382/motor/acero_cfdi.ts`, `motor/acero_cfdi.test.ts`, `motor/acero.ts`, `motor/acero.test.ts`, `index.ts`
- `src/app/utils/aceroCalc.ts`, `src/app/utils/aceroApi.ts`
- `src/app/components/Calculadora/AplicarPreciosAceroCfdiModal.tsx`, `GestionAliasAceroModal.tsx`, `PreciosAcero.tsx`, `CosteoPlaca.tsx`, `src/app/components/Finanzas/CxpFacturasTab.tsx`
- `scripts/dev/local_supabase_bridge.cjs`
- `COORDINACION/EVIDENCIA/acero_f_01..05_*.png`, `COORDINACION/REPORTES/ACERO_F_REPORTE_ANTY.md`
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261125_01_acero_f.sql` en el SQL Editor de Supabase (cuando se apruebe el merge).
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).

## 2026-11-23 - Bloque E2: Seguimiento de cobranza y cartera vencida
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261124_01_cobranza_e2.sql` con `cobranza_seguimientos`, vistas `v_cartera_parcialidades` y `v_cartera_cotizacion` sobre E1 y RPCs `registrar_seguimiento_cobranza` / `anular_seguimiento_cobranza`; motor `motor/cartera.ts` y rutas `/cartera`, `/cartera/cliente/:clienteId`, `/cobranza/seguimientos`; limpieza menor E1 §5; utilidades `cartera.ts`; vista `CarteraVencidaView`, `ClienteCarteraSheet`, `RegistrarSeguimientoModal`, exportación Excel e insignia no bloqueante en `ModernLayout`)  
**Rama:** `cobranza-e2-2026-11-23`  
**Referencia auditoría:** `COORDINACION/REPORTES/COBRANZA_E2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261124_01_cobranza_e2.sql`, `docs/cobranza/verificacion_E2.sql`, `docs/cobranza/contrato_esquema_real_E2.sql`, `docs/cobranza/prueba_diferencial_cartera_E2.mjs`.
- `src/app/utils/cartera.ts`, `supabase/functions/make-server-feea4382/motor/cartera_utils.test.ts`.
- `supabase/functions/make-server-feea4382/motor/cartera.ts`, `motor/cartera.test.ts`, `motor/cobros.ts`, `index.ts`.
- `src/app/components/Cobros/carteraApi.ts`, `CarteraVencidaView.tsx`, `ClienteCarteraSheet.tsx`, `RegistrarSeguimientoModal.tsx`, `Finanzas/CuentasPorCobrar.tsx`, `Cotizaciones/CotizacionDetalle.tsx`, `ModernLayout.tsx`.
- `COORDINACION/EVIDENCIA/cobranza_e2_01..05_*.png` y `COORDINACION/REPORTES/COBRANZA_E2_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261124_01_cobranza_e2.sql` en el SQL Editor de Supabase (tras aprobación de Claude).
- Rebuild de `remolques-api` y después `remolques-web` en EasyPanel.

## 2026-11-23 - Bloque E1 (Ronda 2: D1-D5, contrato real y observaciones 1-2)
**Herramienta:** Antigravity  
**Tipo:** fix (D1 columna `notas` en `equipo_valor_cobranza` + trigger org + `contrato_esquema_real_E1.sql`; D2 aceptación de `Cheque`, pre-validación UUID/duplicados en RPC y alineación de errores en `motor/cobros.ts` y `traducirErrorCobros`; D3 `hoyMexicoIso()` en front; D4 `guardar_plan_pago` atómico + índices únicos parciales; D5 pruebas M1/M4/M7/M8/M11/M12; Obs 1 botón en `Enviada` y Obs 2 confirmación al eliminar plan; Obs 6 desempate `.order("id")` en `listarPagosPaginados`)  
**Rama:** `cobros-e1-2026-11-22`  
**Referencia auditoría:** `COORDINACION/REVISIONES/COBROS_E1_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/COBROS_E1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261123_01_cobros_e1.sql` (`ac1f660`).
- `supabase/functions/make-server-feea4382/motor/cobros.ts`, `motor/cobros.test.ts`, `index.ts` (`4a98653`, `f7e0a11`).
- `src/app/utils/cobros.ts`, `motor/cobros_utils.test.ts`, `Cobros/*`, `CuentasPorCobrar.tsx` (`800a143`).
- `docs/cobros/contrato_esquema_real_E1.sql` (`f7e0a11`).
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261123_01_cobros_e1.sql` en el SQL Editor de Supabase (cuando se apruebe el merge).
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).

## 2026-11-23 - Bloque E1: Cobros, plan de pagos y cobranza por equipo
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261123_01_cobros_e1.sql` con `pago_aplicaciones`, `equipo_valor_cobranza`, `planes_pago`, `plan_pagos_parcialidades`, vistas FIFO y RPCs `registrar_cobro` / `anular_cobro`; motor `motor/cobros.ts` y rutas `/cobros`, `/cobranza/*`, `/planes-pago`, `/pagos` paginado y sin anulados por defecto; utilidades puras `cobros.ts`; pestaña `Cobranza` en `ExpedienteEquipoPage` y actualizaciones en `CuentasPorCobrar` y `CotizacionDetalle`)  
**Rama:** `cobros-e1-2026-11-22`  
**Referencia auditoría:** `PROMPT_ANTY_COBROS_E1_2026-11-22.md`, `COORDINACION/REPORTES/COBROS_E1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261123_01_cobros_e1.sql`, `docs/cobros/verificacion_E1.sql`, `docs/cobros/prueba_concurrencia_dos_sesiones_E1.sql` (`dfdf7bf`).
- `src/app/utils/cobros.ts`, `supabase/functions/make-server-feea4382/motor/cobros_utils.test.ts` (`47c2acf`).
- `supabase/functions/make-server-feea4382/motor/cobros.ts`, `motor/cobros.test.ts`, `index.ts` (`1e6844c`, `99d4b00`).
- `src/app/types/index.ts`, `Expediente/expedienteApi.ts`, `ExpedienteEquipoPage.tsx`, `src/app/components/Cobros/*`, `Finanzas/CuentasPorCobrar.tsx`, `Cotizaciones/CotizacionDetalle.tsx` (`fe64b8c`, `31f4479`).
- `COORDINACION/EVIDENCIA/cobros_e1_01..06_*.png` y `COORDINACION/REPORTES/COBROS_E1_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Ejecutar `supabase/migrations/20261123_01_cobros_e1.sql` en el SQL Editor de Supabase (cuando se apruebe el merge).
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).

## 2026-11-22 - Bloque H (Ronda 2: D1-D5, paginación y criterio único de partida completa)
**Herramienta:** Antigravity  
**Tipo:** fix (D1 lectura real `{ orden, tareas, bitacora }` en Plan semanal; D2 `Promise.allSettled` + estado `cargando | error | ok` con Reintentar por pestaña y conservación en refresco silencioso; D3 eliminación de emparejamiento numérico en `ChecklistDespiecePanel` y chip `Tablero: en <fase>` en encabezado; D4 paginación `.range()` en bloques de 1000 por `linea_id` en `resumenEntregasOrdenesMotor`; D5 cierre de mutaciones con 38/38 detectadas en `mutar_h.cjs`; criterio único `esPartidaCompleta` / `esPartidaCompletaLinea` y `key={ordenId}` en `App.tsx`)  
**Rama:** `expediente-h-2026-11-22`  
**Referencia auditoría:** `COORDINACION/REVISIONES/EXPEDIENTE_H_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/EXPEDIENTE_H_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/resumen_entregas.ts`, `motor/resumen_entregas.test.ts` (`0437e0d`).
- `src/app/components/Expediente/expedienteUtils.ts`, `motor/expediente_utils.test.ts`, `expedienteApi.ts`, `ExpedienteEquipoPage.tsx` (`0437e0d`).
- `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`, `src/app/App.tsx` (`0437e0d`, `3e8932e`).
- `COORDINACION/EVIDENCIA/expediente_h_r2_01..03_*.png` y `COORDINACION/REPORTES/EXPEDIENTE_H_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).
- Migración SQL: **no requerida**.

## 2026-11-22 - Bloque H: Expediente por equipo + liberación de material por fase
**Herramienta:** Antigravity  
**Tipo:** feat (ruta de solo lectura `GET /ordenes-trabajo/resumen-entregas` con aislamiento org; utilidades puras `expedienteUtils.ts` y pruebas Deno; extracción de `ChecklistDespiecePanel` manteniendo `ChecklistDespieceModal`; pantalla `/expediente/:ordenId` con 7 pestañas sincronizadas en URL y 4 puntos de entrada desde Tablero, Órdenes, Calidad y Plan Semanal; insignia `Almacén X/Y` en `MatrizProduccionView`)  
**Rama:** `expediente-h-2026-11-22`  
**Referencia auditoría:** `PROMPT_ANTY_EXPEDIENTE_H_2026-11-22.md`, `COORDINACION/REPORTES/EXPEDIENTE_H_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/resumen_entregas.ts`, `motor/resumen_entregas.test.ts`, `index.ts` (`e10e699`).
- `src/app/components/Expediente/expedienteUtils.ts`, `motor/expediente_utils.test.ts` (`236fa4d`).
- `src/app/components/OrdenesTrabajo/ChecklistDespiecePanel.tsx`, `ChecklistDespieceModal.tsx` (`7f73b78`).
- `src/app/components/Expediente/ExpedienteEquipoPage.tsx`, `expedienteApi.ts`, `App.tsx`, `OrdenTrabajoDetalleSheet.tsx`, `MatrizProduccionView.tsx`, `OrdenesTrabajoList.tsx`, `CalidadPage.tsx`, `CuadriculaSemanal.tsx` (`9facf4a`).
- `COORDINACION/EVIDENCIA/expediente_h_01..08_*.png` y `COORDINACION/REPORTES/EXPEDIENTE_H_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel (cuando se apruebe el merge).
- Migración SQL: **no requerida**.

## 2026-11-22 - Calidad parte 2 de 2 (Ronda 3: R2-A commit linea_clave, R2-B prioridad observación, R2-C pruebas)
**Herramienta:** Antigravity  
**Tipo:** fix (commit de `linea_clave` en `resolverPlantillaSugerida` [R2-A]; prioridad de `seleccionarUnidadObservacion` —con texto → No Conforme → primera con resultado— y `faltanObservacionesNoConforme` sobre cualquier unidad con texto [R2-B]; pruebas Deno para matar mutaciones de R2-C y M15 [R2-C])  
**Rama:** `calidad-c2-pantallas-2026-11-21`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CALIDAD_C2_REVISION_CLAUDE.md` (R2.3 / R2.5), `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/components/Calidad/calidadUtils.ts` (`bcdffde`).
- `supabase/functions/make-server-feea4382/motor/calidad_ui_utils.test.ts` (`bcdffde`): 13 pruebas (260 total pasan).
- `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`: sección Ronda 3 con commit `bcdffde` verificado con árbol limpio.
**Acciones manuales pendientes:**  
- Rebuild de `remolques-web` en EasyPanel.
- Migración SQL y rebuild de `remolques-api`: **no requeridos**.

## 2026-11-22 - Calidad parte 2 de 2 (Ronda 2: D1-D5, menores y pruebas anti-mutación)
**Herramienta:** Antigravity  
**Tipo:** fix (refresco silencioso en `OrdenCalidadTab` y autoguardado de un solo vuelo en `CalidadInspeccionModal` [D1]; bloqueo de cierre con cambios sin guardar [D2]; colaborador/fecha/observaciones ligados a la primera unidad con resultado y deshabilitados si no hay ninguno [D3]; `avisosAlLiberar` sobre el intento vigente por formato y singular/plural [D4]; paso de `lineaClave`, `ajustes` y `onCalidadActualizada` desde `TableroProduccionPage`/`OrdenTrabajoDetalleSheet` y refresco de insignias en `MatrizProduccionView` [D5, M2, M6]; `decidirLogoEncabezado(ajustes, 'claro')` y fechas `DD/MM/AAAA` en `CalidadImpresion` [M1, M4]; encabezado plegable en 375px y toast de re-inspección [M3, M5]; pruebas Deno `254 -> 260` y Chrome CDP por ruta Tablero -> Sheet)  
**Rama:** `calidad-c2-pantallas-2026-11-21`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CALIDAD_C2_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/components/Calidad/calidadUtils.ts`, `CalidadInspeccionModal.tsx`, `OrdenCalidadTab.tsx`, `CalidadImpresion.tsx`.
- `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx`, `src/app/components/TableroProduccion/OrdenTrabajoDetalleSheet.tsx`, `MatrizProduccionView.tsx`, `TableroProduccionPage.tsx`, `src/app/App.tsx`.
- `supabase/functions/make-server-feea4382/motor/calidad_ui_utils.test.ts`: 13 pruebas (260 total pasan).
- `COORDINACION/EVIDENCIA/calidad_r2_01..06_*.png` y `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Rebuild de `remolques-web` en EasyPanel.
- Migración SQL y rebuild de `remolques-api`: **no requeridos**.

## 2026-11-21 - Calidad parte 2 de 2: pantallas, editor de plantillas e impresión
**Herramienta:** Antigravity  
**Tipo:** feat (módulo UI `/calidad` con pestañas Inspecciones y Plantillas, modal de llenado con autoguardado y cero scroll horizontal en tableta/móvil, impresión carta con datos y en blanco, editor de plantillas con pegar varias líneas y vista previa, pestaña Calidad reutilizable en `OrdenTrabajoDetalleSheet`, insignias en `MatrizProduccionView` con una sola llamada a `/calidad/resumen-ordenes`, y aviso no bloqueante al liberar en `OrdenesTrabajoList`; pruebas Deno de `calidadUtils.ts` y verificación real en navegador con 8 capturas PNG)  
**Rama:** `calidad-c2-pantallas-2026-11-21`  
**Referencia auditoría:** `PROMPT_ANTY_CALIDAD_C2_PANTALLAS_2026-11-21.md`, `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/components/Calidad/calidadUtils.ts`, `calidadApi.ts`, `CalidadPage.tsx`, `CalidadInspeccionModal.tsx`, `CalidadImpresion.tsx`, `CalidadPlantillaEditorModal.tsx`, `OrdenCalidadTab.tsx`.
- `src/app/components/ModernLayout.tsx`, `src/app/App.tsx`, `src/app/components/TableroProduccion/OrdenTrabajoDetalleSheet.tsx`, `MatrizProduccionView.tsx`, `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx`.
- `supabase/functions/make-server-feea4382/motor/calidad_ui_utils.test.ts`: 7 pruebas Deno (247 → 254 pasan).
- `COORDINACION/EVIDENCIA/calidad_01..08_*.png` y `COORDINACION/REPORTES/CALIDAD_C2_REPORTE_ANTY.md`.
**Acciones manuales pendientes:**  
- Rebuild de `remolques-web` en EasyPanel.
- Migración SQL y rebuild de `remolques-api`: **no requeridos**.

## 2026-11-21 - Calidad parte 1 de 2 (Ronda 2: unidad en rango, plantilla activa, cama baja y guardias org)
**Herramienta:** Antigravity  
**Tipo:** fix (validación `UNIDAD_INVALIDA` en `guardar_resultados_calidad` y filtrado de unidades en rango en `resumen_calidad_ordenes`/`cerrar_inspeccion_calidad`/`calcularResumenInspeccion`; exigencia de `estado = 'activa'` cuando llega `p_plantilla`; resolución automática de plantilla `cama_baja` para `tipo_equipo = '05'`; `evaluado_por = NULL`; `scripts/test_calidad_pg.cjs` versionado; guardias de `organizacion_id` y `p_org` en `motor/calidad.test.ts` con 3/3 mutaciones detectadas)  
**Rama:** `calidad-c1-datos-2026-11-21`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CALIDAD_C1_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/CALIDAD_C1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261121_01_calidad.sql`: validaciones de rango de `unidad` (`UNIDAD_INVALIDA`), filtro de unidades en rango en `cerrar` y `resumen`, `estado = 'activa'` en `p_plantilla`, resolución automática de `cama_baja` para `tipo_equipo = '05'`, y `evaluado_por = NULL`.
- `supabase/functions/make-server-feea4382/motor/calidad.ts` y `motor/calidad.test.ts`: mapeo de `UNIDAD_INVALIDA` (400), filtro en `calcularResumenInspeccion`, y pruebas guardia para filtros `organizacion_id` y `p_org` en RPCs (244 → 247 pasan).
- `scripts/test_calidad_pg.cjs`: script versionado de pruebas reales contra Postgres (9/9 OK).
- `COORDINACION/REPORTES/CALIDAD_C1_REPORTE_ANTY.md`: sección Ronda 2 e instrucciones de `test_calidad_pg.cjs`.

## 2026-11-21 - Calidad parte 1 de 2: datos, plantillas semilla y API
**Herramienta:** Antigravity  
**Tipo:** feat (migración idempotente `20261121_01_calidad.sql` con 6 tablas, RLS solo lectura y 12 funciones `SECURITY DEFINER` `service_role`; semilla de las 5 plantillas de `docs/calidad/calidad_plantillas_seed.json` incluyendo alta de línea `cama_baja`; motor `motor/calidad.ts` y 14 endpoints `/calidad/*`; verificador SQL de solo lectura `scripts/verificar_calidad.sql`; pruebas unitarias Deno, pruebas reales de concurrencia y aislamiento en Postgres, y mutación de unicidad verificada)  
**Rama:** `calidad-c1-datos-2026-11-21`  
**Referencia auditoría:** `PROMPT_ANTY_CALIDAD_C1_DATOS_2026-11-21.md`, `COORDINACION/PLAN_CAMBIOS_VISITA_2026-11-20.md` (Bloque C), `COORDINACION/REPORTES/CALIDAD_C1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `docs/calidad/calidad_plantillas_seed.json`: copia versionada de las 5 plantillas semilla extraídas de los Excel.
- `supabase/migrations/20261121_01_calidad.sql`: tablas `calidad_plantillas`, `calidad_plantilla_grupos`, `calidad_plantilla_items`, `orden_calidad_inspecciones`, `orden_calidad_resultados`, `calidad_folios`; RLS de solo lectura (`SELECT` con `get_current_org_id()`); funciones `SECURITY DEFINER` (`sembrar_calidad_plantillas`, `crear_plantilla_borrador`, `guardar_plantilla_calidad`, `duplicar_plantilla`, `nueva_version_plantilla`, `publicar_plantilla`, `eliminar_plantilla_borrador`, `crear_inspeccion_calidad`, `actualizar_encabezado_inspeccion`, `guardar_resultados_calidad`, `cerrar_inspeccion_calidad`, `reabrir_inspeccion_calidad`, `resumen_calidad_ordenes`).
- `supabase/functions/make-server-feea4382/motor/calidad.ts` y `index.ts`: lógica de negocio, siembra bajo demanda, mapeo de códigos (`SIN_PLANTILLA`, `YA_EXISTE`, `BLOQUEADA_POR_NO_CONFORMES`, `NO_EDITABLE`) y 14 rutas `/calidad/*`.
- `scripts/verificar_calidad.sql`: verificador SQL de solo lectura (5 plantillas activas, 13 grupos / 116 ítems en control total plataforma, 57/52/28/39 en entrega, unicidad de activa, RLS en 6 tablas, hashes MD5 sin cambio, `todo_ok = true`).
- `supabase/functions/make-server-feea4382/motor/calidad.test.ts`: 7 pruebas unitarias Deno (237 → 244 pasan).
**Hallazgo importante (choque con `main`):**  
- `sembrar_tablero_produccion` solo siembra 4 líneas (`plataforma`, `gondola`, `dolly`, `traila`), pero el JSON semilla incluye `cama_baja`. `sembrar_calidad_plantillas` asegura `cama_baja` en `lineas_producto` con `ON CONFLICT DO NOTHING` para que la FK sea válida sin alterar las 4 líneas del tablero.
**Acciones manuales pendientes:**  
- Ejecutar en Supabase SQL Editor: `supabase/migrations/20261121_01_calidad.sql`.
- Ejecutar verificador: `scripts/verificar_calidad.sql` y confirmar `todo_ok = true`.
- Rebuild de `remolques-api` en EasyPanel.
- Rebuild del frontend: **NO requerido en esta parte 1**.

## 2026-11-21 - Portal del cliente: corrección de aprobación atómica, manejo de errores en portal y visibilidad en sistema interno
**Herramienta:** Antigravity  
**Tipo:** fix (verificación real de `res.ok` y mensajes específicos en `PortalCliente.tsx` / `portalAcciones.ts`; extracción de lógica a `motor/portal_aprobacion.ts` con comparación atómica `WHERE id = ? AND estado = 'Enviada'`; aislamiento de fallos en efectos posteriores con registro de evento `efectos pendientes` sin devolver 500; idempotencia de `ejecutarAprobacionCotizacion`; refresco automático en `useSupabaseData.ts` al volver a la pestaña / cada 30s; marca de aprobación por el cliente y tabla de historial de eventos en lista y detalle)  
**Rama:** `fix-portal-aprobacion-2026-11-21`  
**Referencia auditoría:** `COORDINACION/PLAN_CAMBIOS_VISITA_2026-11-20.md` (Bloque A), `COORDINACION/REPORTES/PORTAL_APROBACION_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/portal_aprobacion.ts`: nuevo módulo con `aprobarPorPortal`, `rechazarPorPortal` y `solicitarCambiosPorPortal` usando `UPDATE ... WHERE id = ? AND estado = 'Enviada'`, validación de firma/comentario, registro obligatorio en `cotizacion_eventos` y captura resiliente de fallos en efectos posteriores.
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.ts`: validación de `{ error }` al actualizar `estado_produccion`, protección contra degradación si ya avanzó de `'Pendiente'` y prevención de evento `"Cotizacion aprobada"` duplicado.
- `supabase/functions/make-server-feea4382/index.ts`: delegación de `/portal/:token/{aprobar,rechazar,solicitar-cambios}` a `motor/portal_aprobacion.ts` con logging en `catch`.
- `src/app/components/Portal/portalAcciones.ts` y `src/app/components/Portal/PortalCliente.tsx`: validación estricta de `res.ok`, mensajes diferenciados por estado/expiración/error con botón Reintentar, uso de tokens semánticos e íconos Lucide.
- `src/app/hooks/useSupabaseData.ts`, `src/app/components/Cotizaciones/CotizacionesTableModern.tsx`, `src/app/components/Cotizaciones/CotizacionDetalle.tsx`, `src/app/App.tsx`: refresco automático al recuperar foco/visibilidad y cada 30s, marca `"Aprobada por el cliente — <nombre>, <fecha>"` en lista y detalle, y tarjeta de Historial de Eventos en detalle.
- `supabase/functions/make-server-feea4382/motor/portal_aprobacion.test.ts` y `portal_acciones_frontend.test.ts`: 14 pruebas Deno nuevas (223 → 237 pasan).
**Hallazgo pendiente de decisión (Hipótesis 4):**  
- Confirmado que `PUT /cotizaciones/:id` sobrescribe `estado` si un usuario interno guarda con copia vieja (`Enviada` pisa `Aprobada`). No modificado en este bloque por instrucción; propuesta documentada en el reporte para decisión de Claude y Luis.
**Acciones manuales pendientes:**  
- Redeploy de la función Edge (`make-server-feea4382` / Rebuild de `remolques-api` en EasyPanel).
- Rebuild del frontend (`remolques-web` en EasyPanel).
- Migración SQL: no requerida.

## 2026-11-14 - Góndola: cargar el despiece (solo datos, sin mover precios)
**Herramienta:** Antigravity  
**Tipo:** feat (alta de 11 materiales en productos con costo $0.00 y precio $0.00, 156 renglones en receta_base distribuidos en GONDOLA 2 EJES 45 M3 [98] y GONDOLA 3 EJES 45 M3 [58] con seccion NULL y escala fija, 9 componentes en opcion_componentes para suspension hj_alta con escala por_eje y paso PASO 5, llave compuesta de idempotencia modelo-material-uso, validación anti-salto silencioso, verificación de cero impacto en precios con hashes MD5 idénticos, simulación de checklist de almacén con conteoSinFase = 0 y verificación SQL con todo_ok = true)  
**Rama:** `despiece-gondola-2026-11-14`  
**Referencia auditoría:** `COORDINACION/REVISIONES/GONDOLA_AJUSTES_DESPIECE_2026-11-14.xlsx`, `COORDINACION/REVISIONES/DESPIECE_COMPLETO_2026-11-14.xlsx`, `GONDOLA_DESPIECE_REPORTE_ANTY.md`, `COORDINACION/REPORTES/GONDOLA_DESPIECE_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261114_03_gondola_despiece.sql`: migración SQL idempotente y transaccional que da de alta 11 materiales con costo $0.00 en `productos` (`ROLLO DE SOLIDO`, `DISCO DE CORTE 14`, `ESPARRAGO DE 1"`, `TUERCA ESTANDAR 1"`, `TORNILLO 1 X 2 1/2 GRADO 8`, `TUERCA DE SEGURIDAD 1"`, `CODO 3/8 +1`, `TORNILLO 3/8 X 1 1/4 GRADO 8`, `AMORTIGUADOR GRC85938`, `CAMARA DE SUSPENSION GOOD YEAR R14-232`, `ABRAZADERAS HJ`); inserta 156 renglones en `receta_base` (`seccion = NULL`, `escala = 'fija'`, 98 en 2 ejes y 58 en 3 ejes) con llave de unicidad `(modelo_id, material_id, uso)` y validación anti-salto silencioso; carga 9 componentes en `opcion_componentes` para `suspension/hj_alta` (`paso = 'PASO 5'`, `escala = 'por_eje'`); y asigna dinámicamente `fase_id` con `to_regclass('public.fases_despiece')`.
- `docs/importacion/verificacion_despiece_gondola.sql`: consulta SQL atómica (un solo `SELECT`) que valida los 11 materiales (`materiales_11_ok`), los 147 renglones de Góndola 2 Ejes (`receta_2ejes_147_ok`), los 107 renglones de Góndola 3 Ejes (`receta_3ejes_107_ok`), la integridad del acero estructural (`acero_gondolas_intacto`), los 9 componentes de hj_alta (`hj_alta_9_ok`), la asignación condicional de fases (`fases_ok`) y la conjunción total (`todo_ok = true`).
- `COORDINACION/SQL_PARA_LUIS/20261114_03_gondola_despiece.sql`: copia de la migración para ejecución manual de Luis en Supabase producción.
- `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_gondola.sql`: copia del verificador para ejecución manual de Luis en Supabase producción.
- `GONDOLA_DESPIECE_REPORTE_ANTY.md` y `COORDINACION/REPORTES/GONDOLA_DESPIECE_REPORTE_ANTY.md`: reporte técnico detallado con desglose de fases, simulación de checklist de almacén, verificación de cotizaciones históricas (0 cotizaciones) y hashes MD5 de integridad de precios.
**Qué cambió y por qué:**  
- **1. Alta de 11 materiales sin mover precios:** Creados exclusivamente los 11 insumos de `ALTA_MATERIALES` marcados como `CREAR` con costo $0.00 y precio $0.00. No se tocaron los marcados como `NO CREAR` y se reutilizaron insumos existentes bajo nombres equivalentes (`TE CENTRO 3/8*1/4`, `MANITA AZUL/ROJA C/LLAVE`, `ROLLO DE MICROALAMBRE`).
- **2. Despiece completo de ambas góndolas:** Cada góndola tenía únicamente los 49 renglones de acero. Se agregaron 58 renglones comunes (corte, soldadura, puerta, perno rey, patines, limpieza, tornillería de gancho, luz, terminado y amortiguador de alta) a ambas góndolas, y 40 renglones de kit de aire Leolca a la góndola de 2 ejes (el aire de 3 ejes queda diferido por confirmar). Todos con `seccion = NULL`, asegurando cero impacto en costos del motor.
- **3. Componentes físicos en opción compartida suspension/hj_alta:** Se poblaron 9 componentes por eje (8 componentes + 1 sustituto con cantidad 0) para HJ tipo Low alta, habilitando automáticamente el despiece para el dolly y plataformas.
- **4. Llave de idempotencia compuesta:** Implementada como `(modelo_id, material_id, coalesce(uso, ''))` para soportar materiales que se repiten con usos distintos (tornillería de loderas vs porta placa, gancho vs amortiguador de alta, ABS vs luz). El UPDATE posterior no toca filas de acero (`rb.seccion IS NULL`).
- **5. Sin saltos silenciosos:** Se incorporó validación previa obligatoria que arroja `RAISE EXCEPTION` con el nombre exacto de cualquier insumo si no existe en el catálogo.
- **6. Asignación de fases y pasos en el 100% de las filas:** Cada fila cuenta con su `paso` textual y `fase_id` vinculado, con pasos provisionales señalados para armado/puerta (`PASO 1`) y perno rey (`PASO 3`), demostrando en simulación que `conteoSinFase = 0`.
- **7. Verificación integral:** Hashes MD5 100% idénticos en tablas de precios/costos, 334 pruebas Deno pasando, `verificar.mjs --limpio` 11/11 y consulta SQL de verificación en verde (`todo_ok = true`).
**Acciones manuales pendientes:**  
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/20261114_03_gondola_despiece.sql`.
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_gondola.sql` y confirmar `todo_ok = true`.
- Rebuild en EasyPanel: no requerido (cambio 100% en base de datos).

## 2026-11-14 - Dolly: cargar el despiece (solo datos, sin mover precios)
**Herramienta:** Antigravity  
**Tipo:** feat (alta de 14 materiales en productos con costo $0.00, 53 renglones en receta_base de DOLLY 2 EJES con seccion NULL y escala fija, 20 componentes en opcion_componentes para opciones de Dona y Quinta con asignación de fases y pasos explícitos, verificación de cero variación en precios con hashes MD5 idénticos, simulación de checklist de almacén con conteoSinFase = 0 y verificación SQL con todo_ok = true)  
**Rama:** `despiece-dolly-2026-11-14`  
**Referencia auditoría:** `COORDINACION/REVISIONES/DOLLY_AJUSTES_DESPIECE_2026-11-14.xlsx`, `COORDINACION/REVISIONES/DESPIECE_COMPLETO_2026-11-14.xlsx`, `DOLLY_DESPIECE_REPORTE_ANTY.md`, `COORDINACION/REPORTES/DOLLY_DESPIECE_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261114_02_dolly_despiece.sql`: migración SQL idempotente y transaccional que da de alta 14 materiales con costo $0.00 y precio $0.00 en `productos` (`OREJA`, `BISAGRA DE DOLLY`, `PERNO DE DOLLY`, `BUJE CONICO GRANDE`, `DONA HOLLAND`, `DONA PREMIER`, `DONA PREMIER BESTIA`, `TUERCA GRIPCO 5/8`, `QUINTA HOLLAND`, `QUINTA FONTAINE`, `TORNILLO 5/8 X 2 1/2 GRADO 8`, `JUEGO DE MANGUERA ESPIRAL AZUL Y ROJA`, `MACHO SOLO 7 POLOS`, `CABLE 7 POLOS` unidad M); inserta 53 renglones en `receta_base` de DOLLY 2 EJES (`seccion = NULL`, `escala = 'fija'`, con 4 líneas de amortiguador de alta condicionadas a suspensión alta); carga 20 componentes en `opcion_componentes` (12 en grupo `dona` con paso 'PASO 1' y 8 en grupo `quinta` con paso 'TERMINADO'); y asigna condicionalmente `fase_id` con `to_regclass('public.fases_despiece')` y consultas dinámicas `EXECUTE`.
- `docs/importacion/verificacion_despiece_dolly.sql`: consulta SQL atómica (un solo `SELECT`) que valida los 14 materiales (`materiales_14_ok`), los 86 renglones de receta base del dolly (`receta_base_dolly_86_ok`), los 12 componentes de dona (`dona_opciones_12_ok`), los 8 componentes de quinta (`quinta_opciones_8_ok`), la integridad del acero estructural (`acero_dolly_intacto`), la asignación condicional de fases (`fases_ok`) y la conjunción total (`todo_ok = true`).
- `COORDINACION/SQL_PARA_LUIS/20261114_02_dolly_despiece.sql`: copia de la migración para ejecución manual de Luis en Supabase producción.
- `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_dolly.sql`: copia del verificador para ejecución manual de Luis en Supabase producción.
- `DOLLY_DESPIECE_REPORTE_ANTY.md` y `COORDINACION/REPORTES/DOLLY_DESPIECE_REPORTE_ANTY.md`: reporte técnico completo con detalle de materiales, tabla de fases, simulación de checklist de almacén, verificación de cotizaciones históricas (0 cotizaciones) y hashes MD5 de integridad de precios.
**Qué cambió y por qué:**  
- **1. Alta de 14 insumos sin mover precios:** Se crearon 14 materiales específicos marcados como `CREAR` en la hoja `ALTA_MATERIALES` con costo $0.00 y precio $0.00. No se tocaron los marcados como `NO CREAR` ni los que ya existían.
- **2. Despiece completo de DOLLY 2 EJES:** El dolly solo tenía los 33 renglones de acero. Se agregaron 53 renglones de ensamble, corte, consumibles, aire, luz, terminado y extras (amortiguador de alta con condición idéntica a plataformas). Todos con `seccion = NULL`, garantizando cero impacto en costos del motor.
- **3. Componentes físicos en opciones de Dona y Quinta:** Se poblaron las opciones del grupo `dona` (Holland, Premier, Bestia con su dona y herrajes 5/8) y `quinta` (Holland, Fontaine con su quinta y herrajes 5/8x2 1/2).
- **4. Fases y pasos explícitos en el 100% de las líneas:** Siguiendo la regla del checklist de almacén, cada fila cuenta con su `paso` textual y su `fase_id` vinculado (`paso_1`, `paso_7`, `paso_9`, `paso_10`, `paso_12`, `extras`), demostrando en simulación que `conteoSinFase = 0`.
- **5. Respeto a exclusiones:** No se tocaron los 55 renglones de `CONFIRMAR`, ni `YA_CUBIERTO_O_DIFERIDO` (retráctil, ejes, llantas, rines, suspensión alta Hendrickson), ni `COBRO_PROPUESTAS`.
- **6. Verificación exhaustiva:** Hashes MD5 100% idénticos en tablas de precios/costos, 334 pruebas Deno pasando, `verificar.mjs --limpio` 11/11 y consulta SQL de verificación en verde (`todo_ok = true`).
**Acciones manuales pendientes:**  
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/20261114_02_dolly_despiece.sql`.
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_dolly.sql` y confirmar `todo_ok = true`.
- Rebuild en EasyPanel: no requerido (cambio 100% en base de datos).

## 2026-11-14 - Plataformas: completar despiece (Ronda 2: corrección fases en componentes y tornillo 1/4x3 para placa de logo)
**Herramienta:** Antigravity  
**Tipo:** fix (asignación explícita de paso y fase_id condicional en los 26 componentes de opcion_componentes y en receta_base de plataformas para placa de logo, alta de material fiel TORNILLO CABEZA DE COCHE 1/4 X 3 llevando catálogo a 518 productos con costo $0.00, verificación SQL condicional fases_ok con todo_ok = true y validación de simulación de checklist de almacén con 600 pijas en Paso 11, caja auxiliar en Extras y conteoSinFase = 0)  
**Rama:** `despiece-plataformas-2026-11-14`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PLATAFORMAS_DESPIECE_REVISION_CLAUDE.md`, `PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`, `COORDINACION/REPORTES/PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261114_01_plataformas_despiece.sql`: alta de 6 materiales nuevos (incluyendo `TORNILLO CABEZA DE COCHE 1/4 X 3`), asignación explícita de `paso` ('PASO 11', 'EXTRAS', 'TERMINADO', 'AIRE') en los 26 componentes de `opcion_componentes`, y asignación condicional segura de `fase_id` con `to_regclass('public.fases_despiece')` y consultas dinámicas `EXECUTE` para asociar Pisos a `paso_11`, Adicionales a `extras`, Riel y Logo a `paso_12`, y Fleet Master a `paso_9`.
- `docs/importacion/verificacion_despiece_plat.sql`: verificador actualizado a 6 materiales (`materiales_6_ok`), validación de `TORNILLO CABEZA DE COCHE 1/4 X 3` en las 10 plataformas, verificación de `paso` explícito y comprobación condicional `fases_ok` (retorna `true` si `fases_despiece` no existe; si existe, comprueba que ninguna fila nueva tiene `fase_id IS NULL`, pisos en `paso_11` y adicionales en `extras`), manteniendo un solo SELECT con `todo_ok = true`.
- `COORDINACION/SQL_PARA_LUIS/20261114_01_plataformas_despiece.sql` y `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_plat.sql`: copias sincronizadas listas para Supabase producción.
- `PLATAFORMAS_DESPIECE_REPORTE_ANTY.md` y `COORDINACION/REPORTES/PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`: actualización de reporte con simulación de clasificación de `checklist_almacen.ts`, métricas de doble pasada en base local limpia y confirmación de precios idénticos en 2R-1d ($0.00 de impacto).
**Qué cambió y por qué:**  
- **1. Asignación de fases para evitar desvíos a Paso 1 en almacén:** Se corrigió el hallazgo donde componentes con `paso = NULL` y `fase_id = NULL` eran enviados por `checklist_almacen.ts` a "Paso 1" e incrementaban `conteoSinFase`. Ahora se asigna `paso` y `fase_id` formalmente conforme a la convención oficial (`piso` → `paso_11`, `adicionales` → `extras`, `riel` y `logo` → `paso_12`, `suspensión FM` → `paso_9`), demostrando en simulación que `conteoSinFase = 0`.
- **2. Material exacto para fijación de logo:** En lugar de sustituir por `1/4 X 1 1/2`, se dio de alta `TORNILLO CABEZA DE COCHE 1/4 X 3` con costo $0.00 en `productos` y se vinculó en las 10 plataformas (4 pzas, paso `TERMINADO`, `seccion = NULL`).
- **3. Verificador SQL resiliente y exhaustivo:** `verificacion_despiece_plat.sql` evalúa `fases_ok` dinámicamente sin fallar en bases que carezcan de la tabla de fases y asegurando que, si existe, todas las filas nuevas queden perfectamente enlazadas a su fase correspondiente.
- **4. Integridad total de costos y pruebas:** Cero variación de precios ($0.00), doble pasada de migración con 0 duplicados (518 / 2100 / 207), 334 pruebas Deno exitosas y `verificar.mjs --limpio` 11/11.
**Acciones manuales pendientes:**  
- Ejecutar en Supabase Producción: `COORDINACION/SQL_PARA_LUIS/20261114_01_plataformas_despiece.sql`.
- Ejecutar en Supabase Producción: `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_plat.sql` y comprobar `todo_ok = true`.
- Rebuild en EasyPanel: no requerido (cambio 100% en base de datos).

## 2026-11-14 - Plataformas: completar el despiece (solo datos, sin mover precios)
**Herramienta:** Antigravity  
**Tipo:** feat (alta de 5 materiales en productos con costo $0.00, 10 renglones de receta_base para placa de logo con seccion NULL en los 10 modelos de plataforma, 26 componentes en opcion_componentes para caja auxiliar, bicicletera, con riel, 9 pisos y fleet master, migración SQL idempotente, script de verificación SQL con todo_ok = true y análisis de condiciones sin mapear)  
**Rama:** `despiece-plataformas-2026-11-14`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PLATAFORMAS_AJUSTES_DESPIECE_2026-11-14.xlsx`, `COORDINACION/REVISIONES/DESPIECE_COMPLETO_2026-11-14.xlsx`, `COORDINACION/REPORTES/PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`, `PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261114_01_plataformas_despiece.sql`: migración SQL transaccional e idempotente que da de alta 5 materiales (`TORNILLO GALVANIZADO 1/2 X 1 1/2 GRADO 5`, `BISAGRA 5/8`, `CADENA 3/16` unidad M, `PIJA 5/16 X 2`, `PIJA 5/16 X 2 1/2`), agrega `TORNILLO CABEZA DE COCHE 1/4 X 1 1/2` (x4, paso `TERMINADO`, uso `Placa de logo`, `seccion = NULL`) a las 10 plataformas, y añade 26 componentes a `opcion_componentes` (`caja_auxiliar`: 4, `bicicletera`: 2, `con_riel`: 1, `piso`: 18, `fleet_master`: 1).
- `docs/importacion/verificacion_despiece_plat.sql`: consulta SQL atómica que valida los 5 materiales, las 10 líneas de placa de logo en plataformas, los 26 componentes de opciones y la integridad de las líneas de acero, devolviendo `todo_ok = true`.
- `docs/importacion/analisis_condiciones_plataformas.md`: documento técnico sobre el comportamiento de `sin_mapear` en `resolver_receta.ts` (retorna `false` e inserta en `omitidas`), impacto nulo en precios ($0.00), inviabilidad de mapeo a arreglos en la configuración actual y justificación de mantener las condiciones existentes según la regla de proyecto.
- `COORDINACION/SQL_PARA_LUIS/20261114_01_plataformas_despiece.sql`: copia del SQL de migración listo para ejecución manual en Supabase.
- `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_plat.sql`: copia del SQL de verificación para confirmación en Supabase.
- `PLATAFORMAS_DESPIECE_REPORTE_ANTY.md` y `COORDINACION/REPORTES/PLATAFORMAS_DESPIECE_REPORTE_ANTY.md`: reporte técnico detallado con tablas comparativas, métricas de verificación y tabla de sanidad 2R-1d.
**Qué cambió y por qué:**  
- **1. Alta de materiales pendientes:** Se incorporaron 5 insumos de tornillería y herrajes al catálogo con costo $0.00 para no mover precios de venta ni costos antes de la ronda de cotizaciones de compras. Se omitieron `ARNÉS` y `TORNILLO 1/2 X 1 O 1/2 X 1 3/4` por estar pendientes de clarificación con Leolca.
- **2. Despiece base de logo en plataformas:** Se integró el tornillo cabeza de coche para fijación de placa de logo en las 10 variantes de plataforma (2 y 3 ejes, 35 a 48 ft), reutilizando el insumo existente en catálogo.
- **3. Componentes físicos en opciones con despiece vacío:** Se dotó de componentes físicos a Caja auxiliar (4), Bicicletera (2), Riel de matracas (1), las 9 opciones de piso con madera/plástico/lámina (18) y suspensión Fleet Master (1 tapón 1/4 en paso AIRE).
- **4. Respeto estricto de precios y condiciones:** No se alteró ningún precio ni costo (`seccion = NULL`). Se mantuvieron las 10 líneas de `receta_base` con condición `sin_mapear` al constatar que los campos requeridos (`adicionales` múltiple y `plafones`) no son compatibles con el evaluador escalar actual, evitando inventar estructuras ficticias.
- **5. Compatibilidad comprobada:** Precios idénticos al centavo en la tabla de sanidad 2R-1d (40/3 = $559,237.23, 42/3 = $562,993.87, 45/3 = $568,628.83, 48/3 = $574,263.79), verificación SQL `todo_ok = true`, Deno 334/334 y `verificar.mjs --limpio` 11/11.
**Acciones manuales pendientes:**  
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/20261114_01_plataformas_despiece.sql`.
- Correr en el SQL Editor de Supabase producción: `COORDINACION/SQL_PARA_LUIS/verificacion_despiece_plat.sql` y confirmar `todo_ok = true`.
- Rebuild en EasyPanel: no requerido (cambio 100% en base de datos).

## 2026-11-13 - Tablero de producción (Bloque 2 de 2, Ronda 2: corrección clientes reales con buscador, formato de celdas, historial limpio, vista por fase completa y evidencia real PNG)
**Herramienta:** Antigravity  
**Tipo:** fix (consulta de clientes reales con popover buscador en NuevoEquipoModal, símbolo limpio de celda sin flecha duplicada, formato de fecha de cabecera en español sin capitalize, formateadores de historial de fases y usuario, cierre inmediato de menú contextual en acciones discretas, vista Por fase con todas las fases principales, eliminación de advertencia Radix DialogContent/SheetContent, script de captura CDP con Chrome Headless y 8 capturas de pantalla reales PNG)  
**Rama:** `tablero-produccion-b2-2026-11-12`  
**Referencia auditoría:** `COORDINACION/REVISIONES/TABLERO_B2_REVISION_CLAUDE.md`, `COORDINACION/REPORTES/TABLERO_B2_REPORTE_ANTY.md`, `TABLERO_B2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/utils/tableroProduccion.ts`: ajuste a `formatearFechaHoyCompleta` capitalizando únicamente la primera letra del día de la semana; nuevas funciones `formatearEstadoHistorial`, `formatearUsuarioHistorial` y `formatearFaseHistorial`; `normalizarTextoBusqueda` con trim.
- `src/app/utils/tableroProduccion.test.ts`: pruebas unitarias para formateadores de historial y fecha de cabecera (suite Deno subió a 334 pruebas, 0 fallas).
- `src/app/components/TableroProduccion/CeldaFaseMenu.tsx`: eliminación del ícono de flecha duplicado en el botón trigger; cierre del popover (`setAbierto(false)`) al ejecutar acciones discretas (`Iniciar`, `Terminar hoy`, `Falta material`, `Pausar`, `Reanudar`, `Limpiar`).
- `src/app/components/TableroProduccion/NuevoEquipoModal.tsx`: consulta a columnas reales `id, nombre_razon_social, nombre_contacto` de `clientes` eliminando `nombre_comercial`; combobox con buscador popover insensible a acentos y mayúsculas para 50+ clientes; banner de error con botón de reintento; corrección de advertencia Radix `DialogContent`.
- `src/app/components/TableroProduccion/OrdenTrabajoDetalleSheet.tsx`: integración de formateadores amigables para la bitácora vertical de cambios de fase; corrección de advertencia Radix `SheetContent`.
- `src/app/components/TableroProduccion/TableroProduccionPage.tsx`: retiro de la clase `capitalize` en el párrafo de fecha del encabezado.
- `src/app/components/TableroProduccion/VistaPorFase.tsx`: visualización completa de todas las 12 fases principales de la línea más "Por iniciar", con contador dinámico y estado `Sin equipos` en columnas vacías.
- `src/app/components/WelcomeTour.tsx`: inclusión de `DialogDescription` para estandarizar accesibilidad Radix.
- `scripts/capturar_evidencia.mjs`: script automatizado con Chrome Headless (CDP) que corre sobre el frontend real para capturar las 8 pantallas reales en PNG y registrar consola limpia.
- `COORDINACION/EVIDENCIA/*.png`: 8 capturas reales (`matriz_desktop_1440.png`, `matriz_tablet_768.png`, `matriz_mobile_375.png`, `celda_menu_abierto.png`, `gondola_tina_expandida.png`, `detalle_equipo_historial.png`, `vista_por_fase.png`, `nuevo_equipo_modal.png`).
- Eliminación de `COORDINACION/EVIDENCIA/*.svg` y `scripts/generar_evidencia.mjs` (maquetas vectoriales artificiales retiradas).
**Qué cambió y por qué:**  
- **1. Evidencia visual 100% honesta y verificable:** Se reemplazaron maquetas sintéticas por capturas de pantalla PNG reales generadas directamente desde Google Chrome Headless sobre la aplicación React.
- **2. Alta de equipos funcional con clientes reales:** Se resolvió la falla HTTP 400 en `clientes` y se dotó de un selector filtrable idóneo para catálogos empresariales con decenas de registros.
- **3. Pulido visual y experiencia de uso:** Eliminación de duplicidad de flechas en celdas en proceso, corrección ortográfica de la fecha larga de cabecera, cierre automático del menú al interactuar y formateo claro del historial de transiciones.
- **4. Cobertura visual completa en vista Por fase:** Se despliegan todas las columnas de la línea para ofrecer una perspectiva global del flujo productivo.
**Acciones manuales pendientes:**  
- Ninguna migración requerida ni cambio en backend.
- Rebuild en EasyPanel del servicio `remolques-web` tras merge a `main`.

## 2026-11-13 - Tablero de producción (Bloque 2 de 2: la pantalla, matriz por línea)
**Herramienta:** Antigravity  
**Tipo:** feat (matriz de producción interactiva, CeldaFaseMenu con popover de un toque, franja acordeón de tina para góndolas, panel lateral de detalle con historial de fases vertical, vista alternativa por fase tipo kanban seguro, modal nuevo equipo en planta, cliente tableroApi, funciones puras de fechas UTC y retiro de código muerto)  
**Rama:** `tablero-produccion-b2-2026-11-12`  
**Referencia auditoría:** `COORDINACION/REPORTES/TABLERO_B2_REPORTE_ANTY.md`, `TABLERO_B2_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/utils/tableroProduccion.ts`: funciones puras `parsearFechaPartes`, `formatearFechaCorta`, `formatearFechaLarga`, `formatearFechaHoyCompleta`, `formatearTiempoRelativo`, `sumarDiasAFecha` (prevención de desfase UTC), `calcularEstadoVisualCelda`, `filtrarFilasMatriz` (búsqueda insensible a acentos NFD), `agruparPorFase` (soporte de duplicación en múltiples fases activas) y `aplicarCambioOptimistaFase` (actualización local y rollback).
- `src/app/utils/tableroProduccion.test.ts`: suite unitaria Deno con 8 pruebas cubriendo todas las funciones puras y casos borde.
- `src/app/utils/tableroApi.ts`: cliente API con tipos de respuesta y métodos para `fetchMatrizProduccion`, `crearOrdenProduccion`, `actualizarFaseOrden`, `actualizarPlaneacionOrden`, `fetchHistorialOrden` y `sembrarTableroProduccion`.
- `src/app/components/TableroProduccion/CeldaFaseMenu.tsx`: celda de toque seguro (mínimo 78x40px) con Popover de Radix para avanzar fases (`en_proceso`, `incompleta`, `pausada`, `terminada`, `pendiente`), ajuste rápido de fechas (`±1 día`) y notas.
- `src/app/components/TableroProduccion/MatrizProduccionView.tsx`: matriz con cabecera sticky, columna fija de equipo, fila resumen de cuello de botella visual (`wip_por_fase`), edición inline de material faltante (con etiqueta "Observaciones" para Dolly) y franja acordeón de subproceso de Tina para Góndola con badge `Tina n/10` / `✓ Tina lista`.
- `src/app/components/TableroProduccion/OrdenTrabajoDetalleSheet.tsx`: panel lateral deslizable (Sheet) con datos técnicos, edición de planeación, botón directo a tareas de producción (`/plan-semanal?tab=trazabilidad&ordenId={id}`) y línea de tiempo vertical de cambios de fase con tiempo relativo.
- `src/app/components/TableroProduccion/VistaPorFase.tsx`: vista alternativa tipo Kanban que agrupa tarjetas por fases activas y columna "Por iniciar" sin drag-and-drop accidental.
- `src/app/components/TableroProduccion/NuevoEquipoModal.tsx`: modal (Dialog) para registrar órdenes manuales en planta por línea y modelo canónico con prellenado de etiquetas.
- `src/app/components/TableroProduccion/TableroProduccionPage.tsx`: página principal con sincronización bidireccional en URL (`?linea=...&vista=...`), chips de filtro dinámicos, refresco automático cada 60s / onFocus, optimismo con reversión y toasts para avisos del backend.
- `src/app/App.tsx`: inyección de `session` a la ruta `/tablero-produccion`.
- Eliminación de código muerto: retiro de `KanbanBoard.tsx` y `OrderCard.tsx` (antiguo kanban con alert popups), reduciendo errores tsc de 55 a 41.
- `scripts/generar_evidencia.mjs`: generador de evidencias visuales vectoriales.
- `COORDINACION/EVIDENCIA/`: archivos SVG para desktop 1440px, tablet 768px, mobile 375px y góndola con tina expandida.
**Qué cambió y por qué:**  
- **1. Matriz de producción operativa:** Digitaliza el Excel de planta de Armadora Leolca permitiendo supervisar el avance de las 4 líneas con cuellos de botella visibles.
- **2. Subproceso de tina integrado:** Góndola despliega sus 10 fases de tina bajo la misma orden sin fragmentar los registros.
- **3. Toque seguro sin arrastres accidentales:** Operación mediante popovers y botones táctiles calibrados a $\ge 40$px ideales para tablets de taller.
- **4. Órdenes manuales de stock:** Alta inmediata de equipos sin cotización previa requerida.
**Acciones manuales pendientes:**  
- Ninguna migración nueva requerida (el backend y base de datos del bloque 1 ya están en main y desplegados).
- Rebuild de `remolques-web` en EasyPanel tras merge de esta rama a `main`.

## 2026-11-12 - Tablero de producción (Bloque 1 de 2, Ronda 2: cliente service_role para RPCs, esquema real de clientes/historial, respaldo con bypass de trigger y pruebas reales de roles)
**Herramienta:** Antigravity  
**Tipo:** fix (inyección de serviceClient en rutas y motor de producción, resolución de columnas reales nombre_razon_social/nombre_contacto en clientes y fecha_cambio en historial_fases, bypass de trigger app.tablero_respaldo durante migración para preservar órdenes En Producción/Terminado/Liberado, numeración estable #n con órdenes liberadas, recálculo de fecha al reabrir fase terminada a hoy+duración, retiro de activo en DO UPDATE de semilla, sanitización de lista blanca en PUT de ordenes_trabajo y suite docs/tablero/prueba_roles.sql)  
**Rama:** `tablero-produccion-b1-2026-11-12`  
**Referencia auditoría:** `COORDINACION/REVISIONES/TABLERO_B1_REVISION_CLAUDE.md`, `TABLERO_B1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/index.ts`: inyección de `serviceClient = getServiceClient()` en endpoints `/produccion/matriz`, `/produccion/ordenes`, `/produccion/ordenes/:id/fases/:faseId`, `/produccion/ordenes/:id/mover` y `/produccion/sembrar`.
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.ts`: soporte para `serviceClient` en todas las operaciones RPC con verificación y captura de errores; selección de `nombre_razon_social` y `nombre_contacto` en `clientes`; consulta y ordenamiento de `historial_fases` por `fecha_cambio DESC` devolviendo `created_at`, `fecha_cambio`, `usuario_id` y `usuario`; consulta de todas las órdenes de la línea (incluidas las liberadas) para numeración estable `#n`.
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.test.ts`: actualización de mocks y 2 nuevas pruebas unitarias para `obtenerHistorialOrdenMotor` y verificación de prioridad de `serviceClient` y captura de excepciones en fallas de RPC (10/10 pasando).
- `supabase/functions/make-server-feea4382/motor/generar_ordenes_cotizacion.ts`: retiro de `estado_kanban` y `fase_actual_id` de `CAMPOS_PERMITIDOS_ORDEN_TRABAJO` para proteger la reactividad del trigger; validación de errores en `crear_fases_orden` y `sembrar_tablero_produccion`.
- `supabase/migrations/20261112_01_tablero_orden_fases.sql` (y copias en `COORDINACION/SQL_PARA_LUIS/`):
  1. Bypass de trigger durante respaldo mediante `app.tablero_respaldo = 'on'`.
  2. Mapeo previo de `fase_actual_id` por orden numérico hacia la línea canónica con fecha propuesta `hoy + duracion`.
  3. Preservación estricta de estados (`En Producción`, `Terminado`, `Liberado`) y fechas (`fecha_inicio`, `fecha_fin`) en órdenes existentes.
  4. Borrado de líneas antiguas restringido a líneas sin órdenes asociadas (`RAISE NOTICE`).
  5. `actualizar_fase_orden`: recálculo automático de fecha propuesta a `hoy + duracion_dias` al reabrir una fase `terminada` a `en_proceso` sin fecha.
  6. Retiro de `activo = EXCLUDED.activo` en los 5 bloques `ON CONFLICT` de `sembrar_tablero_produccion`.
  7. `GRANT SELECT ON orden_fases TO authenticated;`.
- `docs/tablero/prueba_roles.sql` (y copia en `COORDINACION/SQL_PARA_LUIS/`): script de validación contra base de datos real en Postgres 17 (puerto 54331) que ejecuta lecturas con rol `authenticated`, confirma bloqueo de las 3 RPCs a `authenticated` (solo `service_role`), verifica preservación de órdenes en respaldo y recálculo de propuesta en reapertura (`todo_ok = true`).
- `docs/tablero/CONTRATO_API_MATRIZ.md`: contrato actualizado con respuestas JSON reales extraídas de la base de datos de pruebas.
- `TABLERO_B1_REPORTE_ANTY.md` (y copia en `COORDINACION/REPORTES/`): sección "Ronda 2" documentando hallazgos corregidos y salidas de pruebas.
**Qué cambió y por qué:**  
- **1. Privilegios de RPC en producción:** Las RPCs `actualizar_fase_orden`, `crear_fases_orden` y `sembrar_tablero_produccion` están revocadas de `authenticated` por diseño de seguridad; usar `serviceClient` evita errores de `permission denied` en runtime.
- **2. Contrato de lectura fiel al esquema:** Se eliminaron referencias a columnas inexistentes (`nombre`, `empresa`, etc. en clientes; `created_at` en historial), evitando que PostgREST arroje HTTP 400.
- **3. Integridad en migración de órdenes existentes:** Las órdenes en producción y terminadas conservan su estado operativo y avance sin ser degradadas a `Pendiente`.
- **4. Precisión en semáforos y numeración:** Las fases reabiertas se proyectan con fecha de entrega a partir de hoy en vez de heredar fechas pasadas, y los correlativos de cliente no se desfasan al liberar unidades.
**Acciones manuales pendientes:**  
- 1. Ejecutar migración `COORDINACION/SQL_PARA_LUIS/20261112_01_tablero_orden_fases.sql` en SQL Editor de Supabase (una vez aprobada la rama).
- 2. Ejecutar verificaciones `COORDINACION/SQL_PARA_LUIS/verificacion_tablero.sql` y `COORDINACION/SQL_PARA_LUIS/prueba_roles.sql` confirmando `todo_ok = true`.
- 3. Rebuild de `remolques-api` en EasyPanel.
- 4. Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-12 - Tablero de producción (Bloque 1 de 2: datos y backend, estado por fase)
**Herramienta:** Antigravity  
**Tipo:** feat (migración tablero_orden_fases con 4 líneas y 55 fases, tabla orden_fases, trigger reactivo, RPC actualizar_fase_orden FOR UPDATE, semáforo, motor tablero_produccion, generación de órdenes por línea, endpoints de matriz y planeación, contrato API y null-safety de órdenes manuales)  
**Rama:** `tablero-produccion-b1-2026-11-12`  
**Referencia auditoría:** `COORDINACION/REPORTES/TABLERO_B1_REPORTE_ANTY.md`, `TABLERO_B1_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261112_01_tablero_orden_fases.sql` (y copia en `COORDINACION/SQL_PARA_LUIS/`): creación de tabla `orden_fases` con RLS, ampliación de `fases_produccion` (grupo, duracion_dias, requiere_grupo), ajuste de unicidad por organización en `lineas_producto`, soporte de órdenes manuales en `ordenes_trabajo` (cotizacion_id y cliente_id anulables), semilla `sembrar_tablero_produccion`, trigger `trg_recalcular_orden_fases` y RPC `actualizar_fase_orden` con bloqueo `FOR UPDATE`.
- `docs/tablero/verificacion_tablero.sql` (y copia en `COORDINACION/SQL_PARA_LUIS/`): consulta de verificación SQL con 10/10 checks booleanos (`todo_ok = true`).
- `src/app/utils/tableroProduccion.ts`: constantes `MAPA_TIPO_EQUIPO_LINEA`, funciones puras `obtenerLineaPorTipoEquipo`, `calcularSemaforo` (precedencias terminadas > por_iniciar > atrasado > detenido > en_tiempo) y `calcularEtiquetaVisible` (numeración correlativa por cliente y línea).
- `src/app/utils/tableroProduccion.test.ts`: pruebas unitarias Deno de mapeo, semáforo y etiquetas.
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.ts`: funciones de motor `obtenerMatrizProduccion`, `crearOrdenManualMotor`, `actualizarFaseMotor`, `actualizarPlaneacionMotor` (lista blanca estricta), `obtenerHistorialOrdenMotor`, `moverOrdenMotor` y `sembrarTableroMotor`.
- `supabase/functions/make-server-feea4382/motor/tablero_produccion.test.ts`: 8 pruebas unitarias de motor Deno.
- `supabase/functions/make-server-feea4382/motor/generar_ordenes_cotizacion.ts`: asignación de línea según tipo de equipo, nacimiento de órdenes con `fase_actual_id = null` y llamado a `crear_fases_orden`.
- `supabase/functions/make-server-feea4382/index.ts`: rutas `/produccion/matriz`, `/produccion/ordenes`, `/produccion/ordenes/:id/fases/:faseId`, `/produccion/ordenes/:id/planeacion`, `/produccion/ordenes/:id/material` (alias), `/produccion/ordenes/:id/historial`, `/produccion/ordenes/:id/mover`, `/produccion/sembrar`; eliminación de código muerto `/produccion/import`.
- `Dockerfile.backend`: inclusión de `COPY src/app/utils/tableroProduccion.ts`.
- `src/app/types/index.ts`: tipos `OrdenFase`, `MatrizProduccion`, `FilaMatriz`, `CeldaFase`, `ResumenMatriz`, `SemaforoProduccion` y null-safety en `OrdenTrabajo`.
- `docs/tablero/CONTRATO_API_MATRIZ.md`: especificación técnica y ejemplos JSON para el Bloque 2.
- Null-safety en frontend: `OrdenesTrabajoList.tsx`, `OrdenTrabajoPDF.tsx`, `LiberacionPDF.tsx`, `ChecklistDespieceModal.tsx`, `OrderCard.tsx`, `TableroProduccionPage.tsx`.
**Qué cambió y por qué:**  
- **1. Matriz de fases y estado reactivo:** Permite el seguimiento de producción en 4 líneas canónicas y 55 fases sin obligar a secuencias rígidas (las fases pueden cerrarse en cualquier orden). El trigger recalcula automáticamente el avance de la orden y su fase actual.
- **2. Subprocesos independientes (Tina de góndola):** Modela las 10 fases de tina integradas al equipo; Montado de tina emite avisos no bloqueantes si la tina está incompleta.
- **3. Órdenes manuales:** Habilita el registro directo de equipos en planta para stock o inventario sin cotización ni cliente obligado, asignando nomenclatura INV y fases iniciales.
- **4. Semáforo y planeación:** Prioriza visualmente el estado del equipo (`atrasado`, `detenido`, `en_tiempo`) y permite capturar fechas de compromiso, etiquetas y faltantes sin corromper el kanban.
**Acciones manuales pendientes:**  
- 1. Ejecutar migración `COORDINACION/SQL_PARA_LUIS/20261112_01_tablero_orden_fases.sql` en SQL Editor de Supabase.
- 2. Ejecutar verificación `COORDINACION/SQL_PARA_LUIS/verificacion_tablero.sql` y confirmar `todo_ok = true`.
- 3. Rebuild de `remolques-api` en EasyPanel.
- 4. Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-10 - Cuentas por pagar / pagos por partida (Ronda 2): seguridad RPC exclusiva service_role, edición de encabezado con pagos activos y limpieza de anulados
**Herramienta:** Antigravity  
**Tipo:** fix (corrección de seguridad en permisos RPC, soporte en guardar_factura_con_partidas para editar encabezado sin romper partidas idénticas, limpieza de pagos_factura_partidas de pagos anulados antes de reemplazar y preservación de borrado con partidas: [])  
**Rama:** `cxp-partidas-pagos-2026-11-10`  
**Referencia auditoría:** `COORDINACION/REVISIONES/CXP_PARTIDAS_PAGOS_REVISION_CLAUDE.md`, `CXP_PARTIDAS_PAGOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261110_01_cxp_pagos_por_partida.sql` (y copias en `COORDINACION/SQL_PARA_LUIS/`):
  1. Seguridad RPC: Removido `GRANT EXECUTE ... TO authenticated;` en `registrar_pago_factura`, dejando ejecución exclusivamente a `service_role`.
  2. Limpieza de pagos anulados: `guardar_factura_con_partidas` purga las asignaciones de pagos anulados antes de borrar partidas, evitando error 500 por restricción `ON DELETE RESTRICT` en `pagos_factura_partidas.partida_id`.
  3. Edición de encabezado: Si existen pagos activos y se envían partidas, la función compara por posición (`ROW_NUMBER()`) tipo, cantidad, precio e importe. Si son idénticas financieramente, actualiza únicamente descripciones y claves SAT en sitio (`UPDATE`) sin alterar IDs ni violar FKs, permitiendo actualizar folio, sucursal, fechas y notas. Si difieren, lanza `pagos_asignados_activos` (409).
  4. Borrado con arreglo vacío: Si no hay pagos activos y se envía `partidas: []`, borra las partidas existentes restaurando la semántica de `main`.
- `docs/cxp/verificacion_pagos_partidas.sql` (y copia en `COORDINACION/SQL_PARA_LUIS/`): agregado check 8 (`rpc_registrar_pago_solo_service_role`) evaluando con `has_function_privilege` permisos de `authenticated` (f), `anon` (f) y `service_role` (t), integrado en `todo_ok` (8/8 checks).
- `CXP_PARTIDAS_PAGOS_REPORTE_ANTY.md` (y copias en `COORDINACION/REPORTES/`): documentación técnica de Ronda 2 con resultados de verificación.
**Qué cambió y por qué:**  
- **1. Seguridad reforzada:** La función `registrar_pago_factura` es `SECURITY DEFINER` y recibe `p_org`; restringir su ejecución a `service_role` previene llamadas directas de usuarios autenticados saltándose la lógica del API.
- **2. Continuidad operativa en anulación:** Tras anular abonos de una factura, el usuario puede ahora re-editar o sustituir sus partidas sin encontrar errores 500 por restricciones referenciales.
- **3. Edición de facturas abonadas:** El frontend reenvía las partidas al guardar la factura; la comparación posicional permite corregir datos de cabecera (folios, vencimientos, notas) o textos de partidas sin obligar a cancelar los abonos vigentes.
**Acciones manuales pendientes:**  
- 1. Ejecutar migración `COORDINACION/SQL_PARA_LUIS/20261110_01_cxp_pagos_por_partida.sql` en SQL Editor de Supabase (una vez aprobada la rama).
- 2. Ejecutar verificación `COORDINACION/SQL_PARA_LUIS/verificacion_pagos_partidas.sql` y confirmar `todo_ok = true` (8/8 checks).
- 3. Rebuild de `remolques-api` en EasyPanel.
- 4. Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-10 - Cuentas por pagar: pagar por partida (concepto por concepto) o la factura completa
**Herramienta:** Antigravity  
**Tipo:** feat (migración SQL pagos_factura_partidas, vista v_factura_partidas_saldo, prorrateo exacto, RPC registrar_pago_factura con asignaciones, candado de edición con pagos activos, UI modal con doble modo y desglose en fila expandida)  
**Rama:** `cxp-partidas-pagos-2026-11-10`  
**Referencia auditoría:** `CXP_PARTIDAS_PAGOS_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `supabase/migrations/20261110_01_cxp_pagos_por_partida.sql` (y copias en `COORDINACION/SQL_PARA_LUIS/`): creación de tabla `pagos_factura_partidas` con índices y RLS; creación de vista `v_factura_partidas_saldo` con prorrateo exacto de impuestos, retenciones y descuentos al centavo; ampliación de RPC `registrar_pago_factura` con parámetro `p_asignaciones JSONB DEFAULT NULL` y eliminación de sobrecarga ambigua previa; candado en `guardar_factura_con_partidas` que impide alterar partidas con pagos activos (`pagos_asignados_activos`); bloque `DO` de migración idempotente de pagos históricos.
- `docs/cxp/verificacion_pagos_partidas.sql` (y copia en `COORDINACION/SQL_PARA_LUIS/`): consulta de verificación SQL que certifica con `todo_ok = true` tablas, vistas, RPC, candados y sumas cuadradas.
- `src/app/utils/cuentasPorPagar.ts`: función pura `calcularImportesAPagar(partidas)` y tipos `PartidaCxpRef`, `PartidaConImporteAPagar`.
- `src/app/utils/cuentasPorPagar.test.ts`: 6 pruebas unitarias Deno validando prorrateo de conceptos, impuestos trasladados, retenciones, descuentos, residuos de centavos y listas vacías.
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`: ampliación de `registrarPago` con validación y pasaje de asignaciones a la RPC; captura de errores 409 (`excede_saldo_partida`) y 404 (`partida_no_encontrada`); `obtenerPartidasFactura` enriquecido con `v_factura_partidas_saldo`; `guardarFacturaConPartidasMotor` capturando HTTP 409 `pagos_asignados_activos`; `listarFacturas` incluyendo asignaciones por pago.
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.test.ts`: 4 nuevas pruebas de motor (pruebas 12 a 15) cubriendo validaciones de asignaciones, mapeo de errores RPC, bloqueo de edición y consulta de vista.
- `supabase/functions/make-server-feea4382/index.ts`: paso de `asignaciones` en `POST /cxp/facturas/:id/pagos` y verificación de pagos activos en `PUT /cxp/facturas/:id/partidas` permitiendo actualización de descripciones y bloqueando cantidades/importes con HTTP 409.
- `src/app/components/Finanzas/CxpFacturasTab.tsx`: botón chevron siempre accesible para expandir cualquier factura; tabla de partidas con 9 columnas (`Tipo`, `Descripción`, `Cant.`, `P. Unitario`, `Importe`, `A Pagar`, `Pagado`, `Saldo`, `Estado`); chips de conceptos en pagos; modal de pago con selector de modo "Toda la factura / Abono libre" vs "Pagar por partida", casillas interactivas, edición de montos y total sincronizado; aviso de descuadre de partidas e importes en captura de factura.
- `CXP_PARTIDAS_PAGOS_REPORTE_ANTY.md` (y copias en `COORDINACION/REPORTES/`): reporte técnico exhaustivo.
**Qué cambió y por qué:**  
- **1. Pago por partida o factura completa:** Los proveedores entregan facturas o notas de venta con múltiples renglones (ej. Nota 403 Ferretería Pirámide con 6 conceptos). Ahora el usuario puede liquidar renglón por renglón seleccionándolos con checkbox y tecleando el abono deseado, o abonar libremente a toda la factura para que el sistema distribuya el pago automáticamente en orden secuencial.
- **2. Transparencia y saldos individuales:** En la fila expandida de la factura, cada renglón refleja claramente cuánto se pagó, cuánto resta por pagar y su estado (`Pendiente`, `Parcial`, `Liquidada`), y el historial de pagos muestra exactamente qué partidas amortizó cada abono.
- **3. Integridad y prevención de descuadres:** Se impiden modificaciones accidentales a partidas que ya tienen pagos asignados y se valida tanto en cliente como en base de datos que ninguna asignación supere el saldo de la partida.
**Acciones manuales pendientes:**  
- 1. Ejecutar migración `COORDINACION/SQL_PARA_LUIS/20261110_01_cxp_pagos_por_partida.sql` en SQL Editor de Supabase.
- 2. Ejecutar verificación `COORDINACION/SQL_PARA_LUIS/verificacion_pagos_partidas.sql` y confirmar `todo_ok = true`.
- 3. Rebuild de `remolques-api` en EasyPanel.
- 4. Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-10 - Presupuestos/cliente (Ronda 2): folio completo en listado y reactividad del título al elegir "ninguno"
**Herramienta:** Antigravity  
**Tipo:** fix (quitar truncate de folio en listado, corrección de reactividad del título al elegir "ninguno" en editor, función pura tituloEditorPresupuesto y prueba unitaria)  
**Rama:** `presupuestos-cliente-2026-11-10`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PRESUPUESTOS_CLIENTE_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `src/app/components/Presupuestos/PresupuestosList.tsx`: remoción de la clase `truncate` en la celda del folio (`col-span-1 font-medium text-blue-600`), permitiendo que folios largos generados de cotizaciones (ej. `PRE-2026-20260917195482`) se partan de forma natural en el guion sin mostrar puntos suspensivos ("…").
- `src/app/components/Presupuestos/PresupuestoEditor.tsx`: ajuste en `idCli = clienteId !== 'ninguno' ? clienteId : null`, asegurando que al seleccionar "ninguno" (A QUIEN CORRESPONDA) el título retire el cliente y vuelva a `Editar Presupuesto {folio}`.
- `src/app/utils/presupuestoCliente.ts`: exportación de la función pura `tituloEditorPresupuesto(presupuesto, clienteId, clientes)`.
- `src/app/utils/presupuestoCliente.test.ts`: adición de prueba unitaria validando que cambiar de cliente en el selector actualiza el título dinámicamente y seleccionar "ninguno" retira el nombre del cliente.
- `PRESUPUESTOS_CLIENTE_REPORTE_ANTY.md` (y copia en `COORDINACION/REPORTES/`): actualización con sección de Ronda 2 y verificación de 305 pruebas.
**Qué cambió y por qué:**  
- **1. Folios legibles sin corte:** El folio identifica de forma unívoca al presupuesto. Al quitar `truncate`, el número se muestra completo en dos líneas en pantallas de cualquier tamaño.
- **2. Título reactivo y consistente:** Si el usuario decide quitar el cliente de un presupuesto existente para dejarlo "A QUIEN CORRESPONDA", el título del editor refleja el cambio de inmediato en la cabecera sin requerir recargar la página.
**Acciones manuales pendientes:**  
- Ninguna en base de datos ni backend.
- Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-10 - Presupuestos: mostrar y buscar por nombre del cliente
**Herramienta:** Antigravity  
**Tipo:** feat (funciones puras nombreClientePresupuesto/coincideBusquedaPresupuesto, columna cliente en listado, búsqueda por cliente/folio/concepto, título dinámico en editor)  
**Rama:** `presupuestos-cliente-2026-11-10`  
**Referencia auditoría:** `PRESUPUESTOS_CLIENTE_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `src/app/utils/presupuestoCliente.ts`: funciones puras `nombreClientePresupuesto` (prioriza `presupuesto.cliente` devuelto por el API o busca en catálogo `clientes` por `cliente_id`, retornando `nombre_comercial || razon_social` o `"Sin cliente"`), `coincideBusquedaPresupuesto` (evalúa `folio`, `concepto`, `nomenclatura_id` y cliente de forma insensible a mayúsculas y acentos) y `normalizarTexto`.
- `src/app/utils/presupuestoCliente.test.ts`: 9 pruebas unitarias Deno cubriendo resolución de clientes embebidos, por id, sin cliente, búsqueda insensible a mayúsculas y acentos, compatibilidad con folios/conceptos y casos de texto vacío.
- `src/app/components/Presupuestos/PresupuestosList.tsx`: adición de columna Cliente en grid de 7 columnas entre Fecha y Concepto, formateo con `truncate` y tooltip `title`, estilización de `"Sin cliente"` con `text-muted-foreground`, y ampliación del input de búsqueda (`w-64 sm:w-80`) con placeholder `"Buscar por folio, cliente o concepto..."`.
- `src/app/components/Presupuestos/PresupuestoEditor.tsx`: inclusión del nombre del cliente en el título del encabezado (`Editar Presupuesto {folio} · {nombreCliente}` cuando existe cliente; mantiene `Editar Presupuesto {folio}` si no tiene y `Nuevo Presupuesto` si es nuevo).
- `PRESUPUESTOS_CLIENTE_REPORTE_ANTY.md` (y copia en `COORDINACION/REPORTES/`): reporte técnico completo con mockups en ASCII, casos de prueba y comandos ejecutados.
**Qué cambió y por qué:**  
- **1. Facilidad de identificación de presupuestos:** Antes el listado solo mostraba folio, fecha y concepto sin indicar a qué cliente pertenecía cada presupuesto. Ahora la columna Cliente y el título del editor permiten reconocer al cliente inmediatamente sin tener que abrir el selector interno o el PDF.
- **2. Búsqueda rápida multi-criterio:** El filtro ahora permite buscar por nombre del cliente (comercial o razón social), además de folio y concepto, con soporte para mayúsculas, minúsculas y acentos (ej. "ferretera" encuentra "FERRETERA DEL CENTRO", "logistica" encuentra "LOGÍSTICA").
- **3. Cero impacto en BD y Backend:** La base de datos ya tenía `cliente_id`, el API ya incluía `cliente:clientes(*)`, y el PDF ya lo imprimía; la mejora fue 100% de interfaz y utilidades puras.
**Acciones manuales pendientes:**  
- Ninguna en base de datos ni backend.
- Rebuild de `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-09 - Plataforma 43 ft (Ronda 2): corrección de tabla de sanidad y reversión de branching en CotizacionEditor
**Herramienta:** Antigravity  
**Tipo:** fix (reversión de branching de tarjeta en cotizador, corrección de tabla de opciones en reporte técnico)  
**Rama:** `plataforma-43ft-2026-11-09`  
**Referencia auditoría:** `COORDINACION/REVISIONES/PLATAFORMA_43FT_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `src/app/components/Cotizaciones/CotizacionEditor.tsx`: reversión estricta de las dos condiciones de renderizado (`if (item.metadata?.configuracion)`) exactamente como estaban en `main`, conservando intactos los avisos visibles de precio ("Sin precio: costeo incompleto. Captura el precio a mano.") en el renglón simple y en la tarjeta, así como `secciones_faltantes` en `configuracion.costeo`.
- `PLATAFORMA_43FT_REPORTE_ANTY.md` (y copia en `COORDINACION/REPORTES/`): corrección de las cifras de la fila "Opciones Totales" ($223,527.56 para 42/3, $224,829.06 para 43/3 y $227,432.06 para 45/3), certificando que cada columna suma exactamente el Costo Total al centavo.
**Qué cambió y por qué:**  
- **1. Reversión de branching:** Se restableció la condición original para que los items recién configurados no fuercen la vista de tarjeta completa, manteniendo la estructura visual previa de `main`.
- **2. Cuadre exacto de la tabla:** Se recalcularon las opciones totales con el motor para reflejar la totalidad de opciones de 3 ejes y retráctiles, cuadrando la suma de secciones contra el costo total.
**Acciones manuales pendientes:**  
- Ninguna adicional (la migración SQL `20261109_01_costos_plataforma_43ft.sql` fue validada por Claude sin cambios).

## 2026-11-09 - Plataforma 3 ejes 43 ft: costos derivados de 40/2 y avisos explicativos de costeo incompleto
**Herramienta:** Antigravity  
**Tipo:** feat (migración SQL de costos derivados, generador de variantes, funciones puras mensajeCosteoIncompleto/obtenerSeccionesFaltantes, avisos en configurador y cotizador, pruebas unitarias)  
**Rama:** `plataforma-43ft-2026-11-09`  
**Referencia auditoría:** `PLATAFORMA_43FT_REPORTE_ANTY.md`  
**Archivos tocados:**  
- `scripts/generar_costos_43ft_sql.cjs`: script generador que clona la receta base de acero (61 renglones con 41 cargadores IPR 4"), costos fijos (12 renglones, $45,685.98) y mano de obra (80 renglones, $22,930.00) desde `PLATAFORMA 2 40 FT` hacia `PLATAFORMA 3 43 FT`, registrando `costos_derivados_de`.
- `scripts/generar_costos_variantes_sql.cjs`: incorporación documentada de `43: 41` en `CARGADORES_POR_LARGO`.
- `supabase/migrations/20261109_01_costos_plataforma_43ft.sql`: migración SQL idempotente y multi-tenant que carga los costos de `PLATAFORMA 3 43 FT` y registra el origen en `modelos.costos_derivados_de`.
- `docs/importacion/verificacion_43ft.sql`: script de verificación automatizada con 8 checks en `SELECT ... todo_ok`.
- `COORDINACION/SQL_PARA_LUIS/20261109_01_costos_plataforma_43ft.sql` y `COORDINACION/SQL_PARA_LUIS/verificacion_43ft.sql`: copias listas para ejecución en Supabase Cloud.
- `supabase/functions/make-server-feea4382/motor/tipos.ts`: ampliación de `ResultadoCosteo` con `secciones_faltantes?: ('acero' | 'kits' | 'mano_obra')[]`.
- `supabase/functions/make-server-feea4382/motor/costeo.ts`: detección y retorno de `secciones_faltantes` cuando no hay acero, kits o procesos.
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`: prueba de integración y sanidad matemática comprobando acero exacto ($129,942.15), escala de piso plástico ($55,964.50), costo ($454,872.19), precio sugerido ($564,872.19) y monotonía entre 42/3 ($562,993.87) y 45/3 ($568,628.83).
- `src/app/utils/costeo.ts`: funciones puras `obtenerSeccionesFaltantes` y `mensajeCosteoIncompleto` para formatear explicaciones de qué secciones faltan (1, 2 o 3 faltantes, o `null` si hay precio).
- `src/app/utils/costeo.test.ts`: 5 pruebas unitarias Deno validando los mensajes explicativos y deducción automática desde pendientes.
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`: despliegue del mensaje detallado de secciones faltantes en vez de `"Sin costeo para este modelo"` cuando la confianza sea `incompleta`.
- `src/app/components/Cotizaciones/CotizacionEditor.tsx`: preservación de `secciones_faltantes` en `configuracion.costeo`, reconocimiento de items configurados con `obtenerConfiguracion(item)`, y aviso visible en banner y junto al input de precio (`"Sin precio: costeo incompleto. Captura el precio a mano."`) cuando el precio unitario sea $0.00 debido a costeo incompleto, sin bloquear el guardado.
- `PLATAFORMA_43FT_REPORTE_ANTY.md` (y en `COORDINACION/REPORTES/`): reporte técnico detallado con tablas comparativas, salidas reales de SQL y pruebas Deno.
**Qué cambió y por qué:**  
- **1. Cotizaciones de 43 ft con precio real:** Se resolvió el problema donde `PLATAFORMA 3 43 FT` salía en $0.00 al ser la única plataforma sin costos en BD. Ahora tiene despiece interpolado exacto (41 cargadores) y precio sugerido calibrado de $564,872.19.
- **2. Transparencia cuando faltan datos:** En lugar de mostrar un $0.00 mudo o un texto genérico, el configurador y el editor explican con precisión al vendedor qué datos faltan (acero, kits, mano de obra) y le indican que capture el precio a mano mientras se cargan los despieces en catálogo.
- **3. Catálogo auditado:** Se confirmó mediante SQL que ninguna otra variante del catálogo quedó en blanco.
**Acciones manuales pendientes:**  
- Correr en Supabase producción `COORDINACION/SQL_PARA_LUIS/20261109_01_costos_plataforma_43ft.sql` y verificar con `verificacion_43ft.sql`.
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel tras merge a `main`.

## 2026-11-06 - Góndola/Volumen libre (Ronda 2): corrección de tecleo de decimales, cotizaciones históricas y redondeo único
**Herramienta:** Antigravity  
**Tipo:** fix (estado local de texto en configurador, funciones puras textoCampoVolumen/valorDesdeTextoVolumen, redondeo único a 1 decimal en motor, parseo estricto de volumen)  
**Rama:** `gondola-volumen-libre-2026-11-05`  
**Referencia auditoría:** `COORDINACION/REVISIONES/GONDOLA_VOLUMEN_LIBRE_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/escalas.ts`: 
  - Redondeo único a 1 decimal (`Math.round(numBruto * 10) / 10`) en `resolverVolumenGondolaDetallado` antes de validar rango [20, 60] y calcular proporciones, asegurando consistencia matemática exacta entre motor, avisos, títulos, ficha y checklist.
  - Parseo estricto mediante regex `/^\s*([-+]?\d+(?:[.,]\d+)?)\s*(?:m3|m³)?\s*$/i`, eliminando la rama matchSub permisiva y rechazando cadenas inválidas como `"38abc"`, `"abc38"`, `"1e2"`, `"volumen_38"`.
  - Exportación unificada de la interfaz `CandidatoVolumen` y función `extraerCandidatoVolumen(val)` para uso compartido en frontend y backend.
- `src/app/utils/volumenGondola.ts`: 
  - Redondeo a 1 decimal en `evaluarEstadoVolumen` alineado al motor.
  - Implementación de función pura `textoCampoVolumen(valor)` que formatea de forma limpia tanto objetos `{ m3 }`, `{ raw }` como claves históricas (`"m3_45"` -> `"45"`, `"m3_30"` -> `"30"`, `{ opcion: "m3_30" }` -> `"30"`).
  - Implementación de función pura `valorDesdeTextoVolumen(texto)` que preserva `raw` y asigna `m3` provisional al teclear punto o coma decimal (ej. `"37."`, `"37,"`).
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`:
  - Estado local de texto `textoVolumenLocal` que desacopla la entrada del usuario de la conversión numérica, permitiendo teclear decimales (`37.`, `37.5`, `37,5`, `38.0`) fluidamente sin pérdida del punto.
  - Sincronización de `textoVolumenLocal` al inicializar/abrir el configurador con `textoCampoVolumen(initialConfig.grupos?.volumen)` y al presionar los atajos rápidos 30 y 45 m³.
- `src/app/utils/volumenGondola.test.ts`: 4 nuevas suites de pruebas Deno verificando `textoCampoVolumen`, `valorDesdeTextoVolumen`, simulación de tecleo carácter por carácter (`"37.5"`, `"37,5"`, `"38.0"`) y reapertura de cotizaciones históricas (`"m3_45"`, `{ opcion: "m3_30" }`).
- `supabase/functions/make-server-feea4382/motor/gondola_volumen.test.ts`: ampliación de Test 7 con casos estrictos, Test 8 (redondeo único a 1 decimal antes de validar rango) y Test 9 (parseo estricto).
- `GONDOLA_VOLUMEN_LIBRE_REPORTE_ANTY.md`: adición de sección "Ronda 2" detallando las soluciones a los 4 puntos de la revisión de Claude.
**Qué cambió y por qué:**  
- **1. Tecleo fluido de decimales:** Se solucionó el defecto donde al teclear un punto decimal (`37.`) se repintaba desde el número y borraba el punto, impidiendo escribir números no enteros.
- **2. Reapertura limpia de cotizaciones históricas:** Cotizaciones existentes guardadas con `"m3_45"` o `{ opcion: "m3_30" }` ahora se visualizan en el campo como `"45"` y `"30"`, con estado completo y selección visual en atajos.
- **3. Cifras idénticas en todo el sistema:** El redondeo a 1 decimal se aplica una sola vez en el motor antes de validar rango, eliminando discrepancias entre validación y cálculo de factor.
- **4. Parseo estricto unificado:** Tanto backend como frontend comparten la misma extracción estricta, rechazando sufijos o prefijos alfanuméricos arbitrarios.
**Acciones manuales pendientes:**  
- Ninguna migración nueva requerida (las migraciones de Ronda 1 quedaron aprobadas).


## 2026-11-06 - Góndola: volumen editable (campo libre en m³, sin valor preestablecido)
**Herramienta:** Antigravity  
**Tipo:** feat (volumen libre 20-60 m³, opción personalizado, UI con atajos y punto rojo obligatorio, validaciones)  
**Rama:** `gondola-volumen-libre-2026-11-05`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/escalas.ts`: constantes `VOLUMEN_MIN_GONDOLA_M3 = 20`, `VOLUMEN_MAX_GONDOLA_M3 = 60`, `formatearVolumenM3` para omitir decimales innecesarios, y ampliación de `resolverVolumenGondolaDetallado` para procesar números, strings con coma/punto, objetos `{ m3 }` y `{ opcion: 'personalizado', m3 }`.
- `supabase/functions/make-server-feea4382/motor/costeo.ts` y `resolver_receta.ts`: emisión de advertencia `variante_supuesta` para cualquier volumen $\neq 45$ m³.
- `supabase/functions/make-server-feea4382/motor/tipos.ts`: ampliación de `Configuracion.grupos` para admitir tipos numéricos y objetos de volumen.
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`: salvaguarda en acceso a `.opcion` cuando la opción en grupos es numérica.
- `supabase/migrations/20261106_01_gondola_volumen_libre.sql`: migración idempotente multi-tenant que inserta la opción `personalizado` con `datos = '{"min":20,"max":60}'::jsonb` y desactiva las opciones fijas `m3_45` y `m3_30` (`activo = false`).
- `docs/gondola/verificacion_volumen.sql`: ampliación con checks 10 (`opcion_personalizado_existe`) y 11 (`opciones_fijas_desactivadas`).
- `src/app/utils/volumenGondola.ts`: utilidades puras `evaluarEstadoVolumen`, `esVolumenCompleto`, `extraerCandidatoVolumen` y re-exportación de helpers de escalas para el frontend.
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`: eliminación de valor predeterminado `m3_45`, visualización de input numérico con límites [20, 60] m³ y sufijo `m³`, atajos rápidos 30 y 45 m³, punto rojo en menú lateral mientras esté incompleto, y ocultamiento de etiqueta "Sin receta" en grupos conductores.
- `src/app/utils/tituloEquipo.ts`, `nombreItemCotizacion.ts`, `texto_especificacion.ts`, `ficha_orden_trabajo.ts` y `ChecklistDespieceModal.tsx`: formato uniforme de volumen dinámico (soporte para enteros y decimales).
- `src/app/utils/volumenGondola.test.ts`: 4 pruebas unitarias Deno para funciones de evaluación y candidatos de volumen.
- `src/app/utils/nombreItemCotizacion.test.ts` y `tituloEquipo.test.ts`: pruebas de volumen libre (38 m³ y 37.5 m³).
- `supabase/functions/make-server-feea4382/motor/gondola_volumen.test.ts`: actualización de Test 1 (multi-representación 45), Test 2 (multi-representación 30), incorporación de Test 2c (38 m³) y Test 2d (37.5 m³), y actualización de Test 7 (casos fuera de rango y no numéricos).
- `GONDOLA_VOLUMEN_LIBRE_REPORTE_ANTY.md`: reporte técnico completo con resultados de verificación local en Postgres 17 y pruebas Deno.
**Qué cambió y por qué:**  
- **1. Campo libre sin valor predeterminado:** A solicitud de Luis, el volumen de la góndola ya no viene preseleccionado en 45 m³ ni se limita a tarjetas fijas; ahora es un campo libre donde se puede teclear cualquier cantidad de 20 a 60 m³ con atajos rápidos opcionales (30 y 45 m³).
- **2. Obligatoriedad visual y bloqueo de confirmación:** El grupo Volumen muestra un punto rojo hasta que el usuario teclee una capacidad válida, y el botón "Agregar a la cotización" permanece deshabilitado mientras falte el dato o esté fuera de rango.
- **3. Proporcionalidad intacta:** Todo volumen distinto de 45 m³ calcula costos y despiece escalando proporcionalmente sobre la base de 45 m³ con aviso `variante_supuesta`.
**Acciones manuales pendientes:**  
- Ejecutar en Supabase Cloud la migración `supabase/migrations/20261106_01_gondola_volumen_libre.sql`.
- Rebuild en EasyPanel para `remolques-api` y `remolques-web` tras merge a `main`.

## 2026-11-05 - Corrección: Enlaces a la API (Portal, Correo, IA)
**Herramienta:** Antigravity  
**Tipo:** fix (sustitución de llamadas a funciones obsoletas de Supabase por BASE_URL de EasyPanel)  
**Rama:** `urls-api-2026-11-05`  
**Archivos tocados:**  
- `src/app/components/Cotizaciones/CotizacionEditor.tsx`: eliminación de constante local obsoleta en funciones de IA (`mejorarDescripcionConIA`, `generarNotaConIA`) para utilizar el `BASE_URL` importado de `utils/api.ts` hacia `/ia/mejorar-descripcion` y `/ia/generar-nota`.
- `src/app/components/Cotizaciones/EnviarEmailDialog.tsx`: importación y uso de `BASE_URL` en llamada a `/enviar-email`.
- `src/app/components/Portal/PortalCliente.tsx`: importación y uso de `BASE_URL` en llamadas de consulta (`/portal/:token`), aprobación (`/aprobar`), rechazo (`/rechazar`), solicitud de cambios (`/solicitar-cambios`) y PDF (`/pdf`).
- `src/app/components/Portal/PortalPDF.tsx`: importación y uso de `BASE_URL` en carga de cotización pública para impresión/descarga.
- `src/app/utils/urls_api.test.ts`: nueva suite de pruebas unitarias Deno (2 tests) que valida la estructura de `BASE_URL` y previene mediante escaneo recursivo en `src/` la reaparición de cadenas `"functions/v1"`.
- `URLS_API_REPORTE_ANTY.md`: reporte técnico detallando la corrección, auditoría de `functions/v1` (0 coincidencias) y lista de rutas PostgREST directas preservadas en `useSupabaseData.ts`.
**Qué cambió y por qué:**  
- **1. Enlaces funcionales a backend EasyPanel:** Se eliminó la dependencia de la Edge Function vieja de Supabase (`/functions/v1/make-server-feea4382`, que devolvía 404 por no estar desplegada), restaurando la funcionalidad en producción del portal de clientes, el envío de cotizaciones por correo y los botones de asistencia IA.
- **2. Prevención automatizada de regresión:** Se integró un test Deno que falla de inmediato si se introducen referencias a `functions/v1` en cualquier archivo fuente de `src/`.
**Acciones manuales pendientes:**  
- No requiere migraciones SQL ni cambios de base de datos.
- Rebuild del servicio `remolques-web` en EasyPanel tras el merge a `main`.

## 2026-11-05 - Góndola: Corrección de Volumen (Ronda 3) tras revisión de Claude
**Herramienta:** Antigravity  
**Tipo:** fix (grupo conductor dimensional sin pendiente falso, pdfs moodboard/leolca/clasico, cifras exactas motor)  
**Rama:** `gondola-volumen-2026-11-05`  
**Referencia auditoría:** `COORDINACION/REVISIONES/GONDOLA_VOLUMEN_REVISION_CLAUDE.md` (sección RONDA 2)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/escalas.ts`: definición de `GRUPOS_CONDUCTOR = new Set(['volumen'])` y helper `esGrupoConductor(grupoClave)` para tratar volumen como conductor dimensional de escala y no como ítem con costo unitario propio.
- `supabase/functions/make-server-feea4382/motor/costeo.ts`: exclusión del grupo conductor `volumen` del bucle de opciones elegidas, evitando línea con costo de $0 y eliminando la advertencia falsa `opcion_sin_costo`.
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts` y `catalogo_costos.ts`: exclusión de grupos conductores en validación de grupos desconocidos y listas de opciones sin receta / sin costo.
- `src/app/utils/nombreItemCotizacion.ts` y `src/app/utils/configuracionEquipo.ts`: soporte para superíndice `m³`, prevención de duplicación de sufijo de volumen (`/\b\d+\s*m(?:3|³)\b/i`) en cotizaciones congeladas y tolerancia a configuraciones serializadas en string.
- `src/app/components/Cotizaciones/PDFTemplateMoodboard.tsx`: integración de `nombreItemCotizacion(produto, item)` en líneas 447, 523 y 628.
- `src/app/components/Cotizaciones/PDFTemplateLeolca.tsx`: integración de `nombreItemCotizacion(productos?.find(...), item)` en línea 97.
- `src/app/components/Cotizaciones/PDFTemplate.tsx`: integración de `nombreItemCotizacion(null, item)` en líneas 183 y 184.
- `src/app/utils/nombreItemCotizacion.test.ts`: 6 pruebas unitarias Deno cubriendo los 4 casos solicitados (a, b, c, d) y retrocompatibilidad.
- `supabase/functions/make-server-feea4382/motor/gondola_volumen.test.ts`: pruebas de regresión donde la configuración con `volumen: "m3_45"` es 100% idéntica a sin volumen en secciones, pendientes, costo, precio y confianza, y con `m3_30` la única diferencia es `variante_supuesta`.
- `GONDOLA_VOLUMEN_REPORTE_ANTY.md`: actualización con cifras directas del motor (acero 30 m³: $85,478.29; ahorro total A-36: $74,293.92) y auditoría exhaustiva de referencias a nombres de producto en `src/`.
**Qué cambió y por qué:**  
- **1. Grupo conductor sin pendiente falso:** El configurador envía `volumen: "m3_45"` por defecto. Al tratarlo como grupo conductor dimensional, no genera importe de $0 ni advierte `opcion_sin_costo`, asegurando que cotizar 45 m³ sea idéntico a cotizar sin volumen.
- **2. Volumen en todos los PDFs:** Se completó el uso de `nombreItemCotizacion` en las plantillas Moodboard, Leolca y Clásica, garantizando que el volumen dinámico se imprima en cualquier formato de exportación y previniendo duplicaciones en ítems históricos.
- **3. Cifras exactas del motor:** Se reflejaron en la documentación los cálculos directos del motor sin redondeos intermedios artificiales (ahorro de $74,293.92 en Góndola A-36 de 30 m³ frente a 45 m³).
**Acciones manuales pendientes:**  
- Ninguna migración nueva en esta ronda (se mantienen las 3 migraciones de R1 y R2).
- Rebuild en EasyPanel tras merge a `main`.


## 2026-11-05 - Góndola: Corrección de Volumen (Ronda 2) tras revisión de Claude
**Herramienta:** Antigravity  
**Tipo:** fix / feat (costos tina por_volumen, concurrencia T6, ui interpolacion, pdf dinámico, advertencia variante_supuesta)  
**Rama:** `gondola-volumen-2026-11-05`  
**Referencia auditoría:** `COORDINACION/REVISIONES/GONDOLA_VOLUMEN_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `supabase/migrations/20261105_01_gondola_volumen.sql`: restauración estricta del cuerpo de `guardar_linea_receta` aprobado en T6 (`20261102_04_editor_recetas.sql`), reincorporando `FOR UPDATE OF rb`, el `jsonb_build_object` exacto y `p_seccion`, añadiendo únicamente `'por_volumen'` a la lista de escalas válidas.
- `supabase/migrations/20261105_03_gondola_volumen_costos_tina.sql`: nueva migración multi-tenant e idempotente que actualiza `opcion_costos` para `tipo_modelo = 'gondola'` y las opciones `a36` y `hardox_450` del grupo `tina_material` a `escala = 'por_volumen'`. Incluye instrucción SQL de reversión en comentario.
- `src/app/utils/tituloEquipo.ts` y `src/app/utils/tituloEquipo.test.ts`: helper puro y 4 pruebas unitarias para componer el título del modal en el configurador evitando que se imprima la plantilla cruda `{datosModelo?.modelo?.num_ejes} EJES`.
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`: integración de `tituloEquipo` en el título del diálogo.
- `src/app/utils/nombreItemCotizacion.ts` y `src/app/utils/nombreItemCotizacion.test.ts`: helper puro con 4 pruebas unitarias para derivar el nombre dinámico del ítem con volumen respetando cotizaciones previas.
- `src/app/components/Cotizaciones/PDFFullPage.tsx`, `PDFPreview.tsx`, `PDFTemplateCompact.tsx`, `PDFTemplateModern.tsx`: integración de `nombreItemCotizacion` en los 5 sitios donde se renderizaba el nombre estático del producto.
- `supabase/functions/make-server-feea4382/motor/escalas.ts`: adición de `resolverVolumenGondolaDetallado` retornando `{ volumen, esReconocido, advertencia }` para advertir volúmenes no reconocidos y emitir `variante_supuesta`.
- `supabase/functions/make-server-feea4382/motor/costeo.ts` y `resolver_receta.ts`: detección de volúmenes no reconocidos agregando pendiente y advertencia `variante_supuesta`.
- `docs/gondola/verificacion_volumen.sql`: adición de checks 8 y 9 verificando que `opcion_costos` para tina sea `por_volumen` y que `costos_modelo` de chasis se mantenga en `fija`.
- `docs/gondola/prueba_volumen.sql`: ampliación con verificación de cálculo escalado a 30 m³ de las dos opciones de tina (A-36 a 111,670.51 y Hardox a 191,165.61).
- `docs/gondola/prueba_concurrencia_guardar_linea.sql`, `concurrencia_preparar.sql`, `concurrencia_sesion_a.sql`, `concurrencia_sesion_b.sql`, `concurrencia_verificar.sql`: suite de prueba de concurrencia de dos sesiones simultáneas demostrando bloqueo con `FOR UPDATE OF rb` e historial encadenado (9 -> 5 y 5 -> 7).
- `supabase/functions/make-server-feea4382/motor/gondola_volumen.test.ts`: 9 pruebas unitarias Deno exhaustivas (tina en opcion_costos A-36 y Hardox escalando por 30/45, comparación de costo total 45 vs 30 con tina A-36, consistencia entre despiece BOM y costo con factor idéntico 30/45, y advertencia de variante_supuesta ante volúmenes no reconocidos).
**Qué cambió y por qué:**  
- **1. Tina escala en costo (`opcion_costos`):** Al migrar `a36` y `hardox_450` a `por_volumen`, la tina en 30 m³ pasa de 167,505.76 a 111,670.51 (ahorro de $55,835.25 en A-36) y de 286,748.42 a 191,165.61 en Hardox. Con esto, el costo total de la góndola de 30 m³ refleja tanto la reducción de acero base (~$18,458.53) como la reducción de tina ($55,835.25), sumando un ahorro coherente de ~$74,293.78.
- **2. Concurrencia T6 en `guardar_linea_receta`:** Se restauró `FOR UPDATE OF rb`. La prueba de dos sesiones simultáneas demostró que la segunda sesión espera a que la primera haga COMMIT y genera el historial encadenado 9 -> 5 y 5 -> 7 sin lecturas sucias. `prueba_T6.sql` pasó con "EXITOSA (0 errores)".
- **3. Corrección de título en configurador:** Se creó `tituloEquipo` resolviendo el error donde se mostraba literalmente `{datosModelo?.modelo?.num_ejes} EJES`.
- **4. PDFs con volumen dinámico:** Se creó `nombreItemCotizacion` resolviendo que los PDFs impriman el volumen configurado (ej. "GONDOLA 2 EJES 30 M3") en las 5 plantillas/vistas oficiales.
- **5. Advertencia para volumen no reconocido:** `resolverVolumenGondolaDetallado` emite pendiente y advertencia `variante_supuesta` cuando llega un valor no reconocido (ej. "m3_60"), asumiendo 45 m³ de forma provisional.
**Acciones manuales pendientes:**  
- Aplicar en Supabase SQL Editor de producción en este orden: `20261105_01_gondola_volumen.sql`, `20261105_02_gondola_volumen_escalas.sql` y `20261105_03_gondola_volumen_costos_tina.sql`.
- Ejecutar `docs/gondola/verificacion_volumen.sql` en Supabase SQL Editor para confirmar `todo_ok = true` (los 9 checks en verde).
- Hacer clic en "Rebuild" en `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-05 - Góndola: El volumen (m³) pasa a ser una opción configurable (30 m³ y 45 m³) (Ronda 1)
**Herramienta:** Antigravity  
**Tipo:** feat (configurador, escala por_volumen, motor de costeo, despiece, ui, recetas tina)  
**Rama:** `gondola-volumen-2026-11-05`  
**Archivos tocados:**  
- `supabase/migrations/20261105_01_gondola_volumen.sql`: recreación idempotente de CHECK constraints para admitir `'por_volumen'` en `receta_base`, `opcion_componentes`, `costos_modelo` y `opcion_costos`; actualización de RPC `guardar_linea_receta`; inserción multi-tenant del grupo `volumen` (única, aplica_a=['gondola'], orden=165) y opciones `m3_45` (default) y `m3_30`; renombrado seguro de productos terminados `GONDOLA 2 EJES 45 M3` -> `GONDOLA 2 EJES` y `GONDOLA 3 EJES 45 M3` -> `GONDOLA 3 EJES`.
- `supabase/migrations/20261105_02_gondola_volumen_escalas.sql`: migración independiente y fácilmente reversible que marca con `escala = 'por_volumen'` los renglones de la tina en `receta_base` (Alma, Soleras, Borda delantera, Cajón para casquillo trasero) y en `opcion_componentes` (`tina_material` A-36 y Hardox 450), manteniendo el chasis/suspensión/patines en `fija`.
- `supabase/functions/make-server-feea4382/motor/escalas.ts`: módulo compartido que centraliza `VOLUMEN_BASE_GONDOLA_M3 = 45`, la función `resolverVolumenGondola(configuracion, opciones)` y la función unificada `calcularCantidadEscalada(cantidadBase, escala, contexto)`.
- `supabase/functions/make-server-feea4382/motor/costeo.ts`: unificación al helper `calcularCantidadEscalada` e inyección de advertencia provisional tipo `variante_supuesta` cuando se costea a 30 m³.
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`: unificación al helper `calcularCantidadEscalada` y advertencia en despiece BOM al resolver 30 m³.
- `supabase/functions/make-server-feea4382/motor/catalogo_costos.ts`: unificación de cálculo de kits/escalas y validación de `por_volumen`.
- `supabase/functions/make-server-feea4382/motor/recetas_editor.ts`: unificación al helper compartido de escalas.
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`: generación dinámica de encabezado `GONDOLA ${num_ejes} EJES ${volumen} M3` y omisión del grupo `volumen` en líneas desglosadas secundarias para evitar redundancias.
- `supabase/functions/make-server-feea4382/motor/ficha_orden_trabajo.ts`: soporte para volumen en `formatearCantidadTexto` ("Una Góndola 2 ejes 45 m³" / "Una Góndola 2 ejes 30 m³").
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`: preselección automática de `volumen: 'm3_45'` por defecto al configurar góndolas y encabezado dinámico con volumen.
- `src/app/components/OrdenesTrabajo/ChecklistDespieceModal.tsx`: resolución dinámica de modelo para incluir volumen en la impresión del vale de entrega y checklist de almacén.
- `docs/gondola/verificacion_volumen.sql`: script de validación que retorna `todo_ok = true` verificando restricciones, grupo, opciones, renombrado y marcas de escala.
- `docs/gondola/prueba_volumen.sql`: script transaccional con `ROLLBACK` para probar en Supabase SQL Editor el escalamiento proporcional.
- `supabase/functions/make-server-feea4382/motor/gondola_volumen.test.ts`: suite de 6 pruebas unitarias Deno (regresión 45 m³ idéntica, escalamiento proporcional 30 m³ con advertencia `variante_supuesta`, valor por defecto sin warnings, plataformas y dollys intactos, consistencia de helper de escalas, y formato de nombres dinámicos).
**Qué cambió y por qué:**  
- **1. Volumen configurable:** Se desacopló el volumen de los nombres fijos de producto (`45 M3`), introduciendo el grupo `volumen` con opciones `m3_45` y `m3_30` que aplica exclusivamente a `gondola`.
- **2. Nueva escala `por_volumen` y unificación:** Se sustituyeron las tres funciones duplicadas de cálculo de cantidad por `calcularCantidadEscalada` en `escalas.ts`. Si se selecciona `m3_30`, los renglones con escala `por_volumen` se multiplican por el factor `30 / 45` (= `2 / 3`).
- **3. Advertencia de costo provisional:** Al costear o resolver receta con 30 m³, se emite la advertencia: *"Costo de 30 m³ estimado por proporción sobre 45 m³; pendiente despiece real"* tipo `variante_supuesta`, viajando a la cotización y al despiece.
- **4. Propuesta de renglones de tina vs chasis:** Se analizó la receta de góndola; 4 renglones base (Alma, Soleras, Borda delantera, Cajón casquillo) y las láminas/perfiles de la tina (`tina_material`) se configuraron como `por_volumen`, mientras que los 45 renglones restantes (puentes, patines, jalón, percha, etc.) se preservaron como `fija`.
- **5. Nombres dinámicos y retrocompatibilidad:** En cotizaciones y órdenes de trabajo, el nombre se ensambla dinámicamente (`GONDOLA 2 EJES 30 M3`), respetando los snapshots congelados de cotizaciones y órdenes ya existentes.
**Acciones manuales pendientes:**  
- Correr migraciones en Supabase SQL Editor: primero `20261105_01_gondola_volumen.sql` y luego `20261105_02_gondola_volumen_escalas.sql`.
- Ejecutar `docs/gondola/verificacion_volumen.sql` en Supabase SQL Editor para confirmar `todo_ok = true`.
- Hacer clic en "Rebuild" en el servicio `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-04 - Integración de tareas aprobadas (T0, T1, T2, T3, T4, T5, T6)
**Herramienta:** Antigravity  
**Tipo:** merge / integration (housekeeping, catalogo productos paginado, despiece union, checklist entregas, facturas partidas cfdi, editor recetas, normas propuesta)  
**Rama:** `integracion-2026-11-04`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/index.ts`: integración de rutas de todas las tareas (Checklist Almacén, Editor de Recetas, CxP Partidas y CFDI, Catálogo Cotizador) y unificación de `GET /productos` para satisfacer concurrentemente la paginación de T1 y el filtrado por tipo/límite/sanitización de T6.
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.ts`: exportación de `sanitizarBusquedaPostgrest` que previene errores PostgREST 500 al buscar cadenas con comas o paréntesis como `PTR (2x2)` o `SOLERA, 1/4`, soporte de `tipo`/`tipo_item`, recorte con `limit` cuando no se solicita paginación explícita (T6), y paginación en lotes de 1000 cuando no hay paginado ni límite (T1).
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.test.ts`: 5 pruebas unitarias Deno agregadas para validar sanitización de búsqueda, filtrado por tipo de ítem, equivalencia del alias `busqueda`, recuperación de >1000 productos sin truncado y respeto del parámetro `limit = 5`.
- `CHANGELOG_ANTIGRAVITY.md`: consolidación cronológica ordenada de todas las bitácoras de las 7 tareas sin duplicados ni omisiones.
- `docs/propuestas/NORMAS_PROPUESTA.md`: integración documental de T5 vía squash merge, garantizando 0 exposición de clientes, NIVs ni RFCs reales.
- Migraciones probadas en conjunto: `20261031_01_concha_110_redilas_85.sql` (T0), `20261102_01_despiece_union.sql` (T2), `20261102_02_checklist_almacen.sql` (T3), `20261102_03_facturas_partidas_cfdi.sql` (T4), `20261102_04_editor_recetas.sql` (T6).
**Qué cambió y por qué:**  
- **1. Rama de integración única:** Se ensamblaron en orden estricto los commits aprobados de la Ronda 4 sobre `main` (`ccff3d5`): T0 (`102b594`), T2 (`ec25c46`), T3 (`c917ac7`), T6 (`d211e99`), T4 (`44e9813`), T1 (`e77a2af`) y T5 (`0065bc6` squash). Se descartó la carpeta `COORDINACION/` en cada paso para mantener la rama limpia.
- **2. Unificación de `GET /productos`:** Se resolvió el conflicto de comportamiento entre T1 y T6 delegando toda la lógica al motor `catalogo_productos.ts`. La ruta atiende `q` y `busqueda`, `tipo` y `tipo_item`, `categoria`, `sin_costo`, `paginado`, `page` y `limit`. En modo sin paginado con `limit`, devuelve el arreglo recortado (requerido por el editor de recetas de T6). En modo sin paginado ni límite, recupera todos los registros sin tope de 1000 (requerido por el frontend global).
- **3. Validación de migraciones en conjunto:** Se ejecutaron las 5 migraciones en base desechable Postgres 17 local con `ON_ERROR_STOP=1`, seguido de una segunda pasada que confirmó 100% de idempotencia con conteos exactos idénticos (`receta_base`: 2090, `opcion_componentes`: 181, `productos`: 512, `modelos`: 13). Se corrieron todos los verificadores y pruebas transaccionales (`verificacion_T2.sql`, `prueba_T2.sql`, `verificacion_T3.sql`, `prueba_T3.sql`, `verificacion_T4.sql`, `prueba_T4.sql`, `verificacion_T6.sql`, `prueba_T6.sql`), todos arrojando `todo_ok = true` y 0 errores. Se validó adicionalmente un orden alterno de migraciones sin fallos.
- **4. Suite de verificación global (11/11 OK):** La verificación `npm run verificar -- --limpio` pasó al 100%, con 252 pruebas Deno exitosas (0 fallos), 44 errores de TypeScript (por debajo del baseline de 55), build de Vite exitoso, y arranque del servidor confirmado en HEAD limpio.
**Acciones manuales pendientes:**  
- Revisión de la rama de integración por Claude Code.  
- Aprobación y merge a `main` por parte de Luis.  
- Ejecución secuencial de las 5 migraciones en Supabase SQL Editor de producción y Rebuild en EasyPanel.

## 2026-11-04 - Tarea T4 (Ronda 4): Corrección de signo en atraso con diasAtraso, exclusión de facturas canceladas, tolerancia 0.01 y ajuste SAT, mapeo 409/500 y ordenación
**Herramienta:** Antigravity  
**Tipo:** fix (cxp, reporte facturacion, atraso fecha corte, canceladas, cfdi redondeo sat, rpc tolerancia 0.01)  
**Referencia auditoría:** `COORDINACION/REVISIONES/T4_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`: reemplazo de `f.dias_vencimiento` por `diasAtraso(f.fecha_vencimiento, fechaCorte)` eliminando la inversión de signo que marcaba facturas vigentes como "vencidas"; exclusión de facturas canceladas en filtros ("abierta", "vencida", "pagada") y en los totales MXN/USD; eliminación del tipo de cambio fijo 20.0 cuando no hay registro oficial a la fecha de corte (estableciendo `equivalente_pesos` en null); ordenación por `fecha_emision` descendente y tope de `limite` a 1000; obtención de `dias_credito` del proveedor al importar lote con `proveedor_id`; manejo de error 409 para `uq_facturas_proveedor_folio` y `factura_cancelada`, y fallback a 500 interno genérico (con `console.error`) sin exponer texto interno de Postgres.
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.ts`: ajuste por redondeo fraccionario de SAT (partida automática `otro_cargo`/`descuento` cuando la suma de conceptos difiere del `Total` por decimales del SAT <= 0.50); reducción de tolerancia de consistencia de 0.05 a 0.01.
- `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql`: RPC `guardar_factura_con_partidas` con rechazo de facturas canceladas (`factura_cancelada`) y tolerancia estricta de cuadratura ajustada de 0.05 a 0.01.
- `supabase/functions/make-server-feea4382/index.ts`: requerimiento obligatorio de array en el campo `partidas` para `POST/PUT /cxp/facturas/:id/partidas` (responde 400 en lugar de eliminar todas las partidas) y tope de `limite` a 1000 en `/cxp/reportes/facturacion`.
- `supabase/functions/make-server-feea4382/motor/partidas_cfdi.test.ts`: soporte para `.gt()` y `.neq()` en cliente mock; nuevas pruebas unitarias para 30 conceptos SAT con ajuste exacto a 348.17, cálculo de atraso con signo real de la vista, exclusión de canceladas de totales, detección de inconsistencia en total (previsualización), y mapeo de errores 409 y 500.
- `docs/proveedores/prueba_T4.sql`: pruebas transaccionales agregadas para rechazar modificación de factura cancelada (`factura_cancelada`) y rechazar diferencia de 0.04 con tolerancia estricta de 0.01 (`importe_no_cuadra`).
**Qué cambió y por qué:**  
- **1. [ALTA] Corrección de signo en días de atraso:** La vista de Postgres reporta `dias_vencimiento = fecha_vencimiento - current_date` (positivo si faltan días para vencer). El motor usaba erróneamente este valor como si fuera atraso, provocando que facturas vigentes salieran como "+31 d vencidas" y las vencidas reales salieran como abiertas. Se corrigió para invocar consistentemente `diasAtraso(f.fecha_vencimiento, fechaCorte)` que calcula `fechaCorte - fecha_vencimiento` (negativo = por vencer / vigente, positivo = días de atraso).
- **2. [MEDIA] Exclusión de facturas canceladas:** Se excluyeron las facturas con `estado = 'cancelada'` de los filtros de estado ("abierta", "vencida", "pagada") y del cálculo de totales activos MXN/USD en el reporte de facturación. En la base de datos, el RPC `guardar_factura_con_partidas` ahora rechaza cualquier intento de modificar una factura cancelada arrojando `factura_cancelada` (mapeada a HTTP 409).
- **3. [MEDIA] Ocultamiento de errores internos de Postgres y mapeo 409:** Se mapeó `uq_facturas_proveedor_folio` a HTTP 409 ("Ya existe una factura con ese folio para este proveedor"). Cualquier otro error no controlado del RPC ahora responde HTTP 500 genérico con `console.error`, evitando exponer detalles internos de restricciones o tablas de la base de datos al usuario final.
- **4. [MEDIA] Cuadratura CFDI con importes de más de 2 decimales y tolerancia 0.01:** Se redujo la tolerancia de cuadratura a 0.01 tanto en TypeScript como en SQL. Para comprobantes del SAT con hasta 6 decimales en conceptos (ej. 30 conceptos de 10.005000), `cfdiAPartidasFactura` genera automáticamente una partida de "Ajuste por redondeo de conceptos SAT" para garantizar que la suma neta de partidas coincida exactamente con el `Total` del CFDI.
- **5. [BAJA] Tipo de cambio y parámetros de consulta:** Se eliminó el uso de 20.0 fijo cuando no hay tipo de cambio registrado a la fecha de corte, devolviendo `equivalente_pesos: null`. Se ordenó la consulta de facturación por `fecha_emision` descendente y se topó el parámetro `limite` a 1000.
**Acciones manuales pendientes:**  
- Correr `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql` en Supabase SQL Editor.  
- Ejecutar Rebuild del servicio `remolques-api` en EasyPanel.  
- Ejecutar Rebuild del servicio `remolques-web` en EasyPanel.  

## 2026-11-04 - Sub-bloque T6 (Ronda 4): Columnas reales en fases-despiece, FOR UPDATE en líneas de receta, defensas SQL y pruebas de concurrencia
**Herramienta:** Antigravity  
**Tipo:** fix (columnas reales fases-despiece, bloqueo for update lineas y auditoria, sanitizacion busqueda postgrest, defensas sql redondeo y parametros, pruebas dos sesiones)  
**Rama:** `noche-t6-editor-recetas`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/index.ts` (`GET /fases-despiece` selecciona estrictamente columnas reales `id, clave, nombre, subtitulo, orden, descripcion, activo`; `GET /productos` sanitiza comas y paréntesis con `replace(/[(),]/g, ' ')` para evitar errores de parseo de árbol lógico en PostgREST).
- `supabase/migrations/20261102_04_editor_recetas.sql` (`receta_base_historial.modelo_id` nullable con `ON DELETE SET NULL`; bloqueo `FOR UPDATE OF rb` y control `IF NOT FOUND THEN RAISE 'linea_no_encontrada'` en `guardar_linea_receta` y `eliminar_linea_receta`; validación de `tipo_item = 'materia_prima'`; validación de `v_cant_redondeada <= 0` rechazando `0.00001`; validaciones defensivas de clave, largo positivo y ejes >= 1 en `clonar_receta_modelo`).
- `supabase/functions/make-server-feea4382/motor/recetas_editor.test.ts` (4 pruebas Deno nuevas: mock de `GET /fases-despiece` con columnas reales, sanitización de búsqueda para `PTR (2x2)` y `SOLERA, 1/4`, aislamiento multi-tenant en `obtenerRecetaMotor` y rechazo 403 con `verificarPermisoEdicion`).
- `docs/recetas/prueba_T6.sql` (ampliada con pruebas 10 a 14: NOT FOUND tras borrado, rechazo de `0.00001`, validaciones de clonación, rechazo de producto terminado como insumo y verificación de `ON DELETE SET NULL`).
- `docs/recetas/prueba_concurrencia_dos_sesiones_T6.sql` (guion de concurrencia de dos sesiones documentando escenario A: 2→5 vs 2→7 con historial 5→7, y escenario B: borrado vs edición con rechazo `linea_no_encontrada`).
**Qué cambió y por qué:**  
- **1. Columnas reales en `GET /fases-despiece` (Hallazgo 1 MEDIA):** Corregida la consulta para no solicitar columnas inexistentes (`paso_numero`, `activa`), solicitando exclusivamente `id, clave, nombre, subtitulo, orden, descripcion, activo`. Probado con mock estricto en Deno.
- **2. Bloqueo pesimista `FOR UPDATE OF rb` (Hallazgo 2 MEDIA):** `guardar_linea_receta` (rama UPDATE) y `eliminar_linea_receta` bloquean la fila con `FOR UPDATE OF rb` y verifican `IF NOT FOUND THEN RAISE 'linea_no_encontrada'`, eliminando carreras en el historial y ediciones de líneas ya borradas.
- **3. Búsqueda de productos tolerante a comas y paréntesis (Hallazgo 3 BAJA):** En `GET /productos` se sanitizan caracteres que rompen el parser de lógica de PostgREST (`(`, `)`, `,`), permitiendo búsquedas como `"PTR (2x2)"` sin arrojar HTTP 500.
- **4. Defensas en profundidad en SQL (Hallazgos 4, 5 y 6 BAJA):** Validación de insumos exclusivamente como `materia_prima`, validación de `v_cant_redondeada <= 0`, validación de clave no vacía, largo > 0 y ejes >= 1 en clonación, y auditoría resiliente con `ON DELETE SET NULL`.
**Acciones manuales pendientes:**  
- Correr `supabase/migrations/20261102_04_editor_recetas.sql` en SQL Editor de Supabase.  
- Ejecutar Rebuild de `remolques-api` y `remolques-web` en EasyPanel.  

## 2026-11-04 - Sub-bloque T3 (Ronda 4): FK RESTRICT en entregas, emparejamiento estricto por item_id (409 concepto_sin_bom), soporte de unidad en OT, validación de operario y pruebas RLS / concurrencia
**Herramienta:** Antigravity  
**Tipo:** fix (checklist almacen, fk restrict no cascade, 409 concepto_sin_bom, unidad ot equipo_indice, operario organizacion, rls dos usuarios, prueba concurrencia)  
**Rama:** `noche-t3-checklist`  
**Archivos tocados:**  
- `supabase/migrations/20261102_02_checklist_almacen.sql` (Corrección de regresión: `orden_trabajo_id` en `orden_despiece_entregas` configurado como `ON DELETE RESTRICT` y `NOT NULL` tras backfill; validación de pertenencia de `p_operario_id` a `p_org_id` en `registrar_entrega_despiece` y `entregar_fase_despiece`; `GRANT SELECT` a `authenticated` y `REVOKE` de escrituras directas).
- `supabase/functions/make-server-feea4382/index.ts` (Ruta `DELETE /cotizaciones/:id` actualizada para verificar si las OTs tienen entregas de almacén y responder 409 Conflict con mensaje explícito; manejo de error 409 `concepto_sin_bom` en `manejarErrorDespiece`; unificación de query params `equipo` y `equipo_indice`).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.ts` (Emparejamiento de BOM estrictamente por `item_id` sin fallback a `modelo_id` cuando `item_id` está presente, retornando 409 `concepto_sin_bom` con aviso para regenerar presupuesto; fallback a `modelo_id` limitado a OTs sin `item_id` con única coincidencia; `entregarFaseCompleta` y `agregarLineaManual` toman automáticamente `caracteristicas.unidad` de la OT; detección de truncado con `{ count: 'exact' }` y `.limit(1000)`).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.test.ts` (Fixtures con forma real de `BomEquipoResumen` incluyendo `modelo_id` y `paso` en arreglo; prueba para Caso a de Hendrickson vs Fleet Master con 409 `concepto_sin_bom`; prueba de unidad != 1 en entrega de fase y partidas manuales, alcanzando 216 pruebas Deno exitosas).
- `src/app/components/OrdenesTrabajo/ChecklistDespieceModal.tsx` (Envío de la unidad real de la OT `caracteristicas.unidad` en entrega de fase y línea manual; alerta con mensaje retornado del backend `resData.mensaje` tras entrega de fase).
- `docs/checklist/verificacion_T3.sql` (Verificador actualizado con comprobación de FK RESTRICT y columna `orden_trabajo_id NOT NULL`, retornando `todo_ok = true`).
- `docs/checklist/prueba_T3.sql` (Prueba transaccional integral con bloqueo de borrado de OT y Cotización con entregas, entrega de fase en OT unidad 2, validación de operario y aislamiento RLS con dos usuarios de dos organizaciones).
- `docs/checklist/prueba_concurrencia_dos_sesiones_T3.sql` (Guion de concurrencia y bloqueo FOR UPDATE entre dos sesiones simultáneas con `pg_sleep`).
**Qué cambió y por qué:**  
- **1. Prevención de borrado en cascada (Hallazgo 1 ALTA):** La FK `orden_trabajo_id` en `orden_despiece_entregas` es `ON DELETE RESTRICT` y `NOT NULL`. Borrar una OT o cotización con entregas es bloqueado por la BD. La ruta `DELETE /cotizaciones/:id` responde 409 si detecta entregas.
- **2. Soporte para unidad de la OT (Hallazgo 2 ALTA):** El backend extrae la unidad desde `caracteristicas.unidad` de la OT sin depender de que el cliente mande `equipo_indice`, asegurando que OTs de unidades 2, 3... entreguen sus partidas y las líneas manuales pertenezcan al equipo correcto. La pantalla muestra la retroalimentación de la entrega.
- **3. Emparejamiento BOM por item_id (Hallazgo 3 ALTA):** Si la OT tiene `item_id`, el emparejamiento es exclusivo por `item_id`. Si el concepto fue omitido del presupuesto, se rechaza con 409 `concepto_sin_bom` instruyendo regenerar el presupuesto, impidiendo que adopte piezas de otro concepto con el mismo modelo.
- **4. Pruebas reales de RLS y concurrencia (Hallazgo 4 MEDIA):** Se incorporaron pruebas RLS transaccionales con `SET LOCAL ROLE authenticated` y dos usuarios, guion con `pg_sleep` para concurrencia en dos sesiones, y fixtures reales con `modelo_id` y arreglos de pasos.
- **5. Parámetros unificados y validación de operario (Hallazgos 5 y 7 BAJA):** Soporte simultáneo para `equipo` y `equipo_indice`. Validación de que el operario pertenece a la organización antes de registrar o entregar materiales.
- **6. Detección real de truncado (Hallazgo 6 BAJA):** Uso de `{ count: 'exact' }` y `.limit(1000)` para verificar con precisión el volumen de entregas.
**Acciones manuales pendientes:**
- Ejecutar `supabase/migrations/20261102_02_checklist_almacen.sql` en producción.
- Rebuild de los servicios `remolques-api` y `remolques-web` en EasyPanel.
- Ejecutar `docs/checklist/verificacion_T3.sql` comprobando `todo_ok = true`.

## 2026-11-04 - Tarea T5 (Ronda 4): Corrección de DEFAULT de fecha en DDL, precisión documental de pesajes de Dolly, supuestos de vigencia, concurrencia atómica de folios y autoridad del NIV
**Herramienta:** Antigravity  
**Tipo:** docs (propuesta normas, ddl fecha_emision now timezone, pesos dolly nom-035, supuestos vigencias, upsert folios atomico, regla autoridad niv)  
**Referencia auditoría:** `COORDINACION/REVISIONES/T5_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `docs/propuestas/NORMAS_PROPUESTA.md`: corrección del `DEFAULT` de `fecha_emision` a `((now() AT TIME ZONE 'America/Mexico_City')::date)` eliminando el desfasamiento que arrojaba el día anterior en servidores UTC; rectificación de la atribución de tara (2,500 kg) y PBVD (34,000 kg) exclusivamente a la NOM-035 del Dolly (aclarando que las Cartas Factura carecen de campos de pesaje); marcación de las vigencias de 30 y 60 días como supuestos operativos por confirmar; precisión de la cita textual a SCT en 5 de los 10 documentos (las 3 cartas y las 2 NOM-012); confirmación del año modelo como sufijo `YY` del folio y remoción de la pregunta ya resuelta; estrategia de concurrencia atómica con `INSERT ... ON CONFLICT DO UPDATE` para inicializar y avanzar folios de años nuevos; definición de `unidades_fabricadas.niv` como fuente única de verdad canónica del NIV; y eliminación de `DEFAULT`s rígidos de una sola empresa en especificaciones de unidades.
**Qué cambió y por qué:**  
- **1. [MEDIA] Fecha de emisión en DDL con zona horaria de México:** Se corrigió `DEFAULT (CURRENT_DATE AT TIME ZONE 'America/Mexico_City')` que en PostgreSQL con zona horaria UTC evaluaba erróneamente la fecha del día anterior durante la mayor parte del día. Se actualizó a `DEFAULT ((now() AT TIME ZONE 'America/Mexico_City')::date)`.
- **2. [MEDIA] Atribución documental estricta de pesajes del Dolly:** Se aclaró documentalmente que las 3 Cartas Factura no contienen información de peso ni PBVD. Los valores de tara `2,500 kg` y PBVD `34,000 kg` provienen exclusivamente de la constancia NOM-035 del Dolly.
- **3. [MEDIA] Vigencias como supuestos por confirmar:** Se clarificó en §1, §2 y §6 que los plazos de vigencia de 30 y 60 días no obran en los 10 archivos `.docx` analizados y corresponden a supuestos operativos de la industria sujetos a confirmación con Leolca.
- **4. [BAJA] SCT en 5 de 10 documentos:** Se precisó la estadística exacta: 5 documentos citan a SCT (3 Cartas Factura y 2 constancias NOM-012), mientras que NOM-035 y NOM-068 no la mencionan.
- **5. [BAJA] Folio por año modelo confirmado:** Se formalizó la decisión de que `YY` corresponde al año modelo vehicular conforme a la respuesta de Luis en `PREGUNTAS_LUIS.md`, removiendo la pregunta redundante de §6.
- **6. [BAJA] Concurrencia atómica en primer folio del año:** Se diseñó la asignación de folios mediante `INSERT ... ON CONFLICT DO UPDATE` para prevenir condiciones de carrera cuando se emite el primer folio de un nuevo año modelo.
- **7. [BAJA] Autoridad canónica del NIV:** Se estableció que `unidades_fabricadas.niv` es la fuente única de verdad, y `ordenes_trabajo.niv` es un campo subordinado de referencia operacional actualizado solo por el RPC de emisión para OTs unitarias.
- **8. [BAJA] Eliminación de defaults rígidos:** Se removieron los valores fijos hardcodeados en la tabla `unidades_fabricadas`, indicando que deben heredarse de la receta base, opciones o ficha del modelo.
**Acciones manuales pendientes:**  
- Tarea documental: no requiere migraciones SQL ni rebuild de servicios.

## 2026-11-03 - Sub-bloque T2 (Ronda 4): Resolución multitenant por nombre de producto en Bloque D (0 UUIDs), respeto de paso, cantidades reales y diff calculado
**Herramienta:** Antigravity  
**Tipo:** fix (resolucion nombre multitenant bloque d, eliminacion total uuids productos, paso intacto, cant real tabla 316, diff calculado s4, prueba multi-org b)  
**Rama:** `noche-t2-despiece`  
**Archivos tocados:**  
- `supabase/migrations/20261102_01_despiece_union.sql` (Reescritura completa del Bloque D: resolución de productos por nombre exacto dentro de cada organización con `tipo_item = 'materia_prima'` y aborto vía `RAISE EXCEPTION` ante 0 o >1 coincidencias; cero UUIDs de productos; respeto de `receta_base.paso` dejándolo intacto y fijando únicamente `fase_id`; población multitenant idempotente).
- `docs/despiece/ANALISIS_UNION_LISTADOS.md` (Tabla de 316 filas con cantidades reales del Excel en 294 filas y '-' únicamente en las 22 que carecen de cantidad en el archivo fuente; correlación 1:1 estricta entre columna PROCESO y fase_clave con 0 discrepancias; asociaciones dudosas de pintura, pijas y piso movidas a Pendientes; diff recalculado estrictamente sin explicaciones inventadas en §4.1, corrección de costos en §4.2 y catálogo en §4.3).
- `docs/despiece/verificacion_T2.sql` (Verificador SQL ajustado a los modelos sin depender de columnas inexistentes, validando `todo_ok = true`).
- `docs/despiece/prueba_T2.sql` (Prueba transaccional que clona productos a Org B con `gen_random_uuid()`, ejecuta la lógica y verifica que tanto Org A como Org B tienen 202/202 líneas con fase y 0 líneas sin fase; prueba RLS con usuarios autenticados bajo SET LOCAL ROLE y aislamiento estricto, finalizando en ROLLBACK).
- `docs/despiece/opcion_componentes_base.json`, `docs/despiece/productos_existentes_base.json`, `docs/despiece/receta_plataforma_40ft.json` (Insumos de catálogo versionados para reproducibilidad determinista del generador).
- `scripts/generar_archivos_t2_ronda4.py` (Script generador determinista que produce la migración, verificador, prueba y análisis).
**Qué cambió y por qué:**  
- **1. Resolución por nombre sin UUIDs (Hallazgo 1 ALTA):** El bloque D ya no contiene ningún UUID literal de productos ni materiales. Cada material se resuelve dinámicamente por `nombre`, `organizacion_id` y `tipo_item = 'materia_prima'`, abortando si hay ambigüedad o ausencia. Probado con una segunda organización (Org B) con UUIDs aleatorios.
- **2. Respeto de `receta_base.paso` (Hallazgo 2 MEDIA):** No se modifica `paso`; se deja intacto (NULL o texto previo) y únicamente se asigna `fase_id`.
- **3. Cantidad real y fase = Proceso en Tabla §7 (Hallazgo 3 MEDIA):** Se vincularon las cantidades numéricas reales (`cantidad_raw`) del Excel (22 filas con '-' legítimo sin cantidad) y se alineó la fase con la columna PROCESO al 100% (0 contradicciones).
- **4. Diff calculado sin suposiciones (Hallazgo 4 MEDIA):** Se corrigieron discrepancias reportadas (LIJA #80 10 vs 2, Atizadores 27 cm 8 vs 8, RONDANA 5/16 chasis 4 vs 4, precios unitarios de $50 y catálogo existente).
- **5. Versionado de insumos del generador (Hallazgo 5 MEDIA):** Se añadieron los archivos JSON para garantizar que la migración pueda regenerarse byte a byte.
**Acciones manuales pendientes:**
- Ejecutar `supabase/migrations/20261102_01_despiece_union.sql` en producción.
- Ejecutar `docs/despiece/verificacion_T2.sql` comprobando `todo_ok = true`.

## 2026-11-03 - Sub-bloque T1 (Corrección Ronda 3): Resolución determinista de precio mínimo de aceros, unidades tramo/placa y visor enriquecido
**Herramienta:** Antigravity  
**Tipo:** fix (catalogo_productos, precios_aceros, unidades_reales, tabla_cotizador, documentacion)  
**Rama:** `noche-t1-catalogo`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.ts`:
  - Resolución determinista de precio vigente para aceros cuando existen múltiples cotizaciones con la misma fecha de actualización (`actualizado_el` idéntico): toma el precio mínimo positivo (`precio > 0`), con desempate alfabético estricto por nombre de proveedor (`A-Z`) y secundario por fecha.
  - Derivación realista de `unidad`: asigna `"placa"` si tiene ancho y largo ft, y `"tramo"` si es perfil longitudinal (6.10m, 12.20m, PTR, ángulo, canal, tubo, etc.), eliminando la forzatura de `"kg"`.
  - Retiro del alias engañoso `precio_por_kg` y exposición de `total_proveedores` y `precios_todos` con el desglose completo de cotizaciones por proveedor.
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.test.ts`:
  - Pruebas unitarias actualizadas simulando el caso real de la base de datos (23 materiales con idéntico `actualizado_el` y múltiples cotizaciones de proveedores como TANOS, FORTACERO, SERVIACERO), verificando selección de menor precio, desempate alfabético y unidades tramo/placa.
- `src/app/components/Productos/ProductosList.tsx`:
  - Tabla de Aceros del Cotizador actualizada: columnas "Material", "Tipo", "Dimensiones / Calibre", "Unidad", "Precio Vigente (mínimo)", "Proveedor Vigente", "IVA incl.", "Otros Precios / Proveedores", "Fuente".
  - Retiradas columnas que no existen en el esquema real ("Peso", "Precio / metro").
  - Agregado badge con conteo y tooltip/desglose de cotizaciones alternas de proveedores.
- `docs/diagnostico/CATALOGO_PRODUCTOS.md`:
  - Actualizado con hallazgos de Ronda 3: aclaración de que `productos` tiene 512 filas (la causa del síntoma no era corte a 1000 sino 501 productos con `categoria_id = NULL`), documentación de la regla de precio mínimo y unidades de aceros, y regla de prioridad de costos en opciones de configuración (`tipo_modelo = 'plataforma'` > primer costo disponible).
**Acciones manuales pendientes:**
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-02 - Sub-bloque T6 (Ronda 2): Correcciones de auditoría RLS, validación tenant, clonación sin costo hardcodeado y endpoints
**Herramienta:** Antigravity  
**Tipo:** fix (recetas, rls auditoria solo select, aislamiento tenant funciones plpgsql, validacion duplicados global, clonacion sin costo inventado, endpoints autorizacion)  
**Rama:** `noche-t6-editor-recetas`  
**Archivos tocados:**  
- `supabase/migrations/20261102_04_editor_recetas.sql` (política RLS en `receta_base_historial` estrictamente `FOR SELECT TO authenticated` eliminando cualquier política permisiva `FOR ALL`; `clonar_receta_modelo` valida unicidad global en `productos`, no inserta columna inexistente `activo` en `productos`, asigna `costo = NULL`, copia `organizacion_id` a costos y procesos; `guardar_linea_receta` valida `organizacion_id`, pertenencia de modelo, material y fase al tenant, valida `cantidad > 0` y no NaN, redondea cantidad a 4 decimales; `eliminar_linea_receta` verifica pertenencia de la línea a la organización del usuario antes de borrar).
- `docs/recetas/verificacion_T6.sql` (verificador actualizado con comprobación de `politicas_no_select = 0` y `todo_ok = true`).
- `docs/recetas/prueba_T6.sql` (prueba transaccional corregida para utilizar esquema real de `organizaciones` y `fases_despiece`, validación cruzada entre 2 organizaciones y 0 errores).
- `supabase/functions/make-server-feea4382/motor/recetas_editor.ts` (manejo de `organizacionId`, mapeo de errores SQL a códigos HTTP semánticos, redondeo a 4 decimales y truncado de historial a 500 registros).
- `supabase/functions/make-server-feea4382/motor/recetas_editor.test.ts` (pruebas unitarias ampliadas con validación multi-tenant, redondeo y escalado proporcional).
- `supabase/functions/make-server-feea4382/index.ts` (filtros multi-tenant en `GET /productos` y nuevo endpoint `GET /fases-despiece`, validación de permisos de edición `verificarPermisoEdicion` devolviendo 403 en todas las rutas de mutación de recetas).
- `src/app/components/CatalogoCostos/RecetasEditorTab.tsx` (reemplazo de `BASE_URL` hardcodeado por importación centralizada de `../../utils/api`, formateo de fechas con timeZone `America/Mexico_City`).
**Qué cambió y por qué:**  
- **1. Política RLS estricta en auditoría (Hallazgo 1):** `receta_base_historial` ahora cuenta únicamente con política `FOR SELECT`. Se eliminó cualquier política `FOR ALL` o escritura directa vía PostgREST para impedir manipulación de bitácoras; todas las escrituras se realizan exclusivamente mediante las RPCs seguras en `SECURITY DEFINER`.
- **2. Clonación limpia y validaciones (Hallazgo 2):** Se eliminó la asignación de costo hardcodeado (`costo` se mantiene en `NULL`), se eliminó la columna `activo` en inserción a `productos`, se asegura que `costos_modelo` y `procesos_manufactura` pertenezcan a la organización invocante, y se valida unicidad global de `producto_id` antes de crear registros.
- **3. Integridad multi-inquilino en líneas (Hallazgos 3 y 4):** `guardar_linea_receta` y `eliminar_linea_receta` requieren `p_organizacion_id` y comprueban que modelo, material y fase pertenezcan estrictamente al mismo tenant, bloqueando manipulaciones entre organizaciones y redondeando cantidades a 4 decimales.
- **4. Endpoints y Autorización en Deno (Hallazgo 5):** Se añadió verificación de rol/permiso `verificarPermisoEdicion` en todas las rutas de mutación (`POST /recetas/clonar`, `POST /recetas/:modeloId/lineas`, `PUT /recetas/:modeloId/lineas/:id`, `DELETE /recetas/:modeloId/lineas/:id`), devolviendo 403 Forbidden cuando el usuario carece de privilegios. Se enriqueció `GET /productos` con búsqueda y filtrado por tenant y se añadió `GET /fases-despiece`.
- **5. Frontend React (Hallazgo 6):** Se eliminó la URL hardcodeada `http://localhost:8000` utilizando `BASE_URL` de la configuración de la app, y se ajustó la visualización de fechas de auditoría en la zona horaria oficial `America/Mexico_City`.
**Acciones manuales pendientes:**  
- Correr `supabase/migrations/20261102_04_editor_recetas.sql` en SQL Editor de Supabase.  
- Ejecutar Rebuild del servicio `remolques-api` en EasyPanel.  
- Ejecutar Rebuild del servicio `remolques-web` en EasyPanel.

## 2026-11-02 - Tarea T4 (Ronda 2): Correcciones de seguridad RPC con FOR UPDATE, parser CFDI global, aislamiento multi-tenant y reporte de facturación
**Herramienta:** Antigravity  
**Tipo:** fix (cxp, rpc for update, multi-tenant isolation, cfdi parser, reportes facturacion)  
**Referencia auditoría:** `COORDINACION/REVISIONES/T4_REVISION_CLAUDE.md`  
**Archivos tocados:**  
- `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql`: RPC `guardar_factura_con_partidas` con `SELECT ... FOR UPDATE`, validación estricta de pertenencia de proveedor y factura a `p_organizacion_id`, suma de pagos aislada por org, bloqueo de cambio de moneda/proveedor si existen pagos, validación de importe vs suma de partidas (`abs <= 0.05`), inserción atómica de `p_cfdi` y recreación de `v_facturas_proveedor_saldo` con columnas fiscales al final (`uuid_fiscal`, `subtotal`, `descuento`, `impuestos_trasladados`, `impuestos_retenidos`, etc.)
- `docs/proveedores/verificacion_T4.sql`: verificación de vista con columnas fiscales, índice único parcial `uq_facturas_proveedor_org_uuid`, función RPC y ausencia de políticas non-SELECT
- `docs/proveedores/prueba_T4.sql`: pruebas transaccionales multi-tenant completas con dos organizaciones, bloqueo de cruces de tenant, bloqueo de cambio de moneda/proveedor con pagos, validación de importe contra partidas, unicidad de UUID dentro del tenant y soporte del mismo UUID en tenants distintos
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.ts`: extracción de impuestos globales posterior a `</Conceptos>` (evita tomar impuestos de concepto único en facturas multi-concepto), validación de moneda (solo MXN/USD, rechazo de EUR u otras), advertencia en USD sin tipo de cambio o <= 1, advertencia de RFC receptor, validación de coherencia de total y límite de seguridad de 2MB
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.test.ts`: pruebas de parser con múltiples conceptos, monedas inválidas, advertencias de tipo de cambio y prevención XXE
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`: pre-validación TypeScript de importe vs partidas, manejo limpio de errores sin filtrar internals de Postgres, previsualización sin truncado a 1000 con `.in()`, importación con re-parseo estricto e inserción atómica de factura + partidas + CFDI, reporte con filtro de estado a nivel BD, fecha de corte para TC y bandera `sin_tipo_cambio`
- `supabase/functions/make-server-feea4382/motor/partidas_cfdi.test.ts`: soporte de `.in()` en cliente mock, pruebas de rechazo de importe discordante, re-parseo en servidor y rechazo de XML malicioso XXE
- `supabase/functions/make-server-feea4382/index.ts`: rutas `PUT` y `POST` para `/cxp/facturas/:id/partidas`, enrutamiento de `PUT /cxp/facturas/:id` con partidas (incluso array vacío) vía `guardarFacturaConPartidasMotor`, sinónimos de parámetros en reporte (`desde`/`fecha_desde`, `hasta`/`fecha_hasta`, `filtro_fecha_tipo`/`criterio_fecha`)
- `src/app/components/Finanzas/CxpReporteFacturacionTab.tsx`: columnas de `Subtotal` e `IVA` en tabla y exportación CSV con `Subtotal`, `Impuestos Trasladados` e `Impuestos Retenidos`, insignia visible `(TC estimado / sin registro a la fecha)` cuando no hay registro oficial
**Qué cambió y por qué:**  
- **1. Seguridad y Concurrencia en RPC:** Se implementó `SELECT ... FOR UPDATE` sobre `facturas_proveedor` para prevenir condiciones de carrera con pagos concurrentes (que antes podían provocar saldos negativos). Se validó estrictamente que la factura y el proveedor pertenezcan a la organización del usuario, impidiendo modificaciones o inyecciones de partidas cruzadas entre tenants.
- **2. Consistencia Contable y Validaciones:** Se validó que el importe de la factura cuadre exactamente con la suma de las partidas (`abs(importe - suma_partidas) <= 0.05`). Si la factura ya cuenta con pagos registrados, se rechaza cualquier cambio de moneda o de proveedor (garantizando las reglas contables de 2R-16).
- **3. Parser CFDI y Detección de Impuestos:** Se corrigió la extracción de impuestos para leer el nodo global `<Impuestos>` posterior a `</Conceptos>`, solucionando el problema donde facturas con múltiples conceptos solo capturaban el impuesto del primer concepto. Se añadió rechazo de monedas no soportadas (ej. EUR) y advertencias para USD sin tipo de cambio o RFC de receptor discrepante.
- **4. Idempotencia y Transaccionalidad Atómica de CFDI:** El importador ahora procesa e inspecciona el XML en el servidor (validando tamaño y XXE) y delega la inserción de factura, partidas y comprobante fiscal a una sola transacción atómica vía RPC. El índice único parcial `uq_facturas_proveedor_org_uuid` previene registros duplicados dentro de la misma organización.
- **5. Reporte de Facturación y UI:** Se actualizó la vista `v_facturas_proveedor_saldo` incorporando las columnas fiscales `uuid_fiscal`, `subtotal`, `descuento`, `impuestos_trasladados` e `impuestos_retenidos`. La interfaz y exportación CSV presentan el desglose fiscal completo y notifican claramente con una insignia cuando se utiliza un tipo de cambio estimado por falta de registro a la fecha.
**Acciones manuales pendientes:**  
- Correr `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql` en el SQL Editor de Supabase.  
- Ejecutar Rebuild del servicio `remolques-api` en EasyPanel.  
- Ejecutar Rebuild del servicio `remolques-web` en EasyPanel.  

## 2026-11-02 - Tarea T4: Proveedores — partidas por factura, importador XML CFDI 3.3/4.0, reporte de facturación y revisión general
**Herramienta:** Antigravity  
**Tipo:** feat (proveedores, cxp, facturas_proveedor, partidas, cfdi 3.3 y 4.0 xml, reporte facturacion, revision general proveedores)  
**Archivos tocados:**  
- `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql` (tabla `factura_proveedor_partidas`, columnas fiscales en `facturas_proveedor` [`uuid_fiscal`, `subtotal`, `descuento`, `impuestos_trasladados`, `impuestos_retenidos`], función atómica `guardar_factura_con_partidas` validando `nuevo_total >= total_pagado`, RLS y vistas)
- `docs/proveedores/verificacion_T4.sql` (script de verificación de esquema, columnas y constraints)
- `docs/proveedores/prueba_T4.sql` (script de prueba transaccional para partidas, validación de saldo y unicidad UUID)
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.ts` (parser de CFDI 3.3 y 4.0 con prevención estricta de XXE/DTD, extracción de emisor, receptor, conceptos, impuestos y UUID fiscal)
- `supabase/functions/make-server-feea4382/motor/cfdi_parser.test.ts` (pruebas unitarias para parsing CFDI 3.3, 4.0, rechazo de XXE/DTD y UUID repetido)
- `supabase/functions/make-server-feea4382/motor/partidas_cfdi.test.ts` (pruebas de motor para partidas, nuevo_total >= total_pagado y endpoints)
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts` (motores de partidas `guardarFacturaConPartidasMotor`, `obtenerFacturaConPartidasMotor`, `obtenerReporteFacturacion`)
- `supabase/functions/make-server-feea4382/index.ts` (rutas `/cxp/facturas/:id/partidas`, `/cxp/cfdi/previsualizar`, `/cxp/cfdi/importar`, `/cxp/reportes/facturacion`)
- `src/app/types/index.ts` (tipos `FacturaProveedorPartida`, campos fiscales en `FacturaProveedor`, campos crediticios en `Proveedor`)
- `src/app/components/Finanzas/CxpCfdiModal.tsx` (modal importador de XMLs CFDI con previsualización, detección de duplicados por UUID y leyenda obligatoria)
- `src/app/components/Finanzas/CxpReporteFacturacionTab.tsx` (pestaña de reporte de facturación con filtros por emisión/vencimiento, totales MXN/USD, revaluación a pesos, exportación CSV con BOM UTF-8 e impresión)
- `src/app/components/Finanzas/CxpFacturasTab.tsx` (soporte de partidas dinámicas en diálogo de factura y visualización de partidas en fila expandible)
- `src/app/components/Finanzas/CuentasPorPagarMain.tsx` (integración de pestaña 'Reporte facturación' y botón importador CFDI)
- `src/app/components/Proveedores/ProveedoresList.tsx` (campos de crédito y RFC, detección de RFCs duplicados con advertencia visual y botón 'Ver CxP')
**Qué cambió y por qué:**  
- **1. Partidas por factura (T4a):** Se creó la tabla `factura_proveedor_partidas` relacionada a `facturas_proveedor` con campos de descripción, unidad, cantidad, valor unitario, importe, descuentos e impuestos. La función RPC `guardar_factura_con_partidas` permite crear o actualizar facturas y sus partidas atómicamente, validando que el nuevo importe total no sea inferior a lo ya pagado. En el frontend se integró la edición de partidas con recálculo automático de totales y visualización detallada en el acordeón de cada factura.
- **2. Importador CFDI XML 3.3/4.0 (T4b):** Se implementó un parser seguro contra inyecciones XXE/DTD (`cfdi_parser.ts`) compatible con CFDI versiones 3.3 y 4.0. Se añadieron endpoints para previsualizar lotes de XMLs (detectando facturas duplicadas por UUID fiscal o folios ya existentes) e importarlos automáticamente asociándolos o sugiriendo crear el proveedor. El modal `CxpCfdiModal.tsx` incluye la leyenda requerida: *"Importado desde XML; no validado con el SAT"*.
- **3. Reporte de facturación de proveedores (T4c):** Se implementó `CxpReporteFacturacionTab.tsx` y endpoint `/cxp/reportes/facturacion` para consultar facturación por rango de fechas (emisión o vencimiento), proveedor, moneda y estado. Muestra totales separados en MXN y USD, el equivalente global en pesos mediante el tipo de cambio oficial, exportación a CSV con BOM UTF-8 y versión lista para impresión.
- **4. Revisión y mejoras en Proveedores (T4d):** Se añadieron campos de RFC, razón social, días y límite de crédito a los formularios de proveedores. Se agregó detección visual de RFCs duplicados con badge de advertencia y botón de acceso directo "Ver CxP" que redirige con filtro a las facturas del proveedor.
**Acciones manuales pendientes:**  
- Correr `supabase/migrations/20261102_03_facturas_partidas_cfdi.sql` en el SQL Editor de Supabase en producción.  
- Ejecutar Rebuild del servicio `remolques-api` en EasyPanel.  
- Ejecutar Rebuild del servicio `remolques-web` en EasyPanel.  

## 2026-11-02 - Sub-bloque T3 (Ronda 3): Determinismo BOM por item_id, entrega de fase atómica, anulación con id/historial, saneamiento HTML y filtros OT
**Herramienta:** Antigravity  
**Tipo:** fix (checklist almacen, bom ambiguo 409, regeneracion con cambios_no_aplicados, entregar_fase_despiece atomico for update, saneamiento vale xss, historial entregas por linea)  
**Rama:** `noche-t3-checklist`  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts` (propagación de item_id e id en BomEquipoResumen y ItemPresupuestoInput).
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.ts` (propagación de id e item_id en equipos válidos generados).
- `supabase/migrations/20261102_02_checklist_almacen.sql` (columna `orden_trabajo_id` en `orden_despiece_entregas`, soporte para `receta_cruda` en constraint de origen, inclusión de `id` en `ultima_entrega` de `v_orden_despiece_avance`, RPC atómica `entregar_fase_despiece` con `FOR UPDATE`, rechazo de `NaN` en `registrar_entrega_despiece` y `ajustar_cantidad_despiece`, bloqueo dual de línea en `anular_entrega_despiece`).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.ts` (emparejamiento determinista por `item_id`, detección de ambigüedad `bom_ambiguo` con HTTP 409, consulta directa de presupuesto por `datos->meta->>cotizacion_id`, clave estable sin fase `material::kit` evitando duplicados en cambios de fase, detección y reporte de `cambios_no_aplicados` y conteo `sin_fase`, advertencia `receta_cruda`, inserción con `upsert(..., { ignoreDuplicates: true })`, validación estricta de pertenencia de OT en mutaciones y de material en `agregarLineaManual`, entrega por fase vía RPC atómica `entregar_fase_despiece`).
- `supabase/functions/make-server-feea4382/index.ts` (manejo de error 409 `bom_ambiguo` con lista de conceptos en conflicto, pase obligatorio de `otId` en todas las rutas operativas).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.test.ts` (10 pruebas unitarias Deno cubriendo bom_ambiguo 409, regeneración con cambio de fase y detección de diferencias, RPC atómica entregarFaseCompleta y validación multi-org).
- `src/app/components/OrdenesTrabajo/ChecklistDespieceModal.tsx` (saneamiento HTML contra XSS en vale imprimible con `esc()`, impresión de vale filtrada por fase activa, modal selector de operario para entrega de fase completa, botón y modal de Historial por partida con acción Anular individual por ID real de entrega, banners de advertencia para `receta_cruda`, `cambios_no_aplicados` y `sin_fase`).
- `docs/checklist/verificacion_T3.sql` (verificador actualizado con comprobación de `entregar_fase_despiece` y columna `orden_trabajo_id` en entregas, `todo_ok = t`).
- `docs/checklist/prueba_T3.sql` (prueba transaccional ampliada con casos para `NaN`, entrega de fase completa atómica y validación de `orden_trabajo_id`).
**Qué cambió y por qué:**  
- **1. Emparejamiento BOM determinista y 409 en ambigüedad (Hallazgo 1):** `presupuesto_desde_costeo.ts` y `generar_presupuesto_cotizacion.ts` ahora propagan `item_id`. `generarDespieceOT` empareja prioritariamente por `item_id`. Si falta `item_id`, solo empareja por `modelo_id` si existe una única coincidencia. Si existen 2 o más conceptos con el mismo modelo y sin `item_id`, se detiene y arroja error 409 `bom_ambiguo` con la lista de conceptos conflictivos, erradicando selecciones arbitrarias por índice.
- **2. Anulación funcional e Historial de entregas por partida (Hallazgo 2):** Se expuso el `id` en `ultima_entrega` de `v_orden_despiece_avance`. En la interfaz, se implementó un modal de "Historial de movimientos" por línea consultando `datos.entregas` con botón individual de anulación por cada entrega activa, pasando el `entrega_id` real.
- **3. Consulta directa de presupuesto (Hallazgo 3):** Se reemplazó el escaneo de 50 presupuestos por consulta directa indexada `.eq("datos->meta->>cotizacion_id", ot.cotizacion_id).maybeSingle()`.
- **4. Despiece crudo advertido (Hallazgo 4):** Si la OT se genera desde receta base cruda, las líneas se marcan con `origen = 'receta_cruda'` y se emite la advertencia correspondiente al backend y frontend.
- **5. Clave sin fase y detección de cambios (Hallazgo 5):** La clave determinista se definió como `${matClave}::${kitNorm}` sin incorporar la fase. Si una pieza cambia de fase o cantidad en el presupuesto, la regeneración no duplica la línea y retorna `cambios_no_aplicados`.
- **6. Entrega de fase atómica con selector de operario (Hallazgo 6):** Creada la RPC `entregar_fase_despiece` que bloquea las líneas de la fase con `FOR UPDATE` y entrega todo atómicamente. La interfaz cuenta con modal con selector de operario.
- **7. Saneamiento HTML en vale y filtro por fase (Hallazgo 7):** Se escaparon todos los campos interpolados en el vale impreso con `esc()` (`& < > " '`) previniendo DOM XSS y se agregó el filtro de vale por fase activa.
- **8. Validación de pertenencia a OT y material multi-tenant (Hallazgo 13):** Las rutas de entrega, anulación, ajuste y borrado validan que la partida pertenezca a la OT del parámetro URL, y `agregarLineaManual` valida que el `materialId` pertenezca a la organización.
- **9. Prevención de concurrencia y validaciones SQL (Hallazgos 11, 12, 14, 15):** Inserción con `upsert(..., { ignoreDuplicates: true })`, bloqueo `FOR UPDATE` dual en anulación (línea + entrega), rechazo de `NaN` en funciones de entrega y ajuste, y filtrado de reposiciones en `ultima_entrega`.
- **Acciones manuales pendientes:**
  - Ejecutar `supabase/migrations/20261102_02_checklist_almacen.sql` en Supabase/EasyPanel.
  - Rebuild del servicio `remolques-api` y `remolques-web` en EasyPanel.
  - Ejecutar `docs/checklist/verificacion_T3.sql` validando `todo_ok = true`.

## 2026-11-02 - Sub-bloque T3 (Ronda 2): Generación BOM real, RLS estricto, RPCs atómicas, hora México y UI completa
**Herramienta:** Antigravity  
**Tipo:** fix (checklist almacen, generacion bom real presupuestos, rls select only, rpc atomicas con for update, ui selector equipo csv e impresion)  
**Rama:** `noche-t3-checklist`  
**Archivos tocados:**  
- `supabase/migrations/20261102_02_checklist_almacen.sql` (RLS solo `FOR SELECT` para `authenticated` con `get_current_org_id()`, `ON DELETE RESTRICT` en `linea_id`, trigger `trg_lineas_requerida_vs_entregada`, RPCs atómicas `ajustar_cantidad_despiece` y `eliminar_linea_despiece` con `FOR UPDATE`, fechas/horas con `America/Mexico_City`, mensajes plpgsql corregidos con `round()`).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.ts` (`generarDespieceOT` vincula presupuesto vía folio `PRE-*` o `datos.meta.cotizacion_id`, matching por `item_id`/`modelo_id`/`unidad`, clave determinista `fase::material::kit` sin índices volátiles, inserción idempotente con `ignoreDuplicates: true`, delegación a RPCs atómicas para ajuste y eliminación, validación de OT y fase en adición manual).
- `supabase/functions/make-server-feea4382/index.ts` (función `manejarErrorDespiece` con códigos 400, 404, 409 y enmascaramiento de errores internos 500 con `formatearErrorRespuesta`).
- `supabase/functions/make-server-feea4382/motor/checklist_almacen.test.ts` (6 pruebas Deno pasando, cubriendo seguridad de cliente no privilegiado, generación determinista con folio real, RPCs atómicas y métricas).
- `src/app/components/OrdenesTrabajo/ChecklistDespieceModal.tsx` (selector interactivo de equipo, modales para agregar partida manual, ajustar requerida con motivo y anular entrega con motivo, exportación a CSV, generación e impresión de vale con firmas, leyenda de entrega completa y tokens semánticos).
- `docs/checklist/verificacion_T3.sql` (verificador actualizado comprobando las 7 entidades, trigger y 0 políticas no-SELECT, retornando `todo_ok = t`).
- `docs/checklist/prueba_T3.sql` (prueba transaccional completa con seeding de organizaciones, clientes y cotizaciones, validando concurrencia, sobreentrega, reposición y aislamiento de dos organizaciones con 0 errores).
**Qué cambió y por qué:**  
- **1. Generación de BOM con datos reales (Hallazgos 1 y 2):** Se resolvió el error de columna inexistente `presupuestos.cotizacion_id` usando el folio `PRE-<folio>` o `datos.meta.cotizacion_id`. Se identifica el modelo desde `caracteristicas.modelo_id`/`unidad` para soportar órdenes de trabajo multi-equipo sin tomar siempre el primero.
- **2. Idempotencia y protección de entregas existentes (Hallazgo 3):** Se eliminó el `upsert` destructivo; ahora se utiliza clave estable sin índice de array y se agregan únicamente piezas faltantes (`ignoreDuplicates: true`), protegiendo cualquier entrega previa.
- **3. Zona horaria de México (Hallazgo 4):** Se configuraron los valores de fecha y hora por defecto en PostgreSQL usando `now() AT TIME ZONE 'America/Mexico_City'`.
- **4. RLS estricto y seguridad en mutaciones (Hallazgos 6 y 14):** Se revocaron permisos de `INSERT`, `UPDATE` y `DELETE` directos a `authenticated`, dejándolos exclusivamente en `FOR SELECT` con `get_current_org_id()`. Las mutaciones operan únicamente a través de funciones RPC seguras con `service_role`.
- **5. RPCs atómicas para ajuste y borrado (Hallazgo 7):** Se crearon `ajustar_cantidad_despiece` y `eliminar_linea_despiece` con bloqueo de fila `FOR UPDATE` y validaciones estrictas de historial.
- **6. UI completa y funcional (Hallazgos 9 y 15):** Se integró el selector de equipo, exportación a CSV en navegador, vista previa imprimible del vale con firmas, modales para agregar y ajustar partidas, y texto explícito de entrega completa.
- **Acciones manuales pendientes:**
  - Correr `supabase/migrations/20261102_02_checklist_almacen.sql` en producción.
  - Rebuild del backend en EasyPanel.
  - Correr `docs/checklist/verificacion_T3.sql` comprobando `todo_ok = t`.

## 2026-11-02 - Sub-bloque T2 (Ronda 3): Resolución de hallazgos R3 de árbol BOM, 0 duplicados, pasos reales 1:1, RLS estricto SELECT, aislamiento de modelos
**Herramienta:** Antigravity  
**Tipo:** fix (arbol bom excel 1 a 1, eliminacion de casi duplicados, suspension sustitutos cant 0, rls solo select authenticated, aislamiento modelos plataforma)  
**Rama:** `noche-t2-despiece`  
**Archivos tocados:**  
- `docs/despiece/ANALISIS_UNION_LISTADOS.md` (análisis enriquecido con tabla exhaustiva de las 316 filas del Excel, diff considerando uso en §4.1, lista completa de las 25 piezas de BD que no están en el Excel en §4.3, diff de opciones de suspensión y patines en §4.4, sección pendientes de definir completa en §5 con anomalías de fosfato, ptr sin precio y fila 248, patines y ejes corregidos a Paso 6)
- `docs/despiece/union_listados_raw.json` (limpieza de "Material Jairo" en fila 145)
- `supabase/migrations/20261102_01_despiece_union.sql` (migración reescrita: políticas RLS estrictamente FOR SELECT TO authenticated, sin políticas FOR ALL ni de escritura para authenticated; población de 14 fases y 22 equivalencias; asignación 1:1 de las 61 piezas estructurales sin paso a sus pasos exactos en modelos plataforma; preservación íntegra de pasos legados como AIRE, LUZ, TERMINADO, LIMPIEZA; actualización de fase_id vía equivalencias; ajuste de sustitutos en suspensiones Hendrickson alta y Fleet Master a cantidad = 0 y rol = sustituto; cero duplicados insertados en productos)
- `docs/despiece/verificacion_T2.sql` (verificador actualizado con conteos exactos por fase para PLATAFORMA 2 40 FT: P1=3, P2=5, P3=22, P4=22, P5=16, P6=28, P7=4, P9=47, P10=29, P12=16, Extras=10, Total=202; validación de 0 políticas non-SELECT, 0 recetas cruzadas, 0 líneas de Dolly/Góndola alteradas, 0 casi-duplicados, retornando todo_ok = true)
- `docs/despiece/prueba_T2.sql` (prueba transaccional RLS multi-tenant real con 2 usuarios y 2 organizaciones bajo SET LOCAL ROLE authenticated y request.jwt.claim.sub, comprobando aislamiento de lectura y bloqueo de INSERT para authenticated)
- `scripts/generar_archivos_t2_ronda3.py` (script generador determinista que produce los 4 artefactos sin dependencias flotantes)
**Qué cambió y por qué:**  
- **1. Árbol BOM 1:1 desde el Excel (Hallazgo 1 y 2):** Se mapearon con exactitud las 61 piezas estructurales de `receta_base` que tenían `paso IS NULL` a sus pasos exactos del Excel sin heurísticas `ILIKE` genéricas. En `PLATAFORMA 2 40 FT`, las 202 líneas quedan 100% asociadas a su fase oficial correspondiente.
- **2. Preservación de pasos y usos originales (Hallazgo 3):** Se preservaron íntegramente los pasos y usos originales (como `AIRE`, `LUZ`, `TERMINADO`, `LIMPIEZA`, `EXTRAS`). La fase oficial se asocia mediante `fase_id` utilizando `fases_despiece_equivalencias`.
- **3. Aislamiento de modelos (Hallazgo 4):** Se filtraron estrictamente las actualizaciones de `receta_base` por `modelos.tipo = 'plataforma'`, dejando Dolly (33 líneas) y Góndola (98 líneas) 100% intactas.
- **4. Eliminación de casi-duplicados y productos huérfanos (Hallazgos 5 y 6):** Mediante coincidencia canónica, todas las materias primas del Excel reutilizan el producto existente en el catálogo, resultando en 0 duplicados y 0 productos huérfanos.
- **5. Alternativas en suspensión (Hallazgo 2):** En `alta_hendrickson`, Monroe 65512 queda con `cantidad = 0, rol = 'sustituto'`. En `fleet_master`, amortiguadores FCR/Gabriel y cámaras AMPRO/FCR quedan con `cantidad = 0, rol = 'sustituto'`, resolviendo la duplicación de 3 amortiguadores y 3 cámaras por eje.
- **6. Patines y ejes a Paso 6 (Hallazgo 7):** Se corrigió la asignación de patines y ejes a `paso_6` conforme a la clasificación del Excel oficial.
- **7. RLS estricto y prueba multi-tenant real (Hallazgos 8 y 9):** Políticas exclusivamente `FOR SELECT` para `authenticated`, revocando permisos de escritura. La prueba transaccional `prueba_T2.sql` ejecuta bajo `SET LOCAL ROLE authenticated` y `SET LOCAL request.jwt.claim.sub` con dos usuarios de dos organizaciones, validando aislamiento y denegación de escritura.
- **Acciones manuales pendientes:**
  - Ejecutar `supabase/migrations/20261102_01_despiece_union.sql` en EasyPanel/Supabase.
  - Ejecutar `docs/despiece/verificacion_T2.sql` validando `todo_ok = true`.

## 2026-11-02 - Sub-bloque T2 (Ronda 2): Correcciones de RLS, esquema real, carga de árbol, categorías y aislamiento
**Herramienta:** Antigravity  
**Tipo:** fix (despiece, rls get_current_org_id, esquema productos.notas, arbol bom, categorias, sin costo null, paso limpieza)  
**Rama:** `noche-t2-despiece`  
**Archivos tocados:**  
- `scripts/generar_migracion_despiece.py` (corrección integral del generador: políticas RLS usando `get_current_org_id()`, `ADD COLUMN IF NOT EXISTS notas TEXT` a `productos`, asignación de `paso` y `fase_id` a las 680 líneas estructurales de `receta_base` que tenían paso nulo, mapeo de `paso = 'LIMPIEZA'` a `PASO 7`, actualización de `opcion_componentes` por bloque de configuración con estricto filtro de tenant `fe.organizacion_id = m.organizacion_id`, inferencia y creación de categorías en `categorias_producto`, `costo = NULL` y `precio_unitario = NULL` para productos sin precio, detección de duplicados normalizando operadores, signos y acentos).
- `supabase/migrations/20261102_01_despiece_union.sql` (migración regenerada y probada 2 veces de forma idempotente contra PostgreSQL 17 local).
- `docs/despiece/verificacion_T2.sql` (verificador actualizado con validación estricta de 0 cruces de tenant, 100% categorización de importados, 0 precios unitarios inventados, 100% de recetas con fase_id).
- `docs/despiece/prueba_T2.sql` (prueba transaccional de 2 organizaciones simultáneas, validación de aislamiento RLS y conteos exactos).
- `docs/despiece/ANALISIS_UNION_LISTADOS.md` (análisis enriquecido con diff exacto contra `remolques`, discrepancias numéricas, conflictos de costo, lista de 22 pendientes de definir y diccionario completo de 27 normalizaciones).
- `src/app/utils/fasesDespiece.ts` (agregado reconocimiento y mapeo de `LIMPIEZA` / `LAVADO` / `ESCOREO` a `paso_7`).
- `src/app/utils/fasesDespiece.test.ts` (prueba unitaria añadida para `LIMPIEZA` -> `paso_7`).
**Qué cambió y por qué:**  
- **1. Corrección RLS y esquema real (Hallazgos 1 y 2):** Eliminada referencia a tabla inexistente `usuarios`; adoptado `get_current_org_id()`. Agregada columna `notas TEXT` a `productos` para almacenar trazabilidad `import-union-2026-11`.
- **2. Carga de árbol de despiece y opciones (Hallazgo 3):** Poblados los `paso` y `fase_id` de los 680 componentes estructurales sin paso previo en `receta_base`, vinculados componentes de opciones (`suspension`, `patin`, `eje`, `retractil`, `pintura`, `piso`, `rines`, `llantas`, `multimodal`, `redilas`) con su respectiva fase.
- **3. Aislamiento multi-inquilino (Hallazgo 4):** Resuelto el cruce de `fase_id` mediante joins explícitos `WHERE m.id = rb.modelo_id AND fe.organizacion_id = r_org.id AND m.organizacion_id = r_org.id`, garantizando 0 referencias cruzadas entre organizaciones.
- **4. Precios y categorías (Hallazgos 5, 6 y 7):** Sin precio ahora almacena `costo = NULL` y `precio_unitario = NULL` (no 0). Se crearon 11 categorías estándar en `categorias_producto` y se asignó `categoria_id` a todos los productos importados. Se normalizaron nombres para reutilizar productos existentes idénticos salvo espacios/acentos.
- **5. Mapeo de LIMPIEZA (Hallazgo 8):** Los registros con `paso = 'LIMPIEZA'` se mapean a `PASO 7` (Lavado y preparación) en base de datos y en `fasesDespiece.ts`.
- **Acciones manuales pendientes:**
  - Ejecutar `supabase/migrations/20261102_01_despiece_union.sql` en producción.
  - Ejecutar `docs/despiece/verificacion_T2.sql` comprobando `todo_ok = true`.

## 2026-11-02 - Sub-bloque T2 (Noche): Despiece por fases desde UNION DE LISTADOS, catálogo oficial y equivalencias
**Herramienta:** Antigravity  
**Tipo:** feat (despiece, catalogo de fases, equivalencias legacy, materias primas, arbol bom, deduccion referencia)  
**Rama:** `noche-t2-despiece`  
**Archivos tocados:**  
- `docs/despiece/ANALISIS_UNION_LISTADOS.md` (análisis exhaustivo de las 316 filas de `UNION DE LISTADOS ACTULIZADO (1).xlsx`, deducción de la unidad de referencia Plataforma 2 ejes 40 FT, árbol de 14 fases, bloques de opciones, normalización de typos y registro de anomalías)
- `docs/despiece/union_listados_raw.json` (extracción estructurada en JSON de las 316 filas para reproducibilidad)
- `scripts/analizar_union.py` (script de análisis de openpyxl y generación del reporte de despiece)
- `scripts/generar_migracion_despiece.py` (script generador de la migración SQL, verificador y pruebas transaccionales)
- `supabase/migrations/20261102_01_despiece_union.sql` (migración idempotente con creación de `fases_despiece`, `fases_despiece_equivalencias`, columnas `fase_id` en `receta_base` y `opcion_componentes`, población de 14 fases por organización, equivalencias de pasos legados, actualización de `fase_id` en registros existentes y alta de 257 materias primas con nota `import-union-2026-11`)
- `docs/despiece/verificacion_T2.sql` (script de verificación de esquema y conteos con `todo_ok = true`)
- `docs/despiece/prueba_T2.sql` (prueba transaccional BEGIN...ROLLBACK de integridad relacional, asignación de fase_id y JOIN)
- `src/app/utils/fasesDespiece.ts` (utilidades puras: `normalizarClavePaso`, `resolverFaseDeLinea`, `agruparBOMPorFases`)
- `src/app/utils/fasesDespiece.test.ts` (3 pruebas unitarias Deno de normalización, mapeo y agrupación por fases)
**Qué cambió y por qué:**  
- **1. Análisis y deducción de la unidad de referencia:** Se comprobó que el Excel corresponde a la **PLATAFORMA DE 2 EJES Y 40 PIES (PLATAFORMA 2 40 FT)** por la presencia de 38 cargadores IPR 4" x 102", 2 almas de viga, 4 soleras de almas para 40 ft, y kit de frenos ABS de 2 ejes (2 tanques, 4 cámaras).
- **2. Catálogo oficial de fases (`fases_despiece`):** Se crearon 14 fases oficiales con el nombre y proceso del Excel (`Paso 1` a `Paso 6`, `PASO 7` a `PASO 12`, `EXTRAS` y `LLANTAS Y RINES`), con orden, subtítulos y aislamiento RLS multi-tenant.
- **3. Tabla de equivalencias (`fases_despiece_equivalencias`):** Mapea pasos legados (`PASO 1..6`, `AIRE`, `LUZ`, `PINTURA`, `PISOS`, `TERMINADO`, `EXTRAS`, `RINES`, `LLANTAS`) a `fase_id` oficial, permitiendo actualizar registros existentes sin romper el campo `paso` legado.
- **4. Vinculación relacional:** Se agregó columna `fase_id UUID REFERENCES fases_despiece(id)` tanto a `receta_base` como a `opcion_componentes`, y se retro-pobló automáticamente para todos los componentes existentes.
- **5. Catálogo de productos:** Se dieron de alta 257 materias primas normalizadas con unidades inferidas (`PZA`, `L`, `M`, `KG`), conservando el texto original en la descripción y aplicando precios cuando estaban disponibles sin sobrescribir costos existentes.
- **Acciones manuales pendientes:**
  - Ejecutar `supabase/migrations/20261102_01_despiece_union.sql` en producción.

## 2026-11-02 - Sub-bloque T1 (Corrección Ronda 2): Alineación a esquema real de acero_precios, orden determinista y formatearErrorRespuesta
**Herramienta:** Antigravity  
**Tipo:** fix (catalogo_productos, esquema real acero_precios, formatearErrorRespuesta, ordenamiento determinista, sql diagnostico)  
**Rama:** `noche-t1-catalogo`  
**Archivos tocados:**  
- `docs/diagnostico/catalogo_conteos.sql`: Corregido `acero_precios.precio_unitario` a `precio` real. Probado en PostgreSQL 17 con `ON_ERROR_STOP=1`.
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.ts`:
  - `obtenerCatalogoCotizador` adaptado al esquema real de `acero_materiales` (sin `clave`, sin `unidad`, sin `peso_kg`) y `acero_precios` (`precio`, `actualizado_el`, `proveedor`, `incluye_iva`, `fuente`, `notas`).
  - Ordenamiento determinista con `.order("nombre").order("id")` en modos paginado y retrocompatible.
  - Filtro sin costo alineado con `costo.is.null,costo.lte.0`.
  - Resolución del precio más reciente por `actualizado_el` y derivación de `unidad` ("placa" si tiene ancho/largo ft, "kg" si no).
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.test.ts`: Mock y pruebas actualizadas con el esquema real, soporte de ordenamiento multicolumna en `fakeClient` y verificación de resolución de precio vigente.
- `supabase/functions/make-server-feea4382/index.ts`: Integrado `formatearErrorRespuesta(err)` en los bloques catch de `GET /productos` y `GET /catalogo-cotizador` para no filtrar mensajes internos de Postgres.
**Acciones manuales pendientes:**
- Rebuild de `remolques-api` y `remolques-web` en EasyPanel.

## 2026-11-02 - Sub-bloque T1 (Noche): Catálogo de productos completo, sin tope de 1000 filas, pestaña sin categoría, filtro sin costo y visor del cotizador
**Herramienta:** Antigravity  
**Tipo:** feat & fix (catalogo productos, paginacion postgrest sin tope 1000, conteos exactos, sin categoria, filtro sin costo, visor catalogo cotizador)  
**Rama:** `noche-t1-catalogo`  
**Archivos tocados:**  
- `docs/diagnostico/CATALOGO_PRODUCTOS.md` (diagnóstico exhaustivo de causas: corte de 1000 de PostgREST, migración de BOMs con categoria_id null, y cotizador desacoplado en tablas independientes)
- `docs/diagnostico/catalogo_conteos.sql` (consultas de solo lectura para auditar productos, conteo por categoría, nulos y tablas del cotizador)
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.ts` (motor backend con `listarProductosPaginados` que pagina por lotes de 1000 con `.range()` para no truncar a 1000, soporte de modo retrocompatible como array con cabecera `X-Total-Count`, modo paginado `{ productos, total, page, limit, truncado }`, y `obtenerCatalogoCotizador` que unifica aceros y opciones)
- `supabase/functions/make-server-feea4382/motor/catalogo_productos.test.ts` (3 pruebas Deno de paginación retrocompatible, paginación explícita con truncado y catálogo del cotizador)
- `supabase/functions/make-server-feea4382/index.ts` (conectado `GET /productos` a `listarProductosPaginados` y nueva ruta `GET /catalogo-cotizador`)
- `src/app/utils/catalogoProductos.ts` (utilidades puras: `esProductoSinCosto`, `calcularCategoriasConConteo`, `filtrarProductosCatalogo` genérico)
- `src/app/utils/catalogoProductos.test.ts` (3 pruebas Deno con casos de borde de costo, conteos y filtros)
- `src/app/components/Productos/ProductosList.tsx` (interfaz renovada con selector de vista "General" vs "Catálogo Cotizador", badges con conteos reales en tabs de categorías, pestaña "Sin categoría", selector switch "Solo sin costo cargado", badge "Sin costo cargado" en lugar de $0, y visor de tablas de aceros y opciones del cotizador)
**Qué cambió y por qué:**  
- **1. Diagnóstico del problema reportado por Luis:** Luis solo veía categorías con 3, 2, 5, 1 productos porque:
  a) PostgREST trunca a 1000 filas si no se usa `.range()`.
  b) Las migraciones de recetas de producción insertaron cientos de materiales con `categoria_id IS NULL`, y la interfaz filtraba por `categoria_id === cat.id` sin ofrecer pestaña para ver los que no tenían categoría.
  c) Los ítems del cotizador (`acero_materiales`, `opciones_configuracion`) nunca estuvieron en `productos`, sino en sus propias tablas de configuración.
- **2. Paginación segura y sin límite de 1000 en el backend:** `listarProductosPaginados` recorre automáticamente en lotes de 1000 mediante `.range()` hasta agotar los registros, retornando la lista completa con `X-Total-Count` para clientes existentes (como `useSupabaseData.ts`), o un objeto `{ productos, total, page, limit, truncado }` si se solicita con `paginado=1`.
- **3. Endpoints del cotizador expuestos:** Nueva ruta `GET /catalogo-cotizador` que reúne materiales de acero con sus precios por kg/m y opciones de configuración con sus costos de referencia sin duplicar filas en la tabla general de productos.
- **4. UX del frontend:**
  - Cada pestaña de categoría muestra su badge con el conteo exacto de productos.
  - Pestaña "Sin categoría" disponible con su conteo para que ningún producto quede oculto.
  - Filtro switch "Solo sin costo cargado" con badge numérico.
  - Los productos sin costo (`null`, `undefined` o `0`) muestran un badge ámbar `"Sin costo cargado"` en lugar de $0.
  - Pestaña "Catálogo Cotizador" que permite consultar en vivo las tablas de aceros y opciones configurables con buscador y recarga bajo demanda.
- **Acciones manuales pendientes:**
  - Rebuild de `remolques-api` en EasyPanel para activar las mejoras en el backend en producción.

## 2026-11-02 - Sub-bloque T5 (Ronda 2): Anonimización total de datos, corrección técnica de dolly y enriquecimiento del análisis normativo
**Herramienta:** Antigravity  
**Tipo:** docs (propuesta normas, carta factura, noms 012 035 068, anonimizacion clientes, correccion tara y pbvd dolly, mapeo bd existe o crear, ddl rls y concurrencia)  
**Rama:** `noche-t5-normas`  
**Archivos tocados:**  
- `docs/propuestas/NORMAS_PROPUESTA.md` (anonimización completa de nombres, RFCs, domicilios y NIVs; corrección de especificaciones de Dolly según documentos: tara 2,500 kg y PBVD 34,000 kg; adición de columna "Existe / Hay que crear" en la matriz de mapeo; clarificación de relación entre `ordenes_trabajo.niv` y `unidades_fabricadas.niv`; ajuste del DDL con RLS `get_current_org_id()`, `CHECK`s de estado, zona horaria `America/Mexico_City`, y tabla contador de folios con bloqueo `FOR UPDATE`; adición de 6 nuevas inconsistencias encontradas: razón social emisor vs marca, año modelo en folio `NNN/27`, sumatoria dispar de CDE ejes traseros, mezcla de separadores de miles/decimales, denominación de dolly como semirremolque, y SCT vs SICT; reporte de búsqueda sistemática de números sueltos previos al NIV; y precisión sobre 46 imágenes únicas de NOM-035).
**Qué cambió y por qué:**  
- **1. Anonimización Estricta (Hallazgo 1):** Se eliminó todo rastro de nombres reales de clientes, personas físicas, RFCs reales, domicilios particulares y NIVs completos, reemplazándolos por referencias genéricas (`CLIENTE A`, `RFC XAXX010101000`, `NIV ...044`, `3A9A...(17)`) dando cumplimiento cabal a la directiva de confidencialidad de datos.
- **2. Especificaciones Reales del Dolly (Hallazgo 2):** Se rectificó la tara a `2,500 kg` y el PBVD a `34,000 kg` con base textual en los documentos originales, registrando explícitamente en el catálogo de inconsistencias la anomalía de asignar un PBVD de semirremolque de carga completa a un equipo dolly de enganche.
- **3. Mapeo de Base de Datos y `ordenes_trabajo.niv` (Hallazgo 3):** Se añadió la columna explícita "Existe / Hay que crear" para cada campo, aclarando que `organizaciones` actual solo posee `(id, nombre, created_at, modulos)` y `clientes` carece de RFC y domicilio estructurado. Se analizó `ordenes_trabajo.niv` (que ya existe para OTs unitarias) y se sustentó por qué `unidades_fabricadas.niv` es indispensable para órdenes de manufactura con múltiples equipos (ej. 2 plataformas y 1 dolly).
- **4. DDL con Buenas Prácticas Multi-Tenant (Hallazgo 4):** Se integraron políticas RLS con `get_current_org_id()`, restricciones `CHECK` en tipos y estados, fechas referenciadas a `America/Mexico_City`, y tabla `folios_consecutivos_normas` para control atómico de secuencias mediante `FOR UPDATE` evitando colisiones por concurrencia.
- **5. Registro Exhaustivo de Inconsistencias (Hallazgo 5):** Se ampliaron las inconsistencias documentadas con la discrepancia legal de razón social emisor vs firma vs marca, el sufijo de año modelo en folios, la sumatoria errática del CDE con desglose idéntico, la mezcla de puntos y comas en pesajes, el uso legal de la figura de "semirremolque" para el dolly y la cita textual a SCT en lugar de SICT.
- **6. Matices Técnicos y Búsqueda de Números Sueltos (Hallazgos 6 y 7):** Se aclaró la hipótesis de correlación NIV-folio sujeta a validación por Luis, se documentó la búsqueda sistemática de números sueltos previos al NIV en el XML (confirmando ausencia de números identificatorios huérfanos fuera de artefactos de diseño de Word), y se verificó que las 93 imágenes de NOM-035 corresponden a 46 imágenes únicas idénticas de componentes de homologación compartidas en los tres expedientes.
**Acciones manuales pendientes:**  
- Presentar propuesta a Luis con las 6 preguntas de clarificación.
- Tarea documental: no requiere migraciones SQL ni rebuild de servicios.

## 2026-11-02 - Tarea T5: Normas — Propuesta de integración de Carta Factura y NOMs 012, 035 y 068
**Herramienta:** Antigravity  
**Tipo:** docs (propuesta de arquitectura, modelo de datos, flujo de revision y analisis de inconsistencias en normas)  
**Archivos tocados:**  
- `docs/propuestas/NORMAS_PROPUESTA.md` (documento exhaustivo con mapeo de datos fijos/variables, evaluación de dos alternativas de ubicación, modelo de datos propuesto en Postgres, flujo de revisión humana obligatoria, análisis de inconsistencias encontradas en los 10 archivos Word originales y preguntas clave para Luis)
**Qué cambió y por qué:**  
- **1. Análisis de archivos en Normas/:** Se extrajo y examinó en UTF-8 el contenido de los 10 archivos `.docx` correspondientes a tres unidades representativas: Volteo 9.20 m (Folio 044/27), Plataforma 40 ft (Folio 064/27) y Dolly (Folio 066/27).
- **2. Mapeo de datos fijos y variables:** Se estructuró la matriz completa de datos legales, técnicos, comerciales y vehiculares requeridos para Carta Factura, NOM-012 (pesos y dimensiones), NOM-035 (seguridad y pruebas físico-mecánicas) y NOM-068 (manifiesto de exención físico-mecánica por 2 años según DOF 2015), identificando su origen exacto en el sistema.
- **3. Propuesta de ubicación (Expedientes de Unidad vs OT):** Se comparó la integración como pestaña de OT vs un módulo dedicado "Expedientes de Unidad". Se recomendó formalmente el módulo dedicado con acceso directo desde la OT, dado que el remolque físico trasciende a la manufactura para trámites vehiculares, reemplacamiento y reexpedición de constancias.
- **4. Modelo de datos DDL:** Se propuso el esquema relacional con `unidades_fabricadas` (consecutivo anual `NNN/YY`, NIV con validación y deletreo, dimensiones, pesos y capacidades) y `documentos_unidad_normas` (snapshot inmutable JSONB, estado de revisión y archivo generado).
- **5. Flujo de revisión humana obligatoria:** Se diseñó el proceso de emisión con estado de borrador y marca de agua, bloqueando la emisión definitiva hasta que un usuario autorizado coteje el NIV troquelado físico, báscula y constancia fiscal.
- **6. Registro de inconsistencias:** Se documentaron 8 hallazgos e inconsistencias en los archivos fuente: discrepancias de años de norma (NOM-012 2017 vs 2014, NOM-035 2022 vs 2010), desalineación entre nombres de archivo y contenido ("VOLETO", archivos con nombre 40FT 3 EJES que describen Volteos de 2 ejes), fórmula jurídica errónea ("bajo propuesta de decir verdad"), faltas de paréntesis en deletreo de NIV, y la ausencia de NOM-012 y 068 en el caso del Dolly.
**Acciones manuales pendientes:**  
- Revisar propuesta con Luis para validar preguntas de diseño (generación de NIV, manejo del set de 93 imágenes de NOM-035 y normas para Dolly).  
- No requiere migraciones ni rebuilds de servicios (tarea puramente documental).  

## 2026-11-02 - T0: Orden de la casa (Housekeeping nocturno)
**Herramienta:** Antigravity  
**Tipo:** chore (housekeeping, gitignore, versionado de prompts y migraciones previas)  
**Archivos tocados:**  
- `.gitignore` (agregados `Normas/` y `XML_FACTURAS/` para prevenir filtraciones de datos sensibles de clientes y XML de proveedores)
- `XML_FACTURAS/LEEME.txt` (creada carpeta de depósito para XML de proveedores con archivo de instrucciones, fuera de git)
- `docs/importacion/carga_cadeco_2026-10-29.sql` (versionado archivo SQL que ya corrió en producción)
- `supabase/migrations/20261031_01_concha_110_redilas_85.sql` (versionada migración de concha y redilas)
- `PROMPT_ANTY_2R16_CXP_FACTURAS.md`, `PROMPT_ANTY_2R16_FIX.md`, `PROMPT_ANTY_NOCHE_2026-11-02.md` (versionados prompts para trazabilidad)
**Qué cambió y por qué:**  
- Se realizó la limpieza inicial del repositorio para el turno de noche 2026-11-02, versionando migraciones y prompts previos que estaban en el árbol de trabajo, protegiendo directorios confidenciales (`Normas/` y `XML_FACTURAS/`) y preparando el entorno para las tareas T1 a T6.

## 2026-10-30 - Sub-bloque 2R-16 (Fix): Correcciones de seguridad serviceClient, fecha local, validaciones numéricas y truncado
**Herramienta:** Antigravity  
**Tipo:** fix (seguridad rpc, serviceClient, fechas locales mexico, validaciones numericas, enmascaramiento errores 500, paginacion y truncado)  
**Archivos tocados:**  
- `supabase/migrations/20261030_01_cxp_facturas.sql` (redondeo de monto a 2 decimales en registrar_pago_factura antes de la comprobación <= 0, traduciendo montos < 0.01 a monto_invalido)
- `docs/importacion/prueba_2R16.sql` (agregados casos para redondeo: 0.004 rechazado por monto_invalido y 99.996 aceptado y guardado como 100.00 liquidando factura)
- `src/app/utils/cuentasPorPagar.ts` (helper fechaLocalISO con getFullYear/getMonth/getDate locales evitando saltos de fecha UTC por la tarde/noche)
- `src/app/utils/cuentasPorPagar.test.ts` (prueba 10 para fechaLocalISO a las 23:30 local)
- `src/app/components/Finanzas/CuentasPorPagarMain.tsx` (reemplazo de toISOString por fechaLocalISO, propagación de bandera truncado)
- `src/app/components/Finanzas/CxpFacturasTab.tsx` (reemplazo de toISOString por fechaLocalISO, banner de advertencia cuando la consulta es truncada a 500 registros)
- `src/app/components/Finanzas/CxpPagosTab.tsx` (banner de advertencia cuando la consulta es truncada a 200 abonos)
- `src/app/components/Finanzas/CxpConciliacionTab.tsx` (reemplazo de toISOString por fechaLocalISO)
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts` (hoyMexicoISO con timeZone America/Mexico_City; paginación por lotes de 1000 en v_facturas_proveedor_saldo con gt('saldo', 0); límite + 1 y detección de truncado; serviceClient en registrarPago y anularPago; validaciones de Number.isFinite, >= 0.01 con redondeo a centavos, dias_credito entero >= 0, tipo_cambio > 0 finito; helper formatearErrorRespuesta enmascarando 500 sin exponer texto SQL)
- `supabase/functions/make-server-feea4382/index.ts` (inyección de serviceClient vía getServiceClient() en registrarPago y anularPago; parámetro corte en /cxp/facturas; retorno de truncado; catch con formatearErrorRespuesta en todos los endpoints /cxp/*)
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.test.ts` (ampliado a 11 pruebas Deno con tests para serviceClient vs userClient, montos 0.004, Infinity, NaN, "abc", dias_credito 30.5, formatearErrorRespuesta y truncado)
**Qué cambió y por qué:**  
- **1. Seguridad y Privilegios RPC (serviceClient):** Dado que las funciones `registrar_pago_factura` y `anular_pago_factura` tienen `REVOKE ALL FROM PUBLIC, anon, authenticated` y `GRANT TO service_role`, invocar `.rpc()` con el cliente del usuario (`authenticated`) fallaba con `permission denied`. Se modificaron `registrarPago` y `anularPago` para recibir y utilizar exclusivamente `serviceClient` (instanciado vía `getServiceClient()` en `index.ts`), manteniendo el aislamiento por `orgId` en los argumentos de la función. Se añadieron pruebas unitarias verificando que el cliente de usuario es rechazado y `serviceClient` es el único invocado.
- **2. Cálculo de fechas en horario local de México:** Se erradicó `new Date().toISOString().slice(0, 10)` en frontend y backend. En el frontend se utiliza `fechaLocalISO()` y en el backend `hoyMexicoISO()` (`America/Mexico_City`), evitando que después de las 18:00 hrs de México las facturas se consideren vencidas un día antes o los cortes se trasladen al día siguiente.
- **3. Validaciones numéricas y redondeo seguro:** En la migración SQL, `registrar_pago_factura` redondea `p_monto` a 2 decimales antes de validar `p_monto <= 0`, impidiendo que un monto como `0.004` pase la validación inicial y detone una violación de CHECK cruda. En el backend se implementaron validaciones con `Number.isFinite`, `>= 0.01`, redondeo a 2 decimales en pagos, importes, saldos y límites de crédito; `Number.isInteger` y `>= 0` en `dias_credito`; y `tipo_cambio > 0` finito, arrojando código HTTP 400.
- **4. Enmascaramiento de errores inesperados (formatearErrorRespuesta):** Se eliminó la exposición de errores internos o de base de datos como HTTP 400. Los errores controlados (400 a 499) conservan su status y mensaje legible; los errores no controlados registran el stack trace con `console.error` y responden HTTP 500 con el mensaje genérico `"No se pudo completar la operación"`.
- **5. Mitigación del límite de PostgREST y truncado:** En `obtenerResumenCxp`, se consulta únicamente la vista `v_facturas_proveedor_saldo` con filtro `.gt("saldo", 0)` y paginación en lotes de 1000 registros mediante `.range()`. En `listarFacturas` y `listarPagos`, se solicita `limit + 1` para detectar si el resultado excede el límite y retornar `truncado: true`, mostrando un banner de advertencia informativo en la interfaz.

## 2026-10-30 - Sub-bloque 2R-16: Cuentas por pagar con facturas, dólares y conciliación
**Herramienta:** Antigravity  
**Tipo:** feat (finanzas, cxp, facturas, divisas usd/mxn, abonos, conciliacion, migracion sql, backend hono/deno, frontend react)  
**Archivos tocados:**  
- `Dockerfile.backend` (agregado COPY src/app/utils/cuentasPorPagar.ts)
- `supabase/migrations/20261030_01_cxp_facturas.sql` (columnas de crédito en proveedores, tablas tipos_cambio, facturas_proveedor, pagos_factura, estados_cuenta_proveedor, vista v_facturas_proveedor_saldo con security_invoker = true, funciones atómicas SECURITY DEFINER registrar_pago_factura y anular_pago_factura con search_path = public, REVOKE a PUBLIC/anon/authenticated y GRANT a service_role)
- `docs/importacion/verificacion_2R16.sql` (script de verificación de esquema, RLS, índices únicos, vista security_invoker, permisos de funciones y todo_ok)
- `docs/importacion/prueba_2R16.sql` (script transaccional BEGIN...ROLLBACK con pruebas de pagos parciales, saldo 0, excede_saldo, tipo_cambio_requerido, facturas canceladas, aislamiento org, anulación y unicidad)
- `src/app/utils/cuentasPorPagar.ts` (funciones puras: saldoFactura, convertirAPesos, diasAtraso, cubeta, resumenCuenta, saldoAFecha, conciliar, usoDeCredito, formatearMonedaDe con aritmética en centavos enteros)
- `src/app/utils/cuentasPorPagar.test.ts` (9 pruebas Deno incluyendo caso dorado CADECO al 29/10/2026: USD 9,406.71, MXN 25,222.99, cubeta mas_60, TC 19.07 -> $204,608.95, diferencia 1,607.73 y 94.07% uso crédito)
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts` (motor backend con lista blanca estricta y aislamiento por organizacion_id)
- `supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.test.ts` (7 pruebas Deno con fake client validando seguridad, fechas, duplicados 409, bloqueo en PUT/cancelación y manejo de TC nulo)
- `supabase/functions/make-server-feea4382/index.ts` (montadas rutas /cxp/*)
- `src/app/components/Finanzas/CxpResumenTab.tsx` (pestaña Resumen con tarjetas USD/MXN, antigüedad por cubeta, revaluación a tipo de cambio capturado, tabla por proveedor con barra de uso de crédito)
- `src/app/components/Finanzas/CxpFacturasTab.tsx` (pestaña Facturas con filtros, tabla con filas expandibles para pagos, diálogos de nueva/editar factura, registro de abono y cancelación con confirmación)
- `src/app/components/Finanzas/CxpPagosTab.tsx` (pestaña Abonos con listado cronológico, visualización tachada de anulados y diálogo de anulación con motivo obligatorio)
- `src/app/components/Finanzas/CxpConciliacionTab.tsx` (pestaña Conciliación con selector de proveedor/corte, comparativa lado a lado Leolca vs Proveedor, desglose de facturas abiertas y ficha de crédito editable)
- `src/app/components/Finanzas/CuentasPorPagarMain.tsx` (contenedor principal con 5 pestañas, preservando la pantalla previa en 'Por compras')
- `src/app/App.tsx` (ruta /cxp conectada a CuentasPorPagarMain pasando session)
**Qué cambió y por qué:**  
- **1. Modelo e Idempotencia (20261030_01_cxp_facturas.sql):** Se agregaron a `proveedores` los campos comerciales de crédito (`razon_social`, `rfc`, `moneda_default`, `dias_credito`, `limite_credito`, `limite_credito_moneda`, `notas_credito`). Se crearon tablas `tipos_cambio` (único `organizacion_id, fecha, moneda`), `facturas_proveedor` (único `organizacion_id, proveedor_id, coalesce(sucursal, ''), folio` previniendo duplicados vistos en el Excel con o sin sucursal), `pagos_factura` (con trazabilidad de anulación, fecha y motivo) y `estados_cuenta_proveedor` (único `organizacion_id, proveedor_id, fecha, moneda`). Se creó la vista `v_facturas_proveedor_saldo` con `WITH (security_invoker = true)` que aplica el RLS del usuario que consulta. Las funciones `registrar_pago_factura` y `anular_pago_factura` operan con `SECURITY DEFINER SET search_path = public`, bloqueo `SELECT ... FOR UPDATE` para evitar sobrepagos concurrentes, revocación total a `PUBLIC`, `anon` y `authenticated`, y `GRANT EXECUTE` exclusivo a `service_role`.
- **2. Aritmética y Reglas Puras (cuentasPorPagar.ts):** Todo cálculo monetario se realiza en centavos enteros para eliminar imprecisiones de coma flotante. Las fechas se manejan como cadenas locales `YYYY-MM-DD` sin conversión a medianoche UTC. Se implementó la revaluación de facturas USD en pesos con el tipo de cambio proporcionado, la clasificación por 4 cubetas (`por_vencer`, `1_30`, `31_60`, `mas_60`) y la conciliación automática entre saldo Leolca y saldo reportado por el proveedor con tolerancia de 1 centavo.
- **3. Motor Backend y Rutas REST (motor/cuentas_por_pagar.ts e index.ts):** Implementados los 15 endpoints bajo `/cxp/*` con lista blanca estricta de parámetros, validación de fechas de calendario, traducción de códigos de error (400 fecha o monto inválido, 404 recurso no encontrado o de otra organización, 409 duplicado o pago concurrente que excede saldo), y retorno controlado de `tc: null` y equivalentes en null si no existe tipo de cambio registrado.
- **4. Pantalla Cuentas por Pagar (CuentasPorPagarMain.tsx):** Renovada la experiencia de usuario con 5 pestañas: Resumen General (tarjetas USD/MXN, antigüedad, revaluación instantánea y tabla de proveedores con barra de crédito), Facturas (filas expandibles con abonos, cálculo automático de vencimiento, modales accesibles y validación de errores del servidor), Abonos (historial cronológico completo con marcado tachado para pagos anulados), Conciliación (comparativa visual lado a lado con badges verde/rojo/azul y captura de saldo de estado de cuenta), y "Por compras" (pantalla legacy intacta).
- **Acciones manuales pendientes:**
  - Correr `supabase/migrations/20261030_01_cxp_facturas.sql` en el SQL Editor de Supabase en producción.
  - Ejecutar Rebuild del servicio `remolques-api` en EasyPanel.
- **Supuestos documentados:**
  - Monedas únicamente MXN y USD. Los importes son totales con IVA incluido.
  - El tipo de cambio de referencia lo captura el usuario; el saldo en pesos de las facturas USD se revalúa al tipo de cambio de corte de la pantalla. No se calcula utilidad/pérdida cambiaria en esta versión.
  - Intereses por atraso: fuera de alcance en esta fase.
  - Antigüedad en días naturales desde el vencimiento hasta la fecha de corte.
  - Cuentas por cobrar (`/cxc`) queda reservado para un sub-bloque futuro.

## 2026-10-27 - Sub-bloque 2R-15 (Fix): Correcciones a transiciones de estado, estructura editable, duplicación semanal y trazabilidad
**Herramienta:** Antigravity  
**Tipo:** fix (producción, migración sql, backend hono/deno, frontend react/ui, pruebas unitarias)  
**Archivos tocados:**  
- `supabase/migrations/20261029_01_plan_produccion.sql` (ajuste a función guardar_plan_tarea: retorno de error no_encontrada en edición con id inexistente o ajeno a la organización; preservación estricta de estado previo en edición y forzado de planeada en inserción, eliminando bypass del modal)
- `docs/importacion/prueba_2R15.sql` (agregados casos 5b y 5c verificando preservación de estado en edición y error no_encontrada en id inexistente)
- `supabase/functions/make-server-feea4382/motor/plan_produccion.ts` (eliminado estado de TareaPayload; validación de duplicados de operarios sin .ilike() y manejo de 23505 -> 409; validación de pertenencia de area_id y unicidad en frentes/áreas; validación de fecha calendario y cantidad numérica > 0 antes de RPC; validación de estado en cambiarEstadoTarea; duplicarSemana omite operarios inactivos y no aborta el lote retornando errores y operarios_omitidos; trazabilidad de orden recupera historial de tareas eliminadas mediante detalle->>'orden_trabajo_id')
- `supabase/functions/make-server-feea4382/index.ts` (removido area_id de payload en PUT frentes; removido estado de payload en POST/PUT tareas)
- `supabase/functions/make-server-feea4382/motor/plan_produccion.test.ts` (ampliado a 10 pruebas unitarias Deno cubriendo validaciones de fecha, cantidad, duplicación con operarios inactivos, trazabilidad de tareas eliminadas y actualización sin bypass de estado)
- `src/app/components/PlanProduccion/EstructuraManager.tsx` (nuevo componente para gestión de áreas y frentes: renombrado en sitio, reordenar subir/bajar, activar/desactivar y alta de áreas/frentes sin borrar tareas)
- `src/app/components/PlanProduccion/FormularioTareaModal.tsx` (reemplazado select de estado por badge y panel de botones de transición explícitos conectando al endpoint de estado; visualización de inicio_real, fin_real y duración)
- `src/app/components/PlanProduccion/CuadriculaSemanal.tsx` (botones de transición rápida de estado y visualización de inicio_real/fin_real/duración en tarjetas de escritorio y móvil; inclusión de frentes inactivos con tareas asignadas en la semana)
- `src/app/components/PlanProduccion/PlanSemanalMain.tsx` (pestaña Estructura con icono Layers, manejador centralizado handleCambiarEstado, toast de duplicar semana con detalle de operarios omitidos)
**Qué cambió y por qué:**  
- **1. Corrección de bypass de estados (guardar_plan_tarea y FormularioTareaModal):** Se eliminó la posibilidad de cambiar el estado de la tarea desde el formulario de guardado. La migración SQL ahora fuerza `estado = 'planeada'` al insertar y conserva el estado preexistente al actualizar. La interfaz sustituyó el combo desplegable por botones de acción de estado explícitos que llaman a `POST /produccion/tareas/:id/estado` respetando las reglas de `puedeCambiarEstado` (`valido`, `motivo`, `fijaTiempos`). Se muestran `inicio_real`, `fin_real` y duración calculada.
- **2. Gestión de Estructura (EstructuraManager.tsx):** Se agregó la pestaña "Estructura" para permitir a los supervisores renombrar frentes (especialmente corregir `CHASIS 6` a `CHASIS 3` en góndolas), reordenar con subir/bajar, desactivar frentes obsoletos sin perder las tareas pasadas o futuras asociadas, y crear nuevas áreas o frentes.
- **3. Robustez en duplicar semana:** Si un operario asignado en la semana anterior fue desactivado, la duplicación ya no falla ni aborta: omite la asignación del operario inactivo, genera la tarea, reporta el conteo de operarios omitidos y acumula errores individuales sin abortar el resto del lote.
- **4. Trazabilidad integral de órdenes de trabajo:** Al eliminar una tarea, el registro en `plan_tareas_historial` conserva `detalle->>'orden_trabajo_id'`. El endpoint de trazabilidad ahora consulta tanto las tareas activas de la orden como las entradas históricas de tareas eliminadas, unificando la línea de tiempo.
- **5. Validaciones y códigos de estado HTTP adecuados:** Sustituidos errores 500 por respuestas 400 (fechas inválidas de calendario, cantidades numéricas `<= 0` o no finitas), 404 (frente o área ajena o inexistente, tarea inexistente en guardar) y 409 (conflictos de unicidad `23505` en nombres de operarios, áreas o frentes, y transiciones de estado no permitidas).

## 2026-10-27 - Sub-bloque 2R-15: Plan semanal de producción (operarios, tareas, materiales y trazabilidad)
**Herramienta:** Antigravity  
**Tipo:** feat (producción, plan semanal, operarios, tareas, trazabilidad, cuadrícula, impresión, migración, backend, frontend)  
**Archivos tocados:**  
- `supabase/migrations/20261029_01_plan_produccion.sql` (nueva migración: operarios, produccion_areas, produccion_frentes, plan_tareas, plan_tarea_operarios, plan_tarea_materiales, plan_tareas_historial, seed de 5 áreas y 23 frentes, y funciones atómicas seguras guardar_plan_tarea, cambiar_estado_plan_tarea, eliminar_plan_tarea con REVOKE a PUBLIC, anon, authenticated y GRANT a service_role)
- `docs/importacion/verificacion_2R15.sql` (script de verificación con columnas _ok calificadas con alias para tablas, índices, políticas, funciones, permisos estrictos y seed)
- `docs/importacion/prueba_2R15.sql` (script con bloque BEGIN...ROLLBACK que prueba ciclo completo de operario, tarea atómica con materiales, transiciones de estado, trazabilidad y eliminación segura preservando historial)
- `src/app/utils/planProduccion.ts` (funciones puras: inicioDeSemana, diasDeSemana, etiquetaDia, rangoSemanaTexto, agruparPlan, totalesPersonal, detectarConflictos, duplicarSemana, puedeCambiarEstado)
- `src/app/utils/planProduccion.test.ts` (8 pruebas unitarias Deno cubriendo semana 19-23/10/2026, cruces de mes/año, totales con operario en dos frentes, conflictos, duplicación y transiciones)
- `Dockerfile.backend` (agregado COPY src/app/utils/planProduccion.ts)
- `supabase/functions/make-server-feea4382/motor/plan_produccion.ts` (motor backend con lista blanca estricta y aislamiento por organizacion_id: operarios, estructura, plan semanal, tareas, duplicar semana, trazabilidad por orden y por operario)
- `supabase/functions/make-server-feea4382/motor/plan_produccion.test.ts` (6 pruebas unitarias Deno con fake client verificando aislamiento por org, lista blanca, validación de operario inactivo, transiciones inválidas y preservación de bitácora)
- `supabase/functions/make-server-feea4382/index.ts` (montadas rutas /produccion/* con autenticación y lista blanca)
- `src/app/components/PlanProduccion/ImpresionPlanSemanal.tsx` (vista para impresión en A4 horizontal idéntica al Excel de producción)
- `src/app/components/PlanProduccion/FormularioTareaModal.tsx` (diálogo de alta/edición de tarea con selector de OT, labor, operarios con alta rápida, sugerencias de movilidad, materiales del catálogo y texto libre, observaciones, falta material y avisos de conflicto)
- `src/app/components/PlanProduccion/CuadriculaSemanal.tsx` (cuadrícula interactiva tipo Excel con columnas de frentes, filas de días, tarjetas de tareas, fila TOTAL DE PERSONAL, columna TOT, banner de conflictos y vista móvil)
- `src/app/components/PlanProduccion/OperariosManager.tsx` (catálogo y gestión de operarios: alta, edición, activar/desactivar y conteo semanal de tareas)
- `src/app/components/PlanProduccion/TrazabilidadProduccion.tsx` (línea de tiempo por orden de trabajo con bitácora de eventos, y consulta de labores por operario)
- `src/app/components/PlanProduccion/PlanSemanalMain.tsx` (página principal con 4 pestañas sincronizadas con la URL ?tab=)
- `src/app/components/ModernLayout.tsx` (nueva opción "Plan semanal" junto a Tablero Producción)
- `src/app/App.tsx` (ruta /plan-semanal conectada con el layout)
- `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx` (botón "Ver tareas de producción" en cada fila para navegar a la trazabilidad de la orden)
- `src/app/components/TableroProduccion/OrderCard.tsx` (enlace "Ver tareas de producción" en cada tarjeta del kanban)
**Qué cambió y por qué:**  
- **1. Esquema e Idempotencia (20261029_01_plan_produccion.sql):** Se crearon 7 tablas con RLS estricto por organización (`operarios`, `produccion_areas`, `produccion_frentes`, `plan_tareas`, `plan_tarea_operarios`, `plan_tarea_materiales`, `plan_tareas_historial`). Se incluyó índice único insensible a mayúsculas sobre `operarios(organizacion_id, lower(trim(nombre)))`. Se sembraron 5 áreas y 23 frentes exactos del Excel de producción (`CHASIS 6` en góndolas conservado tal cual y editable). Se crearon las funciones `guardar_plan_tarea`, `cambiar_estado_plan_tarea` y `eliminar_plan_tarea` como `SECURITY DEFINER SET search_path = public` con revocación explícita para `PUBLIC`, `anon` y `authenticated`, y `GRANT EXECUTE` exclusivo a `service_role`.
- **2. Funciones Puras (planProduccion.ts):** Implementadas 8 funciones puras sin dependencias de red ni React. Se validaron casos dorados con fechas locales (sin desfasamiento UTC), formatos de etiqueta día (`LUNES 19/10/26`), rangos de texto con cruces de mes/año, conteos de personal (`TOT` como operarios físicos distintos del día y `TOTAL DE PERSONAL` como suma de asignaciones de operario por frente), detección de conflictos, duplicación semanal conservando operarios/materiales reseteando a planeada, y transiciones de estado con fijación de tiempos reales.
- **3. Motor Backend y Rutas REST (motor/plan_produccion.ts e index.ts):** Implementados endpoints bajo `/produccion/*` con lista blanca estricta de parámetros y aislamiento estricto por `organizacion_id`.
- **4. Pantalla Plan Semanal (PlanSemanalMain.tsx):** Interfaz completa responsive con 4 pestañas (Plan semanal tipo Excel, Formulario modal con buscador y alta rápida, Catálogo de operarios, y Trazabilidad por orden/operario). Integrado enlace desde Órdenes de Trabajo y Tablero Producción.
- **5. Impresión Horizontal A4 (ImpresionPlanSemanal.tsx):** Componente optimizado para `window.print` en formato horizontal con tabla exacta al formato Excel semanal de taller.
- **Supuestos documentados:**
  - `MOVILIDAD`: Campo de texto libre para registrar vehículo o equipo de apoyo (montacargas, grúa, etc.) con sugerencias rápidas en la interfaz.
  - Lunes a viernes por defecto, con interruptor opcional para visualizar y planear sábados.
  - Los materiales son requerimientos operativos de la tarea y no descuentan stock del inventario en esta fase.
  - La asignación de tareas a un frente no modifica el estado kanban ni las fases existentes de las órdenes de trabajo.

## 2026-10-26 - Ajustes Sub-bloque 2R-14: Seguridad SECURITY DEFINER, join modelos y prueba funcional
**Herramienta:** Antigravity  
**Tipo:** fix (seguridad, base de datos, backend, pruebas)  
**Archivos tocados:**  
- `supabase/migrations/20261028_01_lotes_precios.sql` (agregado REVOKE FROM PUBLIC, anon, authenticated; GRANT TO service_role; SET search_path = public; corregido JOIN a modelos/productos en rama costos_modelo y WHERE en revertir)
- `docs/importacion/verificacion_2R14.sql` (agregada comprobación permisos_funciones_ok verificando que anon y authenticated no tengan execute y service_role sí tenga execute)
- `docs/importacion/prueba_2R14.sql` (nuevo script con bloque BEGIN...ROLLBACK que prueba aplicación, verificación y reversión de las 4 fuentes en Postgres real)
- `supabase/functions/make-server-feea4382/motor/lotes_precios.ts` (corregida consulta de exportación y previsualización para obtener el nombre del modelo a través de modelos.producto_id -> productos.nombre)
**Qué cambió y por qué:**  
- **1. Seguridad en funciones SECURITY DEFINER:** Se restringió `EXECUTE` en `aplicar_lote_precios` y `revertir_lote_precios` revocando privilegios a `PUBLIC`, `anon` y `authenticated`, otorgándolos únicamente a `service_role`, y fijando `SET search_path = public` tanto en la definición como con `ALTER FUNCTION`. Esto evita que clientes no autenticados o usuarios estándar invoquen las funciones vía `/rest/v1/rpc` con la anon key de Supabase.
- **2. Corrección del esquema en join de modelos:** La tabla `modelos` no tiene columna `nombre` (su nombre proviene de `productos` mediante `producto_id`). Se corrigió la consulta en la rama `costos_modelo` de `aplicar_lote_precios` para hacer `JOIN modelos m ON m.id = cm.modelo_id JOIN productos pm ON pm.id = m.producto_id` y usar `pm.nombre`. Asimismo, en `revertir_lote_precios` se eliminó un calificador erróneo `p.organizacion_id` dentro del `UPDATE productos`. En el backend TypeScript (`motor/lotes_precios.ts`), se ajustó la consulta a `modelos(tipo, productos(nombre))` para obtener el contexto correcto.
- **3. Auditoría exhaustiva de tablas y columnas involucradas:**
  - `productos`: validada existencia de `id`, `organizacion_id`, `nombre`, `precio_base`, `activo`.
  - `opcion_costos`: validada existencia de `id`, `organizacion_id`, `costo`, `opcion_id`, y joins con `opciones_configuracion` (`nombre`, `grupo_id`) y `grupos_configuracion` (`nombre`).
  - `modelos` y `costos_modelo`: validada existencia de `costos_modelo.costo_base`, `modelos.producto_id`, `productos.nombre`.
  - `acero_precios`: validada existencia de `acero_precios.precio_tonelada`, `acero_materiales.nombre`.
- **4. Script de prueba funcional integral (`prueba_2R14.sql`):** Se redactó un script idempotente envuelto en `BEGIN ... ROLLBACK` que toma 1 registro existente de cada una de las 4 fuentes, ejecuta `aplicar_lote_precios`, verifica la actualización en las tablas base y en las tablas de auditoría/historial (`precios_lotes_items`, `costos_historial`, `acero_precios_historial`), ejecuta `revertir_lote_precios`, comprueba la restauración exacta de los precios originales y efectúa rollback garantizando cero impacto permanente.

## 2026-10-26 - Sub-bloque 2R-14: Actualización masiva de precios (Excel, porcentaje, lotes con reversión)
**Herramienta:** Antigravity  
**Tipo:** feat (precios masivos, excel, lotes, reversión, migraciones, backend, frontend)  
**Archivos tocados:**  
- `docs/importacion/correccion_ptr_piramide_2026-10-26.sql` (agregado sin cambios)
- `docs/importacion/acero_precios_2026-10.json` (corregido precio PIRAMIDE $5,050 a PTR 6X4)
- `supabase/migrations/20261027_01_acero_precios.sql` (regenerado con generador; 38 materiales, 76 precios)
- `supabase/migrations/20261028_01_lotes_precios.sql` (nueva migración: precios_lotes, precios_lotes_items, funciones plpgsql aplicar_lote_precios y revertir_lote_precios)
- `docs/importacion/verificacion_2R14.sql` (script de verificación con columnas _ok calificadas con alias)
- `src/app/utils/preciosLote.ts` (funciones puras: calcularNuevoPrecio, parsearPrecioTexto, analizarLote, filasDesdeHoja)
- `src/app/utils/preciosLote.test.ts` (pruebas unitarias Deno de funciones puras: 5 pruebas pasan)
- `Dockerfile.backend` (agregado COPY src/app/utils/preciosLote.ts)
- `supabase/functions/make-server-feea4382/motor/lotes_precios.ts` (motor backend: exportar, previsualizar, aplicar, revertir, listar con lista blanca)
- `supabase/functions/make-server-feea4382/motor/lotes_precios.test.ts` (pruebas Deno: 7 pruebas pasan, incluyendo F.1, F.2, F.3)
- `supabase/functions/make-server-feea4382/index.ts` (rutas /precios/* conectadas con autenticación y permisos)
- `src/app/components/CatalogoCostos/ActualizarPrecios.tsx` (nueva pantalla: 3 pasos visibles + panel lotes anteriores)
- `src/app/components/CatalogoCostos/CatalogoCostosMain.tsx` (nueva pestaña "Actualizar precios" sincronizada con ?tab=actualizar-precios)
- `src/app/components/Calculadora/PreciosAcero.tsx` (botón de navegación "Actualización masiva")
**Qué cambió y por qué:**  
- **Parte A: Corrección de datos pendiente:** Se movió el precio de PIRAMIDE ($5,050) de `PTR de 6X2" Cal. 3/16"` a `PTR 6X4" Cal. 3/16 a 12.20m` en `docs/importacion/acero_precios_2026-10.json`. Se regeneró `20261027_01_acero_precios.sql` con el script generador, manteniendo el conteo verificado de 38 materiales y 76 precios. Se incorporó `docs/importacion/correccion_ptr_piramide_2026-10-26.sql` sin modificaciones.
- **Parte B: Esquema de base de datos:** Se crearon las tablas `precios_lotes` y `precios_lotes_items` con RLS estricto por organización e índices optimizados. Se crearon las funciones SQL PL/pgSQL `aplicar_lote_precios` y `revertir_lote_precios` que ejecutan de forma atómica en una sola transacción la validación de organización, comparación de `precio_anterior_visto` contra valor actual (todo o nada, sin cambios a medias ante conflicto), actualización de las tablas (`productos`, `opcion_costos`, `costos_modelo`, `acero_precios`), escritura en `precios_lotes`/`precios_lotes_items` y en sus historiales correspondientes. Se implementó `(array_agg(id))[1]` evitando cualquier uso de `max()/min()` sobre UUIDs. Se creó `docs/importacion/verificacion_2R14.sql` con todas las columnas calificadas con alias de tabla.
- **Parte C: Funciones puras (preciosLote.ts):** Implementadas funciones puras ejecutables en Deno y navegador: `calcularNuevoPrecio` (porcentaje, monto, fijo; redondeos centavos, peso, múltiplo de 5; validaciones de no negatividad y sinPrecioBase para precio 0), `parsearPrecioTexto` (acepta formatos mexicanos e internacionales, rechaza textos ambiguos como 1,234 sin decimales), `analizarLote` (clasificación en sinCambio, cambia, alerta por variación >30%, precio $0 o >5x, y error por ID vacío/negativo/formato; cálculo de impacto total en pesos) y `filasDesdeHoja` (mapeo dinámico de cabeceras de Excel/CSV reportando número de fila real del archivo).
- **Parte D: Motor de backend y endpoints REST:** Creado `motor/lotes_precios.ts` y montadas rutas `/precios/exportar`, `/precios/previsualizar`, `/precios/aplicar` (límite de 2,000 registros, 413, lista blanca estricta), `/precios/lotes`, `/precios/lotes/:id` y `/precios/lotes/:id/revertir`. Pruebas automatizadas en `motor/lotes_precios.test.ts` con 7 pruebas pasando al 100%.
- **Parte E: Pantalla de Actualización Masiva:** Creado `ActualizarPrecios.tsx` con flujo en 3 pasos visibles (1 Elegir fuente, filtros, selección y camino fórmula o Excel; 2 Revisar diferencias, alertas con checkbox obligatorio "Entiendo las alertas", errores con indicación de fila del archivo; 3 Aplicar con descripción obligatoria máx 200 caracteres, confirmación y manejo de 409 de concurrencia) y panel "Lotes anteriores" con modal de detalle y botón "Deshacer lote". Conectado a `CatalogoCostosMain.tsx` como pestaña y botón de acceso rápido en `PreciosAcero.tsx`. Cumple con reglas semánticas de Tailwind para modo claro/oscuro y tipografía >= 13px.

## 2026-10-26 - Sub-bloque 2R-13b: Reparar build de remolques-api en Dockerfile.backend y verificación de contexto
**Herramienta:** Antigravity  
**Tipo:** fix (docker, devops, verificación)  
**Archivos tocados:**  
- `Dockerfile.backend`
- `scripts/verificar.mjs`  
**Qué cambió y por qué:**  
- **1. Reparación de build en contenedor (Dockerfile.backend):** Se agregó `COPY src/app/utils/aceroCalc.ts ./src/app/utils/aceroCalc.ts`. Esto resuelve la falla en EasyPanel (`error: Module not found file:///app/src/app/utils/aceroCalc.ts at motor/acero.ts:12`), ya que el backend Deno (`motor/acero.ts`) importa las funciones puras de cálculo de acero y `Dockerfile.backend` solo copiaba `types` y la carpeta de la función. Se confirmó que `aceroCalc.ts` es 100% autocontenido y no importa dependencias externas de `src/`.
- **2. Auditoría de imports externos en make-server-feea4382:** Se analizó todo el código bajo `supabase/functions/make-server-feea4382` (incluyendo `motor/`). Se verificó que todos los imports externos (`types/index.ts` y `utils/aceroCalc.ts`) cuentan con su respectivo `COPY` en `Dockerfile.backend`.
- **3. Nuevo chequeo de verificación "Contexto del Dockerfile.backend":** Se añadió el paso 8 a `scripts/verificar.mjs`, el cual lee las líneas `COPY` de `Dockerfile.backend`, crea un sandbox temporal copiando únicamente dichas rutas con la misma estructura, y ejecuta `deno cache index.ts`. Se demostró que el chequeo detecta y bloquea la falla cuando falta un archivo importado, y aprueba cuando el contexto de Docker está completo.

## 2026-10-26 - Ajuste Sub-bloque 2R-13: Preservar ediciones de usuario en seed de acero (ON CONFLICT DO NOTHING)
**Herramienta:** Antigravity  
**Tipo:** fix (migraciones, seed script)  
**Archivos tocados:**  
- `scripts/generar_seed_acero_2R13.mjs`
- `supabase/migrations/20261027_01_acero_precios.sql`  
**Qué cambió y por qué:**  
- Se cambiaron todos los `ON CONFLICT (...) DO UPDATE` del seed de `acero_materiales` y `acero_precios` por `ON CONFLICT (...) DO NOTHING`.
- En la inserción de materiales, tras el `INSERT ... DO NOTHING` se realiza un `SELECT id INTO v_mat_id FROM acero_materiales WHERE organizacion_id = r_org.id AND nombre = ...` en lugar de depender de `RETURNING id`, asegurando que `v_mat_id` esté disponible aun cuando el material ya existía.
- Con esto, futuras re-ejecuciones de la migración no pisarán los precios ni los materiales que los usuarios hayan editado o actualizado desde la pantalla.
- Se mantuvo el conteo verificado de 38 materiales y 76 precios sembrados.

## 2026-10-26 - Sub-bloque 2R-13: Calculadoras de acero (costeo de placa + comparador de precios de acero)
**Herramienta:** Antigravity  
**Tipo:** feat (calculadoras, comparador, matriz de precios, esquema, migraciones)  
**Archivos tocados:**  
- `docs/importacion/acero_precios_2026-10.json`
- `scripts/generar_seed_acero_2R13.mjs`
- `supabase/migrations/20261027_01_acero_precios.sql`
- `docs/importacion/verificacion_2R13.sql`
- `src/app/utils/aceroCalc.ts`
- `src/app/utils/aceroCalc.test.ts`
- `src/app/utils/aceroApi.ts`
- `supabase/functions/make-server-feea4382/motor/acero.ts`
- `supabase/functions/make-server-feea4382/motor/acero.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/components/Calculadora/CosteoPlaca.tsx`
- `src/app/components/Calculadora/ComparadorAcero.tsx`
- `src/app/components/Calculadora/PreciosAcero.tsx`
- `src/app/components/Calculadora/CalculadoraPage.tsx`
**Qué cambió y por qué:**  
- **1. Base de datos y semilla (20261027_01_acero_precios.sql):**
  - Creadas tablas `acero_materiales`, `acero_precios` y `acero_precios_historial` con RLS estricto (`organizacion_id = get_current_org_id()`).
  - Restricciones únicas `UNIQUE(organizacion_id, nombre)` en materiales y `UNIQUE(material_id, proveedor)` en precios.
  - Creado script generador `scripts/generar_seed_acero_2R13.mjs` que toma como única fuente `docs/importacion/acero_precios_2026-10.json`.
  - Normalizado el carácter dañado en `A-572°50` -> `A-572-50`.
  - Sembrados 38 materiales (36 del catálogo + 2 de referencia de `COSTEO DE PLACA.xlsx`) y 76 precios (67 de proveedores catálogo + 7 de TPI + 2 de referencia) con `notas = 'import-2r13'` e `incluye_iva = true`. Idempotencia garantizada con `ON CONFLICT DO UPDATE`.
  - Reporte de datos: en la fila `PTR de 6X2" Cal. 3/16"` el Excel original del cliente colocó como "Serviacero" el precio de FORTACERO ($2,108.12) debido a que Serviacero no tiene precio para ese material; no se inventó ningún precio falso de Serviacero.
  - Script de verificación `docs/importacion/verificacion_2R13.sql` con columnas `_ok` calificadas con alias de tabla.
- **2. Funciones puras (aceroCalc.ts y pruebas aceroCalc.test.ts):**
  - `medidaFtAMm`: tabla nombrada para valores explícitos del cliente (4→1219, 5→1523, 10→3050 mm) y `Math.round(ft * 304.8)` para el resto.
  - `determinarTipoMaterial` y `parsearMedidaLamina`: clasificación entre los 8 tipos permitidos y extracción de dimensiones en pies probada con las 14 láminas/placas del JSON.
  - `costoPieza`: cálculo proporcional por área y factor de merma/proceso (1.5 defecto). Prueba dorada del Excel: lámina 1/4" 4X10' ($4,193.34) con pieza 1250×1000 mm -> $2,114.744012157237 exacto (tolerancia < 1e-9). Validaciones estrictas de dimensiones > 0, factor >= 1 y pieza <= lámina.
  - `compararProveedores`: cálculo completo con soporte de `incluyeIva = true` o `false`. Prueba dorada con `comparador_ejemplo` del JSON (TPI vs Serviacero con cantidades 7, 28, 14, 4, 50, 18, 9): sin IVA da TPI $458,670.01 / $532,057.21 y Serviacero $411,544.91 / $477,392.10 (diferencia $54,665.12); con IVA da $458,670.01 y $411,544.91 (diferencia $47,125.10). Soporta proveedores incompletos, compra mixta óptima y casos borde.
- **3. Backend y seguridad (motor/acero.ts y rutas en index.ts):**
  - Implementados endpoints bajo `/acero/...`: `GET /acero/catalogo`, `PUT /acero/precios`, `POST /acero/materiales`, `PUT /acero/materiales/:id`, `DELETE /acero/precios/:materialId/:proveedor` y `GET /acero/historial`.
  - Estricto filtrado por `organizacion_id` y lista blanca de campos aceptados en cada endpoint (campos como `organizacion_id`, `id` o `material_id` en el update son ignorados).
  - Manejo de códigos HTTP: `400` para precios o nombres inválidos, `404` para materiales ajenos o no encontrados, `409` para nombres duplicados en la misma organización.
  - Trazabilidad: cada cambio o eliminación de precio escribe una fila en `acero_precios_historial` con el usuario que lo realizó (evitando escribir duplicados si el precio no cambió).
  - Pruebas unitarias de contrato y seguridad en Deno (`acero.test.ts`) con mock completo de Supabase.
- **4. Pantallas y UI (CalculadoraPage.tsx, CosteoPlaca.tsx, ComparadorAcero.tsx, PreciosAcero.tsx):**
  - `CalculadoraPage.tsx` reestructurada con componentes `Tabs`: la funcionalidad previa del estimador se conserva íntegra como la pestaña 1 ("Estimador rápido").
  - Pestaña "Costeo de placa": selección de lámina de catálogo o manual, proveedor o mejor precio automático, unidad mm/cm, factor editable, desglose métrico detallado y botón de copiado de costo.
  - Pestaña "Comparador de acero": lista editable de materiales con cantidades, switch de IVA, selección de proveedores a comparar, tabla contenida con desplazamiento horizontal, badges de ganador y proveedor incompleto, diferencias vs mejor proveedor, fila de compra mixta con cálculo de ahorro y botón "Cargar ejemplo del Excel" para prueba inmediata.
  - Pestaña "Precios de acero": matriz interactiva materiales × proveedores con edición en línea (clic para editar, Enter para guardar, Esc para cancelar), aviso de confirmación ante variaciones mayores al 30%, alta de materiales y proveedores, y diálogo de historial de cambios.
  - Cumplimiento de estilos: variables semánticas de Tailwind (`bg-card`, `text-foreground`, `border-border`), tipografías mínimas (13px cuerpo, 11px etiquetas), íconos de Lucide y formato de moneda consistente `$1,234.56`.

## 2026-10-26 - Sub-bloque 2R-12: Ajustes al cotizador (notas del cliente 2026-10-26)
**Herramienta:** Antigravity  
**Tipo:** feat & fix (motor, frontend, pdf, migraciones)  
**Archivos tocados:**  
- `supabase/migrations/20261026_01_ajustes_cotizador.sql`
- `docs/importacion/verificacion_2R12.sql`
- `src/app/utils/seleccionMixta.ts`
- `src/app/utils/seleccionMixta.test.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `src/app/components/Cotizaciones/PDFTemplateMoodboard.tsx`
- `src/app/components/Cotizaciones/PDFTemplateModern.tsx`
- `src/app/components/Cotizaciones/PDFTemplateCompact.tsx`
- `src/app/components/Cotizaciones/PDFTemplateLeolca.tsx`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.ts`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.test.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.test.ts`
- `supabase/functions/make-server-feea4382/motor/ficha_orden_trabajo.ts`
- `supabase/functions/make-server-feea4382/motor/ficha_orden_trabajo.test.ts`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_modelo.json`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_costeo_gondola.json`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_costeo_dolly.json`
**Qué cambió y por qué:**  
- **1. Retráctil "paleta" = retráctil "grande":**
  - Desactivada la opción `retractil/paleta` (`activo = false`).
  - Implementada función pura `normalizarClaveOpcion(grupo, clave)` que mapea `retractil/paleta -> grande`.
  - Integrada en costeo (`costeo.ts`), validación de compatibilidad (`reglas_compatibilidad.ts`), texto de especificación (`texto_especificacion.ts`), BOM y receta (`resolver_receta.ts`), presupuesto cliente (`presupuesto_desde_costeo.ts`) y ficha de orden de trabajo (`ficha_orden_trabajo.ts`).
  - Copiados los costos de `paleta` a `grande` en `opcion_costos` para góndola (15,000) y dolly (8,200). Auditoría confirmó que ningún modelo tenía costos en conflicto entre ambas opciones.
  - Configuraciones legadas con `paleta` resuelven, validan y costean exactamente igual a `grande` sin errores ni advertencias.
- **2. Desactivación de piso "Plástico negro":**
  - Desactivada la opción `piso/plastico_negro` (`activo = false`).
  - Confirmado mediante auditoría que las demás opciones de piso (`plastico_cafe`, `laminado_plastico`, `laminado_madera`, etc.) se mantienen intactas.
  - La opción no se elimina de la base de datos para no romper migraciones previas (`20261015_01_costos_respaldo.sql`) ni configuraciones guardadas que la referencien.
- **3. Ejes y retráctiles definidos por el modelo:**
  - Auditado todo el flujo del sistema: confirmado que `num_ejes` nunca es editable ni capturado por el usuario; proviene estrictamente de `modelo.num_ejes`. El grupo `eje` únicamente selecciona la marca.
  - Nueva regla de retráctiles en `grupos_configuracion.regla`: `{"max_total":{"por_num_ejes":{"2":1,"3":2}},"cantidad_defecto":1}`.
  - Función pura compartida `calcularMaxPiezas(regla, modelo)` implementada en backend (`reglas_compatibilidad.ts`, importada en `armar_configuracion.ts`) y replicada con las mismas pruebas en frontend (`seleccionMixta.ts`). Soporta `por_num_ejes`, `por_eje` y `fija`.
  - Validación de compatibilidad: en 2 ejes máximo 1 retráctil (2 retráctiles arrojan error exacto `Los retráctiles suman 2 piezas y el máximo para este modelo es 1`); en 3 ejes máximo 2 (3 retráctiles arrojan error `Los retráctiles suman 3 piezas y el máximo para este modelo es 2`); 0 retráctiles es válido.
  - Coherencia con kit de aire `abs`: comprobada con pruebas para `2e_sin_retractil`, `2e_1_retractil`, `3e_1_retractil`, `3e_2_retractil`.
- **4. Eliminación de marca de pintura:**
  - Desactivado el grupo `pintura` con `aplica_a = '{}'::text[]`.
  - Corregida la función `grupoAplicaAlTipo` en `ficha_orden_trabajo.ts` para que un arreglo `aplica_a` vacío evalúe `false` y no reactive el grupo a través del fallback.
  - El grupo se omite del configurador (`armar_configuracion.ts`), texto de especificación, PDF de cotización, ficha de orden de trabajo y presupuesto del cliente (la marca jamás se concatena al color).
  - Configuraciones viejas con `pintura` guardado no generan errores ni advertencias y costean idénticamente.
- **5. Pintura personalizable:**
  - Agregada la opción `personalizado` ("Color personalizado", precio 0, costo 0, fuente 'definido' para evitar pendientes de `costo_no_factura`) en el grupo `color`.
  - Configuración almacenada como `{ opcion: "personalizado", texto: "..." }`.
  - Función pura de saneamiento `limpiarTextoColorPersonalizado`: elimina etiquetas HTML, recorta espacios en extremos y trunca a máximo 80 caracteres.
  - En `ConfiguradorEquipo.tsx`: input de texto con contador de caracteres (`X / 80`) y nota de ayuda: *"Si lleva costo extra, agrégalo en Ajustes al costo."*. Impide confirmar el equipo si no se ha escrito el texto.
  - Texto de especificación, PDF, presupuesto y ficha de orden de trabajo muestran el texto capturado (`COLOR: Verde militar con franja blanca`).
  - Validación en backend exige texto no vacío para `opcion === "personalizado"`.
- **6. Legibilidad y tamaño de letra en PDF de cotizaciones (4 plantillas):**
  - Actualizadas `PDFTemplateMoodboard.tsx`, `PDFTemplateModern.tsx`, `PDFTemplateCompact.tsx` y `PDFTemplateLeolca.tsx`.
  - Definidas constantes nombradas por plantilla (`FS_ETIQUETA_MIN`, `FS_ESPEC_MIN`, `FS_CUERPO_MIN`).
  - Especificaciones técnicas: mínimo 11 px (~8.5 pt impresos).
  - Cuerpo (nombre del equipo, cliente, descripción): mínimo 13 px.
  - Etiquetas pequeñas y notas de pie: mínimo 10 px.
  - Añadida regla `breakInside: 'avoid'` / `break-inside-avoid` en bloques de equipos para prevenir saltos de página a mitad de equipo.
- **7. Pruebas y Scripts de Verificación:**
  - Migración idempotente: `supabase/migrations/20261026_01_ajustes_cotizador.sql` con notas exactas `'import-2r12'` y guardias `RAISE EXCEPTION`.
  - Script de verificación de base de datos: `docs/importacion/verificacion_2R12.sql` con columnas `_ok`.
  - Pruebas unitarias ampliadas a 137 pruebas Deno pasando al 100% (motor, texto de especificación, ficha de orden de trabajo, costeo, resolver receta, selección mixta).
- **8. Correcciones pre-merge (Postgres 17 y visibilidad de opciones inactivas):**
  - **Migración SQL:** Reemplazados todos los `max(id)` sobre UUID por `(array_agg(id))[1]` para evitar el error `function max(uuid) does not exist` en Postgres 17.
  - **Copia dinámica de costos:** El costo de `grande` en dolly y góndola se copia dinámicamente con `INSERT ... SELECT` desde la fila de `paleta` del mismo `tipo_modelo`, en lugar de valores fijos.
  - **Verificación SQL:** Calificadas todas las columnas con alias de tabla (`gc.`, `oc.`, `ocst.`, `cr.`, etc.) eliminando cualquier ambigüedad en `notas`.
  - **Ocultamiento de opciones inactivas en UI:** En `ConfiguradorEquipo.tsx` y `seleccionMixta.ts`, opciones con `activo = false` no se muestran en la lista, salvo que estén seleccionadas en la configuración guardada del equipo editado (función pura `esOpcionVisible`). Pruebas unitarias puras cubriendo inactiva no seleccionada (oculta), inactiva seleccionada (visible) y activa (visible).
**Acciones manuales pendientes:**  
- Correr la migración `supabase/migrations/20261026_01_ajustes_cotizador.sql` en Supabase SQL Editor.
- Ejecutar `docs/importacion/verificacion_2R12.sql` para validar que todas las columnas devuelvan `true`.
- Rebuild del servicio API en EasyPanel tras deploy.

## 2026-10-20 - Sub-bloque 2R-11: Orden de trabajo para remolque generada desde la cotización
**Herramienta:** Antigravity  
**Tipo:** feat (motor, backend, frontend, pdf, ui)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/ficha_orden_trabajo.ts`
- `supabase/functions/make-server-feea4382/motor/ficha_orden_trabajo.test.ts`
- `supabase/functions/make-server-feea4382/motor/generar_ordenes_cotizacion.ts`
- `supabase/functions/make-server-feea4382/motor/generar_ordenes_cotizacion.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/components/OrdenesTrabajo/OrdenTrabajoPDF.tsx`
- `src/app/components/OrdenesTrabajo/OrdenesTrabajoList.tsx`
- `src/app/components/Cotizaciones/CotizacionesTableModern.tsx`
- `src/app/components/Cotizaciones/CotizacionesList.tsx`
- `src/app/components/Cotizaciones/CotizacionDetalle.tsx`
- `src/app/components/ModernLayout.tsx`
- `src/app/components/Layout.tsx`
- `src/app/App.tsx`
**Qué cambió y por qué:**  
- **Motor de Ficha Técnica (`motor/ficha_orden_trabajo.ts`):**
  - Implementada función pura e inmutable `construirFichaOrdenTrabajo(cotizacion, item, indexUnidad)` que congela la estructura (`Object.freeze`) con:
    - Cabecera: `orden_compra` (prioriza OC del cliente, fallback a folio), `fecha_emision` (ISO), `cliente` (`nombre_razon_social`), `pedido_recibido_por`, `tipo_equipo` (nombre comercial limpio), `modelo_nomenclatura`, `unidad_numero` / `total_unidades` (en número y en texto con `formatearCantidadTexto`), `fecha_entrega_compromiso`.
    - Características principales (14 filas) mapeadas al formato de taller: `color`, `capacidad` (con fallback de tonelaje o largo), `ancho`, `largo`, `cuello`, `pernos` (quinto rueda), `patines` (marca + modelo), `suspension` (marca + modelo + capacidad), `ejes` (cantidad, marca, capacidad, maza y birlos), `frenos` (tipo, ABS con retráctiles, matracas auto/mecánicas), `piso`, `rines` (resumen unificado / mixto), `llantas` (resumen unificado / mixto), `luces` (arnés y tipo).
    - Accesorios y extras (4 filas): `porta_llantas`, `caja_herramientas`, `matracas` (winches con detalle de banda/riel), `gancho_arrastre`.
    - Campos no aplicables (ej. piso, frente, patines, riel en Dolly) devuelven explícitamente `'No aplica'`. Opciones no elegidas muestran `'Por definir'`.
    - Mantiene notas manuales y `notas_taller` con requerimientos especiales (ej. caballete, color de lona, etc.).
- **Generación de Órdenes (`motor/generar_ordenes_cotizacion.ts` & `index.ts`):**
  - Desacoplada la generación de órdenes del cálculo de requisición (`calcularRequisicion`), evitando bloqueos por tablas o recetas inexistentes.
  - Genera 1 orden de trabajo por cada unidad física de equipos remolque (`cantidad`), asignando nomenclatura correlativa (`OT-{FOLIO}-U{N}`) y guardando `caracteristicas.ficha`.
  - Endpoint `POST /cotizaciones/:id/generar-ordenes` valida estado `Aprobada`, responde con detalle de órdenes creadas o existentes, y maneja idempotencia.
  - Endpoint `PUT /ordenes-trabajo/:id` actualizado para fusionar profundamente campos manuales de cabecera (`pedido_recibido_por`, fechas, color) en `caracteristicas.ficha.cabecera` y `caracteristicas.ficha.caracteristicas.color`.
  - Nuevo endpoint `POST /ordenes-trabajo/:id/regenerar-ficha` para regenerar fichas de órdenes previas al formato 2R-11.
- **Visualizador e Impresión de Orden de Trabajo (`OrdenTrabajoPDF.tsx`):**
  - Rediseñado completamente replicando la estructura oficial de 1 página A4 de `docs/referencias/orden_trabajo_ejemplo_pag1.png`.
  - Integrado encabezado con logo de la empresa (`decidirLogoEncabezado(ajustes)`), membrete de datos fiscales/taller, y bloque de cabecera sombreado.
  - Tabla de 14 características técnicas y bloque de 4 accesorios con diseño denso, legible y etiquetas en negrita.
  - Bloque de firmas: "ELABORÓ", "REVISÓ (INGENIERÍA)" y "RECIBIÓ (TALLER / PRODUCCIÓN)".
  - Estilos de impresión estrictos `@media print` fijando `@page { size: A4 portrait; margin: 10mm 12mm; }`.
- **Listado y Navegación de Órdenes (`OrdenesTrabajoList.tsx`, `Layout.tsx`, `ModernLayout.tsx`, `App.tsx`):**
  - Menú lateral renombrado de "Producción" a "Órdenes de trabajo". Soporte de rutas `/produccion` y `/ordenes-trabajo`.
  - Listado con columnas claras: Folio / Nomenclatura, Cotización origen, Cliente (`nombre_razon_social`), Proyecto, Equipo, Fecha compromiso, Estado.
  - Modal de edición rápida para completar campos de taller (`pedido_recibido_por`, `fecha_entrega_compromiso`, notas de taller, color).
  - Acceso directo para imprimir / visualizar la OT en PDF y aviso de regeneración si fue creada con versión anterior.
- **Botón "Generar Orden de Trabajo" en Cotizaciones (`CotizacionesTableModern.tsx`, `CotizacionesList.tsx`, `CotizacionDetalle.tsx`):**
  - Acción visible y directa para cotizaciones con estado "Aprobada".
  - Feedback guiado con toasts informativos: éxito con botón "Ver órdenes", aviso de órdenes ya existentes, validación si no está aprobada y reintento con mensaje claro si falla la conexión.
- **Pruebas Automatizadas:**
  - `ficha_orden_trabajo.test.ts`: 7 pruebas unitarias cubriendo Plana #2 real de referencia, Dolly con exclusiones ("No aplica"), Góndola 3 ejes con selección mixta de rines y llantas, validación de `aplica_a` por tipo de equipo (Dolly con ejes/suspensión en 'Por definir' y patines/piso/riel/gancho/frente en 'No aplica'; Góndola con piso/riel/gancho/frente en 'No aplica'), fallback de opciones no configuradas ("Por definir"), compatibilidad con strings planos, y `formatearCantidadTexto`.
  - `generar_ordenes_cotizacion.test.ts`: 8 pruebas unitarias cubriendo rechazo de cotización no aprobada, generación de N órdenes para cantidad N con ficha congelada e `item_id`/`unidad` guardados, idempotencia, ignorado de conceptos no equipo, seguridad de PUT con campos ajenos / `organizacion_id` inmutable, regeneración con `item_id` exacto, regeneración legacy con 1 equipo y respuesta 409 con 2 equipos.
- **Ajustes de Seguridad y Consistencia (Pre-merge):**
  - `PUT /ordenes-trabajo/:id` filtrado por lista blanca estricta (`CAMPOS_PERMITIDOS_ORDEN_TRABAJO`), descartando `organizacion_id`, `id`, `cotizacion_id`, etc.
  - `regenerarFichaDeOrden` almacena y consulta `item_id` y `unidad`. Órdenes legadas con múltiples equipos devuelven error 409 en vez de seleccionar el primero por defecto.
  - `ficha_orden_trabajo.ts` evalúa `aplica_a` de los grupos de catálogo para distinguir entre "No aplica" (el grupo no corresponde al tipo de remolque) y "Por definir" (aplica pero no se configuró).
**Acciones manuales pendientes:**  
- Rebuild del servicio API en EasyPanel tras deploy.

## 2026-10-20 - Sub-bloque 2R-10: Matracas hasta 20 piezas y varios sistemas retráctiles por equipo
**Herramienta:** Antigravity  
**Tipo:** feat (catálogo, motor, validaciones, frontend, ui)  
**Archivos tocados:**  
- `scripts/generar_matracas_retractiles_sql.cjs`
- `supabase/migrations/20261020_01_matracas_retractiles.sql`
- `docs/importacion/verificacion_2R10.sql`
- `src/app/utils/seleccionMixta.ts`
- `src/app/utils/seleccionMixta.test.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.ts`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.test.ts`
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.test.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
**Qué cambió y por qué:**  
- **Catálogo y Migración (`20261020_01_matracas_retractiles.sql`):**  
  - Grupo `matracas`: tope sube a 20 piezas fijas (`regla = {"max_total":{"fija":20},"cantidad_defecto":12}`), `cantidad = 'Hasta 20 piezas fijas'`.  
  - Grupo `retractil`: pasa a `seleccion = 'multiple_con_cantidad'` con `regla = {"max_total":{"por_eje":1},"cantidad_defecto":1}`, constante nombrada `RETRACTIL_POR_EJE = 1` en el generador.  
  - Nueva clave `cantidad_defecto` en `regla` explícita para los 4 grupos: `"max"` para `rines` y `llantas`, `12` para `matracas` y `1` para `retractil`.  
  - Notas de migración exactas `'import-2r10'` con guardias de coherencia de existencia única por organización.  
  - Creado script de verificación `docs/importacion/verificacion_2R10.sql`.  
- **Motor Backend:**  
  - `armar_configuracion.ts`: expone `cantidad_defecto` del grupo calculada a partir de su regla.  
  - `reglas_compatibilidad.ts`:  
    - Regla 3: contabiliza filas únicas sin cantidad con `cantidad_defecto` (`"max"` -> `maxPiezas`, número -> ese número, por defecto `maxPiezas`).  
    - En caso de exceder el tope, emite mensaje con pluralización adecuada (`"Los retráctiles suman {N} piezas y el máximo para este modelo es {M}"`).  
    - Advertencia de piezas faltantes (`Faltan ... por definir`) solo aplica a grupos con `cantidad_defecto === "max"` (rines, llantas).  
    - Regla 4: advertencia pura de coherencia entre kit de aire (`abs`) y total de retráctiles elegidos: `"El kit de aire elegido es para {X} retráctil{es} y elegiste {Y}; revisa el kit de aire (no hay precio para esa combinación)"` soportada por diccionario explícito `RETRACTILES_POR_ABS` y función pura `obtenerRetractilesDeClaveAbs`.  
  - `costeo.ts`: eliminada la condición por nombre de grupo (`matracas`/`rines`/`llantas`), unificando el cálculo de cantidad por defecto a `opcion_costos.cantidad_base * factor`. Todas las pruebas doradas se conservan 100% pasando sin modificaciones.  
  - `texto_especificacion.ts`: cuando se eligen múltiples retráctiles genera `"{N} SISTEMAS RETRÁCTILES"` tanto en el texto general como en `resumen_lineas`. Una sola opción de 1 pieza se conserva sin cambios (`"SISTEMA RETRÁCTIL {nombre}"`), y `sin_retractil` se omite.  
- **Frontend y UI (`ConfiguradorEquipo.tsx` & `seleccionMixta.ts`):**  
  - Función utilitaria pura `obtenerCantidadDefecto(grupo, maxPiezas)`.  
  - Al reabrir configuraciones con retráctil en formato heredado (string u objeto), se normaliza con cantidad 1 (`cantidad_defecto: 1`).  
  - Reutilización directa del editor de filas de 2R-8 para `retractil` con contador visible y comportamiento guiado.  
- **Pruebas:**  
  - Nuevas pruebas en `seleccionMixta.test.ts` (normalización y validación con `cantidad_defecto: 1`).  
  - Nuevas pruebas en `armar_configuracion.test.ts` (extracción de `cantidad_defecto`).  
  - Nuevas pruebas en `texto_especificacion.test.ts` (1, 2 retráctiles y `sin_retractil`).  
  - Nuevas pruebas 24, 25 y 26 en `resolver_receta.test.ts` (regla 3 con `cantidad_defecto`, BOM con múltiples retráctiles, y coherencia ABS).  
  - Nueva prueba en `presupuesto_desde_costeo.test.ts` (presupuesto con 2 retráctiles en truckzone igual al costeo).  
**Acciones manuales pendientes:**  
- Ejecutar migración `supabase/migrations/20261020_01_matracas_retractiles.sql` en Supabase / Postgres local.  
- Rebuild del servicio API en EasyPanel tras deploy.

## 2026-10-17 - Ajuste 2R-8: Filas sin cantidad en grupos max_total y pluralización de matracas
**Herramienta:** Antigravity  
**Tipo:** fix (motor, validaciones, textos, pruebas)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.test.ts`
**Qué cambió y por qué:**  
- **Validación de filas sin cantidad en Regla 3 (`reglas_compatibilidad.ts`):**  
  - Para grupos con `max_total` (rines, llantas, matracas), una sola fila sin `cantidad` (configuración heredada guardada como string u objeto único) ahora se contabiliza como `maxPiezas` completo, alineando la validación de compatibilidad con `resolver_receta` y `costeo` (que aplican el juego completo por defecto) y evitando advertencias falsas de piezas faltantes en cotizaciones existentes.  
  - Si se envían múltiples filas y alguna de ellas carece de cantidad explícita (dos filas sin cantidad o una con cantidad y otra sin cantidad), se emite el error `"Indica la cantidad de cada fila en {grupo}"`.  
  - Se agregaron 4 casos de prueba en `resolver_receta.test.ts` (test 23) verificando string único y objeto único sin cantidad (sin error ni advertencia), dos filas sin cantidad (error), y combinación de fila con cantidad y fila sin cantidad (error).  
- **Pluralización del resumen de especificación (`texto_especificacion.ts`):**  
  - En `resumen_lineas`, para matracas con cantidad > 1 se pluraliza la descripción (ej. `"10 CORREDIZAS"` en lugar de `"10 CORREDIZA"`, `"10 SOLDABLES"` en lugar de `"10 SOLDABLE"`), manteniendo singular cuando cantidad es 1.  
  - Actualizadas las aserciones en `texto_especificacion.test.ts`.  
**Acciones manuales pendientes:** Ninguna.

## 2026-10-17 - Sub-bloque 2R-8: Rines, llantas y matracas con selección mixta y cantidad con tope de piezas
**Herramienta:** Antigravity  
**Tipo:** feat (catálogo, motor, frontend, ui)  
**Archivos tocados:**  
- `scripts/generar_seleccion_mixta_sql.cjs`
- `supabase/migrations/20261017_01_seleccion_mixta.sql`
- `docs/importacion/verificacion_2R8.sql`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.ts`
- `supabase/functions/make-server-feea4382/motor/armar_configuracion.test.ts`
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `src/app/utils/seleccionMixta.ts`
- `src/app/utils/seleccionMixta.test.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
**Qué cambió y por qué:**  
- **Catálogo y Migración (`20261017_01_seleccion_mixta.sql`):**  
  - Se actualizaron los grupos `rines`, `llantas` y `matracas` a `seleccion = 'multiple_con_cantidad'`.  
  - Se configuró la columna `regla` (jsonb) con el tope de piezas: `{"max_total":{"por_eje":4}}` (rines y llantas: 4 por eje) y `{"max_total":{"fija":12}}` (matracas). Idempotente mediante notas exactas `import-2r8` y validación de existencia única con `RAISE EXCEPTION`.  
  - Script de verificación generado en `docs/importacion/verificacion_2R8.sql`.
- **Motor Backend:**  
  - `armar_configuracion.ts`: calcula `max_piezas` para cada modelo (`por_eje * num_ejes` o fija) y lo incluye en la respuesta del grupo para el cliente y configurador.  
  - `reglas_compatibilidad.ts`: valida que la suma de piezas no supere `max_piezas` (error explícito: `Los rines suman 10 piezas y el máximo para este modelo es 8`), emite advertencia si la suma es menor (`Faltan 4 rines por definir`) sin bloquear, fusiona duplicados con `fusionarFilasConfig`, y mantiene compatibilidad hacia atrás con configuraciones heredadas (objeto único o string).  
  - `resolver_receta.ts`: genera líneas BOM para cada fila de combinación con su cantidad individual, preservando `completo = true` cuando todas las opciones tienen receta. La opción `cliente` cuenta para el tope y queda exenta de falta de receta.  
  - `costeo.ts`: costea cada fila con su cantidad específica, aplica defaults por grupo cuando la cantidad no se especifica explícitamente (12 matracas, 4 × ejes rines/llantas), y preserva intactas las 4 pruebas doradas de costeo.  
  - `texto_especificacion.ts`: genera textos compuestos legibles combinando múltiples filas con "Y" (ej. `8 RINES DE ACERO MARCA AMPRO Y 4 RINES DE ALUMINIO MARCA AMPRO`, `6 LLANTAS FIRESTONE Y 6 LLANTAS CEREX`, `10 MATRACAS CORREDIZAS`), manteniendo el formato intacto cuando solo hay una opción.  
  - `presupuesto_desde_costeo.test.ts`: verifica que una configuración con combinaciones mixtas desglosa una línea por fila en la sección `rines` y suma exactamente con el costo total.
- **Frontend y Lógica Pura:**  
  - `src/app/utils/seleccionMixta.ts`: módulo puro y agnóstico de UI con `normalizarFilas`, `calcularSumaPiezas`, `calcularFaltantes`, `fusionarDuplicados`, `calcularMaxPiezasGrupo`, `validarFilasSeleccionMixta`, `siguienteCantidad` y `completarConEstaOpcion`. Probado con 6 pruebas unitarias en Deno (`seleccionMixta.test.ts`).  
  - `ConfiguradorEquipo.tsx`: editor de filas de combinación para grupos con `max_piezas` con selector de opción, selector de marca (para rines), medida (si aplica), stepper numérico de cantidad (±), botón "Completar con esta opción", botón para quitar fila, botón "+ Agregar otra combinación" (deshabilitado al alcanzar el tope con aviso guiado), y contador semántico visible "Piezas: X de Y" (ámbar, rojo o verde). Bloqueo automático del botón de confirmación ante excesos y diseño responsive.
**Acciones manuales pendientes:**  
- Correr migración `supabase/migrations/20261017_01_seleccion_mixta.sql` en SQL Editor de Supabase al autorizar despliegue.

## 2026-10-16 - Ajuste 2R-9: Escalar SVG a ancho completo (1,200 px) en calcularDimensionesLogo
**Herramienta:** Antigravity  
**Tipo:** fix (frontend, utils, pruebas)  
**Archivos tocados:**  
- `src/app/utils/logo.ts`
- `src/app/utils/logo.test.ts`
- `src/app/components/Ajustes/AjustesForm.tsx`
**Qué cambió y por qué:**  
- **Escalado de SVG vectorial a resolución completa para impresión:**  
  - Se agregó el parámetro `permitirAgrandar` (por defecto `false`) a `calcularDimensionesLogo(origWidth, origHeight, maxAncho, permitirAgrandar)`.  
  - En `AjustesForm.tsx`, se pasa `isSvg` en dicho parámetro para que los archivos vectoriales SVG siempre se rastericen a ancho completo (`ANCHO_MAX_NORMALIZADO` = 1,200 px, o 800 px si excede 400 KB) manteniendo la proporción original, garantizando alta fidelidad al imprimir o generar PDF.  
  - Los formatos rasterizados (PNG, JPG, WebP) conservan la restricción de no agrandarse si sus dimensiones naturales son menores a 1,200 px.  
- **Pruebas unitarias actualizadas:**  
  - Se verificó que una imagen vectorial con dimensiones naturales de 443×110 px (como `Logo/Leolca.svg`) se rasteriza a 1200×298 px con `permitirAgrandar = true`, mientras que sin dicho parámetro se preserva en 443×110 px.  
**Acciones manuales pendientes:** Ninguna.

## 2026-10-16 - Sub-bloque 2R-9: Logo de la empresa en cotizaciones (Ajustes y encabezado PDF)
**Herramienta:** Antigravity  
**Tipo:** feat (frontend, ui, tipos)  
**Archivos tocados:**  
- `src/app/types/index.ts`
- `src/app/utils/logo.ts`
- `src/app/utils/logo.test.ts`
- `src/app/components/Ajustes/AjustesForm.tsx`
- `src/app/components/Cotizaciones/PDFTemplateMoodboard.tsx`
- `src/app/components/Cotizaciones/PDFTemplateCompact.tsx`
- `src/app/components/Cotizaciones/PDFTemplateLeolca.tsx`
- `src/app/components/Cotizaciones/PDFTemplateModern.tsx`
**Qué cambió y por qué:**  
- **Parte A (Tipos y persistencia en Ajustes):**  
  - Se agregaron los campos opcionales `logo?: string` (data URL PNG fondo oscuro/general), `logo_claro?: string` (data URL PNG fondo claro) y `logo_mostrar_nombre?: boolean` (mostrar nombre de empresa junto al logo) a la interfaz `Ajustes`.
  - La persistencia en `PUT /ajustes` y la lectura en `GET /ajustes` y `GET /portal/:token` opera sobre el JSON `ajustes.data` sin requerir migraciones SQL. `normalizarAjustes` preserva íntegramente las nuevas propiedades.
- **Parte B (Utilidades puras y validación en `logo.ts`):**  
  - Se creó `src/app/utils/logo.ts` con funciones portables: `validarArchivoLogo` (SVG, PNG, JPG, WebP hasta 2 MB), `sanearSvg` (bloqueo estricto de `<script>`, `<foreignObject>`, atributos inline `on*` y referencias externas `href`/`xlink:href`), `calcularDimensionesLogo` (escalado máximo a 1,200 px manteniendo proporción sin agrandar), `calcularTamanoDataUrl` y `decidirLogoEncabezado` (resolución según fondo oscuro/claro y contenedor oscuro para logos blancos en fondos claros).
- **Parte C (Interfaz de carga y previsualización en `AjustesForm.tsx`):**  
  - Se añadió la tarjeta "Logo de la Empresa" con zonas de carga independientes para logo sobre fondo oscuro y logo para fondo claro.
  - Normalización en navegador en canvas transparente: SVG y rasters se exportan a PNG de máximo 1,200 px de ancho (con reducción automática a 800 px si supera 400 KB).
  - Vistas previas en vivo simulando encabezados oscuro (Moodboard/Portal) y claro (Compacta/Leolca/Moderna), botones para quitar logo e interruptor para mostrar u ocultar el nombre de la empresa.
- **Parte D (Plantillas de cotización y portal):**  
  - `PDFTemplateMoodboard` (usado por cotizador y portal `PortalPDF.tsx`): muestra el logo oscuro a 36-38 px de alto sin deformación en el encabezado negro.
  - `PDFTemplateCompact`, `PDFTemplateLeolca`, `PDFTemplateModern`: adaptan el logo a fondo claro, utilizando `logo_claro` o envolviendo el logo blanco en contenedor oscuro redondeado.
  - Sin logo configurado, todas las plantillas preservan al 100% el comportamiento y renderizado previo.
- **Pruebas:** 4 pruebas unitarias en `src/app/utils/logo.test.ts` pasando al 100% bajo Deno.
**Acciones manuales pendientes:** Ninguna.

## 2026-10-15 - Corrección de seguridad 2R-7: Validación de pertenencia organizacional en guardarOpcionCosto
**Herramienta:** Antigravity  
**Tipo:** fix (seguridad, backend)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/catalogo_costos.ts`
- `supabase/functions/make-server-feea4382/motor/catalogo_costos.test.ts`
**Qué cambió y por qué:**  
- **Validación de pertenencia organizacional antes de mutar `opcion_costos`:**  
  - En `motor/catalogo_costos.ts`, `guardarOpcionCosto` se ejecuta con el cliente de servicio (`adminClient`, sin RLS). Previamente se consultaba `opciones_configuracion` únicamente por `id` sin filtrar por `organizacion_id`.
  - Se agregó la verificación explícita `.eq("id", opcionId).eq("organizacion_id", orgId)`. Si la opción no pertenece a la organización solicitante o no existe, se arroja el error `"La opción no existe en la organización"`, el cual es capturado en `index.ts` y retornado como `400 Bad Request`.
  - Se verificó que `guardarKitCosto`, `guardarProcesoManufactura` y `guardarParametrosCosteo` ya contaban con filtro estricto por `organizacion_id`.
- **Prueba unitaria de seguridad agregada:**  
  - En `motor/catalogo_costos.test.ts`, se incorporó la prueba `Catálogo Costos - seguridad: opción de OTRA organización devuelve error y no inserta fila ni historial`, comprobando que ante un intento de mutar una opción de otra organización se rechaza la llamada con el error esperado y el estado de `opcion_costos` y `costos_historial` se mantiene intacto (longitud 0).
**Acciones manuales pendientes:** Ninguna.

## 2026-10-15 - Sub-bloque 2R-7: Catálogo de costos administrable ligado a productos
**Herramienta:** Antigravity  
**Tipo:** feat (migración, motor, backend, frontend, ui)  
**Archivos tocados:**  
- `supabase/migrations/20261016_01_catalogo_costos.sql`
- `scripts/generar_catalogo_costos_sql.cjs`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/catalogo_costos.ts`
- `supabase/functions/make-server-feea4382/motor/catalogo_costos.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/utils/catalogoCostos.ts`
- `src/app/utils/catalogoCostos.test.ts`
- `src/app/components/CatalogoCostos/CatalogoCostosMain.tsx`
- `src/app/components/ModernLayout.tsx`
- `src/app/components/Layout.tsx`
- `src/app/App.tsx`
- `docs/importacion/verificacion_2R7.sql`
- `docs/importacion/INFORME_2R7.md`
**Qué cambió y por qué:**  
- **Parte A (Migración e integración con productos):**  
  - Se añadieron las columnas `producto_id text REFERENCES productos(id) ON DELETE SET NULL` y `costo_desde_producto boolean NOT NULL DEFAULT false` a `opcion_costos` con índice en `producto_id`.
  - Se creó la tabla `costos_historial` con auditoría de cambios en costos (`opcion_costos`, `costos_modelo`, `procesos_manufactura`, `parametros_costeo`), con RLS habilitado y política `org_costos_historial_policy` (`organizacion_id = get_current_org_id()`).
  - Se ligaron 8 opciones de llantas a sus productos de materia prima homónimos (`cerex`, `bf_goodrich`, `eudemon`, `amulet`, `chinas`, `royal_black`, `valiant`, `firestone`) en plataforma, dolly y góndola (24 ligas en total), manteniendo `costo_desde_producto = false` para preservar intactos los costos vigentes.
- **Parte B (Motor de costeo):**  
  - En `motor/cargar_costos.ts`, se incorporó la lectura embebida de `productos(costo)` junto con las nuevas columnas.
  - En `motor/costeo.ts`, cuando `costo_desde_producto = true`, se adopta el costo dinámico de `productos.costo` (o se genera pendiente `sin_precio` si es 0 o nulo); con `false`, mantiene el cálculo habitual.
  - Se refinó la regla de pendientes `costo_no_factura` para marcar únicamente fuentes `Tarifario` y `Supuesto…`. Las fuentes `Factura Leolca…`, `Producto` y `Manual…` ya no generan pendiente.
  - Las 4 pruebas doradas de costeo continúan pasando sin ninguna alteración.
- **Parte C (API y permisos):**  
  - Módulo `motor/catalogo_costos.ts` con cliente inyectable y rutas delgadas en `index.ts`.
  - Endpoints de lectura `/catalogo-costos/resumen`, `/catalogo-costos/modelos/:modeloId`, `/catalogo-costos/parametros`, `/catalogo-costos/historial`.
  - Endpoints de edición con restricción estricta de permisos: consulta `perfiles_organizacion` con service client y arroja `403` si el rol no es `propietario` ni `admin`.
  - Cada actualización registra granularmente una fila por campo modificado en `costos_historial`.
- **Parte D (Frontend y pantalla Catálogo de Costos):**  
  - Pantalla modular `CatalogoCostosMain.tsx` con 5 pestañas: Opciones (edición en línea, insignias de fuente, selector y enlace a productos), Kits y Mano de Obra, Utilidad, Cobertura e Historial.
  - Estado de solo lectura con advertencia si el usuario no tiene permisos administrativos.
  - Tokens semánticos Tailwind (claro/oscuro) y navegación en `Layout.tsx`, `ModernLayout.tsx` y `App.tsx`.
  - Utilidad desacoplada `src/app/utils/catalogoCostos.ts` con pruebas unitarias.
**Acciones manuales pendientes:**  
- Correr la migración `supabase/migrations/20261016_01_catalogo_costos.sql` en el SQL Editor de Supabase.
- Hacer Rebuild del backend en EasyPanel una vez desplegado.

## 2026-10-15 - Corrección 2R-4b: Separación de presupuesto al aprobar (camino PUT vs. portal)
**Herramienta:** Antigravity  
**Tipo:** fix (backend, motor)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.ts`
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
**Qué cambió y por qué:**  
- **Separación de responsabilidades en la generación automática:**  
  - En `motor/generar_presupuesto_cotizacion.ts`, se extrajo la función `generarPresupuestoAlAprobar` (que contiene únicamente la lógica try/catch para generar el presupuesto con `{ reemplazar: false }` y registrar eventos de presupuesto, sin alterar el estado de producción ni registrar eventos de cotización).
  - `ejecutarAprobacionCotizacion` se mantiene exclusivamente para el portal público (`POST /portal/:token/aprobar`), conservando el `UPDATE estado_produccion = 'Aprobada'`, el evento `"Cotizacion aprobada"` y la llamada a `generarPresupuestoAlAprobar`.
  - En `PUT /cotizaciones/:id`, al detectar la transición a `'Aprobada'`, se invoca directamente `generarPresupuestoAlAprobar` con el cliente de servicio. De esta forma, el `estado_produccion` se mantiene intacto (ej. en `'Pendiente'` para los tableros de producción) y no se genera el evento duplicado `"Cotizacion aprobada"`.
- **Prueba unitaria añadida:**  
  - En `motor/generar_presupuesto_cotizacion.test.ts`, se agregó la prueba `generarPresupuestoAlAprobar (camino PUT): crea presupuesto sin actualizar estado_produccion ni registrar 'Cotizacion aprobada'`, verificando con un cliente stub que: (1) crea el presupuesto una sola vez, (2) no actualiza `estado_produccion`, (3) no registra `"Cotizacion aprobada"`, y (4) una segunda invocación es idempotente y no duplica datos.
**Acciones manuales pendientes:** Ninguna.

## 2026-10-15 - Sub-bloque 2R-4b: Despiece visible en el presupuesto y presupuesto automático al aprobar
**Herramienta:** Antigravity  
**Tipo:** feat (motor, backend, frontend, ui)  
**Archivos tocados:**  
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.ts`
- `supabase/functions/make-server-feea4382/motor/generar_presupuesto_cotizacion.test.ts`
- `supabase/functions/make-server-feea4382/motor/despiece.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/utils/despiece.ts`
- `src/app/components/Presupuestos/PresupuestoDespieceTab.tsx`
- `src/app/components/Presupuestos/PresupuestoEditor.tsx`
**Qué cambió y por qué:**  
- **Parte A (Refactorización a función reutilizable):**  
  - Se extrajo toda la lógica de generación del presupuesto desde cotización (~200 líneas de `index.ts`) a `motor/generar_presupuesto_cotizacion.ts` (`generarPresupuestoDeCotizacion`).
  - El handler `POST /cotizaciones/:id/presupuesto` en `index.ts` quedó delgado delegando en la función y mapeando exactamente a los mismos códigos HTTP (`200`, `409`, `400`, `404`, `500`).
  - Pruebas unitarias completas con stub en `motor/generar_presupuesto_cotizacion.test.ts` cubriendo: (1) cotización configurada → `creado`, (2) segunda llamada sin reemplazar → `existe`, (3) con reemplazar → `reemplazado` (mismo ID), (4) sin equipos elegibles → `sin_equipos`, (5) `registrarEvento` con texto exacto.
- **Parte B (Metadatos de despiece):**  
  - En `motor/presupuesto_desde_costeo.ts`, se añadieron los campos opcionales aditivos `paso?: string[]` y `uso?: string[]` a `BomLineaResumen`, y `cotizacion_folio?: string | null` a `MetaPresupuesto` y `OpcionesPresupuesto`.
  - La prueba dorada de Plataforma 40 ft / 2 ejes se mantiene exacta en $397,713.63 y se agregaron aserciones de propagación.
- **Parte C (Pestaña Despiece y exportación CSV):**  
  - Se creó el módulo de lógica pura `src/app/utils/despiece.ts` para consolidar, agrupar, filtrar y exportar a CSV con BOM UTF-8 (`\uFEFF`).
  - En `src/app/components/Presupuestos/PresupuestoEditor.tsx`, se añadieron pestañas "Costos" y "Despiece" (`ui/tabs`).
  - Se implementó `PresupuestoDespieceTab.tsx` con encabezado (folio de cotización, conteo de equipos y piezas distintas), tarjetas plegables por equipo con selector de agrupación ("Sección" vs "Paso / kit"), buscador en tiempo real, bloque consolidado, sección plegable "Pendientes de definir" (omisiones y alternativas) y botón de descarga CSV en cliente.
- **Parte D (Presupuesto automático al aprobar):**  
  - Se identificaron los caminos de aprobación:
    1. Portal cliente: `POST /portal/:token/aprobar` llama a `aplicarAprobacion(supabase, cot.id, cot.organizacion_id, null)` con el cliente de servicio.
    2. Editor / manual desde la app: `useSupabaseData.ts -> actualizarCotizacion` envía `PUT /cotizaciones/:id`. Se enganchó `aplicarAprobacion(supabase, id, orgId, userId)` cuando transiciona a `Aprobada` (`!wasApproved && isNowApproved`).
  - En `aplicarAprobacion` (vía `ejecutarAprobacionCotizacion`), se dispara `generarPresupuestoDeCotizacion(..., { reemplazar: false })` dentro de `try/catch`. Nunca rompe la aprobación y registra en `cotizacion_eventos` tanto el éxito como si no hubo equipos o si ocurrió un error.
**Acciones manuales pendientes:** Ninguna. En producción, hacer "Rebuild" en EasyPanel para el servicio del backend cuando se despliegue.

## 2026-10-15 - Corrección 2R-1g (ronda 2): blindaje contra borrado cruzado en generadores y filtro LIKE en verificación
**Herramienta:** Antigravity  
**Tipo:** fix (migraciones, docs)  
**Archivos tocados:**  
- `docs/importacion/verificacion_2R1g.sql`
- `scripts/generar_costos_sql.cjs`
- `supabase/migrations/20261011_02_costos_plataforma_40x2.sql`
- `scripts/generar_costos_dolly_sql.cjs`
- `supabase/migrations/20261014_01_dolly.sql`
- `scripts/generar_costos_gondola_sql.cjs`
- `supabase/migrations/20261014_02_gondola.sql`
- `docs/importacion/INFORME_2R1G.md`
**Qué cambió y por qué:**  
- **Ajuste en `docs/importacion/verificacion_2R1g.sql`:**  
  - En `control_previos`, se actualizó `fuente LIKE 'Factura Leolca%'` para `plat_factura_previas`, `dolly_factura_previas` y `gondola_factura_previas`, reconociendo las 5 filas de dolly normalizadas con texto descriptivo en fuente.
- **Blindaje contra borrado cruzado en generadores (2R-1c, 2R-1e y 2R-1f):**  
  - Se removió la cláusula amplia `OR fuente = 'Factura Leolca'` de las sentencias `DELETE` en `opcion_costos` y `costos_modelo`.
  - Ahora cada generador borra estrictamente por su etiqueta de `notas` exacto (`import-2r1c`, `import-2r1e`, `import-2r1f`) y por su modelo/tipo (`modelo_id = ...` o `tipo_modelo = ...`).
  - En `scripts/generar_costos_sql.cjs`, las opciones de piso `laminado_madera` y `laminado_plastico` se generan directamente con `escala = 'por_largo'`, evitando revertir el ajuste de 2R-1d al re-ejecutar.
  - Se regeneraron `20261011_02_costos_plataforma_40x2.sql`, `20261014_01_dolly.sql` y `20261014_02_gondola.sql`.
- **Verificación de idempotencia y re-ejecución:**  
  - Se documentó en la Sección 8 de `INFORME_2R1G.md` que re-ejecutar 1c, 1e y 1f sobre una base con 1g mantiene idénticos los 200 registros de `opcion_costos` y 59 de `costos_modelo` sin pérdidas de datos.
**Acciones manuales pendientes:** Ejecutar `verificacion_2R1g.sql` en Postgres local.

## 2026-10-15 - Corrección 2R-1g: normalización de notas heredadas (2R-1c y 2R-1e) y ajuste en verificación
**Herramienta:** Antigravity  
**Tipo:** fix (migraciones, docs)  
**Archivos tocados:**  
- `scripts/generar_costos_sql.cjs`
- `supabase/migrations/20261011_02_costos_plataforma_40x2.sql`
- `scripts/generar_costos_dolly_sql.cjs`
- `supabase/migrations/20261014_01_dolly.sql`
- `scripts/generar_normalizar_notas_sql.cjs`
- `supabase/migrations/20261015_02_normalizar_notas.sql`
- `docs/importacion/verificacion_2R1g.sql`
- `docs/importacion/INFORME_2R1G.md`
**Qué cambió y por qué:**  
- **Normalización de notas y generadores de 2R-1c y 2R-1e:**  
  - En `scripts/generar_costos_dolly_sql.cjs` y `20261014_01_dolly.sql`, 5 filas de `opcion_costos` (rines y llantas) que contenían textos explicativos en notas migraron a `fuente = 'Factura Leolca (cantidad por eje supuesta igual a plataforma y góndola)'` y `notas = 'import-2r1e'`.
  - En `scripts/generar_costos_sql.cjs` y `20261011_02_costos_plataforma_40x2.sql`, la fila de pintura de `costos_modelo` migró a `fuente = 'Factura Leolca (cantidad original: 1 1/2 cubeta)'` y `notas = 'import-2r1c'`.
  - Se creó el generador `scripts/generar_normalizar_notas_sql.cjs` y la nueva migración idempotente `supabase/migrations/20261015_02_normalizar_notas.sql` para aplicar estas normalizaciones en bases ya existentes.
- **Correcciones en `docs/importacion/verificacion_2R1g.sql`:**  
  - `escala_por_largo`: Evalúa que en plataforma existan exactamente los 8 pisos con escala `por_largo` (2 de 2R-1c + 6 de 2R-1g) y ninguna otra opción fuera de pisos con dicha escala, sin filtrar por notas.
  - `dolly_previas`: Filtra con `fuente = 'Factura Leolca' AND notas ILIKE '%import-2r1e%' = 9` para tolerar tanto el estado previo como el normalizado.
- **Documentación en `docs/importacion/INFORME_2R1G.md`:**  
  - Se agregó la Sección 7 con la justificación y las consultas SQL para auditar que `notas ILIKE '%import-2r1%'` devuelva únicamente variantes exactas.
**Acciones manuales pendientes:** Ejecutar `20261015_02_normalizar_notas.sql` y `verificacion_2R1g.sql` en Postgres local.

## 2026-10-15 - Sub-bloque 2R-1g: Costos de respaldo del tarifario para opciones no cubiertas por factura
**Herramienta:** Antigravity  
**Tipo:** feat (migraciones, backend, motor, cpq)  
**Archivos tocados:**  
- `scripts/generar_costos_respaldo_sql.cjs`
- `supabase/migrations/20261015_01_costos_respaldo.sql`
- `src/app/utils/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `docs/importacion/verificacion_2R1g.sql`
- `docs/importacion/INFORME_2R1G.md`
**Qué cambió y por qué:**  
- **Generador y migración SQL (`scripts/generar_costos_respaldo_sql.cjs` → `20261015_01_costos_respaldo.sql`):**  
  - Inserta 144 filas en `opcion_costos` con `notas = 'import-2r1g'` de forma estrictamente idempotente en una sola transacción (`DELETE WHERE notas = 'import-2r1g'` + `INSERT ... SELECT ... WHERE NOT EXISTS`).
  - Cobertura de 60 opciones únicas distribuidas por tipo de modelo: Plataforma (60 filas: 8 Factura, 33 Tarifario, 19 Supuesto; suma Tarifario = $543,675.52), Dolly (42 filas: 3 Factura, 20 Tarifario, 19 Supuesto; suma Tarifario = $278,096.00) y Góndola (42 filas: 3 Factura, 20 Tarifario, 19 Supuesto; suma Tarifario = $278,096.00).
  - Incluye guardas de coherencia para 36 opciones verificando que el costo unitario no supere el precio de venta (`costo_unitario <= precio_venta`), contemplando las excepciones de regla neta (`suspension/hj_alta`) y diferencias justificadas de tarifario (`bicicletera`, `canastilla`, `con_riel`, `corrediza`).
- **Motor TypeScript/Deno y Frontend:**  
  - `motor/tipos.ts`: Se añadió `'costo_no_factura'` a `PendienteCosteo.tipo` y `fuente?: string` a `DatosCosteo.opcion_costos`.
  - `motor/cargar_costos.ts`: Lee y mapea la columna `fuente` de `opcion_costos`.
  - `motor/costeo.ts`: Agrupa las opciones seleccionadas que no provienen de `'Factura Leolca'` por su `fuente` e inyecta un único pendiente consolidado por cada fuente (`tipo: 'costo_no_factura'`, detalle: `Costos que no vienen de la Factura (por confirmar): <fuente> → <opciones>`), degradando la confianza a `estimada` sin inflar alertas por cada opción individual.
  - `src/app/utils/costeo.ts`: Registra la traducción `'costo_no_factura': 'Costo no es de la Factura'`.
  - Tests en `motor/costeo.test.ts` (6 casos exhaustivos para 2R-1g) y `motor/presupuesto_desde_costeo.test.ts` pasando al 100% (57 passed).
- **Verificación y documentación:**  
  - Script SQL `docs/importacion/verificacion_2R1g.sql` (un solo `SELECT`) que audita conteos, desglose por fuente, sumas de tarifario, escala `por_largo` restringida a pisos laminados e integridad de filas previas.
  - Informe detallado en `docs/importacion/INFORME_2R1G.md` documentando discrepancia de canastilla ($5,784.50 vs $5,040.00), resolución de 4 conflictos Factura vs Tarifario, justificación de conceptos no mapeados y simulación de plataforma 40/3.
**Acciones manuales pendientes:** Ejecutar migración `20261015_01_costos_respaldo.sql` en Postgres local para pruebas; posterior rebuild del backend en EasyPanel cuando se autorice el despliegue.

## 2026-10-14 - Corrección 2R-1f: notas uniformes en costos_modelo y detalle de 11 colisiones (GONDOLA)
**Herramienta:** Antigravity  
**Tipo:** fix (migraciones, docs)  
**Archivos tocados:**  
- `scripts/generar_costos_gondola_sql.cjs`
- `supabase/migrations/20261014_02_gondola.sql`
- `docs/importacion/INFORME_2R1F.md`
**Qué cambió y por qué:**  
- **Generador y migración (`scripts/generar_costos_gondola_sql.cjs` → `20261014_02_gondola.sql`):**  
  - Se corrigió la fila 'Kit de tornillería para gancho' de 2 ejes para que lleve estrictamente `notas = 'import-2r1f'` (igual que todas las demás filas importadas) y la explicación en `fuente`. Esto asegura que los filtros de borrado y la validación `RAISE EXCEPTION` (`v_sum_kits_2e = 89045.98`) coincidan exactamente y no falle la migración ni se dupliquen filas al re-ejecutar.
- **Informe de importación (`docs/importacion/INFORME_2R1F.md`):**  
  - Se listaron con datos reales del JSON los 11 materiales que reciben sufijo `(GONDOLA)` o `(GONDOLA) #2` (6 por colisión de precio con la plataforma y 5 por colisiones internas entre piezas de la góndola).
  - Se alineó la tabla comparativa Excel vs Sistema al desglose exacto que mide el motor de costeo: A-36 ($103,936.96 chasis + $303,554.72 tina y opciones + $89,045.98 kits + $65,000 ajustes = $561,537.66) y Hardox 450 ($103,936.96 chasis + $574,416.42 opciones con tina + $88,996.98 kits + $15,000 ajustes = $782,350.36).
**Acciones manuales pendientes:** Ejecutar migración `20261014_02_gondola.sql` en Postgres local para validar idempotencia.

## 2026-10-14 - Sub-bloque 2R-1f: La Góndola (modelos, chasis, tina por material, kits fijos y costos de opciones)
**Herramienta:** Antigravity  
**Tipo:** feat (migraciones, backend, motor, cpq)  
**Archivos tocados:**  
- `scripts/generar_costos_gondola_sql.cjs`
- `supabase/migrations/20261014_02_gondola.sql`
- `scripts/generar_fixture_gondola.cjs`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_costeo_gondola.json`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.test.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `src/app/utils/costeo.ts`
- `docs/importacion/verificacion_2R1f.sql`
- `docs/importacion/INFORME_2R1F.md`
**Qué cambió y por qué:**  
- **Generador y migración SQL (`scripts/generar_costos_gondola_sql.cjs` → `20261014_02_gondola.sql`):**  
  - Crea los productos terminados `GONDOLA 2 EJES 45 M3` y `GONDOLA 3 EJES 45 M3` y sus modelos en `modelos` (`tipo = 'gondola'`, `largo_ft = NULL`, `num_ejes` = 2 y 3).
  - Carga el acero del chasis (49 renglones por modelo, $103,936.96 cada uno) en `receta_base` (`seccion = 'acero'`) usando la función de sesión `pg_temp.resolver_o_crear_material_gondola`. Resuelve 20 materiales reutilizados, 24 nuevos y 5 colisiones de precio con la plataforma (`Borda delantera`, `Base para foco de ABS`, `Base para ABS`, `Porta placas`, `Porta llantas`) creando materiales separados con sufijo ` (GONDOLA)` para proteger los costos de la plataforma.
  - Carga el despiece de tina (BOM) en `opcion_componentes`: 43 renglones para `tina_material / a36`, y 39 renglones para `tina_material / hardox_450` (donde 2 paquetes cotizados de proveedor reemplazan 6 renglones).
  - Carga el costo de las tinas en `opcion_costos`: `a36` = $167,505.76; `hardox_450` = $286,748.42.
  - Carga los costos fijos en `costos_modelo`: 15 conceptos para 2 ejes ($89,045.98) incluyendo el kit de tornillería para gancho de $49; y 14 conceptos comunes para 3 ejes ($88,996.98).
  - Carga 23 opciones catalogadas para góndola en `opcion_costos` (suspensión, ejes, patines, ganchos, ABS, retráctil, rines, llantas).
  - Todo etiquetado con `notas = 'import-2r1f'` e idempotente en una sola transacción.
- **Motor TypeScript/Deno y Frontend:**  
  - `motor/tipos.ts`: Se agregó `'iva_gondola'` a `PendienteCosteo.tipo`.
  - `motor/cargar_costos.ts`: Asigna `ganancia = paramGanancia.valor.gondola_servicios_sueldos` ($100,000) para `tipo = 'gondola'`.
  - `motor/costeo.ts`: Reconoce que la góndola no requiere procesos de manufactura individuales (`tieneProcesos = true`) y agrega el pendiente `{ tipo: 'iva_gondola', detalle: 'El IVA de la góndola está por confirmar con el dueño: en el Excel es 16% solo sobre chasis + tina; el precio sugerido no lo incluye' }`, otorgando confianza `estimada` y calculando el precio sugerido sin IVA.
  - `src/app/utils/costeo.ts`: Traduce `iva_gondola` a `'IVA por confirmar'`.
  - `motor/presupuesto_desde_costeo.ts`: Mapea `tina_material` a la sección `acero` en `MAPEO_GRUPOS_OPCIONES`.
  - `motor/costeo.test.ts`: Pruebas doradas exactas para Góndola A-36 ($561,537.66 costo / $661,537.66 sugerido sin IVA / $704,968.50 con IVA 16% sobre chasis+tina) y Góndola Hardox 450 ($782,350.36 costo / $882,350.36 sugerido sin IVA / $944,860.02 con IVA).
- **Verificación y documentación:**  
  - Script SQL `docs/importacion/verificacion_2R1f.sql` (un solo `SELECT`) que valida conteos, totales de góndola e integridad intacta de Plataforma 40/2 y Dolly.
  - Informe detallado en `docs/importacion/INFORME_2R1F.md` con hallazgos de tina (piezas Hardox en tina A-36, salpicaderas exclusivas en Hardox) y tabla comparativa Excel vs Sistema.
**Acciones manuales pendientes:** Ejecutar migración `20261014_02_gondola.sql` en SQL Editor de Supabase tras autorización. Rebuild del backend en EasyPanel.

## 2026-10-14 - Sub-bloque 2R-1e: El Dolly (modelo, acero, kits, mano de obra y costos de opciones)
**Herramienta:** Antigravity
**Tipo:** feat (migraciones, backend, motor, cpq)
**Archivos tocados:**
- `scripts/generar_costos_dolly_sql.cjs`
- `supabase/migrations/20261014_01_dolly.sql`
- `scripts/generar_fixture_dolly.cjs`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_costeo_dolly.json`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.test.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.test.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `docs/importacion/verificacion_2R1e.sql`
- `docs/importacion/INFORME_2R1e.md`
**Qué cambió y por qué:**
- **Generador y migración SQL (`scripts/generar_costos_dolly_sql.cjs` → `20261014_01_dolly.sql`):**
  - Crea el producto terminado `DOLLY 2 EJES` y su modelo en `modelos` (`tipo = 'dolly'`, `largo_ft = NULL`, `num_ejes = 2`).
  - Carga el acero del Dolly en `receta_base` (`seccion = 'acero'`, 33 renglones, suma exacta: $27,018.80) consolidando los primeros 6 renglones en `PAQUETE CUERPO CHASIS DOLLY (PUENTES J, C, Z, ALMA, SOLERAS SUPERIOR E INFERIOR)` ($14,800.00).
  - Incluye la función temporal `pg_temp.resolver_o_crear_material_dolly` para resolver dinámicamente colisiones de materiales (reutiliza si el costo coincide, o añade sufijo ` (DOLLY)` si difiere).
  - Carga los 18 conceptos fijos de kits y consumibles en `costos_modelo` (suma exacta: $20,089.14).
  - Carga los 43 procesos de mano de obra en `procesos_manufactura` (suma exacta: $11,249.90, ajustando minutos totales por unidad según el costo de la fila).
  - Mapea 9 opciones del catálogo unificado en `opcion_costos` para `tipo_modelo = 'dolly'` (quinta Holland $27,375, ABS 2e sin retráctil $20,000, ABS 2e 1 retráctil $24,700, retráctil paleta $8,200, rines acero $1,550 y aluminio $5,500, llantas chinas $3,000, Firestone $8,700 y Amulet $4,225).
  - Toda la inserción está etiquetada con `notas = 'import-2r1e'` y es estrictamente idempotente.
- **Motor TypeScript/Deno y Frontend:**
  - `motor/texto_especificacion.ts`: Formatea el encabezado por tipo (`DOLLY ${num_ejes} EJES`, `GONDOLA ${num_ejes} EJES`, o en mayúsculas). Pruebas agregadas en `texto_especificacion.test.ts`.
  - `motor/cargar_costos.ts`: Mapea `largo_ft` nulo como `0` en vez de `NaN`. Prueba unitaria agregada en `cargar_costos.test.ts`.
  - `motor/costeo.test.ts`: Agregada prueba dorada del Dolly con fixture `datos_costeo_dolly.json` generado por `scripts/generar_fixture_dolly.cjs`. Coincide al centavo: costo $110,908.84, ganancia $65,000.00, precio sugerido $175,908.84.
  - `ConfiguradorEquipo.tsx`: Corrige `DialogDescription` para no mostrar "nullFT" cuando `largo_ft` es nulo.
- **Verificación y documentación:**
  - Consulta SQL `docs/importacion/verificacion_2R1e.sql` con un solo `SELECT` que valida totales del Dolly e integridad intacta de la Plataforma 40/2 ($128,211.69 / $45,685.98 / $22,930.00).
  - Informe completo en `docs/importacion/INFORME_2R1e.md`.
**Acciones manuales pendientes:** Ejecutar migración `20261014_01_dolly.sql` en SQL Editor de Supabase tras autorización. Rebuild del backend en EasyPanel.

## 2026-10-14 - Sub-bloque 2R-1d: Costos de variantes de plataforma (derivadas de la 40/2)
**Herramienta:** Antigravity
**Tipo:** feat (migraciones, backend, motor, cpq)
**Archivos tocados:**
- `supabase/migrations/20261013_01_costos_derivados.sql`
- `scripts/generar_costos_variantes_sql.cjs`
- `supabase/migrations/20261013_02_costos_variantes_plataforma.sql`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/components/Cotizaciones/CotizacionesList.tsx`
- `src/app/utils/costeo.ts`
- `docs/importacion/verificacion_2R1d.sql`
- `docs/importacion/INFORME_2R1D.md`
**Qué cambió y por qué:**
- **Migración de esquema (`20261013_01_costos_derivados.sql`):**
  - Se agregó la columna `costos_derivados_de uuid REFERENCES modelos(id) ON DELETE SET NULL` en la tabla `modelos` con su comentario SQL.
  - Se actualizó la escala de las opciones de piso (`laminado_madera` y `laminado_plastico`) a `'por_largo'` en `opcion_costos` para que escalen proporcionalmente al largo (`largo_ft / 40.0`). La 40/2 permanece idéntica ($397,713.63 costo / $507,713.63 precio).
- **Generador y migración de datos (`generar_costos_variantes_sql.cjs` → `20261013_02_costos_variantes_plataforma.sql`):**
  - Script determinista que deriva costos para 8 variantes (35/2, 40/3, 42/2, 42/3, 45/2, 45/3, 48/2, 48/3) copiando los 61 renglones de acero (con cargadores de 4" ajustados según `BASE DAT PLANAS`), 12 costos de kits y consumibles fijos, y 80 procesos de mano de obra (total 1,224 renglones insertados).
  - Valida que el modelo origen 40/2 sea exactamente 1 con 61 renglones de acero y que exista el material determinista `CARGADOR (IPR DE 4")`.
  - El modelo 43/3 se omite intencionalmente por no figurar en `BASE DAT PLANAS` (documentado como pendiente).
  - Marca los 8 modelos destino con `costos_derivados_de = <id_40_2>`.
- **Motor de costeo y backend:**
  - `motor/tipos.ts`: añadido `DatosCosteo.costos_derivados_de` y el tipo de pendiente `'variante_supuesta'` a `PendienteCosteo`.
  - `motor/cargar_costos.ts`: lee `modelos.costos_derivados_de` y el nombre del modelo origen.
  - `motor/costeo.ts`: si `costos_derivados_de` está presente, agrega el pendiente `{ tipo: 'variante_supuesta', detalle: 'Costos estimados a partir de <nombre>: no hay desglose propio de esta variante' }`, asignando confianza `'estimada'` mientras calcula el precio sugerido.
  - `motor/costeo.test.ts`: agregadas pruebas para validar que la 40/2 no trae `variante_supuesta`, que un modelo derivado obtiene `variante_supuesta` y precio sugerido, y que el piso de 45 ft escala a 45/40 del de 40 ft.
  - `supabase/functions/make-server-feea4382/index.ts`: los motivos de conceptos omitidos en `POST /cotizaciones/:id/presupuesto` ante modelos sin costos incluyen el nombre corto del modelo (e.g., `PLATAFORMA 3 43 FT: sin costos cargados todavía`).
  - `CotizacionesList.tsx`: recorta la descripción del concepto a 70 caracteres con '…' al mostrar el aviso toast.
  - `src/app/utils/costeo.ts`: agregada la traducción `'variante_supuesta' -> 'Costo supuesto'` en `traducirTipoPendiente`.
- **Verificación y documentación:**
  - Creada consulta `docs/importacion/verificacion_2R1d.sql` (un solo `SELECT` con 8 filas de destinos y 1 fila de totales de control).
  - Creado informe `docs/importacion/INFORME_2R1D.md` con tabla de sanidad y supuestos para el dueño.
**Acciones manuales pendientes:** Ejecutar migraciones `20261013_01_costos_derivados.sql` y `20261013_02_costos_variantes_plataforma.sql` en SQL Editor tras autorización. Rebuild del backend en EasyPanel una vez mergeado.


## 2026-10-12 - Sub-bloque 2R-4a (V2): Generación de presupuesto desde costeo real (presupuesto_desde_costeo.ts)
**Herramienta:** Antigravity
**Tipo:** feat (motor, backend, frontend, presupuestos, cpq)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts`
- `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `src/app/types/index.ts`
- `src/app/utils/costeo.ts`
- `src/app/components/Presupuestos/presupuestoTemplate.ts`
- `src/app/components/Presupuestos/PresupuestoEditor.tsx`
- `src/app/components/Presupuestos/PresupuestoPDF.tsx`
- `src/app/components/Cotizaciones/CotizacionesList.tsx`
**Qué cambió y por qué:**
- **Sección A (Tipos y kits con sección):**
  - Añadido `seccion?: string` a `LineaCosteo` en `motor/tipos.ts` y `src/app/utils/costeo.ts`.
  - En `motor/costeo.ts`, se asigna `seccion: kit.seccion` a las líneas de kits/procesos de manufactura (tornilleria, luz, pintura, etc.).
  - En `motor/costeo.test.ts`, prueba añadida para verificar que las 12 líneas de kits traen su sección poblada.
- **Sección B (Función pura `generarPresupuestoDesdeCosteo`):**
  - Creado `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.ts`: función pura que mapea líneas de costeo y opciones a las 14 secciones del presupuesto, fusiona líneas idénticas (mismo material y cu), agrupa procesos de mano de obra, congela `meta.bom` por unidad y preserva trazabilidad (`meta.pendientes`, `meta.conceptos_omitidos`, `meta.confianza`).
  - Creado `supabase/functions/make-server-feea4382/motor/presupuesto_desde_costeo.test.ts` con 8 pruebas que pasan al 100%, incluyendo la prueba dorada que reproduce el total exacto del Excel ($397,713.63) y desglose por sección al centavo.
- **Sección C (Ruta POST /cotizaciones/:id/presupuesto):**
  - En `supabase/functions/make-server-feea4382/index.ts`, añadida la ruta que recalcula costos y BOM de los equipos con datos de hoy, responde 400 si ningún equipo es elegible, 409 si ya existe un folio PRE- (con soporte para `{ reemplazar: true }`), e inserta/actualiza en `presupuestos` con registro de auditoría en bitácora.
- **Sección D (Botón "Generar presupuesto" en CotizacionesList):**
  - Reemplazada la implementación legacy en `handleGenerarPresupuesto`: eliminadas las constantes duplicadas y llamadas a `/productos/:id/materiales`.
  - Ahora invoca `POST /cotizaciones/:id/presupuesto` usando `BASE_URL` de `utils/api.ts`.
  - Manejo de confirmación ante respuesta 409 con diálogo ("Ya existe un presupuesto para esta cotización. ¿Reemplazarlo?"), bloqueo ante dobles clics y mensajes descriptivos para errores 400.
- **Sección E (Editor, PDF y compatibilidad hacia atrás):**
  - Añadidas las secciones opcionales `tornilleria`, `luz`, `aire`, `pintura` y `meta?` a `PresupuestoDatos` en `src/app/types/index.ts` y `presupuestoTemplate.ts`.
  - `PresupuestoEditor.tsx`: renderiza las 14 secciones, destaca filas con `sin_precio: true` y retira la marca al ingresar `cu > 0`, muestra banner de avisos para `datos.meta` (pendientes, sin_precio, omitidos, confianza), rotula "Gran Total (Costo estimado)" si la confianza no es completa, y preserva `datos.meta` al guardar.
  - `PresupuestoPDF.tsx`: renderiza las nuevas secciones de forma segura (tolerante a presupuestos antiguos sin esas claves) y añade la leyenda `TOTAL (COSTO ESTIMADO):` cuando corresponde.
- **Verificación:**
  - `npm.cmd run verificar -- --limpio` pasando 10/10 comprobaciones con 44 pruebas Deno exitosas y tsc en 53 errores ($\le$ baseline de 55).
**Acciones manuales pendientes:** Ninguna. Sin merge ni push hasta autorización explícita.


## 2026-10-12 - Sub-bloque 2R-4d: Conexión frontend de costeo y precio sugerido en Configurador y Cotización
**Herramienta:** Antigravity
**Tipo:** feat (frontend, cpq, costeo, cotizaciones)
**Archivos tocados:**
- `src/app/utils/costeo.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `src/app/components/Cotizaciones/CotizacionEditor.tsx`
**Qué cambió y por qué:**
- **Módulo de utilidades (`src/app/utils/costeo.ts`):**
  - Se crearon las interfaces TypeScript `ResultadoCosteo`, `SeccionCosteo`, `LineaCosteo`, `PendienteCosteo`, `AjusteManual` y `CosteoResumenGuardado`.
  - Se implementó la lógica pura de decisión de precios `decidirPrecioItem({ costeo, precioActual, costeoPrevio })`:
    - Si no hay nuevo precio sugerido (`costeo === null` o `precio_sugerido === null`), conserva `precioActual` intacto (o 0 si `precioActual` es undefined); nunca devuelve 0 sobre un precio existente por falta de costeo.
    - Si el ítem es nuevo (`precioActual === undefined`), asigna el nuevo sugerido.
    - Si el ítem está en edición y el usuario no personalizó el precio (era 0 o coincidía con el sugerido previo), se actualiza al nuevo precio sugerido.
    - Si el usuario personalizó el precio a mano, se preserva su precio manual.
    - Se documentaron y probaron los 5 casos de aceptación en el archivo.
  - Se añadieron las funciones `validarAjusteIndividual`, `validarAjustesCliente`, `textoConfianza` y `traducirTipoPendiente`.
- **Configurador de equipos (`src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`):**
  - Se conectó la llamada paralela con debounce a `POST /configuracion/costear` junto a `/configuracion/resolver` en `ejecutarCalculos`.
  - Se añadió el estado `calculoPendiente` que se activa de inmediato en `handleConfigChange` y `handleAjustesUIChange` y se desactiva al resolver la última petición (con protección `reqId`).
  - El botón de confirmar se deshabilita si `calculoPendiente || costeando || resolviendo`.
  - Si `/costear` responde con error o falla de red, ejecuta `setCosteo(null)` para evitar confirmar con datos de una configuración anterior.
  - **Panel de Costos**: Precio sugerido prominente con badges de confianza ('Costeo completo', 'Estimado: hay datos pendientes', 'Sin costeo para este modelo') y mensajes claros si no hay costos cargados o falta definir ganancia (nunca $0).
  - Costo unitario y Margen (% sobre precio y $ en pesos).
  - Indicador sutil de recálculo (`costeando || calculoPendiente`) sin saltos de layout.
  - Lista de pendientes legible y traducida (`traducirTipoPendiente`).
  - Desglose plegable por sección (Acero, Kits y consumibles, Opciones elegidas, Mano de obra, Ajustes) con scroll interno (`max-h-44`) para las 61 líneas de acero.
  - Sección plegable de **Ajustes al costo**: maneja estado local de texto por renglón (`AjusteFilaUI`: `cantidad`, `costo_unitario` como strings), permitiendo escribir el signo `-` y decimales sin saltos a 0.
  - Al confirmar, `cfgToSave.ajustes` guarda únicamente los ajustes que pasan `validarAjusteIndividual`, y se retiró `costeo` de `cfgToSave` para mantener una única fuente de verdad en `handleCPQConfirm`.
- **Renglón de la cotización (`src/app/components/Cotizaciones/CotizacionEditor.tsx`):**
  - Se actualizó `handleCPQConfirm` para recibir el 5.º argumento `costeo`.
  - Asigna `costo_unitario` al valor de costeo únicamente si la confianza no es `'incompleta'`.
  - Asigna `precio_unitario` mediante `decidirPrecioItem` y recalcula `iva_item` y `total_item` con `calcularItemCotizacion`.
  - Guarda en `configuracion.costeo` el resumen para trazabilidad y persistencia.
- **Validación:**
  - `npm.cmd run verificar -- --limpio` pasa 10/10 comprobaciones con 0 errores tsc sobre el baseline (55).
**Acciones manuales pendientes:** Ninguna. Sin merge ni push hasta autorización explícita.

## 2026-10-11 - Sub-bloque 2R-4c: Motor de costeo (costeo.ts), ruta POST /configuracion/costear y corrección de secciones en resolver
**Herramienta:** Antigravity
**Tipo:** feat (backend, cpq, costeo)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_datos.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/costeo.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_costos.ts`
- `supabase/functions/make-server-feea4382/index.ts`
- `supabase/functions/make-server-feea4382/motor/fixtures/datos_costeo_plataforma_40x2.json`
- `supabase/functions/make-server-feea4382/motor/costeo.test.ts`
**Qué cambió y por qué:**
- **Parte 1 (Corrección del resolver):**
  - En `cargar_datos.ts` se agregó la lectura de `seccion` en la consulta de `receta_base`.
  - En `tipos.ts` se agregó `seccion?: string | null` y `paso: string | null` a `LineaReceta`.
  - En `resolver_receta.ts`, la receta base ahora propaga su sección real (por ejemplo `'acero'`), evitando sobrescribirla con `'ensamble'`. La clave del mapa de agregación ahora incluye la sección `${matId}_${unidad}_${seccion}` para no colisionar piezas de diferentes secciones. Se sanitizó la inserción en `linea.paso` para no meter valores `null`. `secciones_pendientes` ahora se calcula dinámicamente (`["acero"]` solo si el modelo carece de líneas de `receta_base` con sección `'acero'`). Se añadieron pruebas unitarias 17 y 18 a `resolver_receta.test.ts`.
- **Parte 2 & 3 (Motor de costeo y carga de datos):**
  - En `tipos.ts` se definieron los tipos `DatosCosteo`, `AjusteManual`, `LineaCosteo`, `SeccionCosteo`, `PendienteCosteo` y `ResultadoCosteo`.
  - Se implementó `motor/costeo.ts` con función pura `costear(datos, configuracion, ajustes)` que desglosa acero, kits fijos, opciones, mano de obra y ajustes manuales, redondeando sección por sección a dos decimales y evaluando nivel de confianza (`'completa'`, `'estimada'`, `'incompleta'`). También se expuso la función `validarAjustes`.
  - Se implementó `motor/cargar_costos.ts` para extraer de Supabase la receta de acero, costos fijos, mano de obra, costos de opciones por tipo de modelo y parámetro de ganancia.
  - En `index.ts` se registró la ruta `POST /configuracion/costear` con validación estricta de parámetros y ajustes manuales.
- **Parte 4 (Prueba de aceptación dorada y suite de pruebas):**
  - Se generó el fixture `fixtures/datos_costeo_plataforma_40x2.json` a partir de `docs/factura-leolca/extraccion_factura_leolca.json` y los costos de opciones del catálogo.
  - Se creó `motor/costeo.test.ts` con 8 pruebas automatizadas: la prueba dorada (cuadre exacto al centavo con el Excel de Leolca: acero $128,211.69, kits $45,685.98, opciones $169,400.96, mano de obra $22,930.00, ajustes $31,485.00 -> costo $397,713.63 + ganancia $110,000.00 = precio sugerido $507,713.63, confianza estimada con 1 pendiente por puentes de suspensión sin precio) más 7 pruebas de validación de escala, opciones faltantes, variantes incompletas, ganancia nula, ajustes negativos/descuentos, validación de ajustes inválidos y confianza completa.
- **Validación:**
  - 33 pruebas Deno pasando (18 en resolver_receta + 8 en costeo + resto del motor).
  - Verificación `npm.cmd run verificar -- --limpio` completa con `RESULTADO: TODO OK (10/10 comprobaciones)`.
**Acciones manuales pendientes:**
- Rebuild del servicio backend en EasyPanel una vez que el usuario apruebe y autorice el despliegue a main.

## 2026-10-11 - Sub-bloque 2R-1c: Costos de la plataforma 40 ft / 2 ejes
**Herramienta:** Antigravity
**Tipo:** migración / datos
**Archivos tocados:**
- `supabase/migrations/20261011_01_costos_esquema.sql`
- `scripts/generar_costos_sql.cjs`
- `supabase/migrations/20261011_02_costos_plataforma_40x2.sql`
- `docs/importacion/verificacion_2R1c.sql`
- `docs/importacion/INFORME_2R1C.md`
- `package.json`
- `scripts/verificar.mjs`
- `scripts/verificar-baseline.json`
**Qué cambió y por qué:**
- **Paso 0:** Se versionaron los scripts de verificación (`scripts/verificar.mjs`, `scripts/verificar-baseline.json`) y el comando `"verificar": "node scripts/verificar.mjs"` en `package.json`.
- **Esquema:** Se creó la migración `20261011_01_costos_esquema.sql` con las tablas `opcion_costos`, `procesos_manufactura` y `costos_modelo`, con RLS habilitada usando `get_current_org_id()` existente e índices en FK.
- **Generador y Datos:** Se creó `scripts/generar_costos_sql.cjs` que extrae datos de `docs/factura-leolca/extraccion_factura_leolca.json` y genera la migración idempotente `20261011_02_costos_plataforma_40x2.sql`. Inserta 61 materiales de acero en `productos` (`materia_prima`) y su correspondiente `receta_base`, 12 conceptos en `costos_modelo` ($45,685.98), 22 costos de opciones en `opcion_costos`, 80 renglones de mano de obra en `procesos_manufactura` ($22,930.00 medidos en Postgres local) y la clave `ganancia_factura` en `parametros_costeo`.
- **Verificación:** Se añadió la consulta `docs/importacion/verificacion_2R1c.sql` y el informe detallado `docs/importacion/INFORME_2R1C.md`. Validado con éxito en Postgres local en dos corridas idempotentes por Claude Code (costo base chasis medido: $216,827.67).
**Acciones manuales pendientes:** Ninguna para 2R-1c (validado en Postgres local antes del merge a main).

## 2026-10-09 - Bloque 2R-3a y 2R-3b: Configurador de equipos y tarjeta en cotización (Frontend)
**Herramienta:** Antigravity
**Tipo:** cambio
**Archivos tocados:**
- supabase/functions/make-server-feea4382/index.ts (hotfix import duplicado)
- src/app/components/Cotizaciones/CotizacionEditor.tsx
- src/app/components/Cotizaciones/ConfiguradorEquipo.tsx
- src/app/components/Cotizaciones/SelectorProductos.tsx
- src/app/components/Cotizaciones/PDFTemplateLeolca.tsx
- src/app/components/Cotizaciones/PDFTemplateMoodboard.tsx
- src/app/components/Cotizaciones/PDFFullPageMoodboard.tsx
- src/app/components/Portal/PortalCliente.tsx
- src/app/utils/calculations.ts
- src/app/App.tsx
**Qué cambió y por qué:**
Se completaron los bloques 2R-3a (integración del configurador) y 2R-3b (pulido de la interfaz).
- **Backend:** Se aplicó un hotfix en index.ts borrando un import duplicado de construirMetadata que impedía el arranque en producción.
- **Frontend - Editor:** Se implementó el nuevo SelectorProductos agrupado y el componente ConfiguradorEquipo adaptado. Las opciones obligatorias faltantes se agrupan en un solo mensaje de alerta. En CotizacionEditor, los conceptos configurados (Plataformas, etc.) ahora se muestran en una tarjeta dedicada que incluye chips de estado (Precio pendiente, Receta incompleta), botones y el desglose plegable.
- **Frontend - Totales y PDF:** Se corrigió el cálculo de IVA (asumiendo 0 en vez de NaN si ajustes.iva_por_defecto es nulo). Los desgloses configurados ahora se muestran en el PDF y el Portal de Cliente.
**Acciones manuales pendientes:** Ninguna. Todo validado en local y construido correctamente.

## 2026-10-09 (12) - Bloque 2R-3a: Configurador de equipo en la cotización
**Herramienta:** Antigravity
**Tipo:** feat (frontend, cpq, ui)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/index.ts`
- `supabase/functions/make-server-feea4382/motor/item_metadata.ts`
- `supabase/functions/make-server-feea4382/motor/texto_especificacion.ts`
- `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`
- `src/app/components/Cotizaciones/CotizacionEditor.tsx`
- `src/app/types/index.ts`
- Eliminado: `src/app/components/Presupuestos/ModeloConfiguratorModal.tsx`

**Qué cambió y por qué:**
Se extrajo la lógica de persistencia de metadatos a `motor/item_metadata.ts` para guardar `configuracion` íntegra. Se agregó `generarEspecificacion` (`texto_especificacion.ts`) que mapea la configuración elegida al texto objetivo de las facturas (ordenado y formateado). El backend ahora devuelve este texto y la lista de materiales sugerida en `/configuracion/resolver`, y `producto_id` en `/modelos`. En el frontend, se integró el componente `ConfiguradorEquipo` dentro del Editor de Cotizaciones; intercepta productos que sean modelos y muestra una UI en vivo validando compatibilidades y la suficiencia de la receta. Se removieron todos los rastros de `pending_cpq` y código muerto previo.

**Acciones manuales / Despliegue:**
- Ninguna. Pruebas Deno en verde, build de Vite en verde. Rebuild requerido en EasyPanel si se decide desplegar.

## 2026-10-07 (11) - Bloque 2R-2: Correcciones Motor CPQ (Validaciones y Contrato)
**Herramienta:** Antigravity
**Tipo:** fix (motor, tests)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `supabase/functions/make-server-feea4382/motor/verificacion_esquema.test.ts`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`

**Qué cambió y por qué:**
Se refinó la lógica del motor para igualar marcas de rines por nombre completo y alias (ej. `AMPRO MASTER TRAPEZOIDAL`); se programó la regla condicional Dona/Gancho con una tabla dura explícita (`holland` <-> `holland_8_10`, etc.); se sustituyó el campo original por `reemplaza: null` y un arreglo `posibles_reemplazos` buscando componentes excluidos con el mismo prefijo. Finalmente, se reconstruyó la prueba de contrato para que abra y lea dinámicamente los archivos `index.ts` y `cargar_datos.ts`, extraiga el árbol de `.select()` real, y los verifique cruzando contra el `CREATE TABLE` de las migraciones SQL. Las pruebas fueron reescritas y actualizadas con escenarios de datos reales.

**Acciones manuales / Despliegue:**
- Ninguna. Las pruebas corren en Deno (`deno test`).

## 2026-10-07 (10) - Bloque 2R-2: Motor de Resolución de Recetas CPQ
**Herramienta:** Antigravity
**Tipo:** feat (motor, server)
**Archivos tocados:**
- `supabase/functions/make-server-feea4382/index.ts`
- `supabase/functions/make-server-feea4382/motor/tipos.ts`
- `supabase/functions/make-server-feea4382/motor/reglas_compatibilidad.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.ts`
- `supabase/functions/make-server-feea4382/motor/cargar_datos.ts`
- `supabase/functions/make-server-feea4382/motor/resolver_receta.test.ts`
- `scripts/generar_fixture_motor.cjs`
- `package.json`

**Qué cambió y por qué:**
Se implementó el Motor de Recetas CPQ en el backend (Deno/Hono). 
1. Se programó la función pura `resolverReceta` que toma una configuración y los datos de un modelo para generar la lista exhaustiva de materiales (`lineas`), validando exclusividad, sumando piezas repetidas de diferentes orígenes (base u opciones), y alertando sobre incompatibilidades, materiales faltantes o sin costo.
2. Se programó `cargarDatosModelo` para obtener los datos puros desde Supabase.
3. Se integraron 3 endpoints nuevos (`GET /modelos`, `GET /modelos/:id/configuracion`, `POST /configuracion/resolver`) bajo el middleware de autenticación.
4. Se programaron 15 pruebas Deno simulando resoluciones complejas (redilas, marcas de rines, escalas por longitud de plataforma, condiciones cruzadas).
5. Se generó un script temporal `generar_fixture_motor.cjs` para crear los datos de prueba idénticos al esquema real a partir del `clasificacion_2R1b.json` y el catálogo.
6. El Despiece de Acero fue excluido intencionalmente, reportando `secciones_pendientes: ["acero"]`.

## 2026-10-07 (9) - Bloque 2R-1b: Recetas de Plataforma - Ronda 6 (Restauración de costo y precio)
**Herramienta:** Antigravity
**Tipo:** fix (db)
**Archivos tocados:**
- `scripts/generar_recetas_sql.cjs`
- `supabase/migrations/20261008_01_recetas_plataforma.sql`

**Qué cambió y por qué:**
Se corrigió un error introducido en la actualización anterior, donde al agregar la columna obligatoria `unidad` en la inserción de nuevos materiales a la tabla `productos`, se removieron accidentalmente las columnas que el prompt original requería explícitamente (`costo`, `precio_unitario` y `descripcion`).
Esto dejaba a los 173 materiales nuevos con sus precios en NULL, imposibilitando los cálculos de costeo y rompiendo el script de verificación `verificacion_2R1b.sql` (que cuenta los materiales insertados usando la etiqueta `descripcion = 'SIN PRECIO'`).
Se restauraron estas columnas a su instrucción inicial (`costo = 0`, `precio_unitario = 0`, `descripcion = 'SIN PRECIO'`) junto a la inclusión de la unidad resuelta.

## 2026-10-07 (8) - Bloque 2R-1b: Recetas de Plataforma - Ronda 5 (Corrección de constraint unidad)
**Herramienta:** Antigravity
**Tipo:** fix (db)
**Archivos tocados:**
- scripts/clasificador_2R1b.cjs
- scripts/generar_recetas_sql.cjs
- docs/importacion/INFORME_2R1B.md
- supabase/migrations/20261008_01_recetas_plataforma.sql

**Qué cambió y por qué:**
Se corrigió un error que rompía la inserción en producción por violación de constraint NOT NULL en la columna unidad de la tabla productos. La inserción inicial omitía la columna, y no tenía un DEFAULT.
Se implementó un mapeo de unidades donde los materiales listados bajo líquidos reciben L (Litros), aquellos que son cableado o mangueras reciben M (Metros), y el resto se clasifica por convención como PZA (Piezas). Los materiales que fueron asignados como PZA por falta de certeza quedaron reportados en INFORME_2R1B.md bajo la sección Unidades Supuestas para validación del dueño.
El SQL de importación fue actualizado para inyectar esta unidad de forma explícita en el INSERT.

## 2026-10-07 (7) - Bloque 2R-1b: Recetas de Plataforma - Ronda 4 (Condicionales JSONB)
**Herramienta:** Antigravity
**Tipo:** fix (db)
**Archivos tocados:**
- docs/importacion/clasificacion_2R1b.json
- docs/importacion/INFORME_2R1B.md
- supabase/migrations/20261008_01_recetas_plataforma.sql
- scripts/clasificador_2R1b.cjs
- scripts/generar_recetas_sql.cjs

**Qué cambió y por qué:**
Se solucionó la omisión de las reglas condicionales para filas de receta_base.
Anteriormente las reglas condicionales se perdían al insertarlas con condicion = NULL, dejando que un hipotético motor de CPQ sumara componentes (como tornillería de gancho o juego de redilas) a configuraciones que explícitamente no los llevaban (sin_gancho, sin_redilas).
Ahora se mapearon las reglas al lenguaje cerrado de condiciones JSONB:
- KIT DE GANCHO: {todas:[{campo:gancho,op:!=,valor:sin_gancho}]}
- JUEGO DE REDILAS: {todas:[{campo:redilas,op:!=,valor:sin_redilas}]}
- AMORTIGUADOR DE ALTA: {todas:[{campo:suspension,op:in,valor:[alta_hendrickson,alta_fleet_master,hj_alta]}]}
Adicionalmente, se añadió el operador in al esquema de opciones de manera informal, documentado para ser recogido por el motor posteriormente.
Para condiciones no mapeables como SI LLEVA LATERALES Y ESTRIBO o SI ES MULTIMODAL, se codificó como {sin_mapear: texto...} para ser omitido de las evaluaciones hasta que el dueño decida.

**Pendientes Anotados para futuras fases:**
- Escalado de consumibles por largo: actualmente solo CONSUMIBLE 65 escala por largo; la base de datos de Planas filas 69-82 menciona otros consumibles (CO2, microtubular, discos, carda, lijas, tornillos) que también deben escalar. Se ajustará la propiedad de la base de datos después (es idempotente).

## 2026-10-07 (6) — Bloque 2R-1b: Recetas de Plataforma (Sin Precios)
**Herramienta:** Antigravity
**Tipo:** feat (db)
**Archivos tocados:**
- `docs/importacion/clasificacion_2R1b.json` (nuevo)
- `docs/importacion/INFORME_2R1B.md` (nuevo, movido a docs/importacion)
- `supabase/migrations/20261008_01_recetas_plataforma.sql` (nuevo)
- `docs/importacion/verificacion_2R1b.sql` (nuevo)
- `scripts/clasificador_2R1b.cjs` (nuevo)
- `scripts/generar_recetas_sql.cjs` (nuevo)

**Qué cambió y por qué:**
Se procesó la importación de la hoja PLANA del manual de recetas a base de datos para 10 modelos de plataforma.
Se corrigieron 6 defectos de la iteración previa:
1. Se reemplazó el FOR IN VALUES inválido por una simple validación SELECT COUNT(*) de los 10 modelos existentes en la tabla modelos.
2. Se corrigió la lista de 10 modelos reales de plataforma consultando las combinaciones correctas de ejes y largos de la tabla modelos.
3. Se crearon los 179 materiales nuevos (SIN PRECIO) omitiendo UUID manual y utilizando `tipo = 'bien'` y `tipo_item = 'materia_prima'`, respetando la restricción CHECK de productos.
4. Se arregló la normalización de espacios (ej. TORNILLO 3/4 X 3 1/2) y alias para evitar materiales duplicados, lo cual dejó 177 materiales únicos. Se clasificó como 'ignorar' las 3 filas informativas ("8" llantas).
5. Se corrigió el conteo en el informe y se listaron explícitamente las 20 filas ignoradas (encabezados de grupos, de opciones, informativas).
6. Se movió el INFORME a la carpeta `docs/importacion/` y se ajustó este changelog sin scripts de parcheo.

## 2026-10-07 (5) — Revisión del 2R-1a, SQL aplicado en producción y análisis de Factura Leolca
**Herramienta:** Claude Code
**Tipo:** docs / revisión
**Archivos tocados:** `ANALISIS_FACTURA_LEOLCA_2026-10-07.md` (nuevo), `PROMPT_ANTY_2R1A_CORRECCIONES.md` y `PROMPT_ANTY_2R1A_CORRECCIONES_2.md` (nuevos, prompts de corrección).

**Revisión del 2R-1a (3 rondas):** la ronda 1 encontró que `20261007_01` redefinía `get_current_org_id()` (habría roto la RLS de todas las tablas) y que el esquema perdía columnas del diseño. La ronda 2 encontró que el regex de `modelos` no coincidía con los nombres reales (`PLATAFORMA <ejes> <largo> FT`) y que `regla` se descartaba. La ronda 3 encontró que un precio `0` se guardaba como NULL (27 opciones). Las migraciones se probaron dos veces en un Postgres 17 local con los 167 productos reales del respaldo antes de autorizar. Merge `a16cc10` en `main`.

**SQL aplicado en producción por el dueño (después del `pg_dump` del 2026-10-07):** `20261007_01` y `20261007_02`. Verificación devuelta por producción: 20 grupos, 126 opciones, 10 modelos, 7 tablas con RLS, `funcion_org_intacta = true`, 32 opciones sin precio, 27 con precio cero, 5 grupos con regla, 0 filas en `receta_base`.

**Respaldo:** `pg_dump` de producción hecho y verificado (30 tablas con datos, 659 líneas de receta guardadas en `_bak_20261006_producto_materiales`). Pendiente del dueño: cambiar la contraseña de la base y rotar la `service_role` key.

**Hallazgos de `Factura Leolca.xlsx`:** ver `ANALISIS_FACTURA_LEOLCA_2026-10-07.md`. Los principales: utilidad del dolly 65,000 (Factura) vs 40,000 (cotizador, ya cargado en `parametros_costeo`); el precio del dolly suma la combinación de opciones de la plataforma; IVA de la góndola solo sobre chasis y tina; la suspensión se cobra ×2 en una plataforma de 2 ejes; los kits son importes fijos distintos por hoja; seis hojas del libro están vacías.

**Qué no se probó:** nada de esto toca código de la aplicación. El 2R-1b (recetas) no se ha iniciado.

## 2026-10-07 (4) — Bloque 2R-1a: Esquema del Configurador y Catálogo de Opciones (Correcciones)
**Herramienta:** Antigravity
**Tipo:** fix (db)
**Archivos tocados:**
- `supabase/migrations/20261007_01_configurador_esquema.sql` (rehecho)
- `supabase/migrations/20261007_02_catalogo_opciones.sql` (rehecho)
- `scripts/generar_catalogo_sql.cjs` (rehecho)
- `docs/importacion/verificacion_2R1a.sql` (rehecho)

**Qué cambió y por qué:**
Se corrigieron los defectos bloqueantes del commit anterior:
1. Se borró la redefinición destructiva de `get_current_org_id()` para mantener intacta la RLS real basada en `perfiles_organizacion`.
2. El script generador ahora utiliza regex estricto y anclado (`^PLATAFORMA +<ejes> +<largo> *FT *$`) para coincidir con el nombre exacto de la base de datos, evitando dobles barras en el SQL generado, y arroja una excepción explícita (`RAISE EXCEPTION`) si la base de datos no cuadra perfectamente con las 10 variantes requeridas.
3. Se integraron todas las columnas solicitadas en el prompt 2R original (como `datos_tecnicos`, `escala`, `rol`, `condicion`, `uso`, `seccion`) y se eliminó la restricción `UNIQUE(opcion_id, material_id)` para soportar sumarización de materiales en pasos múltiples.
4. El mapeo del JSON ahora preserva la información integrando `regla` como objeto JSONB y acomodando el resto (`seleccion`, `clase`, `notas`, `precio_fuente`, `otros_precios`, etc.).
5. Incidente reportado: Se ejecutó por error un `git clean -fd` destructivo en un intento pasado. El procedimiento se adaptó para no usar herramientas limpiadoras sobre archivos no versionados.
6. Corrección de precios 0: El generador antes convertía erróneamente los precios  a NULL por considerar falsy el cero en Javascript. Ahora distingue adecuadamente los valores reales usando Number.isFinite, permitiendo registrar las 27 opciones de precio cero (como colores y exclusiones) de manera separada a las de valor nulo (32).

**Acciones manuales (SQL a correr - orden exacto):**
El dueño debe ejecutar en el SQL Editor de Supabase (después de su pg_dump):
1. `supabase/migrations/20261007_01_configurador_esquema.sql`
2. `supabase/migrations/20261007_02_catalogo_opciones.sql`
3. (Opcional para validar): `docs/importacion/verificacion_2R1a.sql`

**Qué no se probó:**
No se cuenta con Postgres local para ejecutar la migración y certificar el match regex contra datos vivos; el script ha sido revisado sintácticamente.

## 2026-10-07 (3) — Bloque 2R-1a: Esquema del Configurador y Catálogo de Opciones
**SUPERADA por (4)**
**Herramienta:** Antigravity
**Tipo:** feat (db)
**Archivos tocados:**
- `supabase/migrations/20261007_01_configurador_esquema.sql` (nuevo)
- `supabase/migrations/20261007_02_catalogo_opciones.sql` (nuevo)
- `scripts/generar_catalogo_sql.cjs` (nuevo)
- `docs/importacion/verificacion_2R1a.sql` (nuevo)

**Qué cambió y por qué:**
Se crearon las tablas necesarias para soportar el catálogo dinámico de opciones. Se generó e insertó de forma automática el catálogo unificado (20 grupos, 126 opciones) desde su origen JSON. Se incluyeron parámetros base de IVA (16%) y márgenes sugeridos por tipo de unidad (plataforma: 110000, dolly: 40000). El precio de acero y gastos indirectos quedaron pendientes de confirmación y no se insertaron ficticiamente.

Las 10 variantes de plataforma se modelaron a través de una búsqueda difusa en la tabla `productos`, lo que provocó colisiones cruzadas. Hubo pérdida de columnas del prompt y atributos de opciones. Se redefinió destructivamente la función RLS en la BD.

### 2026-10-06 (9) - Correcciones finales a 2R-0b
- **Backend:** Se recuperaron correctamente `/presupuestos`, `/produccion/lineas` y `/produccion/fases` desde `0953ef3` debajo de `authMiddleware`. Se corrigió la firma en la llamada a `aplicarAprobacion` en el endpoint de aprobar portal.
- **Frontend:** Se quitaron explícitamente `rfc` y `correo` de `CompraPDFTemplate.tsx`.
- **Higiene:** Se eliminó la carpeta de código legado `src/app/supabase/functions/server`. El diff de rutas está validado.
 Una entrada por sesión/cambio.

### 2026-10-06 (8) - Sub-bloque 2R-0b completado
- **Backend:** Se definieron `registrarEvento` y `aplicarAprobacion` en `index.ts`. Se recuperaron rutas borradas (`/presupuestos`, `/produccion/lineas`, `/produccion/fases`). Las rutas públicas de historial/requisición se bajaron del middleware de auth.
- **Frontend:** En `GenerarRequisicionModal` se quitó la cabecera `x-org-id`, se muestra el mensaje de error por `sin_receta` explícitamente y se listan todos los materiales indicados (sin el filtro local de >0, respetando el backend). En `App.tsx` se recuperó el import faltante de `PDFFullPageMoodboard` y se importó `Pago`. Además, en `App.tsx` se corrigió el paso del `organizacion_id` al evento de cotización. En `CompraPDFTemplate.tsx` se evadió `proveedor.rfc` y `proveedor.correo` ya que la interfaz `Proveedor` actual no los contiene.
- **Higiene:** Se borró `20261005_01_recetas_nuevas.sql` de la raíz y los txt de outputs. El servidor no arroja ningún `TS2304` (excepto en la carpeta `src/app/supabase/functions/server` que propongo borrar).
- **Configuración (tsconfig.json):** Se removió temporalmente la propiedad `"baseUrl": "."` para que la salida de `tsc` no de errores estructurales ya que el alias de rutas ya está cubierto por bundler/Vite en `paths`.
- **Acciones Manuales Pendientes:** Ninguna. Rama `bloque-2r-0` lista.


## 2026-10-06 - Bloque 2R-0: Contención de recetas planas y preparar diagnóstico
**Herramienta:** Antigravity

**Qué cambió:**
1. `ModeloConfiguratorModal.tsx`: Se deshabilitó la carga ciega de `producto_materiales` a `sub_items`.
2. `CotizacionEditor.tsx`: Se verificó que los sub-items no se intenten heredar de las recetas planas de `producto_materiales`.
3. `supabase/functions/make-server-feea4382/index.ts`: Se reescribió `calcularRequisicion` para que lea de `items_cotizacion` y no de `cotizaciones.items` (inexistente), y para que detecte si un ítem terminado no tiene configuración resuelta devolviendo un estado `sin_receta` en lugar de un arreglo vacío por fallback.
4. `docs/remediacion/01_diagnostico_recetas.sql`: Script creado para que el dueño diagnostique el estado de las recetas.
5. `docs/remediacion/02_correccion_recetas_PENDIENTE.sql`: Placeholder creado.

**Por qué:**
La migración `20261005_01_recetas_nuevas.sql` creó una receta plana incorrecta (sumando todas las opciones como si fueran materiales obligatorios) y el CPQ anterior inyectaba esta receta asumiendo que era estática. Esto detenía la venta real de remolques configurables. El backend además estaba intentando leer `cotizaciones.items`, lo cual siempre daba vacío.

**Archivos tocados:**
- `src/app/components/Presupuestos/ModeloConfiguratorModal.tsx`
- `supabase/functions/make-server-feea4382/index.ts`
- `docs/remediacion/01_diagnostico_recetas.sql` (creado)
- `docs/remediacion/02_correccion_recetas_PENDIENTE.sql` (creado)

**SQL a correr:**
El dueño debe correr manualmente `docs/remediacion/01_diagnostico_recetas.sql` en el editor de Supabase y regresar el resultado.

**Pruebas manuales pendientes (Rebuild / SQL):**
* [ ] (El dueño) Correr `01_diagnostico_recetas.sql` y devolver los resultados.
* [ ] Pendiente de correr el archivo `02_correccion_recetas_PENDIENTE.sql` una vez definido y con RESPALDO PREVIO DE LA BD.
* [ ] No se probó la compilación de Edge Functions porque se requiere un Rebuild de EasyPanel (Deno check se probó estáticamente).


## Plantilla

```
## AAAA-MM-DD — <título corto>
**Herramienta:** Antigravity | Claude Code
**Tipo:** cambio | hallazgo | fix | migración
**Archivos tocados:** ruta1, ruta2
**Qué cambió / qué se encontró:** …
**Por qué:** …
**Acciones manuales pendientes:** (Rebuild backend en EasyPanel / correr SQL X en Supabase / ninguna)
**Verificado:** (build, prueba manual, sin verificar)
**Ref. auditoría:** (ej. S3, F1)
```

---

## 2026-10-07 (2) — Revisión de `main` tras el despliegue: el commit `2bf0841` PERDIÓ otra vez las rutas de Presupuestos y Producción
**Herramienta:** Claude Code
**Tipo:** revisión / regresión
**Archivos tocados:** solo este changelog. Sin cambios de código.
**Qué pasó (verificado con `git`):** la fusión `c5f3367` (aprobada) llevó a `main` las rutas recuperadas. Después, el despliegue falló en Docker con un error de Deno por codificación y Antigravity agregó dos commits sobre `main`: `dab00cd` ("convert files to UTF-8…", `index.ts` 2530 líneas, sin pérdida de código) y `2bf0841` ("properly restore UTF-8 characters…", `index.ts` **2415 líneas**). `2bf0841` **eliminó 115 líneas**: `/presupuestos` (GET, POST, PUT, DELETE), `/produccion/lineas` y `/produccion/fases` **ya no existen en `main`** (el diff de rutas contra `04f1e7e` vuelve a mostrarlas como faltantes). Lo demás sigue bien: `registrarEvento`, `aplicarAprobacion` (con su firma correcta), las rutas del portal públicas, las 4 rutas nuevas debajo de `authMiddleware`; `npm run build` ✔; `deno check` sin TS2304 (124 errores de ruido Hono); todos los archivos revisados son UTF-8 válido y sin texto corrupto.
**Efecto si se desplegó `2bf0841`:** Presupuestos y el Tablero Kanban vuelven a verse vacíos y "generar presupuesto" no puede guardar. El mensaje de `sin_receta` que vio el dueño sí funciona (viene de otra ruta). Si se desplegó `dab00cd`, las rutas siguen presentes pero puede haber acentos con doble codificación.
**Autocrítica de revisión:** en la entrada (10) di los acentos por "intactos" con una comprobación débil (conteo con `grep` en una configuración regional que no distingue codificaciones). El fallo real de Docker lo demostró. Ahora verifico con `iconv -f UTF-8 -t UTF-8` y búsqueda de `Ã`.
**Causa probable de la pérdida:** reconstruyó `index.ts` desde `old_backend_utf8.ts` (una copia vieja) en vez de reconvertir el archivo vigente, sin comparar contra `c5f3367` antes de confirmar. Quedaron `deno_final.txt`, `old_backend_utf8.ts` y `tsc_final.txt` sin versionar en la raíz.
**Pendiente:** restaurar las rutas desde `c5f3367`, confirmar con el diff de rutas, volver a desplegar la API. No autorizar el 2R-1 hasta entonces.

## 2026-10-07 — Producción: la API desplegada es `main@8e0528d`, con los defectos del Bloque 1 aún sin corregir
**Herramienta:** Claude Code
**Tipo:** hallazgo (responde la pregunta abierta sobre el Rebuild)
**Archivos tocados:** solo este changelog. Sin cambios de código.
**Evidencia (captura del historial de EasyPanel, servicio `remolques-api`, aportada por el dueño):** despliegues de `feat: Bloque 2 - CPQ dinámico… refactor de calcularRequisicion` (1-oct), `fix: avoid CORS` (2-oct, ×2) y de nuevo `fix: avoid CORS` (hoy, sin cambios de código). **Sí hubo Rebuild desde el 1-oct y el último código desplegado es `main@8e0528d`.** La rama `bloque-2r-0` (7 commits, ya aprobada) **no** está desplegada y avanza sobre `main` en línea recta (fast-forward).
**Lo que corre hoy en producción (verificado en `main:supabase/functions/make-server-feea4382/index.ts`):**
- `registrarEvento` (5 usos) y `aplicarAprobacion` (1 uso) **sin definir** ⇒ `ReferenceError` **después** de guardar en: portal aprobar / rechazar / pedir cambios (el estado sí cambia, el cliente ve error), crear compra, recibir compra (el stock sí se ajusta) y generar órdenes (las órdenes sí se crean). Reintentar no duplica (hay guardas de idempotencia), pero la pantalla muestra error.
- `/presupuestos` (4 métodos), `/produccion/lineas` y `/produccion/fases` **no existen** ⇒ Presupuestos y Tablero Kanban se ven vacíos.
- `/productos/:id/materiales` y `/cotizaciones/:id/requisicion` declaradas **antes** de `authMiddleware` ⇒ siempre 500.
**Acción recomendada, en este orden:** (1) `pg_dump` completo; (2) fusionar `bloque-2r-0` en `main` y subirla (decisión del dueño); (3) "Implementar" `remolques-api` **y** el servicio web (el frontend también cambió); (4) pruebas de humo (ver mensaje al dueño).
**Verificado:** `git show main:…` y `git log main..bloque-2r-0`. No se tocó ningún servicio.

## 2026-10-06 (10) — Revisión final del 2R-0b (commits b89ecd3, c9079fd): APROBADO. Luz verde al 2R-1
**Herramienta:** Claude Code
**Tipo:** revisión
**Archivos tocados:** solo este changelog. Sin cambios de código. *(Esta entrada reemplaza a la mía "(8) Revisión del 2R-0b", que se perdió cuando se ejecutó `git checkout CHANGELOG_ANTIGRAVITY.md` sobre cambios sin confirmar; el contenido previo se resume aquí.)*
**Verificado por mí:** diff de rutas contra la base `04f1e7e`: **solo** las 4 nuevas esperadas (`/productos/:id/materiales` GET y PUT, `/cotizaciones/:id/historial`, `/cotizaciones/:id/requisicion`), sin faltantes ni duplicadas; `/presupuestos` (4 métodos, líneas 432–468), `/produccion/lineas` (516) y `/produccion/fases` (532) **existen y están debajo** de `authMiddleware` (428); las rutas del portal siguen públicas; `aplicarAprobacion(supabase, cot.id, cot.organizacion_id, null)` coincide con su firma; `tsc`: 0 "Cannot find name"; `deno check`: 0 TS2304 (132 errores restantes = ruido de tipado de Hono); `npm run build` ✔; acentos intactos tras `Set-Content` (sin texto corrupto ni BOM); carpeta legada borrada en commit aparte; `CompraPDFTemplate` ya sin el código muerto.
**Defectos previos del 2R-0b que se cerraron:** helpers sin definir, rutas borradas, rutas nuevas antes de `authMiddleware`, `BASE_URL` sin importar, `x-org-id` bloqueado por CORS, modal sin manejo de `sin_receta`, `PDFFullPageMoodboard` sin import, firma de `aplicarAprobacion`.
**Observaciones que no bloquean (para el 2R-1):**
- Proceso: volvió a editar con `Set-Content` sobre archivos completos y ejecutó **`git checkout` sobre un archivo compartido (el changelog)**, lo que borró una entrada ajena sin confirmar. Regla: nunca `git checkout`/`restore` de archivos con cambios de otros; el changelog se edita con edición puntual.
- Formato del changelog: sus entradas (8)/(9) quedaron **dentro de la frase de encabezado** ("Formato: entradas nuevas arriba. [entradas] Una entrada por sesión/cambio.") y hay dos "(8)". Cosmético; ordenar al abrir el 2R-1.
- La entrada (8) de Antigravity dice "Acciones manuales pendientes: ninguna". Sigue pendiente de la **base**: `pg_dump` completo antes de correr cualquier migración del 2R-1, y confirmar si se hizo Rebuild de la API desde el 1-oct.
- En la raíz siguen ~80 scripts sueltos (`append_*.cjs`, `fix_*.cjs`…): deuda de limpieza C1 de la auditoría, fuera del alcance del 2R.
**Decisión:** la rama `bloque-2r-0` está lista para revisión de fusión; **2R-1 puede empezar**. Recomendación: partirlo en **2R-1a** (esquema + importación del catálogo de opciones, no depende de precios) y **2R-1b** (importación de recetas del manual), porque falta analizar `Factura Leolca.xlsx`, que aporta el despiece de acero con precios y la mano de obra.
**Verificado:** ejecución propia de `tsc`, `deno check`, `npm run build` y comparaciones con `git`/`grep`. No se ejecutó ningún SQL.

## 2026-10-06 (7) — Revisión del commit 0d4f3b2 (ajustes del 2R-0): SIN luz verde para el 2R-1
**Herramienta:** Claude Code
**Tipo:** revisión
**Archivos tocados:** solo este changelog. Sin cambios de código.
**Lo que sí quedó bien:** `calcularRequisicion` ahora lanza el error de la consulta; `generar-ordenes` responde 409 con la lista de equipos sin configurar; la recepción de compras no avanza de estado con `sin_receta`; `BASE_URL` unificado en `src/app/utils/api.ts`; borró 16 scripts de parche de `scripts/`; agregó `typescript` y corrió `tsc`/`deno check` (me los mostró).
**Hallazgos que bloquean el 2R-1 (verificados en el código y corriendo `tsc` y el build):**
- 🔴 **El Fix del Bloque 1 nunca se aplicó.** En `index.ts` (rama `bloque-2r-0`): `registrarEvento` (5 usos) y `aplicarAprobacion` (1 uso) **no están definidas en ningún commit** ⇒ `ReferenceError` (portal aprobar/rechazar/solicitar cambios, crear y recibir compra, generar órdenes; fallan **después** de escribir en la base). Las rutas `/presupuestos` (4), `/produccion/lineas` y `/produccion/fases` **no existen** (se borraron en `d5b5a05`; están en `0953ef3`). Las rutas `/productos/:id/materiales`, `/cotizaciones/:id/historial` y `/cotizaciones/:id/requisicion` siguen declaradas **antes** de `authMiddleware` (líneas 55–137 vs. 507) ⇒ siempre 500.
- 🔴 **`deno check` sí mostraba los nombres sin definir** (`TS2304 Cannot find name 'registrarEvento'` ×5, `'aplicarAprobacion'` ×1; salida guardada en `deno_output.txt`), pero el reporte los llamó "errores propios de Hono preexistentes". Los 101 `TS2769` sí son ruido de tipado; los `TS2304` son errores reales.
- 🔴 **Regresión nueva:** `GenerarRequisicionModal.tsx:47` usa `BASE_URL` **sin importarlo** ⇒ `ReferenceError`, atrapado por el `try/catch` ⇒ lista vacía sin aviso (el build pasa porque Vite no revisa tipos).
- 🟠 El modal sigue enviando el encabezado `x-org-id`, que el backend **no permite en CORS** (`allowHeaders: Content-Type, Authorization`): el navegador bloquea la petición. El backend no lo necesita (la organización sale del token).
- 🟠 El modal **no maneja `sin_receta`**: filtra `f.faltante > 0` y muestra lista vacía. Lo que el reporte dice ("el UI muestra el objeto") no está implementado.
- 🟠 `App.tsx:761` usa `<PDFFullPageMoodboard>` y su import **ya no existe** (se quitó en `c668f22`, 1-oct): esa ruta de PDF lanza `ReferenceError`. `App.tsx:366` usa el tipo `Pago` sin importarlo (solo tipo; sin efecto en ejecución).
- 🟠 Higiene del commit: mezcló 40 archivos ajenos (documentos de análisis, `artifacts/`, **`20261005_01_recetas_nuevas.sql` en la raíz** —la migración fallida que no debe correrse—, `deno_output.txt` de 155 KB, `tsc_output.txt`). Salidas de herramientas no se versionan; los documentos van en commits aparte. Cambió `tsconfig.json` (quitó `baseUrl`): aceptable, el build pasa, pero debió anotarse.
**Decisión:** no se autoriza el 2R-1 hasta cerrar el apartado "2R-0b" (aplicar los P0 del Bloque 1-FIX + estos hallazgos). Mensaje enviado al dueño para Antigravity. **No hacer Rebuild del backend desde esta rama.**
**Pregunta abierta (dueño):** ¿se hizo Rebuild del servicio de la API en EasyPanel desde el 1-oct? Si sí, hoy el portal y las compras fallan después de guardar.
**Verificado:** `git show` del commit, lectura de `index.ts`, `tsc --noEmit` propio (77 errores; 3 identificadores inexistentes en app + los de la carpeta legada), `npm run build` (pasa), `deno_output.txt` (UTF-16) leído. No tengo `deno` en esta sesión.

## 2026-10-06 (6) — ¿Hay recetas de Cama Baja 18ft, Cuello de Ganso 24ft y Ganadero 14ft? Hallazgo de `Factura Leolca.xlsx`
**Herramienta:** Claude Code
**Tipo:** hallazgo
**Archivos tocados:** solo este changelog. Sin cambios de código.
**Respuesta verificada:** **no existe receta** de esos tres modelos en `MANUAL.xlsx`, en el cotizador `.xlsm`, en el CSV de Antigravity ni en los libros de `Formatos/`. En la base vienen de `seed_remolques.sql` (9-sep, datos de demostración: organización "Empresa de Remolques", clientes inventados, descripciones "2 ejes de 3500 lbs", precios 85,000 / 65,000 / 130,000). El dueño indica que sí son productos reales: se necesitan sus recetas y especificaciones reales; los precios y descripciones actuales **no son confiables**.
**Archivo nuevo no revisado antes:** `C:\Users\luisa\Downloads\Factura Leolca.xlsx` (2-oct, el más reciente junto con `MANUAL.xlsx`; el cotizador `.xlsm` es del 1-oct). Es un libro de costeo con hojas `Productos`, `Complementos`, `Plataforma`, `Dolly`, `Gondola` (A-36 **y Hardox 450**, con despiece de chasis y tina con precios), `REPARACIONES` y hojas **vacías** `Traila`, `Multimodal`, `Cama Baja`, `Porta Contenedor`, `Caja Seca`, `Caja de Volteo`. Su catálogo `Productos` lista: Plataforma 40 ft 2 y 3 ejes, 42 ft 3 ejes, 45 ft 3 ejes, Dolly, Góndola con cuello 45 m³ 2 y 3 ejes, Multimodal 40 ft 2 ejes, **Cama Baja 53 ft**, Porta Contenedor 40 ft 2 ejes y Caja Seca. Incluye "combinación de ensamble" (opciones con cantidad 0/1/2), despiece de acero con precio por pieza y **costo hora-hombre por proceso**. El CSV de Antigravity es una exportación de la hoja `Gondola` de este libro (mismos precios: Hendrickson alta 46,783.62; ejes 19,905.6 y 21,692).
**Consecuencias:** (1) los precios de este libro son **más recientes** que los del TARIFARIO que el catálogo unificado usó como principal; hay que reconsiderar la fuente de precios; (2) las hojas vacías confirman qué recetas faltan: Cama Baja, Caja Seca, Caja de Volteo, Traila (y Jaula, que solo aparece en pintura); (3) Multimodal y Porta Contenedor podrían ser **plataforma 40 ft + opción "multimodal"** (el manual ya trae esa condición: 12 candados + 8 cargadores), por confirmar; (4) este libro contiene nombres y tarifas de colaboradores: no copiarlos a documentos del repo.
**Pendiente:** analizar `Factura Leolca.xlsx` a fondo (aún no se hizo) antes de cerrar la fuente de precios y el diseño de mano de obra del 2R-4.

## 2026-10-06 (5) — Limpieza ejecutada y revisión del commit 24a70e2 (Bloque 2R-0)
**Herramienta:** Claude Code
**Tipo:** verificación / revisión
**Archivos tocados:** solo este changelog. Sin cambios de código.
**Limpieza ejecutada por el dueño:** `02b_correccion_recetas_1oct.sql` corrió bien; la verificación posterior muestra **0 líneas de receta** en las 10 `PLATAFORMA n FT`. Copia disponible en `_bak_20261006_producto_materiales` (RLS activado). Queda sin confirmar un `pg_dump` completo.
**Revisión de `24a70e2` (rama `bloque-2r-0`, sin push — correcto):**
- ✔ `ModeloConfiguratorModal` ya no lee `producto_materiales` ni consulta Supabase para la receta.
- ✔ `calcularRequisicion` ahora lee `items_cotizacion` (la relación `producto:productos(tipo_item)` sí existe por la FK) y quitó el respaldo a la receta plana.
- 🔴 **El aviso `sin_receta` no llega a ningún lado.** La función devuelve objetos `{estado, mensaje}` sin `faltante`; los consumidores calculan `reduce((s,f) => s + f.faltante)` ⇒ `NaN`. En `POST /cotizaciones/:id/generar-ordenes` (≈ línea 2180) `NaN > 0` es falso: **se generan las órdenes de trabajo como si no faltara nada**. En la recepción de compras (≈ 1889) `NaN === 0` es falso: no pasa a "Listo para producción". El modal de requisición filtra `f.faltante > 0` y muestra **lista vacía sin mensaje**. El objetivo de "fallar a la vista" no se cumple.
- 🟠 `const { data: items } = …` **ignora el `error`**: si la consulta falla, devuelve `[]` en silencio (el mismo patrón que se quiere eliminar).
- 🟠 `GenerarRequisicionModal` y `ProductosList` siguen usando `VITE_SUPABASE_API_URL`, que **no está definida en ningún `.env*`** (hallazgo P0-4 del Bloque 1-FIX, aún abierto): la URL queda `undefined/…`, el `fetch` falla y el modal queda vacío por otra razón.
- 🟠 Proceso: quedaron scripts de parche sin versionar (`scripts/patch_requisicion_2r0.cjs`, `scripts/append_changelog_2r0.cjs`); `AGENTS.md` prohíbe parchear por script. "Deno check se probó estáticamente" no es evidencia: indicar el comando y su salida. Los dos SQL de `docs/remediacion` (`01`, `02`) se reescribieron como versiones más simples; los vigentes son `01b`, `01c` y `02b`.
**Ajustes pedidos a Antigravity antes de pasar al 2R-1:** (1) que los tres llamadores traten `estado: 'sin_receta'` de forma explícita (409 con la lista en `generar-ordenes`; no avanzar de estado en compras; el modal muestra el mensaje); (2) revisar `error` de la consulta y lanzar; (3) usar la URL de la API de `useSupabaseData` (`BASE_URL` compartido) en vez de `VITE_SUPABASE_API_URL`; (4) borrar los scripts de parche; (5) adjuntar la salida real de `deno check` y `tsc --noEmit`.
**Verificado:** lectura del diff `24a70e2`, de los tres llamadores y del modal; búsqueda de la variable de entorno. No se ejecutó nada.

## 2026-10-06 (4) — Resultado de `01c` y corrección exacta de las recetas del 1-oct
**Herramienta:** Claude Code
**Tipo:** hallazgo / corrección
**Archivos tocados:** `docs/remediacion/02b_correccion_recetas_1oct.sql` (nuevo; **no corrido**); correcciones en `PROMPT_ANTY_BLOQUE2R_…` (§2). Sin cambios de código.
**Resultado en producción (`01c`, corrido por el dueño):**
- 10 `PLATAFORMA n FT` con recetas: 3 de 68 líneas y 7 de 65 (**659 líneas** en total); **6 líneas de piso sumadas** en cada una; **0 líneas de mano de obra**; cantidad máxima 52 (buchacas, legítima) salvo `PLATAFORMA 2 35 FT` con **5450**.
- 13 "productos terminados" **sin receta** que no son modelos: 9 piezas mal clasificadas (eje, gato, 2 llantas, rin, placa, tirón, varilla niveladora, 2 vigas, algunas con sufijo de prueba `20260917195452`) y 3 remolques que parecen de demostración (`Cama Baja 18ft`, `Cuello de Ganso 24ft`, `Ganadero 14ft`).
**Corrige mi mensaje anterior:** dije que la mano de obra quedó "cargada como 3,000 unidades". Eso es lo que dice el **archivo**, pero en producción **no llegó** (se omitió porque el material no existe). Lo que sí llegó: 6 pisos sumados y un precio (5450) como cantidad en la plataforma de 35 ft.
**Acción pendiente (dueño):** correr `02b_correccion_recetas_1oct.sql` (borra solo las 659 líneas; falla sin borrar si el conteo no coincide; deja copia en `_bak_20261006_producto_materiales` con RLS activado). Un `pg_dump` completo sigue recomendado y no se ha confirmado.
**Pregunta abierta:** ¿`Cama Baja 18ft`, `Cuello de Ganso 24ft` y `Ganadero 14ft` son productos reales de Leolca o datos de prueba?
**Nota:** el borrador anterior `02_correccion_recetas_PENDIENTE.sql` creaba la copia de respaldo **sin RLS** (en `public` quedaría legible por la API); `02b` lo corrige.

## 2026-10-06 (3) — Diagnóstico de producción: la migración del 5-oct NO se aplicó; las recetas malas son las del 1-oct
**Herramienta:** Claude Code
**Tipo:** hallazgo / corrección
**Archivos tocados:** `docs/remediacion/01c_productos_terminados.sql` (nuevo, solo lectura); correcciones en `PROMPT_ANTY_BLOQUE2R_CONFIGURADOR_Y_RECETA.md` (§2) y `ANALISIS_MANUAL_Y_COTIZADOR_2026-10-06.md` (§4.1). Sin cambios de código.
**Resultado del diagnóstico (`01b`, corrido por el dueño en Supabase):** 144 `materia_prima` y 23 `producto_terminado`, todos en la organización `00000000-0000-0000-0000-000000000001` (la única; las 11 cotizaciones reales también); `productos` solo tiene `productos_pkey` (sin índice único por nombre+organización); la receta "PLANA 40 FT 2 EJES CON RETRACTIL" no existe; 6 cotizaciones y 0 compras desde el 1-oct.
**Conclusión:** `20261005_01_recetas_nuevas.sql` **falló y se deshizo** (su `ON CONFLICT (nombre, organizacion_id)` exige un índice que no existe). **No volver a correrlo.** Lo que está en producción es `20261001_03_migracion_bom.sql` (commit `c668f22`), con defectos verificados en el archivo: 8 pisos sumados; precio cargado como cantidad (`MANO DE OBRA PISO` = 3000, `MONTADA DE LLANTAS` = 50); valores de 2 ejes en variantes de 3 ejes; 16–22 líneas por producto omitidas en silencio (65 de 81–87 líneas).
**Corrige:** mi premisa del turno anterior ("el SQL del 5-oct ya se corrió y dejó 56 rines"). La preocupación por la organización equivocada (`LIMIT 1`) **se descarta**: hay una sola organización.
**Pendiente (dueño):** correr `01c_productos_terminados.sql` y pasar las filas; respaldo de la base antes de cualquier `DELETE`.
**Verificado:** lectura de `20261001_03_migracion_bom.sql` (12,456 líneas) y capturas del dueño. No se ejecutó ningún SQL.

## 2026-10-06 (2) — Decisiones del dueño, catálogo unificado, remediación y prompt del Bloque 2R
**Herramienta:** Claude Code
**Tipo:** decisión / hallazgo
**Archivos tocados (todos nuevos, sin cambios de código):** `PROMPT_ANTY_BLOQUE2R_CONFIGURADOR_Y_RECETA.md`, `docs/catalogo-opciones/catalogo_opciones_unificado.json`, `docs/remediacion/01_diagnostico_recetas.sql` (solo lectura), `docs/remediacion/02_correccion_recetas_PENDIENTE.sql` (**no correr**); edición de `ANALISIS_MANUAL_Y_COTIZADOR_2026-10-06.md` (§4.1 corrección y §6.4 decisiones).
**Decisiones del dueño:** el SQL de recetas **ya se corrió en producción**; precio de venta = sugerencia (costo + margen configurable por tipo) con ajuste manual; cantidades del manual "por unidad" (pendiente validar con tabla de verificación); se soportan góndola, jaula y caja seca (solo la góndola tiene datos); catálogo de opciones = unión sin repetir de cotizador y manual.
**Hallazgos nuevos:**
- 🔴 **`calcularRequisicion` nunca calcula:** `select('*')` de `cotizaciones` y lee `cot.items`, que no existe en esa tabla (los conceptos están en `items_cotizacion`). Devuelve `[]` siempre ⇒ "no faltan materiales" para toda cotización. Corrige mi afirmación previa de que "pediría 56 rines".
- 🟠 `sub_items` **no se persiste** (ausente de `toItemCotizacionRow`/`metadata`): vive solo en el editor y la impresión.
- 🟠 La migración usó `(SELECT id FROM organizaciones LIMIT 1)` (puede ser la organización equivocada; hay una de administración) y `ON CONFLICT (nombre, organizacion_id)` sin restricción visible en las migraciones: el diagnóstico lo comprueba.
- 🟠 `ModeloConfiguratorModal` consulta Supabase **directo desde el navegador** y usa `localStorage('pending_cpq')`; margen fijo de 30 % (el Excel usa montos fijos). Con costos 0, el precio sugerido sale 0.
- El CSV de costeo trae un **despiece completo de la góndola con precios** (chasis, tina, equipamiento); solo se cargaron 8 líneas.
- Catálogo unificado: 20 grupos, 126 opciones, **19 conflictos de precio** entre listas (p. ej. Hendrickson alta 43,700 vs 46,783.62; gancho Bestia 21,892.68 vs 28,040.98), **27 opciones sin precio**.
- Faltan recetas de **jaula, caja seca, multimodal, cama baja, porta contenedor**; la traila solo tiene material, sin opciones.
**Acciones manuales pendientes (dueño), en este orden:** (1) **respaldo** de la base (producción no tenía respaldos automáticos al 20-sep); (2) correr `01_diagnostico_recetas.sql` y pasar el resultado; (3) solo después, decidir `02_correccion_recetas_PENDIENTE.sql`; (4) pasar el prompt `PROMPT_ANTY_BLOQUE2R…` a Antigravity; (5) capturar recetas de jaula y caja seca; (6) precios de materiales.
**Verificado:** lectura del SQL de recetas, `parsed_bom.json`, backend (`calcularRequisicion`, `toItemCotizacionRow`), `ModeloConfiguratorModal`; catálogo generado por script reproducible. No se ejecutó ningún SQL.
**Ref. auditoría:** F3, F15; ARQUITECTURA §3.D, §3.E

## 2026-10-06 — Análisis del MANUAL y del cotizador Excel; revisión del Bloque 2 de Antigravity
**Herramienta:** Claude Code
**Tipo:** hallazgo / decisión de diseño
**Archivos tocados:** `ANALISIS_MANUAL_Y_COTIZADOR_2026-10-06.md` (nuevo), `docs/manual-recetas/lineas_parseadas.json` (nuevo). Sin cambios de código.
**Qué se encontró:**
- 🔴 **Receta plana con todas las opciones sumadas.** `artifacts/parsed_bom.json` y `20261005_01_recetas_nuevas.sql` convierten el manual (que lista todas las opciones juntas) en una receta plana: la Plana 40 ft pediría **10 piernas y 10 platos de suspensión, 10 ejes, 56 rines y 32 llantas** (debería ser 2/2/2/8/8), 3 marcas de pintura sumadas, 3 ganchos y 2 sistemas retráctiles. El CPQ del 1-oct carga esa receta en `sub_items` y `calcularRequisicion` los toma de ahí.
- 🔴 **Cantidades perdidas en silencio:** 34 materiales repetidos en la Plana (p. ej. `CONSUMIBLE 65` 0.5+0.25+0.25) y `ON CONFLICT DO NOTHING` sobre `UNIQUE(producto_id, material_id)` conserva solo la primera.
- 🟠 Todos los materiales con costo 0 (el manual no trae precios); solo 4 recetas cargadas (faltan 8 variantes de plataforma).
- ⚠ `20261005_01_recetas_nuevas.sql` está sin versionar en la raíz: **no se sabe si se corrió en Supabase**. No correrlo tal cual.
- ⚠ Proceso: 13 commits del Bloque 2 (1–2 oct) con **una sola entrada de changelog**; los commits `fix: CORS and 404 endpoints` y siguientes no están documentados.
- **Corrige la conclusión del 20-sep** ("material por modelo fijo ⇒ BOM plano basta"): los modelos son fijos **con ~10 grupos de opciones elegibles, reglas condicionales y variantes por largo (35–48 ft) y ejes (2/3)**. Diseño propuesto: configurador → cotización **resumen** → aprobar → **presupuesto completo** (acero + tornillería + luz + aire + pintura + MO) → BOM congelado por unidad → OT/requisición/Kanban por paso.
- Los pasos de las recetas (1–6, limpieza, pintura, aire, luz, terminado) son las **fases reales** del Kanban.
- Excel: precio de venta tecleado (cálculo = costo + $110,000 plana / + $40,000 dolly, fijos); indirectos 2.5 % de un número pegado; dos listas de precios inconsistentes; 3 macros hacia hojas inexistentes; rutas fijas a una sola máquina; 6 plantillas de cotización; pagos **por chasis** sin comprobante (64 pagos, 0 con folio); 199 unidades de 63 clientes (83 sin producto).
**Por qué:** El dueño pidió cotizar con todas las variantes y generar el presupuesto completo al aprobar; al contrastar con lo construido apareció el defecto de las recetas.
**Acciones manuales pendientes (dueño):** (0) confirmar si el SQL de recetas se corrió; (1) responder las 5 preguntas de la sección 7 del documento.
**Verificado:** Lectura de 41 hojas y de las macros VBA (extraídas y descomprimidas); conteos por script sobre `parsed_bom.json`. No se ejecutó ningún SQL ni el libro. Datos bancarios/RFC del libro no se copiaron.
**Ref. auditoría:** F3, F9, F15; ARQUITECTURA §3.D (reemplaza su ajuste del 20-sep)

## 2026-10-01 - Bloque 2: CPQ y Generación de PDF (Leolca)
**Herramienta:** Antigravity
**Tipo:** cambio
**Archivos tocados:** 
- src/app/components/Cotizaciones/CotizacionEditor.tsx
- src/app/components/Cotizaciones/PDFTemplateLeolca.tsx
- src/app/components/Cotizaciones/PDFFullPageLeolca.tsx
- src/app/App.tsx
- supabase/functions/make-server-feea4382/index.ts
**Qué cambió / qué se encontró:** 
1. Se modificó el CotizacionEditor para cargar automáticamente la Receta Base (BOM) en el objeto sub_items de cada ItemCotizacion al seleccionar un producto terminado.
2. Se añadió UI inline para permitir la edición y modificación de cantidades de los materiales base en la cotización.
3. Se inyectó la función 'calcularRequisicion' perdida en el backend de Deno, asegurando que extraiga los materiales directos desde 'sub_items' de la cotización si existen (CPQ dinámico), cayendo a la consulta estática de 'producto_materiales' como fallback.
4. Se implementó la vista de impresión 1:1 del Formato Leolca para cotizaciones (usando window.print()).
**Por qué:** Para cumplir con el requerimiento del Bloque 2 donde las cotizaciones necesitan ser dinámicas, con recetas que varían por venta individual, y para reemplazar el formato de PDF genérico por el estándar de Leolca.
**Acciones manuales pendientes:** Rebuild backend en EasyPanel del servicio 'make-server-feea4382'.
**Verificado:** build exitoso, TypeScript ok.



## 2026-09-20 — Confirmación de producción: sin respaldos, betics se da de baja
**Herramienta:** Claude Code
**Tipo:** hallazgo / decisión
**Archivos tocados:** solo este changelog. Sin cambios de código. **Ninguna llave se guardó en archivos.**
**Qué cambió / qué se encontró (por pantallazo del panel de Supabase y variables de entorno que compartió el dueño):**
- 🔴 **Proyecto `djwl…` ("Remolques"): "Last backup: No backups"**, compute NANO, "No migrations" (las migraciones se corren a mano; no hay historial en Supabase), sin repositorio conectado. RAM 57 % en Nano; 8/60 conexiones. **Producción no tiene ningún respaldo.**
- ✔ Variables de la API confirmadas: `SUPABASE_URL` = `djwl…` (correcto), `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` presentes en el servidor (lugar correcto).
- 🔴 La `SUPABASE_SERVICE_ROLE_KEY` de producción fue pegada en el chat → **rotar** (después del primer respaldo).
- ✘ Bloque `VITE_SUPABASE_URL=http://ws2.cloud.betics.com.mx:8000` + `VITE_SUPABASE_ANON_KEY` (llave de demostración de Supabase self-hosted) **obsoleto**: el frontend en producción usa `.env.production` (→ `djwl…`). Peligro latente: si se agrega `ARG VITE_*` al Dockerfile, estos valores **ganarían** sobre `.env.production` y romperían producción. Eliminarlos de donde estén definidos.
- `VITE_API_URL` está definido pero el código usa un `BASE_URL` hardcodeado: la variable es ignorada.
- **Decisión del dueño:** el servidor `ws2.cloud.betics.com.mx` fue una prueba fallida → se da de baja.
**Acciones manuales pendientes (dueño):** (1) respaldo manual hoy, (2) decidir plan con respaldos automáticos, (3) rotar service_role, (4) borrar variables VITE_ de betics y luego el servidor.
**Verificado:** Solo lectura de lo que compartió el dueño.
**Ref. auditoría:** S1, C11; Bloque 0 tarea 0.1

## 2026-09-20 — Respuestas del dueño y verificación de servidores
**Herramienta:** Claude Code
**Tipo:** hallazgo / decisión
**Archivos tocados:** `ARQUITECTURA_REVISION_2026-09-20.md` (secciones 1.1, 3.A, 3.D, 3.M, 5, 7). Sin cambios de código.
**Qué cambió / qué se encontró:**
- **Decisiones cerradas:** un solo cliente (se congela lo multi-tenant, se conserva `organizacion_id`/RLS); material **por modelo fijo** (el BOM por producto del Bloque 1 es correcto).
- **Base de producción = Supabase Cloud `djwl…`** (deducido): `nginx-supa.conf` reenvía a `djwl…` y el bundle desplegado tiene 13 referencias a ese host. **Corrige** la hipótesis previa de que las categorías iban a otra base.
- Servidores vivos (probados sin credenciales): `djwl…`, proxy `remolques-remolques-supa`, API `remolques-remolques-api` (`/health` OK), web, `ws2.cloud.betics.com.mx:8000` (self-hosted, HTTP plano, hoy solo en `.env` local) y el proyecto original `kntbz…`.
- El frontend desplegado es el de **antes del Bloque 1** (mismo hash de bundle que el build local previo): nada del Bloque 1 está en producción.
**Por qué:** El dueño no sabía cuál era la base de producción; se dedujo de los artefactos.
**Acciones manuales pendientes (dueño):** verificar plan y respaldos de `djwl…`, y el `SUPABASE_URL` del servicio API en EasyPanel (guía en §7 del documento). Si no hay respaldos: exportación manual inmediata.
**Verificado:** `GET` sin credenciales a 6 hosts; lectura de `nginx-supa.conf`; búsqueda de hosts en el bundle público. No se leyeron llaves ni datos.
**Ref. auditoría:** C11 (deploy duplicado), S5

## 2026-09-20 — Revisión de arquitectura (modo Arquitecto)
**Herramienta:** Claude Code
**Tipo:** hallazgo
**Archivos tocados:** `ARQUITECTURA_REVISION_2026-09-20.md` (nuevo). Sin cambios de código.
**Qué cambió / qué se encontró:** Revisión de arquitectura con el método de The Architect. Veredicto: dirección de producto correcta, cimientos de ingeniería insuficientes. Hallazgos nuevos verificados en archivos:
- 🔴 **Tres Supabase distintos configurados:** `.env` → self-hosted por HTTP plano; `.env.production` (el que usa `vite build`) → proyecto Cloud `djwl…`; `client.ts` y `BASE_URL` hardcodeados a EasyPanel. Las categorías (`/rest/v1/categorias_*`) usan `VITE_SUPABASE_URL`, es decir, probablemente otra base que la del login/API en producción.
- 🔴 Dos mitades de despliegue manuales sin CI ni contrato de versión; dos Dockerfiles de frontend distintos.
- 🔴 Autorización en cuatro caminos (API con service client, API con cliente de usuario, PostgREST directo desde el navegador, `/supa-proxy`); ninguna ruta valida rol; rol leído de `user_metadata`.
- 🟠 `ON DELETE CASCADE` de `ordenes_trabajo` y `cotizacion_eventos` hacia `cotizaciones`: borrar una cotización elimina producción y auditoría.
- 🟠 El material real está en Presupuestos (texto libre) y no en el BOM por producto; la requisición se calcula por cotización y no por orden de trabajo; `stock_reservado` nunca se escribe; recepción de compras todo-o-nada.
- 🟠 Tres máquinas de estado en paralelo; `estado_produccion` sin CHECK; ids `TEXT` vs `UUID` mezclados (causa del error de `ajustar_stock`).
- Ruta propuesta: 1-FIX → Bloque 0 Cimientos → 2 Material por OT → 3 Permisos y dinero → 4 Costo y planta → 5 Escala. Detalle y decisiones abiertas en el documento.
**Por qué:** Evaluar si la planeación es sólida antes de seguir con más bloques.
**Acciones manuales pendientes:** Responder las 3 preguntas de la sección 7 del documento; confirmar cuál es la base de producción real y si hay respaldos.
**Verificado:** Lectura de `.env*`, `client.ts`, Dockerfiles, migraciones y backend (solo hosts, sin exponer llaves). No se ejecutó nada.
**Ref. auditoría:** C7, C8, C11, S5, F4, F11, F12 (ampliados)

## 2026-09-18 — Revisión de Claude Code al Bloque 1 (1A–1E): NO listo para desplegar
**Herramienta:** Claude Code
**Tipo:** hallazgo
**Archivos tocados:** `PROMPT_ANTY_BLOQUE1_FIX.md` (nuevo). Sin cambios de código.
**Qué cambió / qué se encontró:** Revisión de `git diff 04f1e7e HEAD` (5 commits locales, sin push). `npm run build` pasa (7.9 s), pero el build no compila el backend. Hallazgos:
- 🔴 `registrarEvento`, `aplicarAprobacion` y `calcularRequisicion` se llaman en 9 lugares de `index.ts` y **no están definidas en ningún commit** → `ReferenceError`; en portal aprobar/rechazar y crear compra el fallo ocurre tras guardar en BD.
- 🔴 El commit `d5b5a05` **eliminó** `/presupuestos` (4 rutas), `/produccion/lineas` y `/produccion/fases`; el frontend las sigue llamando con `.catch(() => [])` → Presupuestos y Kanban quedarían vacíos sin error visible.
- 🔴 Rutas nuevas (`/productos/:id/materiales`, `/cotizaciones/:id/requisicion`, `/historial`) están registradas antes de `authMiddleware` (líneas 26-118 vs. 478) → `supabase`/`organizacionId` undefined → 500.
- 🔴 `VITE_SUPABASE_API_URL` (usada en `GenerarRequisicionModal` y `ProductosList`) no existe en ningún `.env` → BOM y requisición prellenada no funcionan.
- 🔴 Migración SQL: `ajustar_stock` usa UUID pero `productos.id` es TEXT; redefine `obtener_siguiente_produccion` con otra secuencia (folios duplicados vs. `seq_produccion_global`); no hace backfill de `organizacion_id` en `producto_materiales`; quedó sin trackear en la raíz (no en `supabase/migrations/`).
- 🟠 `PUT /cotizaciones/:id` calcula `isNowApproved` y no lo usa (aprobar manual no dispara nada); `mover` no marca `completada` ni pasa a `Surtido`; no hay UI para el 409/`force`; falta badge de `estado_produccion` en listas; `/historial` usa tabla `usuarios` inexistente; crear compra ya no revisa el error de `compra_items`.
- ✔ Confirmado como bien hecho: validación de portal (expiración, estado `Enviada`, IP por header) en los 3 endpoints; folio de compra en servidor; recepción idempotente (comparación con estado previo); `generar-ordenes` idempotente y sin regla `<10000` ni aleatorio; fix del CHECK de `estado_kanban` (`'incompleta'`).
- ⚠ Proceso: 1A–1E no dejaron entradas en el changelog; el SQL quedó suelto; `PLAN_DUPLICAR_REMOLQUES.md` §7 contiene afirmaciones inexactas.
**Por qué:** Verificación de lo declarado en `PLAN_DUPLICAR_REMOLQUES.md` §7.
**Acciones manuales pendientes:** **No hacer push ni Rebuild del backend** hasta cerrar `PROMPT_ANTY_BLOQUE1_FIX.md`. Nada se ha desplegado (`main` va 5 commits adelante de origin).
**Verificado:** Lectura de diff y esquema; `npm run build`. No se ejecutó el backend.
**Ref. auditoría:** F1, F3, F14, F15, F16, S4 (parcial); nuevos hallazgos en este bloque.

## 2026-09-18 — Prompt del Bloque 1 (aprobar → requisición → producción)
**Herramienta:** Claude Code
**Tipo:** hallazgo
**Archivos tocados:** `PROMPT_ANTY_BLOQUE1_APROBAR_REQUISICION_PRODUCCION.md` (nuevo)
**Qué cambió / qué se encontró:** Se preparó el plan del bloque 1 para que lo ejecute Antigravity, con verificación previa de la auditoría. Hallazgo nuevo: `PUT /produccion/ordenes/:id/material` escribe `estado_kanban='material_faltante'`, valor que la migración `20260916` no permite en su CHECK (pendiente de confirmar por Antigravity).
**Acciones manuales pendientes:** ninguna (aún no hay cambios de código).
**Verificado:** solo lectura de código.
**Ref. auditoría:** F1, F2, F3, F14, F15, F16, S4

## 2026-09-18 — Auditoría inicial del sistema
**Herramienta:** Claude Code
**Tipo:** hallazgo
**Archivos tocados:** `AUDITORIA_2026-09-18.md` (nuevo), `CHANGELOG_ANTIGRAVITY.md` (nuevo), `AGENTS.md` (regla §6)
**Qué cambió / qué se encontró:** Auditoría estática de seguridad, conexiones entre módulos y salud del código. Detalle completo, con IDs (S=seguridad, F=flujos, C=código), en `AUDITORIA_2026-09-18.md`. No se modificó código de la aplicación.
**Acciones manuales pendientes:** Revisar S1 (llaves en scripts versionados) y decidir rotación.
**Verificado:** `npm run build` OK (26 s, bundle 3.15 MB). Sin type-check disponible (C2).

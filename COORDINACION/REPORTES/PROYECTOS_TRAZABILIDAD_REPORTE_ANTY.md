# Reporte Técnico — Módulo Proyectos: Bloque T (Trazabilidad) — Ronda 2 (C1–C8)

**Fecha:** 2026-12-03  
**Rama:** `proyectos-trazabilidad-2026-12-03` (base `main` `aee2d7a`)  
**Alcance:** Trazabilidad integral por pedido (`proyectos_pedido`) agrupando equipos, cotizaciones (y versiones), presupuestos, compras, facturas de proveedor, facturas al cliente, almacén por fase, calidad, cambios y bitácora combinada. No incluye seguimiento, cobros, tareas ni costos (reservados para bloques B1/B2 posteriores).

---

## 1. Nota sobre la tabla legacy `proyectos`
La tabla `proyectos` (creada en abril 2026 con IDs `TEXT`) **no fue tocada ni reutilizada**. Todo el módulo nuevo vive en `proyectos_pedido` (`id UUID`), `proyecto_facturas_cliente` y `proyecto_eventos`.

---

## 2. Esquema SQL, Migración y Pruebas en Postgres 17 Local (`rev_proy`)

### Archivos SQL
- `supabase/migrations/20261203_01_proyectos_pedido.sql` (idempotente 2x)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/1_antes.sql` (diagnóstico solo lectura, 1 fila)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/2_migracion.sql` (copia idéntica de la migración)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/3_verificar.sql` (verificación post-migración, 1 fila)

### Tablas y columnas reales creadas
- **`proyectos_pedido`** (RLS activo, 0 políticas `authenticated`/`anon`):
  - `id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, fusionado_en, origen, notas, creado_por, created_at, updated_at`
- **`proyecto_facturas_cliente`** (RLS activo, 0 políticas `authenticated`/`anon`):
  - `id, organizacion_id, proyecto_id, orden_trabajo_id, uuid_fiscal, serie, folio, tipo_comprobante, fecha_emision, rfc_emisor, rfc_receptor, nombre_receptor, moneda, subtotal, iva, total, metodo_pago, origen, xml_contenido, notas, estado, motivo_cancelacion, cancelada_el, cancelada_por, creado_por, created_at`
  - Columnas agregadas en Ronda 2 (con `ADD COLUMN IF NOT EXISTS` para idempotencia): `origen`, `iva`, `rfc_emisor`, `notas`.
- **`proyecto_eventos`** (RLS activo, 0 políticas `authenticated`/`anon`):
  - `id, organizacion_id, proyecto_id, evento, detalle, usuario_id, creado_el`
- **Columnas aditivas en tablas existentes**:
  - `ordenes_trabajo.proyecto_id` (backfill + `SET NOT NULL`; las órdenes manuales existentes en el relleno quedan con `origen = 'migracion'`, salvo las marcadas con `caracteristicas.carga_inicial` que quedan con `origen = 'carga_inicial'`, N4).
  - `cotizaciones.proyecto_id`
  - `compras_proveedor.proyecto_id` y `compras_proveedor.orden_trabajo_id`
  - `facturas_proveedor.proyecto_id`
- **Triggers y funciones (`SECURITY DEFINER`, `search_path = public`, `service_role`-only)**:
  - `siguiente_folio_proyecto(p_org)` con `pg_advisory_xact_lock`.
  - `cotizacion_raiz_id(p_cot_id)`.
  - `trg_cotizaciones_heredar_proyecto` (hereda `proyecto_id` en nuevas versiones hijas).
  - `trg_ordenes_trabajo_asignar_proyecto` (con `SELECT ... FOR UPDATE` sobre la cotización raíz para serializar altas concurrentes, N1).
  - `trg_compras_proveedor_heredar_proyecto` (`BEFORE INSERT OR UPDATE OF cotizacion_id, proyecto_id`, hereda `proyecto_id` desde la cotización si `proyecto_id IS NULL`, C4).
  - `fusionar_proyectos_pedido(p_org, p_destino_id, p_origen_id, p_usuario_id)` (transacción atómica con `FOR UPDATE`).

### Verificación en Postgres 17 local (`rev_proy`, cadena completa de `main`)
- Migración corrida **2 veces consecutivas** sin errores; `3_verificar.sql`: `ordenes_sin_proyecto_debe_ser_0 = 0`, `total_proyectos = 5`, `proyectos_por_origen = {"migracion": 5}`, `folios_duplicados_debe_ser_0 = 0`, `rls_activo_en_las_3_tablas = t`, `politicas_authenticated_debe_ser_0 = 0`.
- Consultas exactas de lista y detalle (con las columnas reales de `proyectos_pedido`, `clientes`, `facturas_proveedor`, `presupuestos`, `v_orden_despiece_avance`, `orden_despiece_entregas`, `orden_calidad_inspecciones`, `orden_cambios`, `historial_fases`, `proyecto_eventos`), `INSERT` de `proyecto_facturas_cliente`, cancelación (`cancelada_el`) y trigger `trg_compras_proveedor_heredar_proyecto` verificados en transacción real sobre `rev_proy` → `PG17_REV_PROY_QUERIES_INSERT_CANCEL_C4_OK`.

### Salida de `COORDINACION/HERRAMIENTAS/revisar_columnas.py` contra `rev_proy`
```text
$ python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/proyectos.ts rev_proy
(salida vacía — 0 columnas inexistentes)

$ python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/compras_recepcion.ts rev_proy
(salida vacía — 0 columnas inexistentes)
```

---

## 3. Correcciones de Ronda 2 (C1–C8 y N1–N4)

- **C1 (Columnas reales y módulos compartidos):**
  - `motor/proyectos.ts` usa exclusivamente columnas reales (`fusionado_en`, `creado_por`, `creado_el`, `cancelada_el`, `facturas_proveedor.folio/importe/tipo_cambio_emision/metodo_pago_manual`, `orden_calidad_inspecciones`, `orden_cambios.accion/motivo/creado_el`, `historial_fases` cruzado con `fases_produccion`, `v_orden_despiece_avance` + `agruparResumenEntregas` de `motor/resumen_entregas.ts`, `orden_despiece_entregas` cruzado por `linea_id` con `operario_nombre` y `tipo = 'reposicion'`). Se quitó `calidad_folios` (es contador).
  - **Aviso de receptor en facturas al cliente:** como la tabla `clientes` no tiene columna `rfc`, el aviso compara `nombre_receptor` contra `clientes.nombre_razon_social` normalizado (minúsculas, sin acentos ni espacios dobles); si alguno falta, no avisa.
  - **Presupuestos sin duplicar lógica:** `resolverPresupuestoDeOrden` y `resolverPresupuestosDeProyecto` viven en el módulo puro compartido `src/app/utils/presupuestoProyecto.ts` (re-exportado por `expedienteUtils.ts` e importado por `motor/proyectos.ts`, copiado en `Dockerfile.backend`).
  - **Ocultamiento de costos para rol `usuario`:** `LLAVES_COSTO_RESTRINGIDAS` incluye `importe` y `tipo_cambio_emision` (además de `costo_unitario`, `total_costo`, `precio_venta`, `subtotal`, etc.) y omite `presupuestos.datos`. Verificado en pruebas que ninguna llave restringida aparece en el JSON de `usuario`.
- **C2 (Ningún error tragado):**
  - En `obtenerDetalleProyectoMotor`, toda consulta revisa `error`; errores en secciones secundarias (`presupuestos`, `fases`, `almacen`, `calidad`, `cambios`) se reportan en `secciones_con_error` y `errores_secciones` y la UI muestra alerta con botón `"Reintentar"`.
  - En `obtenerBitacoraProyectoMotor`, todos los errores se propagan.
  - En `ProyectoSelectorBuscable.tsx` (usado en `NuevoEquipoModal.tsx`, `ComprasProveedorList.tsx` y modales de `ProyectoDetallePage.tsx`), cualquier error muestra alerta visible y `"Reintentar"`.
- **C3 (Simulador estricto y pruebas):**
  - `motor/proyectos.test.ts` valida cada `.select()`, filtro, `.insert()` y `.update()` contra `ESQUEMA_REAL` (devuelve `42703` ante cualquier columna inexistente). 11 pruebas en `proyectos.test.ts` + 8 en `cfdi_parser.test.ts` (19/19 OK).
- **C4 (Compras con cotización):** trigger `trg_compras_proveedor_heredar_proyecto` + inclusión en listado y detalle de compras cuyo `cotizacion_id` pertenece a una cotización del proyecto.
- **C5 (Validación proyecto/equipo en compras):** `crearCompraProveedorMotor` y `actualizarCompraProveedorMotor` validan proyecto de la org (`404`), estado no fusionado/cancelado (`409`), equipo perteneciente al proyecto (`400`) y coincidencia con proyecto de `cotizacion_id` (`409`).
- **C6 (Factura de proveedor ligada por compra):** `asociarFacturaProveedorProyectoMotor` devuelve `409` (`factura_ligada_a_compra`) con el folio del proyecto si la factura tiene `compra_id` asociada a un proyecto (directo o vía cotización).
- **C7 (Selectores buscables sin `limite: 200`):** `ProyectoSelectorBuscable.tsx` con búsqueda remota en servidor por folio, nombre o cliente; integrado en `NuevoEquipoModal.tsx`, modales de `ProyectoDetallePage.tsx` y en el nuevo modal `"Nueva orden de compra"` de `ComprasProveedorList.tsx` (con selector opcional de proyecto y de equipo).
- **N2 / N3:** `moverEquipoProyectoMotor` mueve también las compras y facturas al cliente con `orden_trabajo_id` igual al equipo movido y lo registra en `proyecto_eventos`; `crearProyectoMotor` lanza error `500` si `siguiente_folio_proyecto` devuelve vacío.

---

## 4. Orden de Despliegue (al aprobar merge a `main`)

1. En SQL Editor de Supabase (producción), correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/1_antes.sql`**.
2. Correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/2_migracion.sql`**.
3. Correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/3_verificar.sql`** y confirmar `0` órdenes sin proyecto, `0` folios duplicados, RLS activo y `0` políticas `authenticated`.
4. En EasyPanel: **Rebuild** de **`remolques-api`** primero.
5. En EasyPanel: **Rebuild** de **`remolques-web`** después.

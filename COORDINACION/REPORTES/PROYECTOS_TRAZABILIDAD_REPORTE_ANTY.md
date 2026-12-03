# Reporte Técnico — Módulo Proyectos: Bloque T (Trazabilidad)

**Fecha:** 2026-12-03  
**Rama:** `proyectos-trazabilidad-2026-12-03` (base `main` `aee2d7a`)  
**Alcance:** Trazabilidad integral por pedido (`proyectos_pedido`) agrupando equipos, cotizaciones (y versiones), presupuestos, compras, facturas de proveedor, facturas al cliente, almacén por fase, calidad, cambios y bitácora combinada. No incluye seguimiento, cobros, tareas ni costos (reservados para bloques B1/B2 posteriores).

---

## 1. Nota sobre la tabla legacy `proyectos`
La tabla `proyectos` (creada en abril 2026 con IDs `TEXT`) **no fue tocada ni reutilizada**. Todo el módulo nuevo vive en `proyectos_pedido` (`id UUID`), `proyecto_facturas_cliente` y `proyecto_eventos`. En las pruebas sobre Postgres 17 local se verificó que `proyectos` conserva intactos sus registros (`filas_tabla_proyectos_vieja = 1` antes y después de la migración).

---

## 2. Esquema SQL, Migración y Pruebas en Postgres 17 Local

### Archivos SQL
- `supabase/migrations/20261203_01_proyectos_pedido.sql` (idempotente 2x)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/1_antes.sql` (diagnóstico solo lectura, 1 fila)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/2_migracion.sql` (copia exacta de la migración)
- `COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/3_verificar.sql` (verificación post-migración, 1 fila)

### Qué crea y garantiza la migración
- Tablas nuevas con RLS activo y **0 políticas para `authenticated`/`anon`** (solo acceso vía `service_role` desde el backend):
  - `proyectos_pedido` (`folio` único por organización, `estado IN ('activo','cerrado','cancelado','fusionado')`, `origen IN ('cotizacion','manual','migracion','carga_inicial')`, `fusionado_en_proyecto_id`)
  - `proyecto_facturas_cliente` (`uuid_fiscal` único por organización, `origen IN ('xml','manual')`, `tipo_comprobante IN ('I','E')`, `estado IN ('vigente','cancelada')`, auditoría de cancelación)
  - `proyecto_eventos` (bitácora de auditoría)
- Columnas e índices aditivos:
  - `ordenes_trabajo.proyecto_id` (relleno idempotente + `SET NOT NULL`)
  - `cotizaciones.proyecto_id`
  - `compras_proveedor.proyecto_id` y `compras_proveedor.orden_trabajo_id`
  - `facturas_proveedor.proyecto_id`
- Funciones y triggers (`SECURITY DEFINER`, `SET search_path = public`, `EXECUTE` exclusivo para `service_role`):
  - `siguiente_folio_proyecto(p_org)` con `pg_advisory_xact_lock` (evita colisiones concurrentes)
  - `cotizacion_raiz_id(p_cot_id)`
  - `trg_cotizaciones_heredar_proyecto` (hereda `proyecto_id` a nuevas versiones hijas)
  - `trg_ordenes_trabajo_asignar_proyecto` (cubre los 3 caminos: orden desde cotización, orden manual sin proyecto y carga inicial `caracteristicas.carga_inicial`)
  - `fusionar_proyectos_pedido(p_org, p_destino_id, p_origen_id, p_usuario_id)` (transacción atómica con `FOR UPDATE` en orden determinista y errores `CXP_ERR|codigo|mensaje`)

### Resultados en Postgres 17 Local
- **`1_antes.sql`** sobre semilla de 6 órdenes (3 de 2 cotizaciones raíz + 3 manuales) y 1 compra con `cotizacion_id`: reportó `proyectos_que_se_crearian = 5`, `filas_tabla_proyectos_vieja = 1`.
- **Migración ejecutada 2 veces consecutivas**: idempotente sin errores ni duplicados.
- **`3_verificar.sql`**: `ordenes_sin_proyecto_debe_ser_0 = 0`, `total_proyectos = 5`, `proyectos_por_origen = {"migracion": 5}`, `folios_duplicados_debe_ser_0 = 0`, `existe_trigger_ordenes = t`, `existe_trigger_cotizaciones = t`, `rls_activo_en_las_3_tablas = t`, `politicas_authenticated_debe_ser_0 = 0`.
- **Triggers verificados (3 caminos + herencia)**: nueva orden de cotización heredó el proyecto de la raíz; nueva orden manual creó proyecto `origen='manual'`; INSERT con `caracteristicas='{"carga_inicial":true}'` creó proyecto `origen='carga_inicial'`; versión `cot-a-v3` heredó `proyecto_id` de `cot-a-v2`.
- **Fusión atómica**: fusión válida movió equipo y marcó origen `fusionado`; fusión entre clientes distintos devolvió `{ exito: false, error: 'clientes_distintos' }` sin modificar ningún registro.
- **Concurrencia de folios**: 2 sesiones paralelas insertando 10 proyectos cada una (20 concurrentes) → `25` proyectos totales, `25` folios distintos (0 colisiones).

---

## 3. Backend (Deno / Hono)

- **`motor/cfdi_parser.ts`**: extendido con `opciones?: { validarComo?: 'receptor' | 'emisor'; tiposPermitidos?: string[] }`. El comportamiento por defecto para CxP (`receptor`, `['I']`) se mantiene intacto (8/8 pruebas existentes en verde). En modo `emisor` valida estrictamente que `emisor.rfc === rfcOrganizacionEsperado` y admite `['I', 'E']`, rechazando `'P'` y otros tipos.
- **`motor/proyectos.ts`**:
  - Listado paginado (`paginarConsulta` en bloques de 1,000) con filtros (`estado`, `cliente_id`, `origen`, `busqueda` en folio/nombre/cliente/equipo/cotización/facturas) y conteos + `%` de entregas de almacén.
  - Detalle completo con **ocultamiento estricto de llaves de costo** (`LLAVES_COSTO_RESTRINGIDAS`) para rol `usuario` en `compras`, `facturas_proveedor`, `presupuestos` y costos internos de `cotizaciones` (las llaves no existen en el JSON). Las facturas al cliente sí se muestran completas para todos los roles.
  - Bitácora combinada filtrable por módulo y equipo, paginada.
  - Escrituras con aislamiento `organizacion_id` (404 cross-org), permisos admin/propietario (403) en cambio de estado, mover equipo, fusión y cancelación de factura al cliente, y registro en `proyecto_eventos`.
  - Facturas al cliente: modo XML (exige RFC de la empresa en `ajustes.data.rfc`, valida emisor, rechaza tipo P, 409 en UUID duplicado con folio del proyecto, aviso no bloqueante si RFC receptor difiere del cliente) y modo manual (UUID 8-4-4-4-12 hex, fecha, total > 0, tipo `I`/`E`).
- **`index.ts`**: 13 rutas nuevas (`/proyectos`, `/proyectos/:id`, `/proyectos/:id/estado`, `/proyectos/:id/bitacora`, `/proyectos/:id/equipos`, `/proyectos/:id/fusionar`, `/proyectos/:id/cotizaciones`, `/proyectos/:id/compras`, `/proyectos/:id/facturas-proveedor`, `/proyectos/:id/facturas-cliente`, `/proyecto-facturas-cliente/:id/cancelar`).
- **`motor/tablero_produccion.ts` y `motor/compras_recepcion.ts`**: soporte opcional de `proyecto_id` (y `orden_trabajo_id` en compras) al crear equipos manuales y órdenes de compra.
- **Pruebas Deno**: 9 tests nuevos en `motor/proyectos.test.ts` + 8 de `cfdi_parser.test.ts` + 10 de `tablero_produccion.test.ts` + 4 de `compras_recepcion.test.ts` (todos en verde).

---

## 4. Frontend (React / Vite)

- **Navegación y rutas**: ítem `"Proyectos"` en `ModernLayout.tsx`, rutas `/proyectos` (`ProyectosPage.tsx`) y `/proyectos/:id` (`ProyectoDetallePage.tsx`) en `App.tsx`.
- **Escritorio y móvil (375px)**:
  - `ProyectosPage`: en escritorio (`md+`) tabla completa con columnas Folio, Proyecto, Cliente, Estado, Origen, Equipos, Cotiz., Compras, Fact. Cli., Almacén; en móvil (`< md`, 375px) lista de tarjetas apiladas (`grid-cols-1`) sin scroll horizontal de página.
  - `ProyectoDetallePage`: encabezado responsivo con badges con texto y acciones agrupadas con `flex-wrap`, barra de pestañas con `overflow-x-auto` interno (Resumen/árbol documental, Equipos con enlace a `/expediente/:id` y acción admin Mover, Cotizaciones y presupuestos, Compras y Facturas de proveedor respetando ocultamiento de costos, Facturas al cliente con Subir XML y Capturar UUID + Cancelar admin, Almacén por equipo y fase con entregas desplegables, Calidad y cambios, y Bitácora con filtros y paginación).
  - Todos los colores usan tokens semánticos (`bg-card`, `bg-background`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`) compatibles con modo claro y oscuro. Sin `.catch(() => [])`; todos los errores muestran bloque con botón `"Reintentar"`.
- **Integraciones**: enlace `"Ver proyecto"` en el encabezado de `ExpedienteEquipoPage.tsx` y selector opcional `"Proyecto (opcional)"` en `NuevoEquipoModal.tsx`.

---

## 5. Orden de Despliegue (cuando Luis apruebe merge a `main`)

1. En SQL Editor de Supabase (producción), correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/1_antes.sql`** y revisar el conteo previo.
2. Correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/2_migracion.sql`**.
3. Correr **`COORDINACION/SQL_PARA_LUIS/2026-12-03-PROYECTOS/3_verificar.sql`** y confirmar que `ordenes_sin_proyecto_debe_ser_0 = 0`, `folios_duplicados_debe_ser_0 = 0`, `rls_activo_en_las_3_tablas = true` y `politicas_authenticated_debe_ser_0 = 0`.
4. En EasyPanel: hacer **Rebuild** de **`remolques-api`** primero.
5. En EasyPanel: hacer **Rebuild** de **`remolques-web`** después.

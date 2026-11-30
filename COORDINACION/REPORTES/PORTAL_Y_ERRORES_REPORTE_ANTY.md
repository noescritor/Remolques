# Reporte — Portal del cliente y errores visibles (A–E)

- **Rama:** `portal-y-errores-2026-11-30` (creada desde `main` en `1ecb6c5`, worktree `Remolques_portal_errores`)
- **Commit propio de A (fuga de costos en portal público):** `e1f8c6d`
- **Commit final:** ver el commit más reciente de esta rama tras el cierre de B–E (se confirma en el mensaje de entrega)
- **Migración SQL:** No requerida. Sin cambios en BD, sin merge ni push a `main`, sin escrituras en producción.

---

## A. El portal público entregaba costos, stock, crédito y catálogo completo (`e1f8c6d`)

### Reproducción antes de corregir
Al ejecutar la prueba HTTP real sobre `app.fetch(GET /portal/:token)` (`supabase/functions/make-server-feea4382/portal_publico_rutas.test.ts`) contra `1ecb6c5` con números centinela distintos en cada campo interno y un producto ajeno a la cotización:
- Falló inmediatamente con: `AssertionError: Se filtró el centinela 'itemCostoUnitario' (771101) en GET /portal/:token`.
- Además se exponían `metadata.configuracion.ajustes[].costo_unitario`, `productos.costo`, `productos.ultimo_costo_compra`, `productos.stock`, `productos.servicio.setup_costo`, `productos.servicio.recur_costo`, `clientes.limite_credito`, `clientes.dias_credito`, `cotizaciones.costos_indirectos`, `cotizaciones.comisiones_pago`, `ajustes.data.*` completo y todos los productos de la organización.

### Confirmación de campos usados por PortalCliente, PortalPDF y PDFTemplateMoodboard
Se revisaron `PortalCliente.tsx`, `PortalPDF.tsx`, `PDFTemplateMoodboard.tsx`, `logo.ts`, `ajustes.ts`, `configuracionEquipo.ts`, `nombreItemCotizacion.ts` y `calculations.ts`:
- `cotizacion`: `folio`, `fecha`, `estado`, `validez_dias`, `descripcion`, `nota`, `con_factura`, `subtotal`, `iva`, `total`, `token_expira_en`.
- `cliente`: `nombre_razon_social`, `nombre_contacto`, `correo`, `telefono`, `ciudad`, `estado`.
- `items`: pasa primero por `desenvolverMetadata(item)` y se arma por lista blanca con `id`, `producto_id`, `posicion`, `cantidad`, `unidad`, `descripcion`, `precio_unitario`, `total_item`, `iva_item`, `numero_proyecto`, `incluir_setup`, `meses_cobrados`, `asientos_extra` y `configuracion` únicamente con `{ grupos, resumen_lineas }` (sanitizados sin claves de costo/margen/utilidad y sin `metadata`).
- `productos`: únicamente los `producto_id` usados en las partidas de la cotización (consultados con `.in("id", productoIds)` y vueltos a filtrar en `construirRespuestaPortalPublico`), con `id`, `nombre`, `tipo`, `descripcion` (usado en `PDFTemplateMoodboard.tsx:449`) y `servicio` armado por lista blanca (`modo`, `periodo`, `min_meses`, `setup_precio`, `recur_precio`, `por_asiento`, `precio_por_asiento`, `asientos_incluidos` — sin `setup_costo` ni `recur_costo`).
- `ajustes`: `nombre_empresa`, `tagline`, `direccion`, `telefono`, `email`, `sitio_web`, `logo_url`, `logo`, `logo_claro`, `logo_mostrar_nombre` (usados por `decidirLogoEncabezado` en `PDFTemplateMoodboard.tsx:63`), `cuenta_bancaria`, `iva_por_defecto`.
- Respuestas de `POST /portal/:token/aprobar`, `rechazar` y `solicitar-cambios` (`motor/portal_aprobacion.ts`): revisadas; solo devuelven `{ success, estado, firma_nombre?, firma_fecha?, efectos_pendientes? }` sin datos sensibles. No se tocó la vigencia de enlaces.

### Hallazgo adicional al comparar Portal/PDF antes vs. después
Al probar una cotización con góndola con volumen (38 M3) + servicio híbrido (12 meses + 2 asientos extra), `GET /portal/:token` anteriormente no pasaba los ítems por `desenvolverMetadata`, por lo que `meses_cobrados` y `asientos_extra` quedaban atrapados en `metadata` y `totalItemServicio` calculaba 1 mes en el PDF del portal. Al desenvolver con `desenvolverMetadata` antes de aplicar la lista blanca, el portal y el PDF ahora coinciden exactamente con el cálculo interno del servicio y muestran el nombre `Góndola Hardox 38 M3` con sus líneas e importes intactos.

---

## B. Exención de sesión demasiado amplia en `authMiddleware`

### Reproducción antes de corregir
En `portal_publico_rutas.test.ts`, antes del cambio:
- `GET /ordenes-trabajo/portal/despiece` sin cabecera `Authorization` respondió **`200`** en lugar de **`401`** debido a `c.req.path.includes("/portal/")`.

### Corrección
- Se implementó `esRutaPublicaPortalOHealth(method, pathname)` en `supabase/functions/make-server-feea4382/motor/portal_publico.ts` y se conectó en `authMiddleware` (`index.ts`).
- Quita opcionalmente el prefijo `/make-server-feea4382` (por si llega sin recortar desde Edge Functions) y exige coincidencia exacta de método y ruta completa:
  - `GET /health`
  - `GET /portal/:token`
  - `POST /portal/:token/aprobar`
  - `POST /portal/:token/rechazar`
  - `POST /portal/:token/solicitar-cambios`
- Pruebas HTTP reales verificadas: las 4 rutas del portal y `/health` responden sin sesión; `/ordenes-trabajo/portal/despiece`, `/ordenes-trabajo/portal/ficha`, `/clientes/portal/info`, `/portal/tok-1/extra`, `DELETE /portal/:token`, `/clientes/health` y `POST /cotizaciones/cot-123/generar-token-portal` devuelven `401`.

---

## C. Margen del configurador sin multiplicar por 100

- En `motor/costeo.ts:372`, `margen_sobre_precio = ganancia / precio_sugerido` (fracción `0..1`).
- En `ConfiguradorEquipo.tsx:1167` se imprimía `${costeo.margen_sobre_precio.toFixed(1)}%` (mostrando `0.3%` en lugar de `25.0%`).
- Se agregó `formatearMargenPorcentaje` en `src/app/utils/costeo.ts` multiplicando la fracción por 100, se conectó en `ConfiguradorEquipo.tsx` y se cubrió en `src/app/utils/costeo.test.ts`.

---

## D. Fallas de carga silenciosas que parecían "sin datos"

### Reproducción antes de corregir
- `useSupabaseData.ts` tenía `.catch(() => [])` en `ordenes`, `lineas`, `fases`, `presupuestos`, `proveedores`, `compras-proveedor`, `cotizacion-eventos` y en el refetch tras `generarOrdenesDesdeCotizacion` (sobrescribiendo listas ya cargadas con `[]`), además de `.catch(() => null)` silencioso en `refrescarCotizaciones`.
- `CalidadInspeccionModal.tsx` tenía `calidadApi.listarOperarios().catch(() => [])`.

### Corrección y pruebas
- Se creó `src/app/utils/cargaDatosResiliente.ts` (`cargarRecursosIndependientes`, `actualizarErrorRecurso`, `combinarErroresTrasReintento`) basado en `Promise.allSettled`.
- En `useSupabaseData.ts` se reemplazaron los `.catch(() => [])` por cargas independientes: si un recurso falla, no tumba los demás ni borra datos ya cargados ni guarda `[]` en `localStorage`, y expone `erroresCarga`, `reintentandoCarga` y `reintentarRecursosFallidos`.
- En `src/app/App.tsx` se muestra un banner visible con variables semánticas indicando exactamente qué recursos fallaron y un botón **Reintentar** con bloqueo de doble clic.
- En `CalidadInspeccionModal.tsx` se reemplazó `.catch(() => [])` por `Promise.allSettled`, preservando operarios previos y mostrando un aviso inline con botón **Reintentar** cuando falla `listarOperarios()`.
- En `src/app/utils/cargaDatosResiliente.test.ts` se probó hacer fallar **cada una** de las 7 peticiones de `useSupabaseData` por separado + `operarios` de `CalidadInspeccionModal`, validando aislamiento, preservación de estado previo y recuperación al reintentar.

---

## E. Nombre de archivo en resultado de importación XML

### Reproducción antes de corregir
- Al ejecutar `previsualizarCFDIsMotor` con un XML real (`acero_puebla_noviembre.xml`) y pasar `preview.resultados` (que devuelve `nombre`, no `nombre_archivo`) a `interpretarResultadoImportacionCfdi`, `resumen.filas[0].archivo` devolvía `"F-901"` en vez de `"acero_puebla_noviembre.xml"`.

### Corrección y prueba
- `interpretarResultadoImportacionCfdi` en `src/app/utils/cxpPantallaHelpers.ts` ahora lee `cand?.nombre || cand?.nombre_archivo` antes de caer a folio/UUID.
- Verificado en `src/app/utils/cxpPantallaHelpers.test.ts` consumiendo directamente la salida real de `previsualizarCFDIsMotor`.

---

## Lo que no se verificó
- Render visual en navegador real de `PortalCliente` / `PortalPDF` / banner de `App.tsx` / aviso de `CalidadInspeccionModal` (no se tocaron enlaces de portal reales ni producción; la equivalencia de portal/PDF y el aislamiento de fallas de carga se verificaron mediante pruebas automatizadas sobre las funciones y rutas HTTP reales).

---

## Ronda 2 (cambios requeridos sobre `c0c6bba` — `PORTAL_Y_ERRORES_REVISION_CLAUDE.md`)

### D1. Volumen real de góndola en `configuracion.grupos`
- **Reproducción antes de corregir:** ejecutando `COORDINACION/REVISIONES/arnes_revision_portal/real.ts` (que usa `valorDesdeTextoVolumen`), `30`, `38` y `50` salían en el portal como `Semirremolque Gondola 45 M3` en lugar de `30 M3`, `38 M3` y `50 M3` porque `sanitizarGruposConfiguracion` descartaba objetos `{ opcion: "personalizado", m3, raw }`.
- **Corrección:** `sanitizarGruposConfiguracion` en `motor/portal_publico.ts` ahora limita `grupos` exclusivamente a `volumen` y `tina_material`, conservando escalares, objetos y arreglos con la lista blanca estricta de subcampos permitidos (`opcion`, `clave`, `m3`, `raw`, `valor`, `texto`, `cantidad`, `marca`, `medida`) y descartando cualquier clave de costo/margen/otro grupo.
- **Verificación:**
  - `arnes_revision_portal/real.ts` devuelve ahora `Semirremolque Gondola 30 M3`, `38 M3` y `50 M3` idénticos al sistema.
  - Prueba `R2-D1` en `portal_publico_rutas.test.ts`: genera volúmenes con `valorDesdeTextoVolumen` para `30`, `38`, `50`, decimal `37.5`, forma antigua `{ opcion: "m3_30" }` y `tina_material` (objeto y arreglo), probando nombres de producto con y sin acento (`"Góndola Hardox"` y `"Semirremolque Gondola"`) y verificando que ningún centinela de costo dentro de esos objetos/arreglos aparezca en el JSON.

### D2. Columnas faltantes en el `select` de `items_cotizacion`
- **Corrección:** se agregaron `numero_proyecto, incluir_setup, meses_cobrados, asientos_extra` al `select` de `items:items_cotizacion(...)` en `GET /portal/:token` (`index.ts`).
- **Verificación:** prueba `R2-D2` en `portal_publico_rutas.test.ts` con mock que respeta exactamente las columnas del `select`, colocando `numero_proyecto: "PRJ-COL-77"`, `incluir_setup: false`, `meses_cobrados: 3`, `asientos_extra: 4` en las columnas y `metadata: {}` vacío.


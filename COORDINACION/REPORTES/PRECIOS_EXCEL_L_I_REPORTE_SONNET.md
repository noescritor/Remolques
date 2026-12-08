ESTADO: COMPLETO

# Precio de venta automatico (L) y reportes de CxP en Excel (I)

Rama `precios-excel-2026-12-08` (worktree `Remolques_precios_excel`, base `7256aba`). Ultimo commit de codigo: `54439bd`; el commit del reporte es el que sigue. Sin push, sin tocar main, sin produccion.

## Que hice

### Parte L
- Migracion `20261208_02_precio_venta_auto.sql` (aditiva, idempotente, en BEGIN/COMMIT, corrida 2 veces sin error):
  - `productos.precio_manual BOOLEAN NOT NULL DEFAULT false`;
  - parametro `margen_venta_pct = {"general": 0.35}` sembrado solo en organizaciones que ya tienen parametros (ON CONFLICT DO NOTHING);
  - funcion `margen_venta_vigente(org)`: lee `parametros_costeo` de esa organizacion; 0.35 si falta o es invalido (no objeto, no numero, <0 o >10);
  - trigger `trg_productos_precio_venta_auto` BEFORE INSERT OR UPDATE OF costo, precio_manual: con `precio_manual=false` y `costo>0`, `precio_unitario = ROUND(costo*(1+margen),2)`; costo 0 o NULL no toca el precio;
  - RPC `recalcular_precios_venta(p_org)`: solo no manuales con costo>0 de esa organizacion y solo los que realmente cambian; devuelve el conteo. SECURITY DEFINER, `search_path` fijo, EXECUTE solo a `service_role` (tambien `margen_venta_vigente`).
- API: `POST /catalogo-costos/recalcular-precios-venta` (organizacion del contexto, cuerpo ignorado; 403 si no es admin/propietario; error de la RPC mapeado a 500 con mensaje en espanol). `GET/PUT /catalogo-costos/parametros` ahora manejan `margen_venta_pct` (validacion 0 a 10, 400 si no).
- Pantalla:
  - pestana Utilidad: tarjeta "Margen de venta de piezas (%)"; al guardar pregunta si recalcula ahora; estados cargando/error con Reintentar;
  - Productos (modal): casilla "Precio manual"; sin marcar, el precio se muestra calculado y de solo lectura con el texto "costo x 1.35" (o el margen vigente, ", sin IVA"); si el margen no se pudo leer muestra el error con Reintentar y no inventa un precio;
  - pestana nueva "Pendientes de costo" en Catalogo de costos: lista de `GET /productos?sin_costo=1` (ruta existente) con nombre, unidad, categoria y tipo, buscador, contador "Faltan N", captura en linea con Enter o Guardar (ruta existente `PUT /productos/:id` con `{costo}`; el precio sale por el trigger y el renglon desaparece), estados cargando/error/ok con Reintentar, sin `.catch(() => [])`; si el guardado falla se conserva lo capturado y el renglon marca el error; doble Enter/clic no duplica (candado por id). "Descargar Excel" con columnas id, nombre, unidad y costo vacio (exporta todos los pendientes, no solo los filtrados). "Subir Excel" (opcional, hecho): vista previa (se actualizan / con error / omitidas) y no guarda nada hasta confirmar.

### Parte I
- Reporte de facturacion: boton "Exportar Excel" junto al CSV, mismo `exportar=1` (todos los registros). Mismas 15 columnas y filas que el CSV, montos como numeros con formato de moneda (MXN o US$ por fila), fechas como fechas (serial + `yyyy-mm-dd`), dias de atraso entero, encabezado congelado y anchos. El CSV se queda y se verifico que su contenido es identico al anterior (copia literal del codigo viejo en la prueba, 1,500 filas con nulos y comillas).
- Conciliacion: botones "Excel general" y "Excel del proveedor" junto a los PDF. Las filas salen de funciones puras (`utils/cxpReporteFilas.ts`: `construirSeccionesGeneral`, `construirDatosProveedor`) que ahora consumen el PDF y el Excel. Nombre de archivo con periodo y fecha: `CxP_proveedores_<desde>_<hasta>_<hoy>.xlsx` y `CxP_<proveedor>_<desde>_<hasta>_<hoy>.xlsx`.
  - Excel general: una hoja por moneda con renglon TOTAL + "Datos del reporte".
  - Excel del proveedor: Resumen, Facturas, Pagos, Pedidos, Notas de credito, Devoluciones, Movimientos MXN/USD (con renglon DEBE AL CORTE) y "Datos del reporte".
- Escritor de xlsx propio (`utils/excelTipado.ts`) sobre `xlsx` ya instalado: SheetJS Community no escribe paneles congelados, asi que se parchea el XML de cada hoja usando `XLSX.CFB` (escritor de zip del propio SheetJS). Sin dependencias nuevas.
- Regresion del PDF: renderice el PDF viejo (HEAD antes del refactor) y el nuevo con `@react-pdf/renderer` en Node para 5 casos (general MXN+USD, solo USD, vacio; proveedor completo con anulados/anticipos/>6 partidas, proveedor vacio): el contenido de los streams descomprimidos es identico en los 5. (Script temporal, no se commitea.)
- `utils/conciliacionExcel.ts`: no encajo reutilizarlo (modelo de datos y columnas distintos: estado de cuenta contra banco/facturas por pedir); no se toco.

## Archivos tocados
- Nuevos: `supabase/migrations/20261208_02_precio_venta_auto.sql`, `docs/precios/verificacion_L.sql`, `docs/precios/prueba_L_base_desechable.sql`, `src/app/utils/precioVenta.ts`, `precioVentaApi.ts`, `excelTipado.ts`, `cxpReporteFilas.ts`, `src/app/components/CatalogoCostos/PendientesCostoTab.tsx`, `MargenVentaCard.tsx`, pruebas `motor/precio_venta.test.ts`, `precios_venta_rutas.test.ts`, `src/app/utils/precioVenta.test.ts`, `cxpReporteExcel.test.ts`.
- Modificados: `index.ts`, `motor/catalogo_costos.ts`, `CatalogoCostosMain.tsx`, `ProductosList.tsx`, `types/index.ts` (precio_manual), `CxpReporteFacturacionTab.tsx`, `CxpReportePDF.tsx` (consume las funciones puras; se exporta `describirFiltros`), `CxpConciliacionContablePanel.tsx`.

## Pruebas
- Base local `rev_precios_l` (plantilla `rev_av2`): migracion x2 sin error. `docs/precios/verificacion_L.sql` (solo lectura, sin crear organizaciones) devuelve `t|t|t|t|t|t`.
- `docs/precios/prueba_L_base_desechable.sql` (solo base desechable; crea orgs dentro de transaccion y hace ROLLBACK): `OK: 9 casos de precio automatico` (costo cambia precio y redondea 123.45 -> 166.66; manual no cambia; costo 0 y NULL no tocan; margen de otra organizacion no se mezcla; RPC solo cambia no manuales de su organizacion, devuelve conteo y la segunda corrida da 0; quitar manual recalcula).
- `revisar_columnas.py` sobre `motor/catalogo_costos.ts` contra `rev_precios_l`: salida vacia (exit 0).
- Deno nuevas (28): motor con simulador estricto de columnas (`parametros_costeo`, `costos_historial`), ruta real `app.request` de `POST /catalogo-costos/recalcular-precios-venta` (org del contexto aunque el cuerpo traiga otra, 403, error mapeado a 500, y `PUT parametros` 400), utilidades de precio y de pendientes/Excel, y Excel: >1,000 filas con centavos exactos, totales del Excel = totales del PDF columna por columna, fechas/numeros reales, encabezado congelado, CSV identico al viejo, reglas de monedas iguales a la regla anterior (copia literal).
- Gate `node scripts/verificar.mjs --limpio`: TODO OK 11/11, **673 pruebas pasan, 0 fallan** (645 + 28), tsc 44 errores (baseline 55), build OK, HEAD limpio OK. `git status` limpio.

## Mutaciones (6 de 6 detectadas)
| Mutacion | Deno | Base local |
|---|---|---|
| 1.35 por 1.30 (default SQL, semilla y JS) | 2 fallan (calcularPrecioVenta, margenVigente) | caso 1 |
| quitar condicion `precio_manual` (trigger y RPC) | 0 (las pruebas Deno no ven SQL) | caso 3 |
| `>` por `>=` en el costo (SQL y JS) | 1 falla (calcularPrecioVenta) | caso 2 |
| quitar filtro de organizacion (RPC, margen y ruta toma org del cuerpo) | 1 falla (ruta real) | caso 5 |
| total del Excel que omite una columna | 1 falla (totales Excel = PDF) | no aplica |
| redondeo distinto (ROUND a 1 decimal / floor) | 5 fallan | caso 6 |
Nota: la mutacion 2 solo la detecta el script SQL de base desechable, que no corre dentro del gate.

## Despliegue
1. Luis corre la migracion `20261208_02_precio_venta_auto.sql` (de `supabase/migrations`) en produccion.
2. Luis corre su SQL de carga `Remolques/COORDINACION/SQL_PARA_LUIS/2026-12-07-PRECIOS-35/` si no lo ha corrido (esta rama no carga precios). Es compatible: ese UPDATE no toca `costo`, asi que el trigger no se dispara.
3. Implementar `remolques-api` y despues `remolques-web`. No implementar el api antes de la migracion (el `PUT parametros` y la RPC la necesitan).
4. Verificacion en produccion: correr `docs/precios/verificacion_L.sql` (solo lectura): esperado `t|t|t|t|t|t`.

## Riesgos
- Efecto del trigger en datos existentes: cualquier producto no manual cuyo costo se actualice (pantalla, recepcion de almacen, acero CFDI, etc.) pasa a `costo x margen`, aunque su precio fuera otro. Los productos con precio propio hay que marcarlos "Precio manual" antes (o al editarlos). Los 322 con costo quedan igual que con el SQL de Luis.
- El trigger solo se dispara al cambiar `costo` o `precio_manual`. Un `PUT /productos/:id` que mande solo `precio_unitario` (sin costo) sigue pudiendo escribir el precio por API; la pantalla lo bloquea pero el API no.
- La RPC y el trigger no escriben en `historial_precios` (no habia historial de precios por recalculo masivo). La pantalla de productos manda el precio calculado, asi que su historial registra el mismo valor que pone el trigger.
- La vista del modal calcula el precio en JS; la base es la fuente de verdad. Diferencia teorica de 1 centavo posible en redondeos en el limite.
- `PUT /productos/:id` (ruta existente que usa Pendientes de costo) filtra solo por id y depende de RLS del cliente del usuario; no lo cambie.
- Los archivos .xlsx se verificaron releyendolos con SheetJS y `zipfile` de Python, pero no se abrieron en Excel real; el panel congelado se inyecta en el XML de cada hoja. Conviene abrir uno en Excel antes de dar por cerrado.
- No probe en navegador (BASE_URL en `utils/api.ts` esta fija a la API de produccion).
- En la ventana de Conciliacion ya existia un boton "Exportar Excel" (otro libro, con tablas de conciliacion); queda junto a "Excel general", puede confundir los nombres.
- Las pruebas de Excel importan `npm:xlsx@0.18.5` en Deno (el gate lo resolvio sin problema; requiere cache de npm).

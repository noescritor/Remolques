# Reporte — Kilos de acero comprados por mes

- **Rama**: `acero-kilos-2026-12-04` (desde `main` `3cad627`).
- **Despliegue esperado**:
  1. Correr `COORDINACION/SQL_PARA_LUIS/2026-12-04-ACERO-KILOS/diagnostico.sql` (solo lectura) en SQL Editor de Supabase para revisar la lista sugerida de proveedores de acero.
  2. Correr `supabase/migrations/20261204_01_proveedores_acero.sql` (idempotente, verificación de 1 sola fila).
  3. **Rebuild** de `remolques-api` en EasyPanel.
  4. **Rebuild** de `remolques-web` en EasyPanel.
  5. Luis marca los proveedores correspondientes con la casilla **"Proveedor de acero"** en el módulo Proveedores.

---

## 1. Reglas implementadas

### 1.1 Proveedores de acero (`proveedores.es_acero`)
- Migración `supabase/migrations/20261204_01_proveedores_acero.sql`: agrega `es_acero boolean not null default false` e índice parcial `idx_proveedores_org_es_acero`. No marca ningún proveedor automáticamente.
- `diagnostico.sql` (solo lectura): cruza `proveedores` contra `acero_precios.proveedor` por nombre/razón social normalizados y muestra el conteo de registros en `acero_precios` y facturas vigentes como sugerencia para Luis.
- `motor/proveedores_pagos.ts`: agregado `"es_acero"` a `CAMPOS_PROVEEDOR_EDITABLES` (con normalización booleana) y filtro `solo_acero` en `listarProveedoresMotor` y `GET /proveedores`.
- `ProveedoresList.tsx`: casilla **"Proveedor de acero"** en la ficha de alta/edición, badge `Proveedor de acero` en la lista y casilla de filtro **"Solo proveedores de acero"**.

### 1.2 Calculadora de kilos y aviso en captura de partidas (`CxpFacturasTab.tsx`)
- Cuando una partida lleva unidad y su clave SAT es **`KGM`** o **`TNE`**, debajo del campo de descripción aparece la ayuda opcional **`Piezas × kg/pza`** (dos inputs compactos efímeros; no se guardan columnas nuevas):
  - En `KGM`: `cantidad = piezas × kg_por_pieza` (ej. `12 × 35 = 420 KGM`).
  - En `TNE`: `cantidad = (piezas × kg_por_pieza) ÷ 1000` (ej. `12 × 35 = 0.42 TNE`).
  - Recalcula `importe = cantidad × precio_unitario` y agrega `(12 pzas × 35 kg)` a la descripción si todavía no lo incluye (actualizándolo si se edita).
- **Aviso no bloqueante en la partida**: cuando el proveedor seleccionado en la factura tiene `es_acero = true` y alguna partida con `tipo = 'concepto'` tiene una unidad que no está en `UNIDADES_PESO` (`KGM`, `GRM`, `TNE`, `LBR`), aparece debajo de la tabla de partidas un recuadro ámbar (`bg-amber-500/10 border-amber-500/30`) con icono de alerta y el texto exacto:
  > *"Para contar kilos de acero, captura el material en Kilogramo. El flete va en una partida aparte."*
  No bloquea el guardado de la factura.

### 1.3 Motor y reporte `GET /cxp/acero/kilos` (`motor/acero_kilos.ts`)
Reutiliza `UNIDADES_PESO` y `clasificarUnidadCfdi` de `motor/acero_cfdi.ts`, así como `cargarTodosEnLotes`, `rangoDePeriodo`, `fechaHoyMexicoISO` y `redondear2` de `motor/conciliacion_cxp.ts`.
- **Qué entra**: facturas no canceladas (`estado <> 'cancelada'`) de proveedores con `es_acero = true`, excluyendo `tipo_documento = 'respaldo_nota'` (misma regla que la conciliación del bloque 3 para no duplicar nota de remisión + respaldo PUE). El mes se toma de `fecha_emision` (una factura del `2026-01-31` cae en `2026-01`).
- **Kilos**: suma de partidas `tipo = 'concepto'` con unidad en `UNIDADES_PESO`: `KGM × 1`, `TNE × 1,000`, `GRM ÷ 1,000`, `LBR × 0.45359237`.
- **Importe del acero**: suma de `importe` de esas partidas de peso, sin IVA (`impuesto_trasladado` y `retencion` se excluyen siempre).
- **Otros cargos**: suma del importe de partidas `otro_cargo` y conceptos de servicio (ej. `E48` flete/maniobras) en esas mismas facturas con acero, menos las partidas `descuento`, sin IVA.
- **Precio promedio por kilo**:
  - `precio_sin_cargos = importe_acero ÷ kilos` (ejemplo rieles: `17,640 ÷ 420 = 42.00`).
  - `precio_con_cargos = (importe_acero + otros_cargos) ÷ kilos` (ejemplo rieles: `(17,640 + 800) ÷ 420 = 43.90`).
- **Monedas**: `MXN` y `USD` separadas en importes y precios promedio; `kilos_totales` sí suma ambas monedas.
- **Por revisar**: facturas de proveedores de acero con conceptos en unidad de pieza (`H87`, `PZA`, etc.) o sin unidad de peso. Se listan aparte con sus conceptos y enlace para recapturarlas; sus importes no entran al precio por kilo.
- **Periodo por defecto**: últimos 12 meses en `America/Mexico_City` usando `rangoDePeriodo('1a', hoy)` (tanto en backend como en frontend desde `src/app/utils/periodosCxp.ts`).

---

## 2. Cómo se ve el reporte en escritorio y a 375 px

- **Escritorio**:
  - Nueva pestaña **"Kilos de acero"** en Cuentas por Pagar junto a **Reporte de Facturación**.
  - Tarjeta superior con selectores `Desde (mes)` y `Hasta (mes)`, conteo de proveedores marcados como de acero y botones **Actualizar** y **Exportar Excel** (4 hojas con todas las filas: `Por mes`, `Por proveedor`, `Facturas`, `Por revisar`).
  - 5 tarjetas KPI en fila (`Kilos totales`, `Acero MXN`, `Precio promedio MXN` sin/con cargos, `Acero USD`, `Por revisar`).
  - Tabla `Resumen por mes` con fila `TOTAL PERIODO` al pie; al hacer clic en cualquier mes se despliegan dos subtablas dentro del mes: **Por proveedor** y **Facturas** (con botón `Ver factura` que lleva a la pestaña Facturas filtrada por proveedor y folio).
  - Debajo, si existen facturas sin unidad de peso, tarjeta destacada en ámbar **Facturas por revisar** con botón `Recapturar`.
- **Móvil (375 px)**:
  - Las pestañas de CxP usan scroll horizontal (`overflow-x-auto`).
  - Los selectores de mes se apilan en 1 columna (`grid-cols-1`), las tarjetas KPI en 2 columnas (`grid-cols-2`), y todas las tablas (resumen por mes, por proveedor, facturas y por revisar) tienen contenedor `overflow-x-auto`.
  - Solo se usan colores semánticos (`bg-card`, `bg-background`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`) compatibles con modo claro y oscuro.

---

## 3. Verificación en Postgres 17 local y `revisar_columnas.py`

1. **`diagnostico.sql`**: ejecutado sin errores sobre base local con cadena completa de `main`.
2. **`20261204_01_proveedores_acero.sql`**: ejecutada **dos veces** consecutivas sin error:
   - Corrida 1: `columna_es_acero_existe = t | total_proveedores = 9 | proveedores_marcados_acero = 0` (1 fila).
   - Corrida 2: `NOTICE: column "es_acero" already exists, skipping` + misma verificación de 1 fila.
3. **`revisar_columnas.py`** contra la base local con la migración aplicada:

```text
python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/acero_kilos.ts rev_acero_kilos
python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/proveedores_pagos.ts rev_acero_kilos
```

Salida (vacía, exit code 0 en ambos archivos):

```text

```

---

## 4. Pruebas automatizadas

- `motor/acero_kilos.test.ts` (4/4 OK, con simulador estricto de columnas): ejemplo rieles (`420 kg`, `$17,640`, `$800`, `$42.00` y `$43.90/kg`, factura del 31 de enero en enero), conversiones `TNE`/`GRM`/`LBR`, exclusión de canceladas, exclusión de proveedores sin `es_acero`, nota + respaldo contada una sola vez, Pieza en `por_revisar`, separación MXN/USD y paginación de 1,050 partidas.
- `acero_kilos_rutas.test.ts` (2/2 OK por rutas reales vía `app.request(...)`): `GET /cxp/acero/kilos?desde=2026-01&hasta=2026-12`, y `POST /proveedores` / `PUT /proveedores/:id` conservando `es_acero: true` hasta la base.

---

## 5. Ronda 2 — Correcciones de revisión (D1–D4 + menores)

### Qué se corrigió
- **D1 (`motor/acero_kilos.ts` y `CxpAceroKilosTab.tsx`)**:
  - Se definió `UNIDADES_SERVICIO_ACERO = new Set(["E48", "ACT"])` en `acero_kilos.ts` (evaluada antes que cualquier otra clasificación y sin tocar `UNIDADES_PIEZA` de `acero_cfdi.ts`).
  - Regla única para conceptos de proveedores de acero: peso (`KGM`, `TNE`, `GRM`, `LBR`) → kilos e importe del acero; servicio (`E48`, `ACT`) → otros cargos; cualquier otra unidad o sin unidad (`H87`, `MTR`, `MTK`, `LTR`, `XBX`, `SET`, `KT`, etc.) → `por_revisar` (no entra a otros cargos ni al precio por kilo).
  - Se agregó `motivo` (`"unidad_no_peso"` o `"sin_kilos_solo_cargos"`) en cada registro de `por_revisar`, visible como badge en la tabla de la pantalla y como columna `Motivo` en la hoja `Por revisar` del Excel.
- **D2 (`src/app/utils/unidadesSat.ts` y `CxpFacturasTab.tsx`)**:
  - Se centralizaron `UNIDADES_PESO_ACERO`, `UNIDADES_SERVICIO_ACERO` y `esUnidadConceptoAceroPorRevisar` en `src/app/utils/unidadesSat.ts`.
  - `hayConceptoAceroSinPeso` usa `esUnidadConceptoAceroPorRevisar`, de modo que capturar `RIELES` en `KGM` y `FLETE` en `E48` (o `ACT`) ya no dispara el aviso.
- **D3 (`CxpFacturasTab.tsx`)**:
  - `aplicarCalculadoraKilos` llama ahora a `recalcularTotalPartidas(copia)` cuando cambia la cantidad, manteniendo el importe total de la factura cuadrado con la suma de las partidas.
- **D4 (`CuentasPorPagarMain.tsx`)**:
  - Se eliminó la copia muerta de `handleAbrirFacturaDesdeAcero` dentro del `useEffect` del debounce.
- **Menores (N1, N4)**:
  - Se excluyeron `_piezas` y `_kgPorPieza` junto a `_otraUnidad` al armar `payloadEnvio.partidas` en `CxpFacturasTab.tsx`.
  - Se agregó comentario en `motor/acero_kilos.ts` explicando por qué la lectura de `proveedores` usa `serviceClient` (RLS sin políticas SELECT para `authenticated`, siempre filtrado por `organizacion_id`).

### Pruebas nuevas y `revisar_columnas.py` (Ronda 2)
- `motor/acero_kilos.test.ts` (5/5 OK): prueba `R2-D1` verificando `RIELES 420 KGM + FLETE 1 E48 + PTR 36 MTR` (`420 kg`, `$17,640`, `$800`, `$42.00` y `$43.90/kg`, y `PTR` en `por_revisar` con `motivo: "unidad_no_peso"`), flete en `ACT` como otros cargos, y factura solo con `FLETE E48` en `por_revisar` con `motivo: "sin_kilos_solo_cargos"`.
- `revisar_columnas.py` sobre `motor/acero_kilos.ts` contra base Postgres 17 local con la migración aplicada:

```text
python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/acero_kilos.ts rev_acero_r2
```

Salida (vacía, exit code 0):

```text

```


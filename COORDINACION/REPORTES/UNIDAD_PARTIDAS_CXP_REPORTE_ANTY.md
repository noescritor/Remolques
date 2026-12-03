# Reporte Anty — Unidad SAT en Partidas de Facturas de Proveedor (CxP)

**Fecha:** 2026-12-03  
**Rama:** `unidad-partidas-cxp-2026-12-03` (desde `main` `7ae108e`)  
**Migraciones SQL nuevas:** Ninguna (se reutilizó `factura_proveedor_partidas.clave_unidad` y `guardar_factura_con_partidas` existentes).

---

## 1. Catálogo Final de Unidades (`c_ClaveUnidad` SAT CFDI 4.0)

Cada clave fue verificada contra el catálogo oficial **`c_ClaveUnidad`** del SAT (CFDI 4.0 / estándar UN/ECE Rec. 20) publicado en `sat.gob.mx` y referencias CFDI 4.0. Todas las 13 claves existen en el catálogo oficial; se anotan los nombres oficiales exactos cuando tienen matiz respecto a la etiqueta corta de pantalla:

| Clave SAT | Nombre mostrado en UI | Nombre oficial `c_ClaveUnidad` (SAT) | Estado de verificación |
|---|---|---|---|
| `H87` | Pieza | Pieza | Confirmada (default en partidas nuevas) |
| `KGM` | Kilogramo | Kilogramo | Confirmada |
| `TNE` | Tonelada | Tonelada (tonelada métrica) | Confirmada (etiqueta corta en UI) |
| `MTR` | Metro | Metro | Confirmada |
| `MTK` | Metro cuadrado | Metro cuadrado | Confirmada |
| `MTQ` | Metro cúbico | Metro cúbico | Confirmada |
| `LTR` | Litro | Litro | Confirmada |
| `SET` | Juego / Conjunto | Conjunto | Confirmada (nombre SAT oficial: "Conjunto") |
| `PR` | Par | Par | Confirmada |
| `KT` | Kit | Kit | Confirmada |
| `XBX` | Caja | Caja | Confirmada |
| `E48` | Unidad de servicio | Unidad de servicio | Confirmada |
| `ACT` | Actividad | Actividad | Confirmada |

Implementado en un único archivo compartido: `src/app/utils/unidadesSat.ts` (y copiado explícitamente en `Dockerfile.backend` para el caché de Deno).

---

## 2. Cambios Realizados

1. **Utilidad compartida (`src/app/utils/unidadesSat.ts`):**
   - `UNIDADES_SAT`, `UNIDAD_SAT_DEFAULT = 'H87'`, `normalizarClaveUnidadSat`, `esClaveUnidadSatValida` (1–3 caracteres alfanuméricos), `esUnidadSatConocida`, `nombreUnidadSat` (devuelve `"Otra: XXX"` si no está en la lista), `etiquetaUnidadSat` (devuelve `"—"` si es vacía/null) y `tipoPartidaLlevaUnidad`.
2. **Validación en API (`supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts`):**
   - En `guardarFacturaConPartidasMotor`: `clave_unidad` es opcional; si viene en `concepto` u `otro_cargo`, exige 1 a 3 caracteres alfanuméricos y la normaliza a mayúsculas; si es inválida devuelve HTTP `400` con `"La unidad debe ser una clave SAT válida (ej. H87, KGM, MTR)"`.
   - En `impuesto_trasladado`, `retencion` y `descuento` siempre normaliza `clave_unidad` a `null`.
   - Conserva explícitamente `clave_unidad` y `clave_sat` en cada partida enviada al RPC `guardar_factura_con_partidas`.
3. **Formulario y detalle (`src/app/components/Finanzas/CxpFacturasTab.tsx`):**
   - Columna **Unidad** con selector entre **Cant.** y **P. Unit.** en alta y edición manual.
   - Las partidas nuevas de tipo `concepto` u `otro_cargo` arrancan en **Pieza (`H87`)**.
   - Opción **"Otra…"** con campo de 2–3 caracteres alfanuméricos en mayúsculas.
   - Si una partida cargada desde XML trae una clave fuera del catálogo (ej. `LBR`), se muestra tal cual como **`Otra: LBR`** sin sobreescribirla a Pieza.
   - En `impuesto_trasladado`, `retencion` y `descuento`, oculta el selector y envía `null`.
   - Al editar cualquier factura, envía siempre `clave_unidad` y `clave_sat` de todas las partidas para no perderlos al guardar.
   - En la tabla expandida de detalle, muestra la unidad junto a la cantidad (ej. `160 Litro`, `40 Kilogramo`, o `—` si no hay clave).
4. **Docker backend (`Dockerfile.backend`):**
   - Agregado `COPY src/app/utils/unidadesSat.ts ./src/app/utils/unidadesSat.ts` para que `deno cache index.ts` funcione en el contenedor.

---

## 3. Pruebas y Verificación
- **Pruebas Deno (`supabase/functions/make-server-feea4382/motor/unidad_partidas_cxp.test.ts`):** 5/5 pasan:
  1. Catálogo `unidadesSat`: devuelve el nombre de cada una de las 13 claves, `"Otra: XXX"` para claves desconocidas (`LBR`, `XXX`) y `"—"` cuando viene vacía.
  2. Factura manual con `kgm`, `MTR` y `ltr` → se guardan como `KGM`, `MTR`, `LTR`.
  3. Partida sin unidad y partida de impuesto → `clave_unidad: null`.
  4. Clave inválida (`kilos`) → HTTP `400` con mensaje exacto.
  5. Editar solo la descripción de una factura con `clave_unidad = LTR` y `clave_sat = 31211604` → ambas se conservan.
- **`node scripts/verificar.mjs --limpio`:** 11/11 TODO OK.

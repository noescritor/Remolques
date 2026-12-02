# Reporte — Decisiones de Costeo de Leolca + Ejes/Suspensiones Cliente/Usado (2026-12-01)

- **Rama:** `costeo-decisiones-2026-12-01` (creada desde `origin/main` en `1ecb6c5`, worktree `Remolques_costeo_decisiones`)
- **Migración SQL:** `supabase/migrations/20261201_01_costeo_decisiones.sql` (idempotente; **no** ejecutada en producción)
- **Alcance respetado:** Sin merge ni push a `main`, sin SQL en producción, sin tocar mano de obra, sin recalcular cotizaciones guardadas, sin crear cuentas ni tocar contraseñas.

---

## Orden de despliegue recomendado

1. **Primero ejecutar el SQL en producción:** `supabase/migrations/20261201_01_costeo_decisiones.sql` en el SQL Editor de Supabase (revisar la tabla de resumen de solo lectura al final).
2. **Segundo: Rebuild de `remolques-api`** en EasyPanel.
3. **Tercero: Rebuild de `remolques-web`** en EasyPanel.

**Por qué SQL primero y Rebuild después:**
- El nuevo motor (`cargar_costos.ts`) lee `indirectos_pct` y `utilidad_pct` de `parametros_costeo` y deja de usar `ganancia_factura`. Si se desplegara `remolques-api` antes del SQL, ambos parámetros faltarían en producción y `precio_sugerido` saldría `null` hasta correr la migración.
- La migración es aditiva e idempotente (`ON CONFLICT DO NOTHING`, conserva `ganancia_factura` sin borrarla y no pisa costos existentes), por lo que ejecutarla mientras corre el backend anterior no afecta la operación.

---

## Reproducción del estado anterior (antes de corregir)

Se reprodujeron los tres comportamientos previos contra `1ecb6c5` mediante `deno eval` sobre `motor/costeo.ts`:
1. **Frente en `$0`:** `costear(datosBase, { grupos: { frente: { opcion: 'concha', medida: '1.50' } } })` devolvía `{"concepto":"frente: concha","cantidad":1,"costo_unitario":0,"importe":0}`.
2. **Ganancia fija `+110,000`:** `costo = 196,827.67`, `ganancia = 110,000`, `precio_sugerido = 306,827.67` (`diff = 110,000.00`).
3. **Pendiente `iva_gondola`:** `costear(datosGondola.gondola_a36, { grupos: {} })` emitía `{ tipo: "iva_gondola", detalle: "El IVA de la góndola está por confirmar..." }`.

---

## Cambios realizados

### 1. Indirectos (2.5%) y utilidad (22%) con redondeo paso a paso
- **`motor/tipos.ts`, `motor/cargar_costos.ts`, `motor/costeo.ts`:**
  - `cargarDatosCosteo` lee `indirectos_pct` y `utilidad_pct` de `parametros_costeo` por `modelo.tipo` (`plataforma`, `dolly`, `gondola`) y `opciones_configuracion.medidas`. `ganancia_factura` deja de usarse en el motor, pero no se borra.
  - Nuevo cálculo redondeando cada paso a 2 decimales (`round2`):
    1. `costo = acero + kits + opciones + mano_obra + ajustes`
    2. `indirectos = round2(costo * indirectos_pct)`
    3. `costo_con_indirectos = round2(costo + indirectos)`
    4. `utilidad = ganancia = round2(costo_con_indirectos * utilidad_pct)`
    5. `precio_sugerido = round2(costo_con_indirectos + utilidad)`
  - `margen_sobre_precio = utilidad / precio_sugerido` y `margen_sobre_costo = utilidad / costo_con_indirectos`.
  - Si falta `indirectos_pct` o `utilidad_pct` para el tipo, se agrega pendiente (`indirectos_no_definidos` / `ganancia_no_definida`) y `precio_sugerido` es `null`.
- **Lectores actualizados:**
  - `motor/presupuesto_desde_costeo.ts`: agrega los indirectos de cada equipo a la sección interna `datos.indirectos` (y `indirectos` / `costo_con_indirectos` a `meta.conceptos_incluidos`).
  - `motor/catalogo_costos.ts` y `src/app/components/CatalogoCostos/CatalogoCostosMain.tsx`: permiten consultar y editar `indirectos_pct` y `utilidad_pct` (%) por tipo de remolque con historial en `costos_historial`.
  - `src/app/utils/costeo.ts`, `src/app/components/Cotizaciones/ConfiguradorEquipo.tsx`, `src/app/components/Cotizaciones/CotizacionEditor.tsx`: muestran `Costo directo`, `Indirectos`, `Costo con indirectos` y `Utilidad` en el desglose interno (y porcentaje multiplicado por 100). Nunca se exponen en el portal ni en el PDF del cliente.

### 2. IVA de la góndola
- Se eliminó el pendiente `iva_gondola` en `motor/costeo.ts`, `motor/tipos.ts` y `src/app/utils/costeo.ts`. La góndola tributa IVA igual que los demás equipos.

### 3. Frentes por medida (`unica_con_medida`)
- Se implementó `normalizarMedidaFrente` en `motor/costeo.ts` (`1.5`, `1.50`, `1.50 m`, `1,50m` → `"1.50"`).
- Si existe fila en `opcion_costos`, gana sobre `medidas`.
- Si no existe fila en `opcion_costos`, consulta `opciones_medidas` (`opciones_configuracion.medidas`), suma el costo unitario y registra pendiente `costo_no_factura` con fuente `Tarifario`.
- Si la medida no existe en el mapa o la opción no tiene medidas (`concha_madera`), deja pendiente `opcion_sin_costo` mencionando la medida.

### 4. Ejes y suspensiones del cliente o usados
- **Migración SQL (`20261201_01_costeo_decisiones.sql`):** inserta `cliente` ("Los proporciona el cliente") y `usado` ("Usado") en `opciones_configuracion` para los grupos `eje` y `suspension` con `ON CONFLICT (grupo_id, clave) DO NOTHING` (sin duplicar).
- **Motor (`motor/costeo.ts`, `motor/tipos.ts`, `src/app/utils/costeo.ts`, `motor/presupuesto_desde_costeo.ts`):**
  - `cliente`: costo `$0`, sin pendiente.
  - `usado`: costo `$0`, sin `opcion_sin_costo`, con pendiente `costo_manual` ("Ejes usados: captura su costo en ajustes manuales" / "Suspensiones usadas: captura su costo en ajustes manuales"). El ajuste manual suma al `costo` y los indirectos + utilidad se calculan sobre él.
- **Despiece / surtido de almacén (`motor/resolver_receta.ts`):** `cliente` y `usado` no tienen filas en `opcion_componentes` y quedan exentos de advertencia de receta faltante; no piden ejes ni suspensiones nuevos.
- **Cotización y PDF del cliente (`motor/texto_especificacion.ts`):** generan `"Proporcionados por el cliente"` y `"Usados"` en `resumen_lineas` (y frases completas en `texto`), evitando renglones vacíos.

### 5. Migración SQL (`supabase/migrations/20261201_01_costeo_decisiones.sql`)
- Inserta `indirectos_pct` (`0.025`) y `utilidad_pct` (`0.22`) para cada organización con `ganancia_factura` (`ON CONFLICT DO NOTHING`).
- Actualiza `PUENTES DE SUSPENSIÓN (PTR A 2 X 6")` a `967.50` y `PTR A 2 X 6" (Tarifario B23)` **solo** cuando su costo actual es `0` o `NULL` (si ya tenía costo `> 0`, conserva su costo y nunca lo marca `"Tarifario B23"`).
- Inserta `plataforma` / `abs/3e_1_retractil` = `27,000` (`fija`, `cantidad_base = 1`, fuente `Tarifario`, `ON CONFLICT DO NOTHING`).
- Copia opciones con misma `cantidad_base` y `escala` y fuente `Supuesto: copiado de <tipo>` (`ON CONFLICT DO NOTHING`), sin tocar ABS de 3 ejes del dolly.
- Inserta opciones `cliente` y `usado` en `eje` y `suspension` (`ON CONFLICT DO NOTHING`).
- Termina con un `SELECT` de solo lectura mostrando todo lo que quedó.

---

## Pruebas ejecutadas

- `motor/costeo.test.ts` (33/33):
  - Cálculo exacto `500,000 → 12,500 → 512,500 → 112,750 → 625,250`.
  - Redondeo paso a paso con decimales (`333,333.33 → 8,333.33 → 341,666.66 → 75,166.67 → 416,833.33`).
  - Parámetros faltantes (`utilidad_pct = null`, `indirectos_pct = null`) → `precio_sugerido = null` + pendiente.
  - Góndola A-36 y Hardox 450 sin pendiente `iva_gondola`.
  - Frentes: `concha 1.50` / `1.5` / `1.50 m` = `7,680` (`Tarifario`), medida inexistente → pendiente mencionando medida, `concha_madera` → pendiente mencionando medida, precedencia de `opcion_costos`.
  - `eje/cliente` (`$0`, sin pendiente, sin pedir en surtido), `suspension/usado` (`$0`, `costo_manual`, sin pedir en surtido), `usado` + ajuste `$15,000` con indirectos y utilidad sobre el total, y texto PDF `"Proporcionados por el cliente"` / `"Usados"`.
  - Portal y PDF sin referencias a indirectos ni utilidad del costeo.
- `motor/cargar_costos.test.ts` (2/2), `motor/presupuesto_desde_costeo.test.ts` (12/12), `motor/generar_presupuesto_cotizacion.test.ts` (9/9, mock actualizado a `indirectos_pct` + `utilidad_pct` sin cambiar código de producción), `motor/catalogo_costos.test.ts` (8/8).
- Migración SQL validada en Postgres local (idempotente, no pisa filas existentes, faltantes `50 → 40`; y ajuste aplicado para puente con costo previo + opciones `cliente`/`usado` con `ON CONFLICT (grupo_id, clave) DO NOTHING`).
- `node scripts/verificar.mjs --limpio`: confirmado en verde antes de entregar.

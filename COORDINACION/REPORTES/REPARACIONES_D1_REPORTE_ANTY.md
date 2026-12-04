# Reporte de Implementación — Bloque D1 (Reparaciones de equipos de clientes)

**Rama:** `reparaciones-d1-2026-12-04`  
**Worktree:** `C:\Users\luisa\Downloads\proyectos_antygravity\Remolques_reparaciones_d1`  
**Base (`main`):** `f18e17f`  
**Alcance:** Órdenes de reparación, catálogo de unidades de clientes, catálogo de tipos de trabajo, cotización versionada con PDF Leolca y dry-run histórico. **D2 (cobros y comprobantes) no va aquí.**

---

## §0. Investigación previa (Excel reales y código existente)

### (a) Fórmula real en `REPARACIONES #9.xlsx` (110 hojas analizadas; 14 con bloque de utilidad)
- **Sobre qué se aplica la utilidad:** sobre la suma completa de **mano de obra + materiales + servicios** (`base = SUM(mano_obra) + SUM(materiales) + SUM(servicios)`; `utilidad = base * utilidad_pct / 100`).
- **¿El IVA va sobre el subtotal con utilidad?:** **Sí.** `subtotal = base + utilidad`, `iva = subtotal * 0.16`, `total = subtotal + iva`.
- **¿Cómo se redondea?:** Excel mantiene precisión completa en celdas intermedias y muestra 2 decimales al final. Con cálculo exacto intermedio y redondeo a 2 decimales en un solo lugar (`redondear2`) sobre los campos de salida, **8 de 8 hojas consistentes se reproducen al centavo exacto (`0.00` de diferencia)**:

| Hoja (`REPARACIONES #9.xlsx`) | Utilidad % | IVA % | Base | Total Excel | Total `calcularCotizacionReparacion` | Diferencia |
|---|---:|---:|---:|---:|---:|---:|
| `#96` | 30 % | 16 % | 2,595.00 | 3,913.26 | 3,913.26 | 0.00 |
| `#97` | 30 % | 16 % | 65.125 | 98.21 | 98.21 | 0.00 |
| `#98` | 30 % | 16 % | 12,447.45 | 18,770.75 | 18,770.75 | 0.00 |
| `#100` | 30 % | 16 % | 810.00 | 1,221.48 | 1,221.48 | 0.00 |
| `#101` | 30 % | 16 % | 449.25 | 677.47 | 677.47 | 0.00 |
| `#102` | 25 % | 16 % | 12,598.66 | 18,268.06 | 18,268.06 | 0.00 |
| `#103` | 30 % | 16 % | 14,270.00 | 21,519.16 | 21,519.16 | 0.00 |
| `#105` | 30 % | 16 % | 325.00 | 490.10 | 490.10 | 0.00 |

- **Inconsistencias reales detectadas en otras hojas (no forzadas):**
  - **Hoja `#104` (≈24.43 % efectivo):** la fórmula en Excel es `=SUM(G14:G24)*0.3`, pero omitió incluir las filas `G25:G26` (`$2,927.00`) dentro del rango de utilidad aunque sí las incluyó en `SUBTOTAL = SUM(G14:G27)`. Por eso la utilidad efectiva quedó en `24.43 %` (`$22,758.73`) en lugar de `30 %` sobre toda la base (`$23,777.32`).
  - **Hoja `#109` (≈21.35 % efectivo):** mismo error de rango truncado en Excel (`=SUM(G14:G21)*0.3`, dejando fuera `G22:G23` por `$4,300.00`).
  - **Hoja `#74`:** usa `35 %` (`*0.35`).
  - **Hoja `#67`:** formato atípico con precios con IVA incluido (`/1.16`) y utilidad `35 %` solo a mano de obra (`0 %` a materiales).
  - **Hojas antiguas (`#0`–`#72`):** varias no desglosan utilidad ni IVA (`utilidad_pct = 0`, `iva_pct = 0`).

### (b) Tipos de trabajo más frecuentes en `RESUMEN DE REPARACIONES.xlsx`
- **LISTA GENERAL #9 (198 filas con datos):** `ALINEACION` (9), `SISTEMA RETRACTIL` (5), `PINTURA GENERAL` (3), `RESOLDAR PIERNAS` (3), `MARCAR` (3), `ENDEREZAR` (3), `CAMBIAR PUENTES DAÑADOS` (3), `REVISAR AMORTIGUADORES` (3), `MODIFICAR BICICLETEROS` (2), `REPARACION GENERAL` (2), `PONER PORTALLANTAS` (2), `PONER PISO DE PLASTICO` (2), `RECONSTRUCCION Y CAMBIO DE MATERIAL OBSOLETO` (2).
- **GARANTIAS (51 filas con datos):** `ALINEACION` (20), `REFORZAR CANASTILLA` (5), `NO LEVANTA EL RETRACTIL` (4), `PISO BOTADO` (2), `REVISAR LUZ Y AIRE` (2), `RESOLDAR PIERNAS` (2), `REVISAR AMORTIGUADORES` (2).
- **Propuesta de catálogo adicional** (además de los 7 sembrados en migración): *Cambiar puentes dañados*, *Revisar amortiguadores*, *Revisar luz y aire / ABS*, *Enderezar / estructura*, *Piso (lámina o plástico)*, *Portallantas / bicicleteros*, *Reparación general*.

### (c) Limpieza de datos (`LISTA GENERAL #9`, 198 filas)
- **Placas:** `93` vacías, `3` con `"S/P"`/`"S/N"`, `92` valores distintos, `8` placas repetidas (unidades que entraron más de una vez).
- **NIV:** `190` vacíos, `0` con `"S/P"`, `8` valores distintos, `0` NIV repetidos.
- **Fechas sucias:** `4` fechas fuera de rango lógico (`<2020` o `>2026`).

### (d) `POST /produccion/ordenes` (`crearOrdenManualMotor`)
- **Cómo funciona hoy:** acepta crear una orden manual sin cotización (`cotizacion_id = NULL`, `origen = 'manual'`), exigiendo solo `cliente_id` o `etiqueta`. Genera nomenclatura consecutiva vía `obtener_siguiente_produccion` y asigna las fases de fabricación de la línea (`plataforma`, `dolly`, `gondola`, `traila`) más su `proyecto_pedido` automático. Desde `20261127_01_equipos_gestion.sql` soporta `cancelada_el`.
- **Integración opcional (§4.5):** en reparaciones `aprobada`/`en_proceso` se habilitó el botón opcional **"Enviar a planta"** que llama a `POST /produccion/ordenes` con etiqueta `REP-xxxx · <trabajo>`. Si Leolca define que las reparaciones requieren fases propias (pregunta 11), se ajustará posteriormente.

---

## 1. Qué se construyó

- **Migración idempotente (`supabase/migrations/20261206_01_reparaciones_d1.sql`):**
  - Tablas: `equipos_cliente` (índice único parcial `uq_equipos_cliente_org_niv` excluyendo vacío/`S/N`; placas no únicas), `reparacion_tipos` (semilla idempotente de los 7 tipos base vía `sembrar_reparacion_tipos`), `reparaciones` (CHECKs de estatus, `fecha_salida >= fecha_entrada`, `motivo_sin_cobro` y `motivo_cancelacion`; trigger que valida `reparacion_origen_id` del mismo cliente), `reparacion_equipos` (trigger que bloquea equipo de otro cliente), `reparacion_cotizaciones` (trigger que hace inmutable una cotización `aprobada`), `reparacion_cotizacion_mano_obra`, `reparacion_cotizacion_conceptos` (triggers anti-edición si la cotización padre está `aprobada`), y `reparacion_folios`.
  - RLS `SELECT` por organización en las 8 tablas (sin `INSERT`/`UPDATE`/`DELETE` directo para `authenticated`).
  - RPCs atómicas `SECURITY DEFINER` (`GRANT EXECUTE ... TO service_role`): `crear_reparacion` (folio atómico `REP-0001` con bloqueo por fila en `reparacion_folios` + reparación + equipos + trabajos en una transacción) y `cancelar_reparacion` (idempotente con `FOR UPDATE`).
- **Función pura compartida:** `supabase/functions/make-server-feea4382/motor/reparaciones_calc.ts` y `src/app/utils/reparacionesCalc.ts` (paridad verificada en pruebas Deno) con `calcularCotizacionReparacion`, `redondear2`, transiciones de estatus/estado y validación de fechas.
- **Servidor (`motor/reparaciones.ts` + `index.ts`):** rutas `GET/POST/PUT /equipos-cliente`, `GET/POST/PUT /reparacion-tipos`, `GET/POST/PUT /reparaciones`, `GET /reparaciones/:id`, `POST /reparaciones/:id/cancelar`, `GET/POST/PUT /reparaciones/:id/cotizaciones` y `POST /reparaciones/:id/cotizaciones/:cid/estado`. Paginación >1,000 filas con `.range()` + `.order("id")`, recálculo obligatorio de totales en servidor y mapeo completo de errores SQL (`23505`, `22P02`, `22007`, `22008`, `23503`, `23514`).
- **Pantallas (`src/app/components/Reparaciones/`):**
  - `ReparacionesListPage.tsx` (`/reparaciones`, entrada "Reparaciones" en `ModernLayout.tsx`), `NuevaReparacionModal.tsx` (reutiliza `ClienteModal`, alta rápida de tipo, multi-equipo/multi-trabajo, garantía, no se cobra, aviso no bloqueante de NIV/placas en otro cliente, `guardandoRef` anti doble clic), `ReparacionDetallePage.tsx` (`/reparaciones/:id` con pestañas Resumen, Cotización —sugerencia de `operarios` activos, vista previa en vivo, versiones, solo lectura al aprobar + "Nueva versión"— y Cobranza con aviso de D2).
  - **PDF (`ReparacionCotizacionPDF.tsx`):** membrete **Armadora Leolca S.A. de C.V.** (`ALE1808225X5`), datos del cliente/unidades/trabajos, tabla de mano de obra por trabajador, tabla de materiales y servicios, y totales calculados con `calcularCotizacionReparacion`. *Diferencia vs hoja Excel actual:* el PDF del sistema presenta mano de obra en tabla estructurada separada (en Excel iba en columnas laterales `J:L`) y siempre desglosa subtotal de mano de obra, materiales y servicios antes de utilidad e IVA.
- **Importación dry-run (`scripts/importar_reparaciones.mjs`):** genera `COORDINACION/REPORTES/REPARACIONES_IMPORT_DRYRUN.md` (solo conteos agregados, sin datos personales) y `COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv` (fuera de git, agregado a `.gitignore`). Validado contra `rev_rep_d1` con `ROLLBACK`: **135/135** registros limpios creados sin errores.

---

## 2. Supuestos pendientes de confirmación por Leolca (`PREGUNTAS_LEOLCA_COBRANZA_2026-12-04.md`)

- **Pregunta 7 (Utilidad):** editable por cotización, `30 %` por defecto.
- **Pregunta 8 (Fórmula):** utilidad sobre `(mano de obra + materiales + servicios)` e IVA `16 %` sobre `(base + utilidad)`, como en las hojas más recientes (`#96–#107`).
- **Pregunta 9 (Placas/NIV vacíos):** permitidos vacíos; `"S/N"` no bloquea unicidad de NIV.
- **Pregunta 10 (Garantías):** ligadas a `reparaciones.reparacion_origen_id` del mismo cliente (no a `ordenes_trabajo` de equipos fabricados; si Leolca confirma que también quieren ligar garantías a remolques nuevos fabricados, se agregará una FK opcional en una iteración siguiente).
- **Pregunta 11 (Fuera de planta):** botón "Enviar a planta" implementado como acción opcional vía `POST /produccion/ordenes`.
- **Pregunta 12 (Historial):** solo dry-run; nada cargado en producción.

---

## 3. Verificación y evidencia

- **PostgreSQL 17 local (`rev_rep_d1`, ya eliminada) sobre toda la cadena de `main` (`20261205_01`):**
  - `20261206_01_reparaciones_d1.sql` ejecutada **2 veces**: `MIGRATION_2X_OK`.
  - `docs/reparaciones/verificacion_D1.sql`: `VERIFICACION_D1_OK` (RLS entre orgs, equipo de otro cliente rechazado, cotización aprobada inmutable en cabecera y renglones, cancelación idempotente, INSERT directo de `authenticated` rechazado).
  - `docs/reparaciones/contrato_esquema_real_D1.sql`: `CONTRATO_ESQUEMA_REAL_D1_OK`.
  - **Concurrencia de folio atómico en 2 sesiones simultáneas:** `REP-0001` y `REP-0002` sin duplicados ni colisiones.
- **`revisar_columnas.py` sobre `motor/reparaciones.ts` contra `rev_rep_d1`:**
  ```text
  $ python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/reparaciones.ts rev_rep_d1
  (sin salida, código de salida 0)
  ```
- **Pruebas Deno:**
  - `motor/reparaciones_calc.test.ts` (4/4): las 8 hojas reales al centavo + paridad servidor/web + bordes + transiciones.
  - `motor/reparaciones.test.ts` (3/3): simulador estricto de columnas, >1,000 filas, recálculo servidor, bloqueo 409 aprobada, mapeo de errores SQL.
  - `reparaciones_rutas.test.ts` (2/2): rutas reales con `app.request(...)` verificando llegada de todos los campos a la RPC, fecha inválida `400`, bloqueo `409` y cancelación con motivo.
  - **Mutaciones (14 mutantes sobre `reparaciones_calc.ts` y `reparaciones.ts`):** **14/14 matados, 0 vivos**.
- **Browser E2E (Chrome headless, datos sintéticos, sin tour de bienvenida):**
  - `E2E_REPARACIONES_D1_ALL_OK` (`consoleErrors: 0`, `overflow 768px: 0px`, `overflow 375px: 0px`): API cortada en carga + Reintentar, alta con 2 equipos y 3 trabajos (1 existente + 1 nuevo) + garantía + sin cobro + corte en POST preservando datos + doble clic (1 solo POST), cotización exacta a hoja `#105` (`$490.10`), aprobación en solo lectura + Nueva versión, PDF Leolca, pestaña Cobranza D2 y cancelación con motivo.
  - Capturas: `COORDINACION/EVIDENCIA/reparaciones_d1_01_lista_desktop.png` a `05_mobile_375.png`.
- **No regresión de módulos existentes:** `git diff --stat main..HEAD` no modifica `cotizaciones`, `pagos`, `cobros`, vistas de cartera E2 ni tablas de precios.

---

## 4. Despliegue (orden obligatorio tras aprobación)

1. **SQL Editor de Supabase (Luis):** ejecutar `supabase/migrations/20261206_01_reparaciones_d1.sql` (idempotente).
2. **EasyPanel — `remolques-api`:** hacer **Implementar / Rebuild**.
3. **EasyPanel — `remolques-web`:** hacer **Implementar / Rebuild**.

**Qué pasa si falta una pieza:**
- *API nuevo sin migración:* las rutas `/reparaciones*`, `/equipos-cliente*` y `/reparacion-tipos*` devolverán error 500 por tablas/RPC inexistentes; el resto del sistema (cotizaciones, pagos, cobranza E2, producción, CxP) no se ve afectado.
- *Web nuevo con API viejo:* la entrada "Reparaciones" mostrará el estado de error con botón **Reintentar** (sin simular lista vacía ni afectar otras pantallas).

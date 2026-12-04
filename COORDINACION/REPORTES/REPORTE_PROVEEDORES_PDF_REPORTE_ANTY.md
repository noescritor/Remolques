# Reporte — Cuentas por Pagar por Proveedor con Periodos Rápidos y PDF

- **Rama**: `reporte-proveedores-pdf-2026-12-03` (desde `main` `fafa075`, que ya incluye `recibido_por` en `SELECT_PAGOS`).
- **Despliegue esperado**: **sin migración SQL**. Al aprobar PR/merge a `main`: **Rebuild `remolques-api` → Rebuild `remolques-web`**.

---

## 1. Reglas de conteo implementadas

Todos los totales salen de `obtenerConciliacionGeneralMotor` y `obtenerDetalleConciliacionProveedorMotor` en `supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts`, por lo que pantalla, conciliación y PDF cuadran al centavo para el mismo rango.

### Periodos rápidos (`rangoDePeriodo(clave, hoy)`)
Se calculan hacia atrás desde hoy en `America/Mexico_City`, incluyendo hoy:
- `1d` (**Hoy (1 día)**): `[hoy, hoy]`
- `3d` (**3 días**): `[hoy - 2d, hoy]`
- `1s` (**1 semana**): `[hoy - 6d, hoy]`
- `15d` (**15 días**): `[hoy - 14d, hoy]`
- `1m` (**1 mes**): mismo día del mes anterior (clampeado al último día del mes si aplica) + 1 día hasta `hoy` (ej.: `2026-12-03` → `2026-11-04` a `2026-12-03`; `2026-03-31` → `2026-03-01` a `2026-03-31`; `2024-02-29` → `2024-01-30` a `2024-02-29`)
- `3m` (**3 meses**), `6m` (**6 meses**), `1a` (**1 año**): misma regla de meses calendario + 1 día
- `todo` (**Todo**): desde la factura o el pago más antiguo de la organización hasta `hoy`
- `rango` (**Rango…**): fechas `desde` y `hasta` libres

El periodo activo se persiste en la URL (`?periodo=1m`) y su botón se marca con texto (`✓ <etiqueta>`) y `aria-pressed="true"`.

### Reglas por columna (por proveedor y moneda)
- **Regla de fechas**: facturas por `fecha_emision`, pagos por `fecha_pago`, notas de crédito por `fecha`, pedidos (`compras_proveedor`) por `fecha`.
- **Facturas compradas**: número e importe de facturas emitidas en el periodo (`estado <> 'cancelada'`, excluyendo `tipo_documento = 'respaldo_nota'`, igual que la conciliación del bloque 3).
- **Pagadas / Con abono / Sin pagar**: clasificación sobre las facturas compradas del periodo (`saldo <= 0.01` → pagada; `saldo > 0.01` y `pagado + notas_credito > 0.01` → con abono; resto → sin pagar).
- **Canceladas**: contadas aparte (`facturas_canceladas`), nunca sumadas a compradas ni a deuda.
- **Pagos en el periodo**: número y monto de pagos hechos en el periodo (`cxp_pagos_proveedor` no anulados + `pagos_factura` directos sin maestro no anulados), aunque paguen facturas anteriores.
- **Notas de crédito**: número e importe vigentes en el periodo.
- **Pedidos**: órdenes de compra (`compras_proveedor`) del periodo por proveedor, con desglose por estado (`Pendiente` / `Recibida` / `Cancelada`), consultadas en lotes de 1,000 vía `serviceClient` filtrado por `organizacion_id`.
- **Saldo inicial**: saldo acumulado antes de `desde`.
- **Debe al corte**: `saldo_inicial + total_facturado - total_pagado - total_notas_credito` (cuadra exacto con la conciliación y con la última fila de `movimientos`).
- **Saldo a favor**: anticipos o excedentes sin aplicar.
- **Monedas**: `MXN` y `USD` estrictamente separadas (sin conversión) con fila de totales por moneda. Orden por defecto: `debe_al_corte` descendente.

### Modo `exportar=1`
- `GET /cxp/conciliacion?periodo=...&exportar=1` y `GET /cxp/conciliacion/proveedores/:id?periodo=...&exportar=1` devuelven todas las filas sin el tope de 50 de la paginación de pantalla, cargando internamente con `cargarTodosEnLotes` (bloques de 1,000).

---

## 2. Cómo se ve la pantalla (escritorio y 375 px)

- **Escritorio**:
  - Arriba de la tarjeta de conciliación aparece la barra de acciones con **"PDF general"** y, debajo, la fila de botones de **periodos rápidos** (`Hoy (1 día)`, `3 días`, `1 semana`, `15 días`, `1 mes`, `3 meses`, `6 meses`, `1 año`, `Todo`, `Rango…`) con el activo resaltado con `✓` y la leyenda `Periodo activo: 1 mes: 04-nov-2026 a 03-dic-2026`.
  - La tabla `Resumen por Proveedor` muestra las 12 columnas (Proveedor/RFC, Moneda, Facturas compradas con importe, Pag./Abono/S.Pag + Canceladas, Pagos periodo con monto, Notas de crédito, Pedidos con estado `P/R/C`, Saldo inicial, Debe al corte, Saldo a favor, PPD y botón Detalle) y pie con filas `TOTAL GENERAL MXN` / `TOTAL GENERAL USD`.
  - El modal de detalle del proveedor muestra encabezado con RFC, días de crédito, periodo exacto y botón **"PDF del proveedor"**, seguido de tarjetas resumen por moneda y 7 pestañas (`Facturas` con UUID/vencimiento/estado de pago en texto, `Pagos` con `Recibió`, `Pedidos` con partidas y facturas ligadas, `Notas / Dev.`, `Movimientos` cronológicos hasta `DEBE AL CORTE`, `REP`, y `Estado de cuenta`).
- **Móvil (375 px)**:
  - Los botones de periodos rápidos y de acción usan `flex-wrap` para acomodarse en varias filas sin desbordar horizontalmente.
  - Los filtros (`Desde`, `Hasta`, `Moneda`, `Estado fiscal`, `Buscar`) colapsan a 1 columna (`grid-cols-1`).
  - Las tarjetas resumen del detalle colapsan a 2 columnas (`grid-cols-2`) y todas las tablas (general y detalle) van dentro de `overflow-x-auto` para scroll horizontal limpio; el modal usa `w-[96vw] max-h-[90vh] overflow-y-auto`.
  - Todos los colores usan tokens semánticos (`bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`) compatibles con modo claro y oscuro.

---

## 3. Revisión visual de los dos PDFs generados (`@react-pdf/renderer`)

Ambos documentos se generaron y revisaron visualmente con datos de prueba (empresa `Armadora LEOLCA S.A. de C.V.`, RFC `ALE200101AAA`, periodo `1 mes: 04-nov-2026 a 03-dic-2026`):

1. **PDF general (`CxP_proveedores_2026-11-04_2026-12-03.pdf`, 4,771 bytes, 1 página horizontal Letter)**:
   - Encabezado fijo con nombre y RFC de la empresa, título azul "Reporte de Cuentas por Pagar por Proveedor", periodo exacto, filtros aplicados, fecha/hora de generación, usuario, conteo de proveedores y nota "Monedas separadas (sin conversión)".
   - Dos secciones separadas (`Moneda MXN` y `Moneda USD`), cada una con tabla de 12 columnas en cabecera oscura `#1f2937`, filas alternadas claras, conteos e importes formateados con `formatearMonedaDe` y fila final `TOTAL MXN` / `TOTAL USD` en negritas.
   - Pie de página con título y `Página 1 de 1`.
2. **PDF del proveedor (`CxP_Aceros_del_Norte_SA_2026-11-04_2026-12-03.pdf`, 11,111 bytes, 2 páginas verticales Letter)**:
   - Encabezado fijo en ambas páginas con empresa, RFC, título "Estado de Cuenta de Proveedor", datos del proveedor (nombre, RFC, `Crédito: 30 días`), periodo exacto y fecha/usuario de generación.
   - Tarjetas de resumen por moneda (`Resumen MXN` y `Resumen USD`) en cuadrícula de 4 bloques.
   - Tablas detalladas y legibles de `Facturas del periodo` (con UUID, emisión, vencimiento, importe, pagado, saldo y estado en texto `Pagada`/`Con abono`/`Vencida`), `Pagos del periodo` (incluyendo `Recibió: Juan Pérez` y facturas aplicadas), `Pedidos (órdenes de compra)` (con partidas y facturas ligadas), `Notas de crédito y Devoluciones`, y `Movimientos en orden de fecha` por moneda terminando en `DEBE AL CORTE (MXN) $8,300.00` y `DEBE AL CORTE (USD) US$ 400.00` en página 2, con pie `Página 1 de 2` / `Página 2 de 2`.

---

## 4. Salida de `revisar_columnas.py`

Comando ejecutado contra Postgres 17 local (`rev_proy2`, cadena completa de migraciones):

```text
python -I COORDINACION/HERRAMIENTAS/revisar_columnas.py supabase/functions/make-server-feea4382/motor/conciliacion_cxp.ts rev_proy2
```

Salida (vacía, exit code 0):

```text

```

*(Nota de Claude al integrar, 2026-12-04: `proveedores.activo` sí existe (migración `20261127_03`); el falso positivo venía de la base de revisión incompleta. Se restauró `select("id, activo")` en `importarComplementosPagoMotor`.)*

---

## 5. Pruebas automatizadas

- `motor/reporte_proveedores.test.ts` (4/4 OK): `rangoDePeriodo` (todos los botones, 31 de marzo, 29 de febrero bisiesto y `todo`), simulador estricto de columnas con caso manual completo (3 facturas, pago a factura previa, cancelada, NC, pedidos, MXN/USD separados, cuadre exacto con detalle y movimientos), y `exportar=1` con 1,065 facturas y 61 proveedores.
- `reporte_proveedores_rutas.test.ts` (2/2 OK): rutas reales `GET /cxp/conciliacion?periodo=1m&exportar=1` y `GET /cxp/conciliacion/proveedores/:id?periodo=1m&exportar=1` vía `app.request(...)`.
- Prueba real de renderizado `@react-pdf/renderer` para ambos PDFs (`%PDF-1.3`, 4,771 bytes y 11,111 bytes, revisados visualmente).

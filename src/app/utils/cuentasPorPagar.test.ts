// @ts-nocheck
import { assertEquals, assertThrows, assert } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import {
  saldoFactura,
  convertirAPesos,
  diasAtraso,
  cubeta,
  resumenCuenta,
  saldoAFecha,
  conciliar,
  usoDeCredito,
  formatearMonedaDe,
  fechaLocalISO,
  calcularImportesAPagar,
  adaptarConciliacionProveedor,
  adaptarCreditoProveedor,
  FacturaRef,
  PagoRef,
} from "./cuentasPorPagar.ts";

// ── 1. PRUEBAS DORADAS CON EL ESTADO DE CUENTA REAL DE CADECO AL 29/10/2026 ──

const FACTURAS_CADECO_GOLDEN: FacturaRef[] = [
  {
    id: "f-21644",
    folio: "21644",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-03",
    fecha_vencimiento: "2026-07-03",
    moneda: "USD",
    importe: 2354.80,
    pagos: [{ monto: 2066.61, fecha_pago: "2026-07-10", anulado: false }], // Saldo: 288.19
  },
  {
    id: "f-21667",
    folio: "21667",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-05",
    fecha_vencimiento: "2026-07-05",
    moneda: "USD",
    importe: 526.71,
  },
  {
    id: "f-21754",
    folio: "21754",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-17",
    fecha_vencimiento: "2026-07-17",
    moneda: "USD",
    importe: 2354.80,
  },
  {
    id: "f-21788",
    folio: "21788",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-19",
    fecha_vencimiento: "2026-07-19",
    moneda: "USD",
    importe: 265.08,
  },
  {
    id: "f-21815",
    folio: "21815",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-23",
    fecha_vencimiento: "2026-07-23",
    moneda: "USD",
    importe: 711.90,
  },
  {
    id: "f-21839",
    folio: "21839",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-26",
    fecha_vencimiento: "2026-07-26",
    moneda: "USD",
    importe: 364.56,
  },
  {
    id: "f-21882",
    folio: "21882",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-30",
    fecha_vencimiento: "2026-07-30",
    moneda: "USD",
    importe: 141.84,
  },
  {
    id: "f-21899",
    folio: "21899",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-01",
    fecha_vencimiento: "2026-07-31",
    moneda: "USD",
    importe: 2354.80,
  },
  {
    id: "f-21910",
    folio: "21910",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-02",
    fecha_vencimiento: "2026-08-01",
    moneda: "USD",
    importe: 134.61,
  },
  {
    id: "f-21918",
    folio: "21918",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-03",
    fecha_vencimiento: "2026-08-02",
    moneda: "USD",
    importe: 638.32,
  },
  {
    id: "f-21959",
    folio: "21959",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-07",
    fecha_vencimiento: "2026-08-06",
    moneda: "USD",
    importe: 384.86,
  },
  {
    id: "f-22034",
    folio: "22034",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-14",
    fecha_vencimiento: "2026-08-13",
    moneda: "USD",
    importe: 139.04,
  },
  {
    id: "f-22048",
    folio: "22048",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-16",
    fecha_vencimiento: "2026-08-15",
    moneda: "USD",
    importe: 1102.00,
  },
  // Facturas en pesos (MXN)
  {
    id: "f-21778",
    folio: "21778",
    sucursal: "Suc 114",
    fecha_emision: "2026-06-19",
    fecha_vencimiento: "2026-07-19",
    moneda: "MXN",
    importe: 18008.07,
    pagos: [{ monto: 160.22, fecha_pago: "2026-07-10", anulado: false }], // Saldo: 17847.85
  },
  {
    id: "f-21912",
    folio: "21912",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-02",
    fecha_vencimiento: "2026-08-01",
    moneda: "MXN",
    importe: 1439.93,
  },
  {
    id: "f-21919",
    folio: "21919",
    sucursal: "Suc 114",
    fecha_emision: "2026-07-03",
    fecha_vencimiento: "2026-08-02",
    moneda: "MXN",
    importe: 5935.21,
  },
];

Deno.test("cuentasPorPagar - 1. Caso dorado CADECO al 29/10/2026 (saldos, cubetas y tipos de cambio)", () => {
  const fechaCorte = "2026-10-29";

  // Verificación de días de atraso de cada factura contra el estado de cuenta
  assertEquals(diasAtraso("2026-07-03", fechaCorte), 118);
  assertEquals(diasAtraso("2026-07-05", fechaCorte), 116);
  assertEquals(diasAtraso("2026-07-17", fechaCorte), 104);
  assertEquals(diasAtraso("2026-07-19", fechaCorte), 102);
  assertEquals(diasAtraso("2026-07-23", fechaCorte), 98);
  assertEquals(diasAtraso("2026-07-26", fechaCorte), 95);
  assertEquals(diasAtraso("2026-07-30", fechaCorte), 91);
  assertEquals(diasAtraso("2026-07-31", fechaCorte), 90);
  assertEquals(diasAtraso("2026-08-01", fechaCorte), 89);
  assertEquals(diasAtraso("2026-08-02", fechaCorte), 88);
  assertEquals(diasAtraso("2026-08-06", fechaCorte), 84);
  assertEquals(diasAtraso("2026-08-13", fechaCorte), 77);
  assertEquals(diasAtraso("2026-08-15", fechaCorte), 75);

  // Resumen con TC = 19.07
  const res1907 = resumenCuenta(FACTURAS_CADECO_GOLDEN, {
    fechaCorte,
    tcUSD: 19.07,
  });

  assertEquals(res1907.saldoUSD, 9406.71);
  assertEquals(res1907.saldoMXN, 25222.99);
  assertEquals(res1907.totalFacturasAbiertas, 16);

  // Todo en la cubeta mas_60 (las otras tres en 0)
  assertEquals(res1907.antiguedad.usd.por_vencer, 0);
  assertEquals(res1907.antiguedad.usd["1_30"], 0);
  assertEquals(res1907.antiguedad.usd["31_60"], 0);
  assertEquals(res1907.antiguedad.usd.mas_60, 9406.71);

  assertEquals(res1907.antiguedad.mxn.por_vencer, 0);
  assertEquals(res1907.antiguedad.mxn["1_30"], 0);
  assertEquals(res1907.antiguedad.mxn["31_60"], 0);
  assertEquals(res1907.antiguedad.mxn.mas_60, 25222.99);

  // Con TC 19.07: equivalente = $179,385.96 y total en pesos = $204,608.95
  assertEquals(res1907.equivalenteUSDEnPesos, 179385.96);
  assertEquals(res1907.totalEnPesos, 204608.95);

  // Resumen con TC = 17.70: equivalente = $166,498.77
  const res1770 = resumenCuenta(FACTURAS_CADECO_GOLDEN, {
    fechaCorte,
    tcUSD: 17.70,
  });
  assertEquals(res1770.equivalenteUSDEnPesos, 166498.77);
  assertEquals(res1770.totalEnPesos, 191721.76);

  // Conciliación CADECO: 11,014.44 vs 9,406.71 -> diferencia 1,607.73, leolca_mayor
  const conc = conciliar(11014.44, 9406.71);
  assertEquals(conc.diferencia, 1607.73);
  assertEquals(conc.estado, "leolca_mayor");

  // Uso de crédito CADECO (límite US$ 10,000): 94.07%
  const credito = usoDeCredito(9406.71, 10000.00);
  assertEquals(credito, 94.07);
});

Deno.test("cuentasPorPagar - 2. saldoFactura con pagos parciales y pagos anulados", () => {
  // Factura de $10,000 con abono de $3,000 activo y abono de $2,000 anulado
  const saldo = saldoFactura(10000.00, [
    { monto: 3000.00, anulado: false },
    { monto: 2000.00, anulado: true },
  ]);
  assertEquals(saldo, 7000.00);

  // Factura liquidada completamente
  const saldoCero = saldoFactura(500.50, [
    { monto: 200.00, anulado: false },
    { monto: 300.50, anulado: false },
  ]);
  assertEquals(saldoCero, 0.00);
});

Deno.test("cuentasPorPagar - 3. convertirAPesos validación y redondeo", () => {
  assertEquals(convertirAPesos(100.00, "MXN", 19.50), 100.00);
  assertEquals(convertirAPesos(100.00, "MXN", null), 100.00);
  assertEquals(convertirAPesos(100.00, "USD", 19.50), 1950.00);

  // Error si USD no tiene tipo de cambio válido
  assertThrows(
    () => convertirAPesos(100.00, "USD", null),
    Error,
    "Tipo de cambio debe ser mayor a 0"
  );
  assertThrows(
    () => convertirAPesos(100.00, "USD", 0),
    Error,
    "Tipo de cambio debe ser mayor a 0"
  );
  assertThrows(
    () => convertirAPesos(100.00, "USD", -5),
    Error,
    "Tipo de cambio debe ser mayor a 0"
  );
});

Deno.test("cuentasPorPagar - 4. Precisión de centavos (0.1 + 0.2)", () => {
  const saldo = saldoFactura(0.3, [
    { monto: 0.1, anulado: false },
    { monto: 0.2, anulado: false },
  ]);
  assertEquals(saldo, 0.00);
});

Deno.test("cuentasPorPagar - 5. diasAtraso con cruce de mes y cruce de año", () => {
  // Mismo día -> 0
  assertEquals(diasAtraso("2026-10-30", "2026-10-30"), 0);
  // Por vencer (futuro) -> negativo
  assertEquals(diasAtraso("2026-11-05", "2026-10-30"), -6);
  // Vencida en mismo mes
  assertEquals(diasAtraso("2026-10-15", "2026-10-30"), 15);
  // Cruce de mes: de febrero a marzo en año no bisiesto (2026: 28 días)
  assertEquals(diasAtraso("2026-02-28", "2026-03-01"), 1);
  // Cruce de año: de 31 de diciembre 2026 al 5 de enero 2027
  assertEquals(diasAtraso("2026-12-31", "2027-01-05"), 5);
});

Deno.test("cuentasPorPagar - 6. Clasificación de cubetas", () => {
  assertEquals(cubeta(-5), "por_vencer");
  assertEquals(cubeta(0), "por_vencer");
  assertEquals(cubeta(1), "1_30");
  assertEquals(cubeta(30), "1_30");
  assertEquals(cubeta(31), "31_60");
  assertEquals(cubeta(60), "31_60");
  assertEquals(cubeta(61), "mas_60");
  assertEquals(cubeta(120), "mas_60");
});

Deno.test("cuentasPorPagar - 7. saldoAFecha con pagos y facturas posteriores a la fecha", () => {
  const facturas: FacturaRef[] = [
    { id: "1", folio: "F1", fecha_emision: "2026-10-01", fecha_vencimiento: "2026-10-15", moneda: "USD", importe: 1000 },
    { id: "2", folio: "F2", fecha_emision: "2026-10-10", fecha_vencimiento: "2026-10-25", moneda: "USD", importe: 500 },
    { id: "3", folio: "F3", fecha_emision: "2026-10-20", fecha_vencimiento: "2026-11-05", moneda: "USD", importe: 800 }, // posterior
    { id: "4", folio: "F4", fecha_emision: "2026-10-05", fecha_vencimiento: "2026-10-20", moneda: "MXN", importe: 3000 },
  ];

  const pagos: PagoRef[] = [
    { factura_id: "1", fecha_pago: "2026-10-05", monto: 400, anulado: false },
    { factura_id: "1", fecha_pago: "2026-10-25", monto: 200, anulado: false }, // posterior a corte 2026-10-15
    { factura_id: "2", fecha_pago: "2026-10-12", monto: 100, anulado: true },  // anulado
  ];

  const corte = "2026-10-15";
  const saldos = saldoAFecha(facturas, pagos, corte);
  // A esa fecha:
  // F1: importe 1000 - pago(400) = 600
  // F2: importe 500 - pagos válidos(0) = 500
  // F3: no entra (emisión 2026-10-20 > corte)
  // Total USD = 600 + 500 = 1100
  // F4: importe 3000
  // Total MXN = 3000
  assertEquals(saldos.saldoUSD, 1100.00);
  assertEquals(saldos.saldoMXN, 3000.00);
});

Deno.test("cuentasPorPagar - 8. conciliar con tolerancia de 1 centavo", () => {
  // Cuadra exacto
  assertEquals(conciliar(5000.00, 5000.00).estado, "cuadra");
  // Cuadra con 1 centavo
  assertEquals(conciliar(5000.00, 5000.01).estado, "cuadra");
  assertEquals(conciliar(5000.01, 5000.00).estado, "cuadra");

  // Proveedor mayor
  const rProv = conciliar(5000.00, 5000.05);
  assertEquals(rProv.estado, "proveedor_mayor");
  assertEquals(rProv.diferencia, 0.05);

  // Leolca mayor
  const rLeo = conciliar(5000.10, 5000.00);
  assertEquals(rLeo.estado, "leolca_mayor");
  assertEquals(rLeo.diferencia, 0.10);
});

Deno.test("cuentasPorPagar - 9. formatearMonedaDe para MXN y USD", () => {
  assertEquals(formatearMonedaDe(1234.5, "MXN"), "$1,234.50");
  assertEquals(formatearMonedaDe(1234.5, "USD"), "US$ 1,234.50");
  assertEquals(formatearMonedaDe(0, "MXN"), "$0.00");
  assertEquals(formatearMonedaDe(0, "USD"), "US$ 0.00");
});

Deno.test("cuentasPorPagar - 10. fechaLocalISO preserva fecha local a altas horas de la noche", () => {
  // 2026-10-29 a las 23:30 hora local (no debe saltar al día siguiente)
  const fechaNoche = new Date(2026, 9, 29, 23, 30, 0);
  assertEquals(fechaLocalISO(fechaNoche), "2026-10-29");

  // Cruce de año a las 23:59
  const finAno = new Date(2026, 11, 31, 23, 59, 59);
  assertEquals(fechaLocalISO(finAno), "2026-12-31");
});

Deno.test("cuentasPorPagar - 11. calcularImportesAPagar: Caso 1 Nota 403 Ferretería Pirámide (6 conceptos sin IVA)", () => {
  const partidas = [
    { tipo: "concepto", descripcion: "3 CANAL U DE 5 99.7 XM", cantidad: 182.46, precio_unitario: 34.50, importe: 6294.87 },
    { tipo: "concepto", descripcion: "3 CANAL U DE 6 12.20KM6MT5", cantidad: 150.00, precio_unitario: 34.50, importe: 5175.00 },
    { tipo: "concepto", descripcion: "2 PLACA 4X10 (1,22X3,05) EN 3/16", cantidad: 276.00, precio_unitario: 33.00, importe: 9108.00 },
    { tipo: "concepto", descripcion: "1 PTR DE 4 CALIBRE 11 BLANCO", cantidad: 57.60, precio_unitario: 34.00, importe: 1958.40 },
    { tipo: "concepto", descripcion: "2 LNL 1,22X3,05 CAL 12 4X10", cantidad: 158.74, precio_unitario: 33.00, importe: 5238.42 },
    { tipo: "concepto", descripcion: "1 LNL 1,22X3,05 CAL 10 4X10", cantidad: 102.06, precio_unitario: 33.00, importe: 3367.98 },
  ];

  const resultado = calcularImportesAPagar(partidas);
  assertEquals(resultado.length, 6);
  assertEquals(resultado[0].importe_a_pagar, 6294.87);
  assertEquals(resultado[1].importe_a_pagar, 5175.00);
  assertEquals(resultado[2].importe_a_pagar, 9108.00);
  assertEquals(resultado[3].importe_a_pagar, 1958.40);
  assertEquals(resultado[4].importe_a_pagar, 5238.42);
  assertEquals(resultado[5].importe_a_pagar, 3367.98);

  const suma = resultado.reduce((acc, p) => acc + p.importe_a_pagar, 0);
  assertEquals(Math.round(suma * 100) / 100, 31142.67);
});

Deno.test("cuentasPorPagar - 12. calcularImportesAPagar: Caso 2 Nota 403 con ajuste otro_cargo de $0.52 (total 31,143.19)", () => {
  const partidas = [
    { tipo: "concepto", descripcion: "3 CANAL U DE 5 99.7 XM", cantidad: 182.46, precio_unitario: 34.50, importe: 6294.87 },
    { tipo: "concepto", descripcion: "3 CANAL U DE 6 12.20KM6MT5", cantidad: 150.00, precio_unitario: 34.50, importe: 5175.00 },
    { tipo: "concepto", descripcion: "2 PLACA 4X10 (1,22X3,05) EN 3/16", cantidad: 276.00, precio_unitario: 33.00, importe: 9108.00 },
    { tipo: "concepto", descripcion: "1 PTR DE 4 CALIBRE 11 BLANCO", cantidad: 57.60, precio_unitario: 34.00, importe: 1958.40 },
    { tipo: "concepto", descripcion: "2 LNL 1,22X3,05 CAL 12 4X10", cantidad: 158.74, precio_unitario: 33.00, importe: 5238.42 },
    { tipo: "concepto", descripcion: "1 LNL 1,22X3,05 CAL 10 4X10", cantidad: 102.06, precio_unitario: 33.00, importe: 3367.98 },
    { tipo: "otro_cargo", descripcion: "Ajuste de redondeo nota impresa", cantidad: 1, precio_unitario: 0.52, importe: 0.52 },
  ];

  const resultado = calcularImportesAPagar(partidas);
  assertEquals(resultado.length, 7);
  assertEquals(resultado[6].tipo, "otro_cargo");
  assertEquals(resultado[6].importe_a_pagar, 0.52);

  const suma = resultado.reduce((acc, p) => acc + p.importe_a_pagar, 0);
  assertEquals(Math.round(suma * 100) / 100, 31143.19);
});

Deno.test("cuentasPorPagar - 13. calcularImportesAPagar: Factura con IVA 16% prorrateado", () => {
  // Conceptos: 10,000 (1/3) y 20,000 (2/3) + IVA 4,800 = 34,800
  const partidas = [
    { tipo: "concepto", descripcion: "Partida A", importe: 10000.00 },
    { tipo: "concepto", descripcion: "Partida B", importe: 20000.00 },
    { tipo: "impuesto_trasladado", descripcion: "IVA 16%", importe: 4800.00 },
  ];

  const resultado = calcularImportesAPagar(partidas);
  assertEquals(resultado[0].importe_a_pagar, 11600.00);
  assertEquals(resultado[1].importe_a_pagar, 23200.00);
  assertEquals(resultado[2].importe_a_pagar, 0.00);

  const suma = resultado.reduce((acc, p) => acc + p.importe_a_pagar, 0);
  assertEquals(Math.round(suma * 100) / 100, 34800.00);
});

Deno.test("cuentasPorPagar - 14. calcularImportesAPagar: Factura con IVA, retención y descuento prorrateados con cuadratura de centavos", () => {
  // Conceptos: 10,000 y 20,000; IVA: 4,800; Retención: 1,000; Descuento: 500
  // Neto adicionales: +4,800 - 1,000 - 500 = +3,300
  // Importe factura: 30,000 + 3,300 = 33,300
  const partidas = [
    { tipo: "concepto", descripcion: "Partida 1", importe: 10000.00 },
    { tipo: "concepto", descripcion: "Partida 2", importe: 20000.00 },
    { tipo: "impuesto_trasladado", descripcion: "IVA 16%", importe: 4800.00 },
    { tipo: "retencion", descripcion: "Retención ISR", importe: 1000.00 },
    { tipo: "descuento", descripcion: "Descuento pronto pago", importe: 500.00 },
  ];

  const resultado = calcularImportesAPagar(partidas);
  assertEquals(resultado[0].importe_a_pagar, 11100.00);
  assertEquals(resultado[1].importe_a_pagar, 22200.00);
  assertEquals(resultado[2].importe_a_pagar, 0.00);
  assertEquals(resultado[3].importe_a_pagar, 0.00);
  assertEquals(resultado[4].importe_a_pagar, 0.00);

  const suma = resultado.reduce((acc, p) => acc + p.importe_a_pagar, 0);
  assertEquals(Math.round(suma * 100) / 100, 33300.00);
});

Deno.test("cuentasPorPagar - 15. calcularImportesAPagar: Residuo de centavos por división inexacta va a la última partida", () => {
  // Tres conceptos idénticos de 10.00 c/u = 30.00. IVA 16% = 4.81 (deja 1 centavo de residuo)
  const partidas = [
    { tipo: "concepto", descripcion: "C1", importe: 10.00 },
    { tipo: "concepto", descripcion: "C2", importe: 10.00 },
    { tipo: "concepto", descripcion: "C3", importe: 10.00 },
    { tipo: "impuesto_trasladado", descripcion: "IVA", importe: 4.81 },
  ];

  const resultado = calcularImportesAPagar(partidas);
  assertEquals(resultado[0].importe_a_pagar, 11.60);
  assertEquals(resultado[1].importe_a_pagar, 11.60);
  // El centavo impar va a la última partida
  assertEquals(resultado[2].importe_a_pagar, 11.61);
  assertEquals(resultado[3].importe_a_pagar, 0.00);

  const suma = resultado.reduce((acc, p) => acc + p.importe_a_pagar, 0);
  assertEquals(Math.round(suma * 100) / 100, 34.81);
});

Deno.test("cuentasPorPagar - 16. calcularImportesAPagar: Manejo de nulos y arreglo vacío", () => {
  assertEquals(calcularImportesAPagar(null), []);
  assertEquals(calcularImportesAPagar(undefined), []);
  assertEquals(calcularImportesAPagar([]), []);
});


// ── Hotfix 2026-12-04: forma real de GET /cxp/proveedores/:id/conciliacion y /credito ──

Deno.test("adaptarConciliacionProveedor - traduce la forma real del API a la de la pantalla", () => {
  const api = {
    corte: "2026-12-04",
    proveedor: { id: "p1", nombre: "PROV", moneda_default: "USD" },
    usd: { saldoLeolca: 44595.87, saldoProveedor: null, fechaEstadoCuenta: null, diferencia: null, estado: "sin_estado_cuenta" },
    mxn: { saldoLeolca: 1200.5, saldoProveedor: 1000, fechaEstadoCuenta: "2026-11-30", diferencia: 200.5, estado: "leolca_mayor" },
    facturasAbiertas: [
      { id: "f1", folio: "1", sucursal: null, fecha_emision: "2026-11-01", fecha_vencimiento: "2026-12-01", moneda: "USD", importe: 100, pagado: 40, notas_credito: 0, saldo: 60, dias_atraso: 3, concepto: null },
    ],
  };
  const a = adaptarConciliacionProveedor(api);
  assertEquals(a.monedas.USD.saldoLeolca, 44595.87);
  assertEquals(a.monedas.USD.saldoProveedor, null);
  assertEquals(a.monedas.USD.estado, "sin_estado_cuenta");
  assertEquals(a.monedas.MXN.saldoProveedor, 1000);
  assertEquals(a.monedas.MXN.fechaProveedor, "2026-11-30");
  assertEquals(a.monedas.MXN.estado, "leolca_mayor");
  assertEquals(a.facturas_abiertas.length, 1);
  assertEquals(a.facturas_abiertas[0].pagado_a_fecha, 40);
  assertEquals(a.facturas_abiertas[0].saldo_a_fecha, 60);
  assertEquals(a.corte, "2026-12-04");
});

Deno.test("adaptarConciliacionProveedor - sin monedas ni facturas no truena", () => {
  const a = adaptarConciliacionProveedor({ corte: "2026-12-04" });
  assertEquals(a.monedas.USD, null);
  assertEquals(a.monedas.MXN, null);
  assertEquals(a.facturas_abiertas, []);
  assertEquals(adaptarConciliacionProveedor(null), null);
});

Deno.test("adaptarCreditoProveedor - desenvuelve { credito }", () => {
  const c = adaptarCreditoProveedor({ credito: { razon_social: "PROV SA", rfc: "AAA010101AAA", moneda_default: "USD", dias_credito: 30, limite_credito: 10000, limite_credito_moneda: "USD", notas_credito: null } });
  assertEquals(c.razon_social, "PROV SA");
  assertEquals(c.moneda_default, "USD");
  assertEquals(c.limite_credito, 10000);
  assertEquals(adaptarCreditoProveedor({ credito: null }), null);
  assertEquals(adaptarCreditoProveedor({ razon_social: "PLANO" }).razon_social, "PLANO");
});

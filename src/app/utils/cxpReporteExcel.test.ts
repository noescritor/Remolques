// @ts-nocheck
import { assert, assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import * as modXlsx from "npm:xlsx@0.18.5";
import {
  COLUMNAS_FACTURACION,
  construirCsvFacturacion,
  construirDatosProveedor,
  construirFilasFacturacion,
  construirHojasGeneralExcel,
  construirHojasProveedorExcel,
  construirSeccionesGeneral,
  hojaExcelFacturacion,
  monedasProveedor,
  monedasReporteGeneral,
  nombreArchivoExcelGeneral,
  nombreArchivoExcelProveedor,
  nombreArchivoFacturacion,
  resumenPedidosTexto,
  sumaCentavos,
} from "./cxpReporteFilas.ts";
import { congelarEncabezadoXml, fechaASerialExcel, generarXlsx, resolverCelda } from "./excelTipado.ts";

const XLSX: any = (modXlsx as any).default ?? modXlsx;
const META = { empresa: "Leolca", rfc: "LEO010101AB1", titulo: "Reporte", periodo: "P", filtros: "F", generadoPor: "Luis", generadoEn: "8 dic 2026" };

// ───────── CSV original (copia literal del código previo) para comprobar que no cambió ─────────
function csvOriginal(itemsCompletos: any[]): string {
  const headers = [
    "Proveedor", "RFC", "Folio / Serie", "UUID Fiscal", "Fecha Emisión", "Fecha Vencimiento", "Moneda",
    "Subtotal", "Impuestos Trasladados", "Impuestos Retenidos", "Total Facturado", "Monto Pagado",
    "Saldo Pendiente", "Días Atraso", "Estado",
  ];
  const escapeCSV = (val: any) => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };
  const rows = itemsCompletos.map((it: any) => [
    escapeCSV(it.proveedor_nombre),
    escapeCSV(it.proveedor_rfc),
    escapeCSV(`${it.sucursal ? it.sucursal + " " : ""}${it.folio}`),
    escapeCSV(it.uuid_fiscal || "Sin UUID"),
    escapeCSV(it.fecha_emision),
    escapeCSV(it.fecha_vencimiento),
    escapeCSV(it.moneda),
    escapeCSV((it.subtotal !== undefined && it.subtotal !== null ? it.subtotal : it.importe).toFixed(2)),
    escapeCSV((it.impuestos_trasladados ?? 0).toFixed(2)),
    escapeCSV((it.impuestos_retenidos ?? 0).toFixed(2)),
    escapeCSV(it.importe.toFixed(2)),
    escapeCSV(it.pagado.toFixed(2)),
    escapeCSV(it.saldo.toFixed(2)),
    escapeCSV(it.dias_atraso),
    escapeCSV(it.estado),
  ]);
  return "﻿" + [headers.join(","), ...rows.map((r: string[]) => r.join(","))].join("\r\n");
}

function itemsFacturacion(cuantos: number): any[] {
  const out: any[] = [];
  for (let i = 0; i < cuantos; i++) {
    const cents = (i * 7919) % 100000; // montos con centavos
    const importe = 1000 + cents / 100 + 0.01 * (i % 7);
    const usd = i % 5 === 0;
    out.push({
      id: `f${i}`,
      proveedor_nombre: i % 11 === 0 ? 'Prov "Comillas", S.A.' : `Proveedor ${i % 40}`,
      proveedor_rfc: i % 3 === 0 ? null : `RFC${i % 40}010101AA1`,
      sucursal: i % 4 === 0 ? "SUC" : "",
      folio: `F-${i}`,
      uuid_fiscal: i % 6 === 0 ? null : `uuid-${i}`,
      fecha_emision: `2026-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`,
      fecha_vencimiento: `2026-${String((i % 12) + 1).padStart(2, "0")}-28`,
      moneda: usd ? "USD" : "MXN",
      subtotal: i % 9 === 0 ? undefined : Math.round(importe / 1.16 * 100) / 100,
      impuestos_trasladados: i % 8 === 0 ? undefined : Math.round(importe / 1.16 * 16) / 100,
      impuestos_retenidos: i % 13 === 0 ? 12.34 : undefined,
      importe: Math.round(importe * 100) / 100,
      pagado: Math.round(importe * 50) / 100,
      saldo: Math.round(importe * 50) / 100,
      dias_atraso: i % 10,
      estado: ["abierta", "pagada", "vencida", "pagada_parcial"][i % 4],
    });
  }
  return out;
}

function leer(bytes: Uint8Array) {
  return XLSX.read(bytes, { type: "array", cellNF: true, cellDates: false });
}

// ───────── Reporte de facturación ─────────

Deno.test("facturación: el CSV nuevo es idéntico al CSV de siempre (1,500 filas, nulos y comillas)", () => {
  const items = itemsFacturacion(1500);
  assertEquals(construirCsvFacturacion(construirFilasFacturacion(items)), csvOriginal(items));
});

Deno.test("facturación: Excel con >1,000 filas conserva todas, con números y fechas reales y centavos exactos", () => {
  const items = itemsFacturacion(1500);
  const bytes = generarXlsx(XLSX, [hojaExcelFacturacion(items)]);
  const wb = leer(bytes);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true }) as any[][];
  assertEquals(filas.length, 1 + 1500);
  assertEquals(filas[0], COLUMNAS_FACTURACION.map((c) => c.encabezado));
  assertEquals(filas[0].length, 15);
  // Misma cantidad de filas y columnas que el CSV
  const csv = csvOriginal(items).split("\r\n");
  assertEquals(csv.length, filas.length);

  // Total Facturado (col K = índice 10) como número, sin perder centavos
  const esperado = sumaCentavos(items.map((i) => i.importe));
  const leido = sumaCentavos(filas.slice(1).map((f) => f[10]));
  assertEquals(leido, esperado);
  assert(filas.slice(1).every((f) => typeof f[10] === "number"), "los montos deben ser números, no texto");
  // Saldo y pagado
  assertEquals(sumaCentavos(filas.slice(1).map((f) => f[12])), sumaCentavos(items.map((i) => i.saldo)));
  assertEquals(sumaCentavos(filas.slice(1).map((f) => f[11])), sumaCentavos(items.map((i) => i.pagado)));
  // Subtotal respeta la regla "subtotal o, si falta, importe"
  assertEquals(
    sumaCentavos(filas.slice(1).map((f) => f[7])),
    sumaCentavos(items.map((i) => (i.subtotal !== undefined && i.subtotal !== null ? i.subtotal : i.importe))),
  );
  // Fechas: número de serie con formato de fecha (no texto)
  const celdaFecha = ws["E2"];
  assertEquals(celdaFecha.t, "n");
  assertEquals(celdaFecha.z, "yyyy-mm-dd");
  assertEquals(celdaFecha.v, fechaASerialExcel(items[0].fecha_emision));
  // Moneda: MXN y USD con su formato
  assertEquals(ws["H2"].z, '"US$"#,##0.00'); // i=0 es USD
  assertEquals(ws["H3"].z, '"$"#,##0.00');
  // Días de atraso entero
  assertEquals(ws["N3"].t, "n");
});

Deno.test("facturación: encabezado congelado en el archivo", () => {
  const bytes = generarXlsx(XLSX, [hojaExcelFacturacion(itemsFacturacion(3))]);
  const zip = XLSX.CFB.read(bytes, { type: "array" });
  const idx = zip.FullPaths.findIndex((p: string) => /xl\/worksheets\/sheet1\.xml$/.test(p));
  const xml = new TextDecoder().decode(zip.FileIndex[idx].content);
  assert(xml.includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'));
});

Deno.test("excelTipado: fechas, celdas vacías y texto que no es fecha", () => {
  assertEquals(fechaASerialExcel("2026-12-08"), 46364);
  assertEquals(fechaASerialExcel("2026-02-30"), null);
  assertEquals(fechaASerialExcel("no es fecha"), null);
  assertEquals(resolverCelda("2026-12-08", { encabezado: "f", tipo: "fecha" }), { v: 46364, z: "yyyy-mm-dd" });
  assertEquals(resolverCelda("sin fecha", { encabezado: "f", tipo: "fecha" }), { v: "sin fecha" });
  assertEquals(resolverCelda(null, { encabezado: "m", tipo: "moneda" }), { v: null });
  assertEquals(resolverCelda({ v: 12.5, moneda: "USD" }, { encabezado: "m", tipo: "moneda" }), { v: 12.5, z: '"US$"#,##0.00' });
  assertEquals(resolverCelda("007", { encabezado: "t", tipo: "texto" }), { v: "007" });
  let fallo = false;
  try {
    congelarEncabezadoXml("<worksheet></worksheet>");
  } catch {
    fallo = true;
  }
  assert(fallo, "debe fallar si no puede congelar");
});

Deno.test("nombres de archivo llevan periodo y fecha", () => {
  assertEquals(nombreArchivoFacturacion("xlsx", "2026-01-01", "2026-06-30", "2026-12-08"), "reporte_facturacion_proveedores_2026-01-01_a_2026-06-30_2026-12-08.xlsx");
  assertEquals(nombreArchivoFacturacion("xlsx", "", "", "2026-12-08"), "reporte_facturacion_proveedores_2026-12-08.xlsx");
  assertEquals(nombreArchivoExcelGeneral("2026-11-01", "2026-11-30", "2026-12-08"), "CxP_proveedores_2026-11-01_2026-11-30_2026-12-08.xlsx");
  assertEquals(nombreArchivoExcelProveedor("Aceros_del_Centro", "2026-11-01", "2026-11-30", "2026-12-08"), "CxP_Aceros_del_Centro_2026-11-01_2026-11-30_2026-12-08.xlsx");
});

// ───────── Reporte general por proveedor (PDF y Excel comparten filas) ─────────

function dataGeneral(cuantos: number) {
  const proveedores: any[] = [];
  const acum: Record<string, Record<string, number>> = { MXN: {}, USD: {} };
  const campos = ["total_facturado", "total_pagado", "total_notas_credito", "saldo_inicial", "debe_al_corte", "saldo_a_favor"];
  const conteos = ["num_facturas", "facturas_pagadas", "facturas_con_abono", "facturas_sin_pagar", "facturas_canceladas", "num_pagos", "num_notas_credito", "num_pedidos"];
  for (let i = 0; i < cuantos; i++) {
    const moneda = i % 4 === 0 ? "USD" : "MXN";
    const base = ((i * 104729) % 1000003) / 100 + 0.07; // centavos
    const p: any = {
      proveedor_id: `p${i}`, proveedor_nombre: `Proveedor ${i}`, rfc: i % 2 ? `RFC${i}` : "", moneda,
      total_facturado: Math.round(base * 100) / 100,
      total_pagado: Math.round(base * 40) / 100,
      total_notas_credito: i % 3 === 0 ? Math.round(base * 3) / 100 : 0,
      saldo_inicial: Math.round(base * 10) / 100,
      debe_al_corte: Math.round(base * 55) / 100,
      saldo_a_favor: i % 5 === 0 ? Math.round(base * 2) / 100 : 0,
      num_facturas: 1 + (i % 6), facturas_pagadas: i % 2, facturas_con_abono: i % 3, facturas_sin_pagar: i % 4,
      facturas_canceladas: i % 5, num_pagos: i % 7, num_notas_credito: i % 3 === 0 ? 1 : 0, num_pedidos: i % 3,
      pedidos_pendientes: i % 3 ? 1 : 0,
    };
    proveedores.push(p);
    for (const k of [...campos, ...conteos]) {
      acum[moneda][k] = Math.round(((acum[moneda][k] || 0) + (p[k] || 0)) * 100) / 100;
    }
  }
  return { proveedores, totales_generales: { MXN: { ...acum.MXN, saldo: acum.MXN.debe_al_corte }, USD: { ...acum.USD, saldo: acum.USD.debe_al_corte } } };
}

Deno.test("general: totales del Excel = totales del PDF, con >1,000 proveedores y centavos", () => {
  const data = dataGeneral(1400);
  const filtros = { moneda: "todas" };
  const secciones = construirSeccionesGeneral(data, filtros);
  assertEquals(secciones.map((s) => s.moneda), ["MXN", "USD"]);
  assertEquals(secciones[0].filas.length + secciones[1].filas.length, 1400);

  const hojas = construirHojasGeneralExcel(data, filtros, META);
  const wb = leer(generarXlsx(XLSX, hojas));
  assertEquals(wb.SheetNames, ["Proveedores MXN", "Proveedores USD", "Datos del reporte"]);

  for (const sec of secciones) {
    const ws = wb.Sheets[`Proveedores ${sec.moneda}`];
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true }) as any[][];
    assertEquals(filas.length, 1 + sec.filas.length + 1);
    const total = filas[filas.length - 1];
    const cuerpo = filas.slice(1, -1);
    assertEquals(total[0], `TOTAL ${sec.moneda}`);
    // Las 16 columnas del renglón TOTAL = lo que imprime el PDF (data.totales_generales)
    const t = data.totales_generales[sec.moneda];
    assertEquals(total.length, 16);
    assertEquals(total[2], t.num_facturas);
    assertEquals(total[3], t.total_facturado);
    assertEquals(total[4], t.facturas_pagadas);
    assertEquals(total[5], t.facturas_con_abono);
    assertEquals(total[6], t.facturas_sin_pagar);
    assertEquals(total[7], t.facturas_canceladas);
    assertEquals(total[8], t.num_pagos);
    assertEquals(total[9], t.total_pagado);
    assertEquals(total[10], t.num_notas_credito);
    assertEquals(total[11], t.total_notas_credito);
    assertEquals(total[12], resumenPedidosTexto(t));
    assertEquals(total[13], t.saldo_inicial);
    assertEquals(total[14], t.debe_al_corte);
    assertEquals(total[15], t.saldo_a_favor);
    // Y la suma de los renglones (en centavos) coincide con ese total, columna por columna
    for (const [col, campo] of [[3, "total_facturado"], [9, "total_pagado"], [11, "total_notas_credito"], [13, "saldo_inicial"], [14, "debe_al_corte"], [15, "saldo_a_favor"]] as const) {
      assertEquals(sumaCentavos(cuerpo.map((f) => f[col])), t[campo], `columna ${col} (${campo}) ${sec.moneda}`);
    }
    for (const [col, campo] of [[2, "num_facturas"], [4, "facturas_pagadas"], [5, "facturas_con_abono"], [6, "facturas_sin_pagar"], [7, "facturas_canceladas"], [8, "num_pagos"], [10, "num_notas_credito"]] as const) {
      assertEquals(cuerpo.reduce((a, f) => a + Number(f[col]), 0), t[campo], `conteo ${col} (${campo}) ${sec.moneda}`);
    }
    // Montos como números con formato de moneda
    assert(cuerpo.every((f) => typeof f[3] === "number" && typeof f[14] === "number"));
    assertEquals(ws["D2"].z, sec.moneda === "USD" ? '"US$"#,##0.00' : '"$"#,##0.00');
  }
});

Deno.test("general: las monedas que se muestran son las mismas que decidía el PDF (copia literal de la regla anterior)", () => {
  function reglaOriginal(data: any, filtros: any) {
    const proveedoresAll: any[] = Array.isArray(data?.proveedores) ? data.proveedores : [];
    const monedas = (["MXN", "USD"] as const).filter((m) => {
      if (filtros.moneda === "MXN" || filtros.moneda === "USD") return filtros.moneda === m;
      const t = data?.totales_generales?.[m];
      const tieneFilas = proveedoresAll.some((p) => (p.moneda === "USD" ? "USD" : "MXN") === m);
      return (
        tieneFilas ||
        (t && (t.num_facturas > 0 || t.num_pagos > 0 || t.num_pedidos > 0 || Math.abs(t.saldo_inicial || 0) > 0.005 || Math.abs(t.saldo || 0) > 0.005))
      );
    });
    return monedas.length > 0 ? monedas : ["MXN"];
  }
  const casos = [
    { data: dataGeneral(10), f: { moneda: "todas" } },
    { data: dataGeneral(10), f: { moneda: "USD" } },
    { data: dataGeneral(10), f: { moneda: "MXN" } },
    { data: { proveedores: [], totales_generales: {} }, f: { moneda: "todas" } },
    { data: { proveedores: [], totales_generales: { USD: { num_pagos: 2 } } }, f: { moneda: "todas" } },
    { data: { proveedores: [], totales_generales: { MXN: { saldo: 0.004 }, USD: { saldo_inicial: -3 } } }, f: {} },
    { data: null, f: {} },
  ];
  for (const c of casos) assertEquals(monedasReporteGeneral(c.data, c.f), reglaOriginal(c.data, c.f));
});

Deno.test("general: debe al corte cae en saldo si el proveedor no trae debe_al_corte", () => {
  const data = { proveedores: [{ proveedor_id: "a", proveedor_nombre: "A", moneda: "MXN", saldo: 55.5 }], totales_generales: { MXN: { saldo: 55.5 } } };
  const s = construirSeccionesGeneral(data, {});
  assertEquals(s[0].filas[0].debe_al_corte, 55.5);
  assertEquals(s[0].totales.debe_al_corte, 55.5);
});

// ───────── Estado de cuenta del proveedor ─────────

function detalleProveedor(nFacturas = 1200) {
  const facturas: any[] = [];
  let sumImp = 0;
  for (let i = 0; i < nFacturas; i++) {
    const imp = Math.round(((i * 7919) % 100000 + 150) * 1.01) / 100;
    sumImp += Math.round(imp * 100);
    facturas.push({ id: `f${i}`, folio: `A-${i}`, uuid_fiscal: i % 2 ? `UUID-${i}-aaaaaaaaaaaaaaaaaaaaaaaa` : null, fecha_emision: "2026-11-01", fecha_vencimiento: "2026-12-01", importe: imp, pagado: imp / 2, saldo: imp / 2, moneda: i % 7 === 0 ? "USD" : "MXN" });
  }
  return {
    proveedor: { nombre: "Aceros del Centro", rfc: "ADC010101AAA", dias_credito: 30 },
    resumen: {
      MXN: { saldo_inicial: 100.1, total_facturado: 5000.55, total_pagado: 2000.25, total_notas_credito: 50.05, saldo_final: 3050.3 },
      USD: { saldo_inicial: 0, total_facturado: 300.07, total_pagado: 0, total_notas_credito: 0, saldo_final: 300.07 },
    },
    resumen_conteo: {
      MXN: { num_facturas: 1200, facturas_pagadas: 1, facturas_con_abono: 2, facturas_sin_pagar: 3, facturas_canceladas: 4, num_pagos: 5, num_notas_credito: 6, saldo_a_favor: 7.7, debe_al_corte: 9999 },
      USD: { num_facturas: 7, num_pagos: 0 },
    },
    facturas,
    pagos: [
      { id: "g1", fecha_pago: "2026-11-10", monto: 500.5, moneda: "MXN", forma_pago: "Transferencia", referencia: "R1", recibido_por: "Juan", aplicaciones: [{ folio: "A-1", monto: 500 }, { factura_id: "abcdef123", monto: 0.5 }] },
      { id: "g2", fecha_pago: "2026-11-11", monto: 80, moneda: "USD", forma_pago: "Efectivo", anulado: true, es_anticipo: true },
      { id: "g3", fecha_pago: "2026-11-12", monto: 10 },
    ],
    pedidos: [
      { id: "o1", folio: "OC-1", fecha: "2026-11-02", estado: "recibido", partidas: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ cantidad: i, unidad: "pz", material_nombre: "Mat " + i })), facturas_ligadas: [{ folio: "A-1" }, { id: "zzzzzzzz" }] },
      { id: "o2", folio: "OC-2", fecha: "2026-11-03", estado: "pendiente", partidas: [], facturas_ligadas: [] },
    ],
    notas_credito: [{ id: "n1", fecha: "2026-11-15", folio: "NC-1", importe: 50.05, moneda: "MXN" }, { id: "n2", fecha: "2026-11-16", tipo: "devolucion", anulada: true, uuid_fiscal: "uuid-x", importe: 5, moneda: "USD" }],
    devoluciones: [{ id: "d1", fecha: "2026-11-17", estado: "pendiente", descripcion: "Tornillos", importe: 12.12, moneda: "MXN" }, { id: "d2", fecha: "2026-11-18", motivo: "Daño", importe: 7 }],
    movimientos: {
      MXN: [
        { fecha: "2026-11-01", referencia: "A-1", concepto: "Factura", cargo: 1234.5, abono: 0, saldo_acumulado: 1334.6 },
        { fecha: "2026-11-10", concepto: "Pago", cargo: 0, abono: 500.5, saldo_acumulado: 834.1 },
      ],
      USD: [],
    },
    _sumImp: sumImp / 100,
  };
}

Deno.test("proveedor: Resumen y 'Debe al corte' del Excel = cifras del PDF", () => {
  const det = detalleProveedor();
  const datos = construirDatosProveedor(det);
  assertEquals(datos.monedas, ["MXN", "USD"]);
  assertEquals(monedasProveedor(det), ["MXN", "USD"]);

  const wb = leer(generarXlsx(XLSX, construirHojasProveedorExcel(det, META)));
  assertEquals(wb.SheetNames, ["Resumen", "Facturas", "Pagos", "Pedidos", "Notas de crédito", "Devoluciones", "Movimientos MXN", "Movimientos USD", "Datos del reporte"]);

  const resumen = XLSX.utils.sheet_to_json(wb.Sheets["Resumen"], { header: 1, raw: true }) as any[][];
  assertEquals(resumen.length, 3);
  const mxn = resumen[1];
  assertEquals(mxn.length, 14);
  assertEquals(mxn[0], "MXN");
  assertEquals(mxn[1], 1200); // facturas compradas
  assertEquals(mxn[2], 5000.55); // total facturado
  assertEquals(mxn[3], 1);
  assertEquals(mxn[4], 2);
  assertEquals(mxn[5], 3);
  assertEquals(mxn[6], 4);
  assertEquals(mxn[7], 5);
  assertEquals(mxn[8], 2000.25);
  assertEquals(mxn[9], 6);
  assertEquals(mxn[10], 50.05);
  assertEquals(mxn[11], 100.1);
  assertEquals(mxn[12], 3050.3); // debe al corte = resumen.saldo_final (como el PDF)
  assertEquals(mxn[13], 7.7);
  assertEquals(resumen[2][12], 300.07);

  // Movimientos: el renglón final es DEBE AL CORTE con el mismo saldo_final del PDF
  const movMxn = XLSX.utils.sheet_to_json(wb.Sheets["Movimientos MXN"], { header: 1, raw: true }) as any[][];
  const ultimo = movMxn[movMxn.length - 1];
  assertEquals(ultimo[2], "DEBE AL CORTE (MXN)");
  assertEquals(ultimo[5], 3050.3);
  assertEquals(movMxn[1][3], 1234.5);
  assertEquals(movMxn[2][4], 500.5);
  const movUsd = XLSX.utils.sheet_to_json(wb.Sheets["Movimientos USD"], { header: 1, raw: true }) as any[][];
  assertEquals(movUsd[movUsd.length - 1][5], 300.07);
});

Deno.test("proveedor: más de 1,000 facturas, centavos exactos y moneda por fila", () => {
  const det = detalleProveedor(1200);
  const wb = leer(generarXlsx(XLSX, construirHojasProveedorExcel(det, META)));
  const ws = wb.Sheets["Facturas"];
  const filas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true }) as any[][];
  assertEquals(filas.length, 1201);
  assertEquals(sumaCentavos(filas.slice(1).map((f) => f[5])), det._sumImp);
  assert(filas.slice(1).every((f) => typeof f[5] === "number"));
  assertEquals(ws["F2"].z, '"US$"#,##0.00'); // i=0 es USD
  assertEquals(ws["F3"].z, '"$"#,##0.00');
  assertEquals(filas[1][1], "Sin UUID");
});

Deno.test("proveedor: textos derivados iguales a los que armaba el PDF (copia literal)", () => {
  const det = detalleProveedor(3);
  const d = construirDatosProveedor(det);
  // pagos
  assertEquals(d.pagos[0].aplicado, "A-1 ($500.00), abcdef ($0.50)");
  assertEquals(d.pagos[1].aplicado, "Anticipo (saldo a favor)");
  assertEquals(d.pagos[1].metodo, "Efectivo (Anulado)");
  assertEquals(d.pagos[2].aplicado, "Sin aplicación");
  assertEquals(d.pagos[2].metodo, "—");
  // pedidos
  assertEquals(d.pedidos[0].partidas, "1 pz Mat 1; 2 pz Mat 2; 3 pz Mat 3; 4 pz Mat 4; 5 pz Mat 5; 6 pz Mat 6 (+2 más)");
  assertEquals(d.pedidos[0].facturas, "A-1, zzzzzz");
  assertEquals(d.pedidos[1].partidas, "Sin partidas");
  assertEquals(d.pedidos[1].facturas, "Sin factura ligada");
  // notas y devoluciones
  assertEquals(d.notas[1].folio, "devolucion (Anulada)");
  assertEquals(d.notas[1].motivo, "uuid-x");
  assertEquals(d.devoluciones[1].descripcion, "Daño");
  assertEquals(d.devoluciones[1].estado, "—");
  // estado de factura
  assertEquals(d.facturas[0].estado, "Pendiente");
});

Deno.test("excel: dos hojas con el mismo nombre no chocan y el nombre se limpia", () => {
  const col = [{ encabezado: "a", tipo: "texto" as const }];
  const wb = leer(generarXlsx(XLSX, [
    { nombre: "Datos/1", columnas: col, filas: [["x"]] },
    { nombre: "Datos/1", columnas: col, filas: [["y"]] },
  ]));
  assertEquals(wb.SheetNames, ["Datos 1", "Datos 1 2"]);
});

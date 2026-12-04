import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import {
  calcularCotizacionReparacion as calcSrv,
  esFechaCalendarioValida,
  esTransicionEstadoCotizacionRepValida,
  esTransicionEstatusReparacionValida,
  normalizarRenglonesCotizacion,
  validarFechasReparacion,
  type ConceptoReparacionInput,
  type ManoObraInput,
} from "./reparaciones_calc.ts";
import {
  calcularCotizacionReparacion as calcWeb,
  traducirErrorReparaciones,
} from "../../../../src/app/utils/reparacionesCalc.ts";

// 8 hojas reales de REPARACIONES #9.xlsx (solo números anonimizados, sin nombres)
const OCHO_HOJAS_REALES: Array<{
  hojaIdx: number;
  utilPct: number;
  ivaPct: number;
  expectedTotal: number;
  mo: ManoObraInput[];
  conc: ConceptoReparacionInput[];
}> = [
  {
    hojaIdx: 96,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 3913.26,
    mo: [{ horas: 1, tarifa_hora: 900 }, { horas: 1, tarifa_hora: 600 }],
    conc: [
      { tipo: "pza", cantidad: 2, precio_unitario: 105 },
      { tipo: "pza", cantidad: 3, precio_unitario: 40 },
      { tipo: "pza", cantidad: 2, precio_unitario: 25 },
      { tipo: "pza", cantidad: 0.5, precio_unitario: 650 },
      { tipo: "pza", cantidad: 1, precio_unitario: 300 },
      { tipo: "pza", cantidad: 2, precio_unitario: 20 },
      { tipo: "pza", cantidad: 1, precio_unitario: 50 },
    ],
  },
  {
    hojaIdx: 97,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 98.21,
    mo: [{ horas: 0.5, tarifa_hora: 62.5 }, { horas: 0.25, tarifa_hora: 87.5 }],
    conc: [{ tipo: "pza", cantidad: 8, precio_unitario: 1.5 }],
  },
  {
    hojaIdx: 98,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 18770.75,
    mo: [
      { horas: 1.5, tarifa_hora: 62.5 },
      { horas: 10, tarifa_hora: 100 },
      { horas: 8, tarifa_hora: 62.5 },
      { horas: 1.5, tarifa_hora: 125 },
    ],
    conc: [
      { tipo: "pza", cantidad: 2, precio_unitario: 423.4 },
      { tipo: "pza", cantidad: 2, precio_unitario: 1150 },
      { tipo: "serv", cantidad: 1, precio_unitario: 1500 },
      { tipo: "serv", cantidad: 1, precio_unitario: 1000 },
      { tipo: "pza", cantidad: 1, precio_unitario: 1612.4 },
      { tipo: "pza", cantidad: 1, precio_unitario: 1218 },
      { tipo: "serv", cantidad: 1, precio_unitario: 350 },
      { tipo: "serv", cantidad: 4, precio_unitario: 100 },
      { tipo: "pza", cantidad: 2, precio_unitario: 105 },
      { tipo: "pza", cantidad: 1, precio_unitario: 650 },
      { tipo: "pza", cantidad: 8, precio_unitario: 27 },
      { tipo: "pza", cantidad: 12, precio_unitario: 25 },
      { tipo: "pza", cantidad: 14, precio_unitario: 2 },
      { tipo: "pza", cantidad: 1, precio_unitario: 12 },
      { tipo: "pza", cantidad: 1, precio_unitario: 5 },
      { tipo: "pza", cantidad: 1, precio_unitario: 18 },
    ],
  },
  {
    hojaIdx: 100,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 1221.48,
    mo: [{ horas: 3, tarifa_hora: 125 }, { horas: 3, tarifa_hora: 75 }],
    conc: [
      { tipo: "pza", cantidad: 1, precio_unitario: 150 },
      { tipo: "pza", cantidad: 2, precio_unitario: 20 },
      { tipo: "pza", cantidad: 2, precio_unitario: 10 },
    ],
  },
  {
    hojaIdx: 101,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 677.47,
    mo: [{ horas: 1, tarifa_hora: 75 }, { horas: 0.5, tarifa_hora: 87.5 }, { horas: 1, tarifa_hora: 75 }],
    conc: [
      { tipo: "pza", cantidad: 1, precio_unitario: 65 },
      { tipo: "pza", cantidad: 1, precio_unitario: 28 },
      { tipo: "pza", cantidad: 0.25, precio_unitario: 650 },
    ],
  },
  {
    hojaIdx: 102,
    utilPct: 25,
    ivaPct: 16,
    expectedTotal: 18268.06,
    mo: [{ horas: 11, tarifa_hora: 100 }, { horas: 11, tarifa_hora: 100 }],
    conc: [
      { tipo: "serv", cantidad: 1, precio_unitario: 300 },
      { tipo: "pza", cantidad: 1, precio_unitario: 3238.79 },
      { tipo: "serv", cantidad: 1, precio_unitario: 1000 },
      { tipo: "serv", cantidad: 2, precio_unitario: 100 },
      { tipo: "pza", cantidad: 2, precio_unitario: 443.97 },
      { tipo: "pza", cantidad: 2, precio_unitario: 329.76 },
      { tipo: "pza", cantidad: 1, precio_unitario: 450 },
      { tipo: "pza", cantidad: 2, precio_unitario: 200 },
      { tipo: "pza", cantidad: 1, precio_unitario: 2586.21 },
      { tipo: "pza", cantidad: 2, precio_unitario: 188.1 },
      { tipo: "serv", cantidad: 1, precio_unitario: 300 },
    ],
  },
  {
    hojaIdx: 103,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 21519.16,
    mo: [
      { horas: 16, tarifa_hora: 62.5 },
      { horas: 4, tarifa_hora: 125 },
      { horas: 24, tarifa_hora: 125 },
      { horas: 4, tarifa_hora: 112.5 },
    ],
    conc: [
      { tipo: "serv", cantidad: 1, precio_unitario: 800 },
      { tipo: "serv", cantidad: 4, precio_unitario: 100 },
      { tipo: "pza", cantidad: 4, precio_unitario: 115 },
      { tipo: "pza", cantidad: 2, precio_unitario: 260 },
      { tipo: "pza", cantidad: 2, precio_unitario: 300 },
      { tipo: "pza", cantidad: 2, precio_unitario: 1850 },
      { tipo: "pza", cantidad: 2, precio_unitario: 20 },
      { tipo: "pza", cantidad: 4, precio_unitario: 700 },
    ],
  },
  {
    hojaIdx: 105,
    utilPct: 30,
    ivaPct: 16,
    expectedTotal: 490.1,
    mo: [{ horas: 2, tarifa_hora: 112.5 }],
    conc: [{ tipo: "serv", cantidad: 1, precio_unitario: 100 }],
  },
];

Deno.test("calcularCotizacionReparacion: reproduce las 8 hojas reales al centavo y mantiene paridad servidor/web", () => {
  for (const caso of OCHO_HOJAS_REALES) {
    const rSrv = calcSrv(caso.mo, caso.conc, caso.utilPct, caso.ivaPct);
    const rWeb = calcWeb(caso.mo, caso.conc, caso.utilPct, caso.ivaPct);
    assertEquals(rSrv, rWeb, `Paridad servidor/web fallo en hoja #${caso.hojaIdx}`);
    assertEquals(rSrv.total, caso.expectedTotal, `Total esperado fallo en hoja #${caso.hojaIdx}`);
  }
});

Deno.test("calcularCotizacionReparacion: casos borde (sin MO, solo servicios, 1.5h, tarifa 0, util 0%, vacia, 200 renglones)", () => {
  // Sin mano de obra
  const sinMo = calcSrv([], [{ tipo: "pza", cantidad: 2, precio_unitario: 500 }], 30, 16);
  assertEquals(sinMo.subtotal_mano_obra, 0);
  assertEquals(sinMo.subtotal_materiales, 1000);
  assertEquals(sinMo.utilidad, 300);
  assertEquals(sinMo.subtotal, 1300);
  assertEquals(sinMo.iva, 208);
  assertEquals(sinMo.total, 1508);

  // Solo servicios
  const soloServ = calcSrv([], [{ tipo: "serv", cantidad: 1, precio_unitario: 1500 }], 30, 16);
  assertEquals(soloServ.subtotal_materiales, 0);
  assertEquals(soloServ.subtotal_servicios, 1500);
  assertEquals(soloServ.utilidad, 450);
  assertEquals(soloServ.total, 2262);

  // 1.5 horas y tarifa 0
  const mediaHora = calcSrv([{ horas: 1.5, tarifa_hora: 100 }, { horas: 2, tarifa_hora: 0 }], [], 0, 16);
  assertEquals(mediaHora.subtotal_mano_obra, 150);
  assertEquals(mediaHora.utilidad, 0);
  assertEquals(mediaHora.subtotal, 150);
  assertEquals(mediaHora.iva, 24);
  assertEquals(mediaHora.total, 174);

  // Utilidad 0% e IVA 0%, y borde superior exacto 100%
  const utilCero = calcSrv([{ horas: 2, tarifa_hora: 250 }], [{ tipo: "pza", cantidad: 1, precio_unitario: 100 }], 0, 0);
  assertEquals(utilCero.utilidad, 0);
  assertEquals(utilCero.iva, 0);
  assertEquals(utilCero.total, 600);

  const utilCien = calcSrv([{ horas: 1, tarifa_hora: 100 }], [], 100, 0);
  assertEquals(utilCien.utilidad, 100);
  assertEquals(utilCien.total, 200);

  // Cotizacion vacia
  const vacia = calcSrv([], [], 30, 16);
  assertEquals(vacia.total, 0);
  assertEquals(vacia.subtotal, 0);

  // Muchos renglones sin error de punto flotante (200 * 0.1 = 20.00 exacto)
  const muchos = Array.from({ length: 200 }, () => ({ tipo: "pza" as const, cantidad: 1, precio_unitario: 0.1 }));
  const rMuchos = calcSrv([], muchos, 0, 0);
  assertEquals(rMuchos.subtotal_materiales, 20);
  assertEquals(rMuchos.total, 20);

  // Paridad en 50 escenarios aleatorios
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 50; i++) {
    const mo = [{ horas: Math.round((rnd() * 10 + 0.5) * 4) / 4, tarifa_hora: Math.round(rnd() * 150 * 100) / 100 }];
    const co = [{ tipo: rnd() < 0.3 ? "serv" : "pza", cantidad: Math.round((rnd() * 5 + 0.25) * 4) / 4, precio_unitario: Math.round(rnd() * 1000 * 100) / 100 }];
    const u = Math.round(rnd() * 50);
    assertEquals(calcSrv(mo, co, u, 16), calcWeb(mo, co, u, 16));
  }
});

Deno.test("calcularCotizacionReparacion: rechaza utilidad < 0, utilidad > 100, iva invalido, horas <= 0 y precios negativos", () => {
  assertThrows(() => calcSrv([], [], -1, 16), Error, "utilidad_invalida");
  assertThrows(() => calcSrv([], [], 100.01, 16), Error, "utilidad_invalida");
  assertThrows(() => calcSrv([], [], 30, -5), Error, "iva_invalido");
  assertThrows(() => calcSrv([], [], 30, 101), Error, "iva_invalido");
  assertThrows(() => calcSrv([{ horas: 0, tarifa_hora: 100 }], [], 30, 16), Error, "horas_invalidas");
  assertThrows(() => calcSrv([{ horas: 0.004, tarifa_hora: 100000 }], [], 30, 16), Error, "horas_invalidas");
  assertThrows(() => calcSrv([{ horas: 1, tarifa_hora: -10 }], [], 30, 16), Error, "tarifa_invalida");
  assertThrows(() => calcSrv([], [{ tipo: "pza", cantidad: 0, precio_unitario: 10 }], 30, 16), Error, "cantidad_invalida");
  assertThrows(() => calcSrv([], [{ tipo: "pza", cantidad: 0.00004, precio_unitario: 10 }], 30, 16), Error, "cantidad_invalida");
  assertThrows(() => calcSrv([], [{ tipo: "pza", cantidad: 1, precio_unitario: -1 }], 30, 16), Error, "precio_invalido");
  assertThrows(() => calcSrv([], [{ tipo: "pza", cantidad: 123_456_789, precio_unitario: 1 }], 30, 16), Error, "numero_fuera_de_rango");
});

Deno.test("D2: normalizacion previa (1.333h x 100 y precio 10.555) garantiza mismo total en BD, pantalla y PDF", () => {
  // 1.333 horas -> 1.33; 1.33 * 100 = 133.00 -> util 30% = 39.90 -> sub = 172.90 -> iva 16% = 27.66 -> total = 200.56
  const normH = normalizarRenglonesCotizacion([{ horas: 1.333, tarifa_hora: 100 }], []);
  assertEquals(normH.manoObra[0].horas, 1.33);
  assertEquals(normH.manoObra[0].importe, 133);
  const resCrudo = calcSrv([{ horas: 1.333, tarifa_hora: 100 }], [], 30, 16);
  const resGuardadoPdf = calcWeb(normH.manoObra, normH.conceptos, 30, 16);
  assertEquals(resCrudo, resGuardadoPdf);
  assertEquals(resCrudo.subtotal_mano_obra, 133);
  assertEquals(resCrudo.total, 200.56);

  // precio 10.555 -> 10.56; 1 * 10.56 = 10.56 -> util 30% = 3.168 -> sub = 13.728 -> iva 16% = 2.19648 -> total = 15.92
  const normP = normalizarRenglonesCotizacion([], [{ tipo: "pza", cantidad: 1, precio_unitario: 10.555 }]);
  assertEquals(normP.conceptos[0].precio_unitario, 10.56);
  const resPCrudo = calcSrv([], [{ tipo: "pza", cantidad: 1, precio_unitario: 10.555 }], 30, 16);
  const resPPdf = calcWeb(normP.manoObra, normP.conceptos, 30, 16);
  assertEquals(resPCrudo, resPPdf);
  assertEquals(resPCrudo.subtotal_materiales, 10.56);
  assertEquals(resPCrudo.total, 15.92);
});

Deno.test("transiciones de estatus, fechas y traduccion de errores", () => {
  assertEquals(esTransicionEstatusReparacionValida("recibida", "cotizada"), true);
  assertEquals(esTransicionEstatusReparacionValida("entregada", "en_proceso"), false);
  assertEquals(esTransicionEstatusReparacionValida("cancelada", "recibida"), false);

  assertEquals(esTransicionEstadoCotizacionRepValida("borrador", "aprobada"), true);
  assertEquals(esTransicionEstadoCotizacionRepValida("aprobada", "borrador"), false);
  assertEquals(esTransicionEstadoCotizacionRepValida("aprobada", "cancelada"), true);
  assertEquals(esTransicionEstadoCotizacionRepValida("cancelada", "borrador"), false);

  assertEquals(esFechaCalendarioValida("2026-02-28"), true);
  assertEquals(esFechaCalendarioValida("2026-02-31"), false);
  assertEquals(validarFechasReparacion("2026-12-04", "2026-12-03")?.includes("fecha_salida_anterior"), true);
  assertEquals(validarFechasReparacion("2026-12-04", "2026-12-04"), null);
  assertEquals(traducirErrorReparaciones(new Error("cotizacion_aprobada_inmutable")).includes("nueva versión"), true);
});

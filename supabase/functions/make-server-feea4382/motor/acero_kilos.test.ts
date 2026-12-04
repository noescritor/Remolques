import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  convertirCantidadAKilos,
  obtenerReporteKilosAceroMotor,
  FACTOR_LIBRA_A_KG,
} from "./acero_kilos.ts";

const ORG = "00000000-0000-0000-0000-000000000001";

const ESQUEMA_ESTRICTA: Record<string, Set<string>> = {
  proveedores: new Set(["id", "organizacion_id", "nombre", "razon_social", "rfc", "es_acero", "activo"]),
  facturas_proveedor: new Set([
    "id", "organizacion_id", "proveedor_id", "folio", "fecha_emision",
    "moneda", "importe", "estado", "tipo_documento", "nota_remision_id",
  ]),
  factura_proveedor_partidas: new Set([
    "id", "organizacion_id", "factura_id", "tipo", "descripcion",
    "cantidad", "precio_unitario", "importe", "clave_unidad", "orden",
  ]),
};

function validarSelect(tabla: string, sel: string) {
  const validas = ESQUEMA_ESTRICTA[tabla];
  if (!validas) throw new Error(`Tabla no registrada en simulador estricto: ${tabla}`);
  if (sel.trim() === "*") return;
  for (const col of sel.split(",").map((c) => c.trim()).filter(Boolean)) {
    if (!validas.has(col)) {
      throw new Error(`Columna inexistente en ${tabla}: "${col}"`);
    }
  }
}

function crearMockEstrictoAcero(tablas: Record<string, any[]>) {
  return {
    from(tabla: string) {
      let rows = [...(tablas[tabla] || [])];
      let rangeFrom = 0;
      let rangeTo = 999999;

      const builder: any = {
        select(sel = "*") {
          validarSelect(tabla, sel);
          return builder;
        },
        eq(col: string, val: any) {
          rows = rows.filter((r) => r[col] === val);
          return builder;
        },
        neq(col: string, val: any) {
          rows = rows.filter((r) => r[col] !== val);
          return builder;
        },
        in(col: string, vals: any[]) {
          const set = new Set(vals);
          rows = rows.filter((r) => set.has(r[col]));
          return builder;
        },
        gte(col: string, val: any) {
          const v = String(val).slice(0, 10);
          rows = rows.filter((r) => String(r[col] || "").slice(0, 10) >= v);
          return builder;
        },
        lte(col: string, val: any) {
          const v = String(val).slice(0, 10);
          rows = rows.filter((r) => String(r[col] || "").slice(0, 10) <= v);
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          const asc = opts?.ascending !== false;
          rows = [...rows].sort((a, b) => {
            const cmp = String(a[col] ?? "").localeCompare(String(b[col] ?? ""));
            return asc ? cmp : -cmp;
          });
          return builder;
        },
        range(from: number, to: number) {
          rangeFrom = from;
          rangeTo = to;
          return builder;
        },
        then(resolve: any) {
          return resolve({ data: rows.slice(rangeFrom, rangeTo + 1), error: null });
        },
      };
      return builder;
    },
  };
}

Deno.test("acero_kilos: conversiones TNE, GRM y LBR", () => {
  assertEquals(convertirCantidadAKilos(420, "KGM"), 420);
  assertEquals(convertirCantidadAKilos(2.5, "TNE"), 2500);
  assertEquals(convertirCantidadAKilos(500, "GRM"), 0.5);
  assertEquals(convertirCantidadAKilos(100, "LBR"), 100 * FACTOR_LIBRA_A_KG);
  assertEquals(convertirCantidadAKilos(12, "H87"), null);
});

Deno.test("acero_kilos: ejemplo rieles (420 kg, 17640 acero, 800 flete -> 42.00 y 43.90)", async () => {
  const mock = crearMockEstrictoAcero({
    proveedores: [
      { id: "p-acero", organizacion_id: ORG, nombre: "Aceros del Golfo", rfc: "ADG010101AAA", es_acero: true },
    ],
    facturas_proveedor: [
      { id: "f-rieles", organizacion_id: ORG, proveedor_id: "p-acero", folio: "A-100", fecha_emision: "2026-01-31", moneda: "MXN", importe: 21390.4, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
    ],
    factura_proveedor_partidas: [
      { id: "pt-1", organizacion_id: ORG, factura_id: "f-rieles", tipo: "concepto", descripcion: "RIELES (12 pzas × 35 kg)", cantidad: 420, precio_unitario: 42, importe: 17640, clave_unidad: "KGM", orden: 1 },
      { id: "pt-2", organizacion_id: ORG, factura_id: "f-rieles", tipo: "concepto", descripcion: "FLETE", cantidad: 1, precio_unitario: 800, importe: 800, clave_unidad: "E48", orden: 2 },
      { id: "pt-3", organizacion_id: ORG, factura_id: "f-rieles", tipo: "impuesto_trasladado", descripcion: "IVA 16%", cantidad: 1, precio_unitario: 2950.4, importe: 2950.4, clave_unidad: null, orden: 3 },
    ],
  });

  const res = await obtenerReporteKilosAceroMotor(mock, ORG, {
    desde: "2026-01",
    hasta: "2026-02",
  });

  assertEquals(res.meses.length, 1);
  // Factura del 31 de enero cae en enero (2026-01)
  assertEquals(res.meses[0].mes, "2026-01");
  assertEquals(res.totales.kilos_totales, 420);
  assertEquals(res.totales.por_moneda.MXN.importe_acero, 17640);
  assertEquals(res.totales.por_moneda.MXN.otros_cargos, 800);
  assertEquals(res.totales.por_moneda.MXN.precio_sin_cargos, 42.0);
  assertEquals(res.totales.por_moneda.MXN.precio_con_cargos, 43.9);
  assertEquals(res.por_revisar.length, 0);
});

Deno.test("acero_kilos: cancelada no cuenta, sin es_acero no cuenta, respaldo_nota no duplica, Pieza va a por_revisar, MXN/USD separados", async () => {
  const mock = crearMockEstrictoAcero({
    proveedores: [
      { id: "p-acero", organizacion_id: ORG, nombre: "Aceros MX", rfc: "AMX010101AAA", es_acero: true },
      { id: "p-otro", organizacion_id: ORG, nombre: "Ferretería General", rfc: "FGE010101BBB", es_acero: false },
    ],
    facturas_proveedor: [
      // 1) Nota de remisión válida en MXN (1 TNE = 1000 kg, $30,000)
      { id: "f-nota", organizacion_id: ORG, proveedor_id: "p-acero", folio: "NR-1", fecha_emision: "2026-03-10", moneda: "MXN", importe: 30000, estado: "abierta", tipo_documento: "nota_remision", nota_remision_id: null },
      // 2) Respaldo PUE de esa misma nota -> NO debe contarse dos veces
      { id: "f-resp", organizacion_id: ORG, proveedor_id: "p-acero", folio: "PUE-1", fecha_emision: "2026-03-12", moneda: "MXN", importe: 30000, estado: "abierta", tipo_documento: "respaldo_nota", nota_remision_id: "f-nota" },
      // 3) Factura cancelada -> NO cuenta
      { id: "f-canc", organizacion_id: ORG, proveedor_id: "p-acero", folio: "CANC-1", fecha_emision: "2026-03-15", moneda: "MXN", importe: 50000, estado: "cancelada", tipo_documento: "factura", nota_remision_id: null },
      // 4) Proveedor sin es_acero -> NO cuenta
      { id: "f-noacero", organizacion_id: ORG, proveedor_id: "p-otro", folio: "OTRO-1", fecha_emision: "2026-03-15", moneda: "MXN", importe: 10000, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
      // 5) Factura en Pieza (H87) -> va a por_revisar y NO entra en kilos ni precio/kg
      { id: "f-pza", organizacion_id: ORG, proveedor_id: "p-acero", folio: "PZA-1", fecha_emision: "2026-03-20", moneda: "MXN", importe: 18440.04, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
      // 6) Factura en USD (500 kg por 1000 USD -> 2.00 USD/kg) -> separada de MXN, pero kilos se suman
      { id: "f-usd", organizacion_id: ORG, proveedor_id: "p-acero", folio: "USD-1", fecha_emision: "2026-03-25", moneda: "USD", importe: 1000, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
    ],
    factura_proveedor_partidas: [
      { id: "p1", organizacion_id: ORG, factura_id: "f-nota", tipo: "concepto", descripcion: "Placa 1/4", cantidad: 1, precio_unitario: 30000, importe: 30000, clave_unidad: "TNE", orden: 1 },
      { id: "p2", organizacion_id: ORG, factura_id: "f-resp", tipo: "concepto", descripcion: "Placa 1/4", cantidad: 1, precio_unitario: 30000, importe: 30000, clave_unidad: "TNE", orden: 1 },
      { id: "p3", organizacion_id: ORG, factura_id: "f-canc", tipo: "concepto", descripcion: "Canal", cantidad: 500, precio_unitario: 100, importe: 50000, clave_unidad: "KGM", orden: 1 },
      { id: "p4", organizacion_id: ORG, factura_id: "f-noacero", tipo: "concepto", descripcion: "Tornillos", cantidad: 200, precio_unitario: 50, importe: 10000, clave_unidad: "KGM", orden: 1 },
      { id: "p5", organizacion_id: ORG, factura_id: "f-pza", tipo: "concepto", descripcion: "RIELES 12 pzas", cantidad: 12, precio_unitario: 1536.67, importe: 18440.04, clave_unidad: "H87", orden: 1 },
      { id: "p6", organizacion_id: ORG, factura_id: "f-usd", tipo: "concepto", descripcion: "Steel coil", cantidad: 500, precio_unitario: 2, importe: 1000, clave_unidad: "KGM", orden: 1 },
    ],
  });

  const res = await obtenerReporteKilosAceroMotor(mock, ORG, {
    desde: "2026-03",
    hasta: "2026-03",
  });

  // Kilos totales = 1000 (MXN) + 500 (USD) = 1500 kg
  assertEquals(res.totales.kilos_totales, 1500);
  assertEquals(res.totales.num_facturas, 2); // solo f-nota y f-usd
  // MXN: solo f-nota (1000 kg, $30,000 -> $30.00/kg)
  assertEquals(res.totales.por_moneda.MXN.kilos, 1000);
  assertEquals(res.totales.por_moneda.MXN.importe_acero, 30000);
  assertEquals(res.totales.por_moneda.MXN.precio_sin_cargos, 30);
  // USD: solo f-usd (500 kg, $1,000 USD -> $2.00/kg)
  assertEquals(res.totales.por_moneda.USD.kilos, 500);
  assertEquals(res.totales.por_moneda.USD.importe_acero, 1000);
  assertEquals(res.totales.por_moneda.USD.precio_sin_cargos, 2);
  // Por revisar: f-pza
  assertEquals(res.por_revisar.length, 1);
  assertEquals(res.por_revisar[0].folio, "PZA-1");
});

Deno.test("acero_kilos: mas de 1,000 partidas se cargan completas en bloques de 1,000", async () => {
  const partidas: any[] = [];
  for (let i = 1; i <= 1050; i++) {
    partidas.push({
      id: `pt-${i}`,
      organizacion_id: ORG,
      factura_id: "f-big",
      tipo: "concepto",
      descripcion: `Barra ${i}`,
      cantidad: 10,
      precio_unitario: 40,
      importe: 400,
      clave_unidad: "KGM",
      orden: i,
    });
  }
  const mock = crearMockEstrictoAcero({
    proveedores: [{ id: "p-acero", organizacion_id: ORG, nombre: "Aceros Masivos", rfc: "AMA010101AAA", es_acero: true }],
    facturas_proveedor: [
      { id: "f-big", organizacion_id: ORG, proveedor_id: "p-acero", folio: "BIG-1", fecha_emision: "2026-04-10", moneda: "MXN", importe: 420000, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
    ],
    factura_proveedor_partidas: partidas,
  });

  const res = await obtenerReporteKilosAceroMotor(mock, ORG, {
    desde: "2026-04",
    hasta: "2026-04",
  });

  assertEquals(res.totales.kilos_totales, 10500);
  assertEquals(res.totales.por_moneda.MXN.importe_acero, 420000);
  assertEquals(res.totales.por_moneda.MXN.precio_sin_cargos, 40);
});

Deno.test("acero_kilos (R2-D1): MTR va a por_revisar (unidad_no_peso), ACT entra a otros cargos, y solo E48 da sin_kilos_solo_cargos", async () => {
  const mock = crearMockEstrictoAcero({
    proveedores: [
      { id: "p-acero", organizacion_id: ORG, nombre: "Aceros del Golfo", rfc: "ADG010101AAA", es_acero: true },
    ],
    facturas_proveedor: [
      // 1) Rieles 420 KGM a 42 + FLETE 1 E48 a 800 + PTR 2x2 36 MTR a 250
      { id: "f-mix", organizacion_id: ORG, proveedor_id: "p-acero", folio: "MIX-1", fecha_emision: "2026-05-10", moneda: "MXN", importe: 27440, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
      // 2) Placa 100 KGM a 40 + FLETE en ACT a 500
      { id: "f-act", organizacion_id: ORG, proveedor_id: "p-acero", folio: "ACT-1", fecha_emision: "2026-06-10", moneda: "MXN", importe: 4500, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
      // 3) Solo FLETE E48 sin kilos
      { id: "f-flete", organizacion_id: ORG, proveedor_id: "p-acero", folio: "FLT-1", fecha_emision: "2026-06-15", moneda: "MXN", importe: 1200, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
    ],
    factura_proveedor_partidas: [
      { id: "m1", organizacion_id: ORG, factura_id: "f-mix", tipo: "concepto", descripcion: "RIELES", cantidad: 420, precio_unitario: 42, importe: 17640, clave_unidad: "KGM", orden: 1 },
      { id: "m2", organizacion_id: ORG, factura_id: "f-mix", tipo: "concepto", descripcion: "FLETE", cantidad: 1, precio_unitario: 800, importe: 800, clave_unidad: "E48", orden: 2 },
      { id: "m3", organizacion_id: ORG, factura_id: "f-mix", tipo: "concepto", descripcion: "PTR 2x2", cantidad: 36, precio_unitario: 250, importe: 9000, clave_unidad: "MTR", orden: 3 },
      { id: "a1", organizacion_id: ORG, factura_id: "f-act", tipo: "concepto", descripcion: "Placa", cantidad: 100, precio_unitario: 40, importe: 4000, clave_unidad: "KGM", orden: 1 },
      { id: "a2", organizacion_id: ORG, factura_id: "f-act", tipo: "concepto", descripcion: "Flete maniobra", cantidad: 1, precio_unitario: 500, importe: 500, clave_unidad: "ACT", orden: 2 },
      { id: "fl1", organizacion_id: ORG, factura_id: "f-flete", tipo: "concepto", descripcion: "FLETE", cantidad: 1, precio_unitario: 1200, importe: 1200, clave_unidad: "E48", orden: 1 },
    ],
  });

  const res = await obtenerReporteKilosAceroMotor(mock, ORG, {
    desde: "2026-05",
    hasta: "2026-06",
  });

  // Mes 2026-05 (f-mix): kilos 420, acero 17640, otros cargos 800, 42.00 y 43.90 (el PTR en MTR NO entra a otros cargos)
  const mayo = res.meses.find((m: any) => m.mes === "2026-05")!;
  assertEquals(mayo.kilos_totales, 420);
  assertEquals(mayo.por_moneda.MXN.importe_acero, 17640);
  assertEquals(mayo.por_moneda.MXN.otros_cargos, 800);
  assertEquals(mayo.por_moneda.MXN.precio_sin_cargos, 42);
  assertEquals(mayo.por_moneda.MXN.precio_con_cargos, 43.9);

  // Mes 2026-06 (f-act): flete en ACT entra a otros cargos (500) -> 40.00 y 45.00
  const junio = res.meses.find((m: any) => m.mes === "2026-06")!;
  assertEquals(junio.kilos_totales, 100);
  assertEquals(junio.por_moneda.MXN.importe_acero, 4000);
  assertEquals(junio.por_moneda.MXN.otros_cargos, 500);
  assertEquals(junio.por_moneda.MXN.precio_sin_cargos, 40);
  assertEquals(junio.por_moneda.MXN.precio_con_cargos, 45);

  // Por revisar: f-mix con PTR (unidad_no_peso) y f-flete con solo E48 (sin_kilos_solo_cargos)
  assertEquals(res.por_revisar.length, 2);
  const revMix = res.por_revisar.find((r: any) => r.folio === "MIX-1");
  assertEquals(revMix.motivo, "unidad_no_peso");
  assertEquals(revMix.partidas_sin_peso.length, 1);
  assertEquals(revMix.partidas_sin_peso[0].descripcion, "PTR 2x2");
  assertEquals(revMix.partidas_sin_peso[0].clave_unidad, "MTR");

  const revFlt = res.por_revisar.find((r: any) => r.folio === "FLT-1");
  assertEquals(revFlt.motivo, "sin_kilos_solo_cargos");
  assertEquals(revFlt.partidas_sin_peso[0].clave_unidad, "E48");
});

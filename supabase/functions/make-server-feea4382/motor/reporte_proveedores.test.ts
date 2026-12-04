import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  rangoDePeriodo,
  obtenerConciliacionGeneralMotor,
  obtenerDetalleConciliacionProveedorMotor,
} from "./conciliacion_cxp.ts";

const ORG = "00000000-0000-0000-0000-000000000001";

// Columnas reales de cada tabla/vista consultada (simulador estricto)
const ESQUEMA_ESTRICTA: Record<string, Set<string>> = {
  proveedores: new Set(["id", "organizacion_id", "nombre", "razon_social", "rfc", "moneda_default", "dias_credito"]),
  v_facturas_proveedor_saldo: new Set([
    "id", "organizacion_id", "proveedor_id", "folio", "fecha_emision", "fecha_vencimiento",
    "moneda", "importe", "pagado", "notas_credito", "saldo", "fecha_ultimo_pago",
    "estado", "uuid_fiscal", "tipo_documento", "nota_remision_id",
    "facturado_respaldos", "pagado_sin_factura", "por_facturar",
  ]),
  facturas_proveedor: new Set([
    "id", "organizacion_id", "proveedor_id", "compra_id", "folio", "fecha_emision",
    "moneda", "importe", "estado", "tipo_documento", "nota_remision_id", "metodo_pago_manual",
  ]),
  facturas_proveedor_cfdi: new Set(["id", "organizacion_id", "factura_id", "uuid_fiscal", "metodo_pago"]),
  cxp_pagos_proveedor: new Set([
    "id", "organizacion_id", "proveedor_id", "fecha_pago", "monto", "moneda",
    "forma_pago", "referencia", "recibido_por", "es_anticipo", "referencia_anticipo",
    "anulado", "notas", "created_at",
  ]),
  pagos_factura: new Set([
    "id", "organizacion_id", "factura_id", "pago_proveedor_id", "fecha_pago",
    "monto", "metodo_pago", "referencia", "notas", "recibido_por", "anulado",
  ]),
  cxp_complementos_pago: new Set([
    "id", "organizacion_id", "proveedor_id", "uuid_fiscal", "version_cfdi",
    "version_pagos", "rfc_emisor", "nombre_emisor", "fecha_emision", "serie", "folio",
  ]),
  cxp_complementos_pago_pagos: new Set([
    "id", "organizacion_id", "complemento_id", "fecha_pago", "forma_pago_p",
    "moneda_p", "monto", "num_operacion",
  ]),
  cxp_complementos_pago_doctos: new Set([
    "id", "organizacion_id", "complemento_id", "pago_rep_id", "factura_id",
    "id_documento", "serie", "folio", "moneda_dr", "equivalencia_dr",
    "num_parcialidad", "imp_saldo_ant", "imp_pagado", "imp_saldo_insoluto",
  ]),
  cxp_notas_credito: new Set([
    "id", "organizacion_id", "proveedor_id", "fecha", "importe", "moneda",
    "tipo", "folio", "motivo", "uuid_fiscal", "anulada",
  ]),
  cxp_devoluciones_proveedor: new Set([
    "id", "organizacion_id", "proveedor_id", "fecha", "importe", "moneda",
    "estado", "descripcion", "cantidad", "created_at",
  ]),
  compras_proveedor: new Set([
    "id", "organizacion_id", "folio", "proveedor_id", "estado", "fecha", "created_at",
  ]),
  compra_items: new Set([
    "id", "compra_id", "material_id", "cantidad", "costo_unitario",
  ]),
};

function validarColumnasSelect(tabla: string, selectStr: string) {
  const validas = ESQUEMA_ESTRICTA[tabla];
  if (!validas) throw new Error(`Tabla no registrada en simulador estricto: ${tabla}`);
  if (selectStr.trim() === "*") return;
  // Quitar sub-selects relacionales como factura:facturas_proveedor(...) o material:productos(...)
  const sinRel = selectStr.replace(/\w+:\w+\([^)]*\)/g, "");
  const cols = sinRel.split(",").map((c) => c.trim()).filter(Boolean);
  for (const col of cols) {
    if (!validas.has(col)) {
      throw new Error(`Columna inexistente en ${tabla}: "${col}"`);
    }
  }
}

function crearMockEstricto(tablas: Record<string, any[]>) {
  return {
    from(tabla: string) {
      let rows = [...(tablas[tabla] || [])];
      let rangeFrom = 0;
      let rangeTo = 999999;
      let limitN: number | null = null;
      let isMaybeSingle = false;

      const builder: any = {
        select(sel = "*") {
          validarColumnasSelect(tabla, sel);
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
        lt(col: string, val: any) {
          const v = String(val).slice(0, 10);
          rows = rows.filter((r) => String(r[col] || "").slice(0, 10) < v);
          return builder;
        },
        or(_expr: string) {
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
        limit(n: number) {
          limitN = n;
          return builder;
        },
        range(from: number, to: number) {
          rangeFrom = from;
          rangeTo = to;
          return builder;
        },
        maybeSingle() {
          isMaybeSingle = true;
          return builder;
        },
        then(resolve: any) {
          if (isMaybeSingle) {
            return resolve({ data: rows[0] ?? null, error: null });
          }
          let out = rows.slice(rangeFrom, rangeTo + 1);
          if (limitN !== null) out = out.slice(0, limitN);
          return resolve({ data: out, error: null });
        },
      };
      return builder;
    },
  };
}

// ── 1. Pruebas de rangoDePeriodo ──

Deno.test("rangoDePeriodo: todos los botones rapidos desde 2026-12-03", () => {
  const hoy = "2026-12-03";
  assertEquals(rangoDePeriodo("1d", hoy), { desde: "2026-12-03", hasta: "2026-12-03", clave: "1d" });
  assertEquals(rangoDePeriodo("3d", hoy), { desde: "2026-12-01", hasta: "2026-12-03", clave: "3d" });
  assertEquals(rangoDePeriodo("1s", hoy), { desde: "2026-11-27", hasta: "2026-12-03", clave: "1s" });
  assertEquals(rangoDePeriodo("15d", hoy), { desde: "2026-11-19", hasta: "2026-12-03", clave: "15d" });
  assertEquals(rangoDePeriodo("1m", hoy), { desde: "2026-11-04", hasta: "2026-12-03", clave: "1m" });
  assertEquals(rangoDePeriodo("3m", hoy), { desde: "2026-09-04", hasta: "2026-12-03", clave: "3m" });
  assertEquals(rangoDePeriodo("6m", hoy), { desde: "2026-06-04", hasta: "2026-12-03", clave: "6m" });
  assertEquals(rangoDePeriodo("1a", hoy), { desde: "2025-12-04", hasta: "2026-12-03", clave: "1a" });
  assertEquals(rangoDePeriodo("todo", hoy, "2024-05-10"), { desde: "2024-05-10", hasta: "2026-12-03", clave: "todo" });
});

Deno.test("rangoDePeriodo: fines de mes (31 marzo) y año bisiesto (29 febrero)", () => {
  // 31 de marzo 2026 menos 1 mes = 28 feb + 1 = 01 marzo 2026
  assertEquals(rangoDePeriodo("1m", "2026-03-31"), { desde: "2026-03-01", hasta: "2026-03-31", clave: "1m" });
  // 31 de marzo 2024 (bisiesto) menos 1 mes = 29 feb + 1 = 01 marzo 2024
  assertEquals(rangoDePeriodo("1m", "2024-03-31"), { desde: "2024-03-01", hasta: "2024-03-31", clave: "1m" });
  // 29 de febrero 2024 menos 1 mes = 29 ene + 1 = 30 ene 2024
  assertEquals(rangoDePeriodo("1m", "2024-02-29"), { desde: "2024-01-30", hasta: "2024-02-29", clave: "1m" });
  // 29 de febrero 2024 menos 1 año = 28 feb 2023 + 1 = 01 mar 2023
  assertEquals(rangoDePeriodo("1a", "2024-02-29"), { desde: "2023-03-01", hasta: "2024-02-29", clave: "1a" });
});

// ── 2. Motor con caso armado a mano + simulador estricto de columnas ──

Deno.test("reporte_proveedores: conteos exactos, pago a factura previa, cancelada, NC, pedidos, MXN/USD separados y cuadre con detalle", async () => {
  const mock = crearMockEstricto({
    proveedores: [
      { id: "prov-1", organizacion_id: ORG, nombre: "Aceros del Norte", razon_social: "Aceros del Norte SA", rfc: "ADN010101AAA", dias_credito: 30 },
    ],
    v_facturas_proveedor_saldo: [
      // Factura previa al rango (< 2026-11-04): saldo inicial MXN = 5000
      { id: "f-prev", organizacion_id: ORG, proveedor_id: "prov-1", folio: "F-PREV", fecha_emision: "2026-10-15", fecha_vencimiento: "2026-11-14", moneda: "MXN", importe: 5000, pagado: 1000, notas_credito: 0, saldo: 4000, estado: "abierta", tipo_documento: "factura" },
      // 3 facturas en el periodo (2026-11-04 a 2026-12-03):
      // 1) pagada completa (saldo 0)
      { id: "f-1", organizacion_id: ORG, proveedor_id: "prov-1", folio: "F-001", fecha_emision: "2026-11-10", fecha_vencimiento: "2026-12-10", moneda: "MXN", importe: 1000, pagado: 1000, notas_credito: 0, saldo: 0, estado: "abierta", tipo_documento: "factura" },
      // 2) con abono (saldo 1500, pagado 500)
      { id: "f-2", organizacion_id: ORG, proveedor_id: "prov-1", folio: "F-002", fecha_emision: "2026-11-15", fecha_vencimiento: "2026-12-15", moneda: "MXN", importe: 2000, pagado: 500, notas_credito: 0, saldo: 1500, estado: "abierta", tipo_documento: "factura" },
      // 3) sin pagar (saldo 3000, pagado 0)
      { id: "f-3", organizacion_id: ORG, proveedor_id: "prov-1", folio: "F-003", fecha_emision: "2026-11-20", fecha_vencimiento: "2026-12-01", moneda: "MXN", importe: 3000, pagado: 0, notas_credito: 0, saldo: 3000, estado: "abierta", tipo_documento: "factura" },
      // 1 factura en USD en el periodo (no debe mezclarse con MXN)
      { id: "f-usd", organizacion_id: ORG, proveedor_id: "prov-1", folio: "F-USD", fecha_emision: "2026-11-22", fecha_vencimiento: "2026-12-22", moneda: "USD", importe: 400, pagado: 0, notas_credito: 0, saldo: 400, estado: "abierta", tipo_documento: "factura" },
    ],
    facturas_proveedor: [
      { id: "f-1", organizacion_id: ORG, proveedor_id: "prov-1", compra_id: "oc-1", folio: "F-001", fecha_emision: "2026-11-10", moneda: "MXN", importe: 1000, estado: "abierta", tipo_documento: "factura" },
      // Factura cancelada en el periodo (no cuenta en compradas, sale aparte)
      { id: "f-canc", organizacion_id: ORG, proveedor_id: "prov-1", compra_id: null, folio: "F-CANC", fecha_emision: "2026-11-18", moneda: "MXN", importe: 9999, estado: "cancelada", tipo_documento: "factura" },
    ],
    facturas_proveedor_cfdi: [],
    cxp_pagos_proveedor: [
      // Pago en el periodo a factura anterior (1000) en efectivo con recibido_por
      { id: "pp-1", organizacion_id: ORG, proveedor_id: "prov-1", fecha_pago: "2026-11-05", monto: 1000, moneda: "MXN", forma_pago: "efectivo", referencia: "REC-01", recibido_por: "Juan Pérez", es_anticipo: false, anulado: false },
      // Pago en el periodo a F-001 (1000) y F-002 (500)
      { id: "pp-2", organizacion_id: ORG, proveedor_id: "prov-1", fecha_pago: "2026-11-16", monto: 1500, moneda: "MXN", forma_pago: "transferencia", referencia: "SPEI-99", recibido_por: null, es_anticipo: false, anulado: false },
    ],
    pagos_factura: [
      { id: "pf-1", organizacion_id: ORG, factura_id: "f-prev", pago_proveedor_id: "pp-1", fecha_pago: "2026-11-05", monto: 1000, metodo_pago: "efectivo", referencia: "REC-01", recibido_por: "Juan Pérez", anulado: false, factura: { id: "f-prev", folio: "F-PREV", proveedor_id: "prov-1", moneda: "MXN", estado: "abierta" } },
      { id: "pf-2", organizacion_id: ORG, factura_id: "f-1", pago_proveedor_id: "pp-2", fecha_pago: "2026-11-16", monto: 1000, metodo_pago: "transferencia", referencia: "SPEI-99", recibido_por: null, anulado: false, factura: { id: "f-1", folio: "F-001", proveedor_id: "prov-1", moneda: "MXN", estado: "abierta" } },
      { id: "pf-3", organizacion_id: ORG, factura_id: "f-2", pago_proveedor_id: "pp-2", fecha_pago: "2026-11-16", monto: 500, metodo_pago: "transferencia", referencia: "SPEI-99", recibido_por: null, anulado: false, factura: { id: "f-2", folio: "F-002", proveedor_id: "prov-1", moneda: "MXN", estado: "abierta" } },
    ],
    cxp_complementos_pago: [],
    cxp_complementos_pago_pagos: [],
    cxp_complementos_pago_doctos: [],
    cxp_notas_credito: [
      { id: "nc-1", organizacion_id: ORG, proveedor_id: "prov-1", fecha: "2026-11-25", importe: 200, moneda: "MXN", tipo: "descuento", folio: "NC-01", motivo: "Descuento volumen", anulada: false },
    ],
    cxp_devoluciones_proveedor: [],
    compras_proveedor: [
      { id: "oc-1", organizacion_id: ORG, folio: "OC-001", proveedor_id: "prov-1", estado: "Recibida", fecha: "2026-11-08T12:00:00Z" },
      { id: "oc-2", organizacion_id: ORG, folio: "OC-002", proveedor_id: "prov-1", estado: "Pendiente", fecha: "2026-11-28T12:00:00Z" },
    ],
    compra_items: [
      { id: "ci-1", compra_id: "oc-1", material_id: "mat-1", cantidad: 10, costo_unitario: 100, material: { id: "mat-1", nombre: "Placa 1/4", unidad: "pza" } },
    ],
  });

  const gen = await obtenerConciliacionGeneralMotor(mock, ORG, {
    periodo: "1m",
    fecha_hoy: "2026-12-03",
  });

  assertEquals(gen.rango, { desde: "2026-11-04", hasta: "2026-12-03", periodo: "1m" });
  assertEquals(gen.proveedores.length, 2); // MXN y USD separados

  const filaMxn = gen.proveedores.find((p: any) => p.moneda === "MXN");
  const filaUsd = gen.proveedores.find((p: any) => p.moneda === "USD");

  // MXN: 3 compradas (1 pagada, 1 con abono, 1 sin pagar), 1 cancelada aparte
  assertEquals(filaMxn.num_facturas, 3);
  assertEquals(filaMxn.total_facturado, 6000);
  assertEquals(filaMxn.facturas_pagadas, 1);
  assertEquals(filaMxn.facturas_con_abono, 1);
  assertEquals(filaMxn.facturas_sin_pagar, 1);
  assertEquals(filaMxn.facturas_canceladas, 1);
  // Pagos en el periodo: 2 pagos (1000 a factura previa + 1500 a F-001/F-002 = 2500)
  assertEquals(filaMxn.num_pagos, 2);
  assertEquals(filaMxn.total_pagado, 2500);
  // Notas de crédito: 1 por 200
  assertEquals(filaMxn.num_notas_credito, 1);
  assertEquals(filaMxn.total_notas_credito, 200);
  // Pedidos: 2 (1 Pendiente, 1 Recibida)
  assertEquals(filaMxn.num_pedidos, 2);
  assertEquals(filaMxn.pedidos_pendientes, 1);
  assertEquals(filaMxn.pedidos_recibidos, 1);
  // Debe al corte = 5000 + 6000 - 2500 - 200 = 8300
  assertEquals(filaMxn.saldo_inicial, 5000);
  assertEquals(filaMxn.debe_al_corte, 8300);
  assertEquals(filaMxn.saldo, 8300);

  // USD separado (no mezclado con MXN)
  assertEquals(filaUsd.num_facturas, 1);
  assertEquals(filaUsd.total_facturado, 400);
  assertEquals(filaUsd.debe_al_corte, 400);
  assertEquals(filaUsd.num_pedidos, 0);

  // Cuadre exacto con detalle del proveedor y movimientos cronológicos
  const det = await obtenerDetalleConciliacionProveedorMotor(mock, ORG, "prov-1", {
    periodo: "1m",
    fecha_hoy: "2026-12-03",
  });
  assertEquals(det.resumen.MXN.saldo_final, 8300);
  assertEquals(det.resumen_conteo.MXN.debe_al_corte, 8300);
  assertEquals(det.pedidos.length, 2);
  assertEquals(det.pedidos[0].folio, "OC-002");
  assertEquals(det.pedidos[1].facturas_ligadas.length, 1);
  assertEquals(det.pedidos[1].partidas.length, 1);
  const movsMxn = det.movimientos.MXN;
  assertEquals(movsMxn[0].tipo, "saldo_inicial");
  assertEquals(movsMxn[0].saldo_acumulado, 5000);
  assertEquals(movsMxn[movsMxn.length - 1].saldo_acumulado, 8300);
});

// ── 3. exportar=1 con > 1,000 facturas y > 50 proveedores ──

Deno.test("reporte_proveedores: exportar=1 devuelve >1000 facturas y >50 proveedores sin tope de paginacion", async () => {
  const proveedores: any[] = [];
  for (let i = 1; i <= 65; i++) {
    proveedores.push({
      id: `p-${i}`,
      organizacion_id: ORG,
      nombre: `Proveedor ${String(i).padStart(3, "0")}`,
      rfc: `PRV0000${String(i).padStart(2, "0")}AAA`,
      dias_credito: 15,
    });
  }
  const facturas: any[] = [];
  for (let i = 1; i <= 1065; i++) {
    const provIdx = i <= 1005 ? 1 : ((i - 1006) % 60) + 2;
    facturas.push({
      id: `fac-${i}`,
      organizacion_id: ORG,
      proveedor_id: `p-${provIdx}`,
      folio: `F-${i}`,
      fecha_emision: "2026-11-15",
      fecha_vencimiento: "2026-12-15",
      moneda: "MXN",
      importe: 100,
      pagado: 0,
      notas_credito: 0,
      saldo: 100,
      estado: "abierta",
      tipo_documento: "factura",
    });
  }

  const mock = crearMockEstricto({
    proveedores,
    v_facturas_proveedor_saldo: facturas,
    facturas_proveedor: [],
    facturas_proveedor_cfdi: [],
    cxp_pagos_proveedor: [],
    pagos_factura: [],
    cxp_complementos_pago: [],
    cxp_complementos_pago_pagos: [],
    cxp_complementos_pago_doctos: [],
    cxp_notas_credito: [],
    cxp_devoluciones_proveedor: [],
    compras_proveedor: [],
    compra_items: [],
  });

  // Sin exportar: tope de 50 proveedores
  const paginado = await obtenerConciliacionGeneralMotor(mock, ORG, {
    periodo: "1m",
    fecha_hoy: "2026-12-03",
  });
  assertEquals(paginado.proveedores.length, 50);

  // Con exportar=true: devuelve todos los 61 proveedores con movimiento (>50) y las 1065 facturas
  const exportado = await obtenerConciliacionGeneralMotor(mock, ORG, {
    periodo: "1m",
    fecha_hoy: "2026-12-03",
    exportar: true,
  });
  assertEquals(exportado.proveedores.length, 61);
  assertEquals(exportado.total_proveedores, 61);
  assertEquals(exportado.totales_generales.MXN.num_facturas, 1065);
  assertEquals(exportado.totales_generales.MXN.total_facturado, 106500);

  // Detalle con exportar=true sobre p-1 (que tiene 1,005 facturas)
  const detExport = await obtenerDetalleConciliacionProveedorMotor(mock, ORG, "p-1", {
    periodo: "1m",
    fecha_hoy: "2026-12-03",
    exportar: true,
  });
  assertEquals(detExport.facturas.length, 1005);
  assertEquals(detExport.total_facturas, 1005);
});

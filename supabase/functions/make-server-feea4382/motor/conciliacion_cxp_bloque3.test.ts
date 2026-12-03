import { assertEquals, assertRejects, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  registrarPagoProveedorMotor,
  obtenerConciliacionGeneralMotor,
  obtenerDetalleConciliacionProveedorMotor,
  importarComplementosPagoMotor,
} from "./conciliacion_cxp.ts";
import {
  huellaMovimientoBancario,
  importarMovimientosBancariosMotor,
  sugerirNotasRemisionParaXmlMotor,
  obtenerComplementosPorPedirMotor,
} from "./conciliacion_cxp_bloque2.ts";
import {
  extraerDatosConceptoBBVA,
  emparejarPagosRepConPagos,
  auditarParcialidadesRep,
  religarComplementosHuerfanosMotor,
  obtenerFacturasPorPedirMotor,
  obtenerPosiblesDuplicadosNotasMotor,
} from "./conciliacion_cxp_bloque3.ts";
import {
  previsualizarCFDIsMotor,
  importarCFDIsMotor,
  obtenerResumenCxp,
  obtenerReporteFacturacion,
  cancelarFactura,
  guardarFacturaConPartidasMotor,
} from "./cuentas_por_pagar.ts";
import {
  construirFilasEstadoCuentaExcel,
  construirFilasFacturasGeneralExcel,
  construirFilasFacturasPorPedirExcel,
  construirFilasDevolucionesPendientesExcel,
} from "../../../../src/app/utils/conciliacionExcel.ts";

const ORG = "org-b3-test";
const RFC_ORG = "LEO010101XXX";

function crearMockDb(
  seed: Record<string, any[]> = {},
  options: { failTables?: Record<string, string> } = {}
) {
  const tables: Record<string, any[]> = {
    ajustes: [{ id: ORG, data: { rfc: RFC_ORG, cuentas_propias: ["012180001122334455"] } }],
    tipos_cambio: [],
    proveedores: [],
    facturas_proveedor: [],
    facturas_proveedor_cfdi: [],
    pagos_factura: [],
    cxp_pagos_proveedor: [],
    cxp_complementos_pago: [],
    cxp_complementos_pago_pagos: [],
    cxp_complementos_pago_doctos: [],
    cxp_notas_credito: [],
    cxp_notas_credito_aplicaciones: [],
    cxp_devoluciones_proveedor: [],
    proveedor_cuentas_bancarias: [],
    cxp_mapeos_banco: [],
    cxp_movimientos_bancarios: [],
    ...seed,
  };
  let seq = 1;

  function viewFacturas(): any[] {
    return (tables.facturas_proveedor || []).map((f) => {
      const pagos = (tables.pagos_factura || []).filter((p) => p.factura_id === f.id && !p.anulado);
      const pagado = f.tipo_documento === "respaldo_nota" ? 0 : pagos.reduce((s, p) => s + Number(p.monto || 0), 0);
      const ncApps = (tables.cxp_notas_credito_aplicaciones || []).filter((a) => {
        if (a.factura_id !== f.id || a.anulada) return false;
        const nc = (tables.cxp_notas_credito || []).find((n) => n.id === a.nota_credito_id);
        return nc && !nc.anulada;
      });
      const notas_credito = f.tipo_documento === "respaldo_nota" ? 0 : ncApps.reduce((s, a) => s + Number(a.monto || 0), 0);
      const respaldos = (tables.facturas_proveedor || []).filter(
        (r) => r.nota_remision_id === f.id && r.tipo_documento === "respaldo_nota" && r.estado !== "cancelada"
      );
      const facturado_respaldos = respaldos.reduce((s, r) => s + Number(r.importe || 0), 0);
      const saldo = f.tipo_documento === "respaldo_nota" ? 0 : Number(f.importe || 0) - pagado - notas_credito;
      const proveedor = (tables.proveedores || []).find((pr) => pr.id === f.proveedor_id) || null;
      return {
        ...f,
        proveedor,
        pagado,
        notas_credito,
        saldo,
        fecha_ultimo_pago: pagos.length > 0 ? pagos[pagos.length - 1].fecha_pago : null,
        facturado_respaldos,
        pagado_sin_factura: f.tipo_documento === "nota_remision" ? Math.max(0, pagado - facturado_respaldos) : 0,
        por_facturar: f.tipo_documento === "nota_remision" ? Math.max(0, Number(f.importe || 0) - facturado_respaldos) : 0,
      };
    });
  }

  function makeQuery(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let mode: "select" | "insert" | "update" | "delete" = "select";
    let payload: any = null;
    let limitN: number | null = null;
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let wantSingle = false;
    let wantMaybeSingle = false;

    const execute = async () => {
      if (options.failTables && options.failTables[table]) {
        return { data: null, error: { message: options.failTables[table] } };
      }

      if (mode === "insert") {
        const arr = Array.isArray(payload) ? payload : [payload];
        const inserted: any[] = [];
        for (const item of arr) {
          const row = { id: item.id || `${table}-${seq++}`, ...item };
          if (!tables[table]) tables[table] = [];
          tables[table].push(row);
          inserted.push(row);
        }
        return { data: wantSingle || wantMaybeSingle ? inserted[0] : inserted, error: null };
      }

      if (mode === "update") {
        const target = (tables[table] || []).filter((r) => filters.every((fn) => fn(r)));
        for (const r of target) Object.assign(r, payload);
        return { data: wantSingle || wantMaybeSingle ? target[0] || null : target, error: null };
      }

      if (mode === "delete") {
        const before = tables[table] || [];
        tables[table] = before.filter((r) => !filters.every((fn) => fn(r)));
        return { data: null, error: null };
      }

      const source = table === "v_facturas_proveedor_saldo" ? viewFacturas() : tables[table] || [];
      let rows = source.filter((r) => filters.every((fn) => fn(r))).map((r) => {
        if (table === "pagos_factura") {
          const fac = (tables.facturas_proveedor || []).find((f) => f.id === r.factura_id);
          return { ...r, factura: fac || null };
        }
        if (table === "facturas_proveedor") {
          const pagos = (tables.pagos_factura || []).filter((p) => p.factura_id === r.id);
          return { ...r, pagos };
        }
        return r;
      });
      if (rangeFrom !== null && rangeTo !== null) rows = rows.slice(rangeFrom, rangeTo + 1);
      if (limitN !== null) rows = rows.slice(0, limitN);
      if (wantSingle) return { data: rows[0] || null, error: rows[0] ? null : { message: "not found" } };
      if (wantMaybeSingle) return { data: rows[0] || null, error: null };
      return { data: rows, error: null };
    };

    const q: any = {
      select() { return q; },
      insert(rows: any) { mode = "insert"; payload = rows; return q; },
      update(patch: any) { mode = "update"; payload = patch; return q; },
      delete() { mode = "delete"; return q; },
      eq(col: string, val: any) { filters.push((r) => r[col] === val); return q; },
      neq(col: string, val: any) { filters.push((r) => r[col] !== val); return q; },
      gt(col: string, val: any) { filters.push((r) => Number(r[col]) > Number(val)); return q; },
      gte(col: string, val: any) { filters.push((r) => String(r[col] ?? "") >= String(val)); return q; },
      lte(col: string, val: any) { filters.push((r) => String(r[col] ?? "") <= String(val)); return q; },
      lt(col: string, val: any) { filters.push((r) => String(r[col] ?? "") < String(val)); return q; },
      ilike(col: string, val: string) {
        const v = String(val || "").replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[col] || "").toLowerCase().includes(v));
        return q;
      },
      in(col: string, vals: any[]) {
        const set = new Set((vals || []).map((x) => String(x).toUpperCase()));
        filters.push((r) => set.has(String(r[col] ?? "").toUpperCase()));
        return q;
      },
      is(col: string, val: any) {
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return q;
      },
      not(col: string, op: string, val: any) {
        if (op === "is" && val === null) filters.push((r) => r[col] !== null && r[col] !== undefined);
        return q;
      },
      or(expr: string) {
        // soporta proveedor_id.eq.X,rfc_emisor.ilike.Y
        const parts = expr.split(",");
        filters.push((r) =>
          parts.some((p) => {
            const [col, op, ...rest] = p.split(".");
            const val = rest.join(".");
            if (op === "eq") return String(r[col] || "") === val;
            if (op === "ilike") return String(r[col] || "").toLowerCase().includes(val.toLowerCase());
            return false;
          })
        );
        return q;
      },
      order() { return q; },
      limit(n: number) { limitN = n; return q; },
      range(from: number, to: number) { rangeFrom = from; rangeTo = to; return q; },
      single() { wantSingle = true; return execute(); },
      maybeSingle() { wantMaybeSingle = true; return execute(); },
      then(resolve: any, reject: any) { return execute().then(resolve, reject); },
    };
    return q;
  }

  return {
    tables,
    from: (t: string) => makeQuery(t),
  };
}

function xmlFacturaI(params: { uuid: string; folio: string; fecha: string; total: number; rfcEmisor?: string; nombreEmisor?: string; metodoPago?: string }) {
  const rfcE = params.rfcEmisor || "AJA010101AAA";
  const nomE = params.nombreEmisor || "ACEROS SINTETICOS SA";
  const mp = params.metodoPago || "PUE";
  const sub = Math.round((params.total / 1.16) * 100) / 100;
  const iva = Math.round((params.total - sub) * 100) / 100;
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  Version="4.0" Folio="${params.folio}" Fecha="${params.fecha}T12:00:00"
  SubTotal="${sub.toFixed(2)}" Total="${params.total.toFixed(2)}" Moneda="MXN"
  TipoDeComprobante="I" MetodoPago="${mp}" FormaPago="03">
  <cfdi:Emisor Rfc="${rfcE}" Nombre="${nomE}" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${RFC_ORG}" Nombre="EMPRESA PRUEBA SA" UsoCFDI="G03"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="30101700" Cantidad="1" ClaveUnidad="H87" Descripcion="Acero estructural" ValorUnitario="${sub.toFixed(2)}" Importe="${sub.toFixed(2)}"/>
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${iva.toFixed(2)}">
    <cfdi:Traslados><cfdi:Traslado Base="${sub.toFixed(2)}" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${iva.toFixed(2)}"/></cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${params.uuid}" FechaTimbrado="${params.fecha}T12:05:00"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

function xmlRepP(params: { uuidRep: string; uuidFac: string; fechaPago: string; monto: number; numParcialidad: number; saldoAnt: number; saldoInsoluto: number; numOp?: string }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital"
  Version="4.0" Serie="P" Folio="1" Fecha="${params.fechaPago}T12:00:00" SubTotal="0" Total="0" Moneda="XXX" TipoDeComprobante="P">
  <cfdi:Emisor Rfc="AJA010101AAA" Nombre="ACEROS SINTETICOS SA" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${RFC_ORG}" Nombre="EMPRESA PRUEBA SA" UsoCFDI="CP01"/>
  <cfdi:Complemento>
    <pago20:Pagos Version="2.0">
      <pago20:Pago FechaPago="${params.fechaPago}T10:00:00" FormaDePagoP="03" MonedaP="MXN" TipoCambioP="1" Monto="${params.monto.toFixed(2)}" ${params.numOp ? `NumOperacion="${params.numOp}"` : ""}>
        <pago20:DoctoRelacionado IdDocumento="${params.uuidFac}" MonedaDR="MXN" EquivalenciaDR="1" NumParcialidad="${params.numParcialidad}" ImpSaldoAnt="${params.saldoAnt.toFixed(2)}" ImpPagado="${params.monto.toFixed(2)}" ImpSaldoInsoluto="${params.saldoInsoluto.toFixed(2)}"/>
      </pago20:Pago>
    </pago20:Pagos>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${params.uuidRep}" FechaTimbrado="${params.fechaPago}T12:05:00"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

Deno.test("B3-A: Subir XML con nota abierta sugiere Respaldo de la nota X", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Aceros Sintéticos", rfc: "AJA010101AAA", activo: true }],
    facturas_proveedor: [
      {
        id: "nota-1",
        organizacion_id: ORG,
        proveedor_id: "p-1",
        folio: "NR-500",
        fecha_emision: "2026-12-01",
        moneda: "MXN",
        importe: 50000,
        estado: "registrada",
        tipo_documento: "nota_remision",
        uuid_fiscal: null,
      },
    ],
  });

  const xml = xmlFacturaI({ uuid: "UUID-RESP-15K", folio: "F-101", fecha: "2026-12-02", total: 15000 });
  const res = await sugerirNotasRemisionParaXmlMotor(db, ORG, xml);
  assertEquals(res.sugerencias_respaldo.length, 1);
  assertStringIncludes(res.sugerencias_respaldo[0].etiqueta, "Respaldo de la nota NR-500");
  assertEquals(res.sugerencias_respaldo[0].por_facturar, 50000);
});

Deno.test("B3-D: Pago en efectivo sin folio o sin quien recibio devuelve 400", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov Efectivo", rfc: "PEF010101AAA", activo: true }],
  });

  const errSinFolio: any = await assertRejects(() =>
    registrarPagoProveedorMotor(db, ORG, "u-1", {
      proveedor_id: "p-1",
      fecha_pago: "2026-12-02",
      monto: 1500,
      forma_pago: "efectivo",
      recibido_por: "Carlos Ruiz",
    })
  );
  assertEquals(errSinFolio.status, 400);

  const errSinRecibido: any = await assertRejects(() =>
    registrarPagoProveedorMotor(db, ORG, "u-1", {
      proveedor_id: "p-1",
      fecha_pago: "2026-12-02",
      monto: 1500,
      forma_pago: "efectivo",
      referencia: "REC-001",
    })
  );
  assertEquals(errSinRecibido.status, 400);

  const ok = await registrarPagoProveedorMotor(db, ORG, "u-1", {
    proveedor_id: "p-1",
    fecha_pago: "2026-12-02",
    monto: 1500,
    forma_pago: "efectivo",
    referencia: "REC-001",
    recibido_por: "Carlos Ruiz",
  });
  assertEquals(ok.pago.recibido_por, "Carlos Ruiz");
});

Deno.test("B3-B: Importacion bancaria indica 'aplicado por FIFO' cuando aplica a facturas abiertas", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Aceros Sinteticos", rfc: "AJA010101AAA", activo: true }],
    proveedor_cuentas_bancarias: [
      { id: "c-1", organizacion_id: ORG, proveedor_id: "p-1", banco: "BBVA", cuenta: "0123456789", clabe: null, ultimos_10: "0123456789", activo: true },
    ],
    facturas_proveedor: [
      { id: "f-1", organizacion_id: ORG, proveedor_id: "p-1", folio: "F-1", fecha_emision: "2026-11-01", fecha_vencimiento: "2026-12-01", moneda: "MXN", importe: 20000, estado: "registrada", tipo_documento: "factura" },
    ],
  });

  const res = await importarMovimientosBancariosMotor(db, ORG, "u-1", {
    banco: "BBVA",
    filas: [{ fecha: "2026-12-02", cargo: 10000, concepto: "N06 PAGO TERCERO BNET 0123456789", referencia: "REF-FIFO-1" }],
  });

  assertEquals(res.asignados_auto, 1);
  assertEquals(res.detalles[0].detalle_aplicacion, "aplicado por FIFO");
});

Deno.test("B3-E: 2025 -> 2026 calcula saldo inicial correctamente y soporta 1,500 XMLs en lotes", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov Historico", rfc: "AJA010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f-2025", organizacion_id: ORG, proveedor_id: "p-1", folio: "F-2025", fecha_emision: "2025-11-15", fecha_vencimiento: "2025-12-15", moneda: "MXN", importe: 100000, estado: "registrada", tipo_documento: "factura" },
      { id: "f-2026", organizacion_id: ORG, proveedor_id: "p-1", folio: "F-2026", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-10", moneda: "MXN", importe: 50000, estado: "registrada", tipo_documento: "factura" },
    ],
    cxp_pagos_proveedor: [
      { id: "pp-2025", organizacion_id: ORG, proveedor_id: "p-1", fecha_pago: "2025-12-10", monto: 60000, moneda: "MXN", forma_pago: "transferencia", anulado: false },
    ],
  });

  const conc = await obtenerConciliacionGeneralMotor(db, ORG, { desde: "2026-01-01", hasta: "2026-12-31" });
  assertEquals(conc.totales_generales.MXN.saldo_inicial, 40000);
  assertEquals(conc.totales_generales.MXN.total_facturado, 50000);
  assertEquals(conc.totales_generales.MXN.saldo, 90000);

  // 1,500 XMLs en 15 lotes de 100 con previsualizarCFDIsMotor sin cortarse
  let totalValidos = 0;
  for (let lote = 0; lote < 15; lote++) {
    const archivos = Array.from({ length: 100 }, (_, i) => {
      const idx = lote * 100 + i + 1;
      const uuid = `11111111-2222-3333-4444-${String(idx).padStart(12, "0")}`;
      return {
        nombre: `fac_${idx}.xml`,
        contenido: xmlFacturaI({ uuid, folio: `F-${idx}`, fecha: "2025-06-15", total: 1160 }),
      };
    });
    const prev = await previsualizarCFDIsMotor(db, ORG, archivos, RFC_ORG);
    assertEquals(prev.total_archivos, 100);
    totalValidos += prev.validos_count;
  }
  assertEquals(totalValidos, 1500);
});

Deno.test("B3-C: Fallo inyectado en cxp_devoluciones_proveedor propaga el error (sin tragarlo)", async () => {
  const dbFail = crearMockDb(
    { proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov", rfc: "AJA010101AAA" }] },
    { failTables: { cxp_devoluciones_proveedor: "connection refused on devoluciones" } }
  );

  await assertRejects(
    () => obtenerConciliacionGeneralMotor(dbFail, ORG, { desde: "2026-01-01", hasta: "2026-12-31" }),
    Error,
    "connection refused on devoluciones"
  );

  await assertRejects(
    () => obtenerDetalleConciliacionProveedorMotor(dbFail, ORG, "p-1", { desde: "2026-01-01", hasta: "2026-12-31" }),
    Error,
    "connection refused on devoluciones"
  );
});

Deno.test("B3-F1: Extrae cuenta N06 (BNET 10 digitos) y CLABE+beneficiario T17 (00 + 18 digitos)", async () => {
  const n06 = extraerDatosConceptoBBVA("N06 PAGO CUENTA DE TERCERO BNET 0123456789 ACEROS");
  assertEquals(n06.codigo, "N06");
  assertEquals(n06.cuenta_extraida, "0123456789");

  const t17 = extraerDatosConceptoBBVA("T17 SPEI ENVIADO SANTANDER 00014180655012345678 ACEROS DEL NORTE SA");
  assertEquals(t17.codigo, "T17");
  assertEquals(t17.clabe_extraida, "014180655012345678");
  assertStringIncludes(t17.beneficiario_extraido || "", "ACEROS DEL NORTE");

  const db = crearMockDb({
    proveedores: [
      { id: "p-n06", organizacion_id: ORG, nombre: "Proveedor N06", rfc: "PN6010101AAA", activo: true },
      { id: "p-t17", organizacion_id: ORG, nombre: "Proveedor T17", rfc: "PT7010101BBB", activo: true },
    ],
    proveedor_cuentas_bancarias: [
      { id: "c-1", organizacion_id: ORG, proveedor_id: "p-n06", banco: "BBVA", cuenta: "0123456789", clabe: null, ultimos_10: "0123456789", activo: true },
      { id: "c-2", organizacion_id: ORG, proveedor_id: "p-t17", banco: "SANTANDER", cuenta: null, clabe: "014180655012345678", ultimos_10: "5012345678", activo: true },
    ],
  });

  const res = await importarMovimientosBancariosMotor(db, ORG, "u-1", {
    banco: "BBVA",
    filas: [
      { fecha: "2026-12-01", cargo: 5000, concepto: "N06 PAGO CUENTA TERCERO BNET 0123456789", referencia: "R-N06" },
      { fecha: "2026-12-01", cargo: 8000, concepto: "T17 SPEI ENVIADO 00014180655012345678 PROVEEDOR T17", referencia: "R-T17" },
    ],
  });
  assertEquals(res.asignados_auto, 2);
  assertEquals(res.en_bandeja, 0);
});

Deno.test("B3-F2: Misma referencia + fecha + monto a dos cuentas distintas produce 2 movimientos sin colision", async () => {
  const h1 = huellaMovimientoBancario({ banco: "BBVA", fecha: "2026-12-01", importe: 10000, referencia: "0000000001", cuenta_destino: "0123456789" });
  const h2 = huellaMovimientoBancario({ banco: "BBVA", fecha: "2026-12-01", importe: 10000, referencia: "0000000001", cuenta_destino: "9876543210" });
  assertEquals(h1 === h2, false);

  const db = crearMockDb();
  const res = await importarMovimientosBancariosMotor(db, ORG, "u-1", {
    banco: "BBVA",
    filas: [
      { fecha: "2026-12-01", cargo: 10000, referencia: "0000000001", cuenta_destino: "0123456789", concepto: "Pago A" },
      { fecha: "2026-12-01", cargo: 10000, referencia: "0000000001", cuenta_destino: "9876543210", concepto: "Pago B" },
    ],
  });
  assertEquals(res.importados, 2);
  assertEquals(res.duplicados, 0);
});

Deno.test("B3-F3: Codigos BBVA S39/P14/X01 y cuentas propias van a no_proveedor; abono se ignora", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov", rfc: "AJA010101AAA", activo: true }],
    proveedor_cuentas_bancarias: [
      { id: "c-1", organizacion_id: ORG, proveedor_id: "p-1", banco: "BBVA", cuenta: "5555666677", clabe: null, ultimos_10: "5555666677", activo: true },
    ],
  });

  const res = await importarMovimientosBancariosMotor(db, ORG, "u-1", {
    banco: "BBVA",
    cuentas_propias: ["012180001122334455"],
    filas: [
      { fecha: "2026-12-01", cargo: 1200, concepto: "S39 COMISION SERVICIO BANCA", referencia: "R1" },
      { fecha: "2026-12-01", cargo: 35000, concepto: "P14 PAGO IMPUESTOS SAT", referencia: "R2" },
      { fecha: "2026-12-01", cargo: 450, concepto: "X01 CARGO DOMICILIADO", referencia: "R3" },
      { fecha: "2026-12-01", cargo: 50000, concepto: "T17 TRASPASO 00012180001122334455 MI CUENTA", referencia: "R4" },
      { fecha: "2026-12-01", cargo: 0, abono: 9000, cuenta_destino: "5555666677", concepto: "DEPOSITO DEVOLUCION", referencia: "R5" },
    ],
  });

  assertEquals(res.no_proveedor_auto, 4);
  assertEquals(res.en_bandeja, 0);
  assertEquals(res.abonos_ignorados, 1);
  const traspaso = db.tables.cxp_movimientos_bancarios.find((m) => m.referencia === "R4");
  assertEquals(traspaso.estado, "no_proveedor");
  assertEquals(traspaso.motivo_descarte, "Traspaso entre cuentas propias");
});

Deno.test("B3-F4: Emparejamiento de REP con pago registrado por proveedor + monto + fecha +-3d (ignora NumOperacion)", () => {
  const matches = emparejarPagosRepConPagos(
    [
      { id: "rep-p1", proveedor_id: "p-1", fecha_pago: "2026-12-03", monto: 25000, moneda_p: "MXN", num_operacion: "FOLIO-INTERNO-PROVEEDOR-999" },
      { id: "rep-p2", proveedor_id: "p-1", fecha_pago: "2026-12-15", monto: 25000, moneda_p: "MXN", num_operacion: "OTRO" },
    ],
    [
      { id: "pago-1", proveedor_id: "p-1", fecha_pago: "2026-12-01", monto: 25000, moneda: "MXN", referencia: "SPEI-BBVA-123456" },
    ]
  );

  assertEquals(matches.get("rep-p1")?.pago_id, "pago-1");
  assertEquals(matches.get("rep-p1")?.diferencia_dias, 2);
  assertEquals(matches.has("rep-p2"), false);
});

Deno.test("B3-F5: REP subido antes que la factura se liga automaticamente al importar factura o religar", async () => {
  const uuidFac = "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEE0001";
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Aceros Sinteticos", rfc: "AJA010101AAA", activo: true }],
  });

  const repXml = xmlRepP({
    uuidRep: "99999999-8888-7777-6666-555555550001",
    uuidFac,
    fechaPago: "2026-12-01",
    monto: 11600,
    numParcialidad: 1,
    saldoAnt: 11600,
    saldoInsoluto: 0,
  });

  const resRep = await importarComplementosPagoMotor(db, ORG, [{ nombre: "rep1.xml", contenido: repXml }], RFC_ORG);
  assertEquals(resRep.importados, 1);
  assertEquals(resRep.doctos_sin_factura, 1);
  assertEquals(db.tables.cxp_complementos_pago_doctos[0].factura_id, null);

  // Ahora llega la factura con ese mismo UUID
  db.tables.facturas_proveedor.push({
    id: "fac-tardia-1",
    organizacion_id: ORG,
    proveedor_id: "p-1",
    folio: "F-TARDIA",
    fecha_emision: "2026-11-28",
    moneda: "MXN",
    importe: 11600,
    uuid_fiscal: uuidFac,
    estado: "registrada",
    tipo_documento: "factura",
  });

  const relink = await religarComplementosHuerfanosMotor(db, ORG);
  assertEquals(relink.vinculados, 1);
  assertEquals(db.tables.cxp_complementos_pago_doctos[0].factura_id, "fac-tardia-1");
});

Deno.test("B3-F6: Detecta hueco de parcialidades (1 y 3 sin 2) y ImpSaldoAnt descuadrado en Complementos por pedir", async () => {
  const aud = auditarParcialidadesRep([
    { num_parcialidad: 1, imp_saldo_ant: 30000, imp_pagado: 10000, imp_saldo_insoluto: 20000 },
    { num_parcialidad: 3, imp_saldo_ant: 10000, imp_pagado: 10000, imp_saldo_insoluto: 0 },
  ]);
  assertEquals(aud.parcialidades_faltantes, [2]);
  assertStringIncludes(aud.alertas[0].mensaje, "Falta el complemento de la parcialidad 2");

  const audDescuadre = auditarParcialidadesRep([
    { num_parcialidad: 1, imp_saldo_ant: 30000, imp_pagado: 10000, imp_saldo_insoluto: 20000 },
    { num_parcialidad: 2, imp_saldo_ant: 18500, imp_pagado: 10000, imp_saldo_insoluto: 8500 },
  ]);
  assertEquals(audDescuadre.tiene_alertas, true);
  assertEquals(audDescuadre.alertas[0].tipo, "saldo_anterior_descuadrado");

  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov PPD", rfc: "AJA010101AAA" }],
    facturas_proveedor: [
      { id: "f-ppd", organizacion_id: ORG, proveedor_id: "p-1", folio: "PPD-1", fecha_emision: "2026-11-01", moneda: "MXN", importe: 30000, uuid_fiscal: "UUID-PPD-1", estado: "registrada", tipo_documento: "factura" },
    ],
    facturas_proveedor_cfdi: [{ id: "cf-1", organizacion_id: ORG, factura_id: "f-ppd", uuid_fiscal: "UUID-PPD-1", metodo_pago: "PPD" }],
    cxp_complementos_pago_doctos: [
      { id: "d-1", organizacion_id: ORG, factura_id: "f-ppd", id_documento: "UUID-PPD-1", num_parcialidad: 1, imp_saldo_ant: 30000, imp_pagado: 10000, imp_saldo_insoluto: 20000 },
      { id: "d-3", organizacion_id: ORG, factura_id: "f-ppd", id_documento: "UUID-PPD-1", num_parcialidad: 3, imp_saldo_ant: 10000, imp_pagado: 10000, imp_saldo_insoluto: 0 },
    ],
  });

  const pedir = await obtenerComplementosPorPedirMotor(db, ORG, { desde: "2026-01-01", hasta: "2026-12-31", fecha_hoy: "2026-12-02" });
  assertEquals(pedir.total, 1);
  assertStringIncludes(pedir.items[0].motivo, "Falta el complemento de la parcialidad 2");
});

Deno.test("B3-A: respaldo_nota excluido de deuda/Excel, Facturas por pedir y Posibles duplicados", async () => {
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Aceros Jairo", rfc: "AJA010101AAA" }],
    facturas_proveedor: [
      { id: "n-1", organizacion_id: ORG, proveedor_id: "p-1", folio: "NR-1", fecha_emision: "2026-12-01", moneda: "MXN", importe: 50000, estado: "registrada", tipo_documento: "nota_remision" },
      { id: "r-1", organizacion_id: ORG, proveedor_id: "p-1", folio: "FAC-R1", fecha_emision: "2026-12-01", moneda: "MXN", importe: 15000, estado: "registrada", tipo_documento: "respaldo_nota", nota_remision_id: "n-1" },
      { id: "dup-1", organizacion_id: ORG, proveedor_id: "p-1", folio: "FAC-CAND", fecha_emision: "2026-12-02", moneda: "MXN", importe: 20000, estado: "registrada", tipo_documento: "factura" },
    ],
    pagos_factura: [
      { id: "pf-1", organizacion_id: ORG, factura_id: "n-1", fecha_pago: "2026-12-01", monto: 35000, anulado: false },
    ],
  });

  const porPedir = await obtenerFacturasPorPedirMotor(db, ORG);
  assertEquals(porPedir.total, 1);
  assertEquals(porPedir.items[0].monto_a_pedir, 20000); // pagado 35k - facturado 15k

  const dups = await obtenerPosiblesDuplicadosNotasMotor(db, ORG);
  assertEquals(dups.total, 1);
  assertEquals(dups.items[0].candidatas[0].folio, "FAC-CAND");

  const excelEc = construirFilasEstadoCuentaExcel({
    saldo_inicial: 0,
    fecha_desde: "2026-12-01",
    facturas: [
      { folio: "NR-1", fecha_emision: "2026-12-01", importe: 50000, pagado: 35000, saldo: 15000, tipo_documento: "nota_remision" },
      { folio: "FAC-R1", fecha_emision: "2026-12-01", importe: 15000, pagado: 0, saldo: 0, tipo_documento: "respaldo_nota" },
    ],
    pagos: [{ fecha_pago: "2026-12-01", monto: 35000, referencia: "P1" }],
    notas_credito: [],
  });
  const filaTotales = excelEc[excelEc.length - 1];
  assertEquals(filaTotales.Importe, 50000);
  assertEquals(filaTotales["Saldo acumulado"], 15000);

  const excelGen = construirFilasFacturasGeneralExcel([
    { folio: "NR-1", fecha_emision: "2026-12-01", importe: 50000, pagado: 35000, saldo: 15000, tipo_documento: "nota_remision" },
    { folio: "FAC-R1", fecha_emision: "2026-12-01", importe: 15000, pagado: 0, saldo: 0, tipo_documento: "respaldo_nota" },
  ]);
  assertEquals(excelGen.length, 1);

  const excelFpp = construirFilasFacturasPorPedirExcel(porPedir.items);
  assertEquals(excelFpp[0]["Monto a pedir en factura"], 20000);

  const excelDev = construirFilasDevolucionesPendientesExcel([
    { fecha: "2026-12-02", descripcion: "Placas", cantidad: 2, importe: 3000, estado: "pendiente" },
    { fecha: "2026-12-02", descripcion: "Repuesta", cantidad: 1, importe: 1000, estado: "repuesta" },
  ]);
  assertEquals(excelDev.length, 1);
  assertEquals(excelDev[0].Importe, 3000);
});

Deno.test("B3-R2-R1/R2: guardarFacturaConPartidasMotor traduce errores de respaldo_nota y nota_remision a 409", async () => {
  const mkFakeRpc = (errMsg: string) => ({
    rpc: async () => ({ data: null, error: { message: errMsg } }),
  });
  const payloadBase = {
    proveedor_id: "p-1",
    folio: "F-1",
    fecha_emision: "2026-12-01",
    fecha_vencimiento: "2026-12-31",
    moneda: "MXN" as const,
    importe: 90000,
    partidas: [],
  };

  const e1: any = await assertRejects(() =>
    guardarFacturaConPartidasMotor(
      mkFakeRpc("respaldo_excede_por_facturar: El respaldo excede lo pendiente por facturar de la nota"),
      ORG,
      "resp-1",
      payloadBase
    )
  );
  assertEquals(e1.status, 409);
  assertEquals(e1.message, "El respaldo excede lo pendiente por facturar de la nota");

  const e2: any = await assertRejects(() =>
    guardarFacturaConPartidasMotor(
      mkFakeRpc("nota_menor_que_respaldos: El importe de la nota no puede ser menor a lo ya facturado en respaldos"),
      ORG,
      "nota-1",
      payloadBase
    )
  );
  assertEquals(e2.status, 409);
  assertEquals(e2.message, "El importe de la nota no puede ser menor a lo ya facturado en respaldos");
});

Deno.test("B3-R2-R3: 1,000 facturas (1 respaldo en el 1er lote) + 500 mas -> obtenerResumenCxp y obtenerReporteFacturacion ven 1,499", async () => {
  const facturas: any[] = [];
  for (let i = 1; i <= 1500; i++) {
    facturas.push({
      id: `fac-${i}`,
      organizacion_id: ORG,
      proveedor_id: "p-1",
      folio: `F-${i}`,
      fecha_emision: "2026-11-01",
      fecha_vencimiento: "2026-12-15",
      moneda: "MXN",
      importe: 100,
      estado: "abierta",
      tipo_documento: i === 500 ? "respaldo_nota" : "factura",
      nota_remision_id: i === 500 ? "fac-1" : null,
    });
  }
  const db = crearMockDb({
    proveedores: [{ id: "p-1", organizacion_id: ORG, nombre: "Prov Masivo", rfc: "PMA010101AAA", activo: true }],
    facturas_proveedor: facturas,
  });

  // En obtenerResumenCxp: simulamos que un respaldo llega en el 1er lote de 1,000 con saldo > 0 para probar corte de paginacion
  const dbResumen = {
    from(table: string) {
      if (table === "v_facturas_proveedor_saldo") {
        let rangeFrom = 0;
        let rangeTo = 999999;
        const q: any = {
          select() { return q; },
          eq() { return q; },
          neq() { return q; },
          gt() { return q; },
          order() { return q; },
          range(f: number, t: number) { rangeFrom = f; rangeTo = t; return q; },
          then(res: any, rej: any) {
            const slice = facturas.slice(rangeFrom, rangeTo + 1).map((f) => ({
              ...f,
              pagado: 0,
              saldo: 100,
              proveedor: { id: "p-1", nombre: "Prov Masivo", rfc: "PMA010101AAA" },
            }));
            return Promise.resolve({ data: slice, error: null }).then(res, rej);
          },
        };
        return q;
      }
      return db.from(table);
    },
  };

  const resumen = await obtenerResumenCxp(dbResumen, ORG, "2026-12-02");
  assertEquals(resumen.resumenGeneral.totalFacturasAbiertas, 1499);

  const reporte = await obtenerReporteFacturacion(db, ORG, { corte: "2026-12-02", page: 1, page_size: 50 });
  assertEquals(reporte.total, 1499);
  assertEquals(reporte.totales_mxn.cantidad, 1499);
});

Deno.test("B3-R2-R4: Lee cuentas_propias desde ajustes.data.cuentas_propias y propaga error si falla ajustes", async () => {
  const db = crearMockDb({
    ajustes: [{ id: ORG, data: { rfc: RFC_ORG, cuentas_propias: ["012180009988776655"] } }],
  });

  // Sin pasar cuentas_propias en el payload: debe leerlo desde ajustes.data.cuentas_propias
  const res = await importarMovimientosBancariosMotor(db, ORG, "u-1", {
    banco: "BBVA",
    filas: [
      {
        fecha: "2026-12-02",
        cargo: 25000,
        concepto: "T17 SPEI ENVIADO 00012180009988776655 CUENTA PROPIA EMPRESA",
        referencia: "TRASP-AJ-1",
      },
    ],
  });
  assertEquals(res.no_proveedor_auto, 1);
  assertEquals(res.en_bandeja, 0);
  assertEquals(db.tables.cxp_movimientos_bancarios[0].estado, "no_proveedor");
  assertEquals(db.tables.cxp_movimientos_bancarios[0].motivo_descarte, "Traspaso entre cuentas propias");

  // Falla inyectada al leer ajustes -> debe propagar el error (nunca tragarlo en silencio)
  const dbFail = crearMockDb({}, { failTables: { ajustes: "permission denied for table ajustes" } });
  await assertRejects(
    () =>
      importarMovimientosBancariosMotor(dbFail, ORG, "u-1", {
        banco: "BBVA",
        filas: [{ fecha: "2026-12-02", cargo: 1000, concepto: "Pago X", referencia: "R-ERR" }],
      }),
    Error,
    "permission denied for table ajustes"
  );
});

Deno.test("B3-R2-R5: cancelarFactura rechaza nota_remision con respaldo vigente (409), propaga error y permite tras desvincular", async () => {
  const db = crearMockDb({
    facturas_proveedor: [
      { id: "nota-r5", organizacion_id: ORG, proveedor_id: "p-1", folio: "NR-R5", estado: "abierta", tipo_documento: "nota_remision", importe: 50000, moneda: "MXN" },
      { id: "resp-r5", organizacion_id: ORG, proveedor_id: "p-1", folio: "FAC-R5", estado: "abierta", tipo_documento: "respaldo_nota", nota_remision_id: "nota-r5", importe: 20000, moneda: "MXN" },
    ],
  });

  // 1. Con respaldo vigente -> 409 con mensaje exacto
  const err409: any = await assertRejects(() => cancelarFactura(db, ORG, "nota-r5"));
  assertEquals(err409.status, 409);
  assertEquals(err409.message, "Desvincula las facturas de respaldo antes de cancelar la nota");
  assertEquals(db.tables.facturas_proveedor[0].estado, "abierta");

  // 2. Falla inyectada al consultar respaldos -> error y NO cancela la nota
  let facQueries = 0;
  const dbFailResp = {
    from(table: string) {
      if (table === "facturas_proveedor") {
        facQueries++;
        if (facQueries === 2) {
          const q: any = {
            select() { return q; },
            eq() { return q; },
            neq() { return q; },
            then(res: any) { return Promise.resolve({ data: null, error: { message: "timeout checking respaldos" } }).then(res); },
          };
          return q;
        }
      }
      return db.from(table);
    },
  };
  await assertRejects(() => cancelarFactura(dbFailResp, ORG, "nota-r5"), Error, "timeout checking respaldos");
  assertEquals(db.tables.facturas_proveedor[0].estado, "abierta");

  // 3. Con respaldo desvinculado -> cancelar pasa
  db.tables.facturas_proveedor[1].tipo_documento = "factura";
  db.tables.facturas_proveedor[1].nota_remision_id = null;
  const cancelada = await cancelarFactura(db, ORG, "nota-r5");
  assertEquals(cancelada.estado, "cancelada");
});

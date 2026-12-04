import { assertEquals, assert, assertRejects } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  parsearNotaCreditoXML,
  registrarNotaCreditoMotor,
  cancelarNotaCreditoMotor,
  importarNotasCreditoXMLMotor,
  guardarCuentaBancariaProveedorMotor,
  importarMovimientosBancariosMotor,
  listarMovimientosBancariosMotor,
  asignarMovimientoBancarioMotor,
  descartarMovimientoBancarioMotor,
  sugerirNotasRemisionParaXmlMotor,
  convertirNotaRemisionAFacturaMotor,
  obtenerComplementosPorPedirMotor,
} from "./conciliacion_cxp_bloque2.ts";
import {
  registrarPagoProveedorMotor,
  reaplicarPagoProveedorMotor,
  obtenerConciliacionGeneralMotor,
  obtenerDetalleConciliacionProveedorMotor,
  calcularEstadoFiscalFactura,
} from "./conciliacion_cxp.ts";
import { cancelarFactura, guardarFacturaConPartidasMotor } from "./cuentas_por_pagar.ts";
import { importarPagosEnLotes } from "../../../../src/app/utils/conciliacionLotes.ts";
import {
  construirFilasEstadoCuentaExcel,
  construirFilasFacturasGeneralExcel,
} from "../../../../src/app/utils/conciliacionExcel.ts";

const ORG_ID = "org-leolca-b2";
const RFC_LEOLCA = "LEO010101AAA";

function createFakeB2Client(
  seed: Partial<Record<string, any[]>> = {},
  hooks?: {
    onInsert?: (table: string, rows: any[]) => { message: string; code?: string } | null;
    onSelect?: (table: string) => { message: string } | null;
  }
) {
  let seq = 1;
  const db: Record<string, any[]> = {
    ajustes: [{ id: ORG_ID, data: { rfc: RFC_LEOLCA } }],
    proveedores: [],
    proveedor_cuentas_bancarias: [],
    cxp_mapeos_banco: [],
    cxp_movimientos_bancarios: [],
    facturas_proveedor: [],
    facturas_proveedor_cfdi: [],
    pagos_factura: [],
    cxp_pagos_proveedor: [],
    cxp_notas_credito: [],
    cxp_notas_credito_aplicaciones: [],
    cxp_complementos_pago: [],
    cxp_complementos_pago_doctos: [],
    ...seed,
  };

  function getRows(table: string): any[] {
    if (table === "v_facturas_proveedor_saldo") {
      return db.facturas_proveedor.map((f) => {
        const pagosActivos = db.pagos_factura.filter((p) => p.factura_id === f.id && p.anulado === false);
        const pagado = Math.round(pagosActivos.reduce((s, p) => s + Number(p.monto || 0), 0) * 100) / 100;
        const notasActivas = db.cxp_notas_credito_aplicaciones.filter((na) => {
          if (na.factura_id !== f.id || na.anulada === true) return false;
          const nc = db.cxp_notas_credito.find((n) => n.id === na.nota_credito_id);
          return nc && nc.anulada !== true;
        });
        const notas_credito = Math.round(notasActivas.reduce((s, n) => s + Number(n.monto || 0), 0) * 100) / 100;
        const saldo = Math.round((Number(f.importe || 0) - pagado - notas_credito) * 100) / 100;
        const fechas = pagosActivos.map((p) => String(p.fecha_pago).slice(0, 10)).sort();
        return {
          tipo_documento: "factura",
          ...f,
          pagado,
          notas_credito,
          saldo,
          fecha_ultimo_pago: fechas.length > 0 ? fechas[fechas.length - 1] : null,
        };
      });
    }
    if (table === "pagos_factura") {
      return db.pagos_factura.map((p) => ({
        ...p,
        factura: db.facturas_proveedor.find((f) => f.id === p.factura_id) || null,
      }));
    }
    if (table === "cxp_notas_credito_aplicaciones") {
      return db.cxp_notas_credito_aplicaciones.map((a) => ({
        ...a,
        nota: db.cxp_notas_credito.find((n) => n.id === a.nota_credito_id) || null,
      }));
    }
    if (table === "facturas_proveedor") {
      return db.facturas_proveedor.map((f) => ({
        ...f,
        pagos: db.pagos_factura.filter((p) => p.factura_id === f.id),
      }));
    }
    return db[table] || [];
  }

  function makeQuery(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    const orders: Array<{ col: string; asc: boolean }> = [];
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let limitN: number | null = null;
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: any = null;
    let isSingle = false;
    let isMaybeSingle = false;

    const api: any = {
      select() { return api; },
      insert(rows: any[]) { op = "insert"; payload = rows; return api; },
      update(patch: any) { op = "update"; payload = patch; return api; },
      delete() { op = "delete"; return api; },
      eq(col: string, val: any) { filters.push((r) => r[col] === val); return api; },
      neq(col: string, val: any) { filters.push((r) => r[col] !== val); return api; },
      lt(col: string, val: any) { filters.push((r) => String(r[col] ?? "").slice(0, 10) < String(val).slice(0, 10)); return api; },
      gte(col: string, val: any) { filters.push((r) => String(r[col] ?? "").slice(0, 10) >= String(val).slice(0, 10)); return api; },
      lte(col: string, val: any) { filters.push((r) => String(r[col] ?? "").slice(0, 10) <= String(val).slice(0, 10)); return api; },
      in(col: string, vals: any[]) {
        const set = new Set((vals || []).map((v) => String(v).toUpperCase()));
        filters.push((r) => r[col] !== null && r[col] !== undefined && set.has(String(r[col]).toUpperCase()));
        return api;
      },
      ilike(col: string, val: string) {
        const target = String(val || "").replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[col] || "").toLowerCase() === target);
        return api;
      },
      or(_expr: string) {
        return api;
      },
      order(col: string, opts?: { ascending?: boolean }) { orders.push({ col, asc: opts?.ascending !== false }); return api; },
      range(from: number, to: number) { rangeFrom = from; rangeTo = to; return api; },
      limit(n: number) { limitN = n; return api; },
      single() { isSingle = true; return api; },
      maybeSingle() { isMaybeSingle = true; return api; },
      then(resolve: any, reject: any) {
        try {
          let result: any[] = [];
          if (op === "insert") {
            const arr = db[table] || (db[table] = []);
            const rowsToInsert = Array.isArray(payload) ? payload : [payload];
            const hookErr = hooks?.onInsert?.(table, rowsToInsert);
            if (hookErr) return resolve({ data: null, error: hookErr });
            const inserted = rowsToInsert.map((item) => ({
              id: item.id || `${table}-${seq++}`,
              created_at: new Date().toISOString(),
              anulado: false,
              anulada: false,
              ...item,
            }));
            arr.push(...inserted);
            result = inserted;
          } else if (op === "update") {
            const arr = db[table] || [];
            const updated: any[] = [];
            for (let i = 0; i < arr.length; i++) {
              if (filters.every((fn) => fn(arr[i]))) {
                arr[i] = { ...arr[i], ...payload };
                updated.push(arr[i]);
              }
            }
            result = updated;
          } else if (op === "delete") {
            const arr = db[table] || [];
            const kept: any[] = [];
            const deleted: any[] = [];
            for (const item of arr) {
              if (filters.every((fn) => fn(item))) deleted.push(item);
              else kept.push(item);
            }
            db[table] = kept;
            result = deleted;
          } else {
            const selErr = hooks?.onSelect?.(table);
            if (selErr) return resolve({ data: null, error: selErr });
            result = getRows(table).filter((r) => filters.every((fn) => fn(r)));
            if (orders.length > 0) {
              result.sort((a, b) => {
                for (const o of orders) {
                  const cmp = String(a[o.col] ?? "").localeCompare(String(b[o.col] ?? ""));
                  if (cmp !== 0) return o.asc ? cmp : -cmp;
                }
                return 0;
              });
            }
            if (rangeFrom !== null && rangeTo !== null) result = result.slice(rangeFrom, rangeTo + 1);
            else if (limitN !== null) result = result.slice(0, limitN);
          }

          if (isSingle) {
            if (result.length === 0) return resolve({ data: null, error: { message: "0 rows" } });
            return resolve({ data: result[0], error: null });
          }
          if (isMaybeSingle) return resolve({ data: result[0] || null, error: null });
          return resolve({ data: result, error: null });
        } catch (e) {
          return reject(e);
        }
      },
    };
    return api;
  }

  return { db, from: (table: string) => makeQuery(table) };
}

function crearXmlTipoE(opts: { uuid: string; total: number; tipoRelacion?: string; uuidsRel: string[] }) {
  const rels = opts.uuidsRel.map((u) => `<cfdi:CfdiRelacionado UUID="${u}" />`).join("");
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" TipoDeComprobante="E" Fecha="2026-01-20T10:00:00" Serie="NC" Folio="55" Moneda="MXN" Total="${opts.total.toFixed(2)}">
  <cfdi:CfdiRelacionados TipoRelacion="${opts.tipoRelacion || "01"}">${rels}</cfdi:CfdiRelacionados>
  <cfdi:Emisor Rfc="ACE010101AAA" Nombre="ACEROS NORTE" />
  <cfdi:Receptor Rfc="${RFC_LEOLCA}" Nombre="LEOLCA" />
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital UUID="${opts.uuid}" FechaTimbrado="2026-01-20T10:01:00" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

function crearXmlFacturaI(opts: { uuid: string; folio: string; fecha: string; subtotal: number; iva: number; total: number }) {
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" TipoDeComprobante="I" Fecha="${opts.fecha}T10:00:00" Folio="${opts.folio}" Moneda="MXN" SubTotal="${opts.subtotal.toFixed(2)}" Total="${opts.total.toFixed(2)}" MetodoPago="PPD" FormaPago="99">
  <cfdi:Emisor Rfc="REM010101AAA" Nombre="PROVEEDOR REMISION" />
  <cfdi:Receptor Rfc="${RFC_LEOLCA}" Nombre="LEOLCA" />
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="30101700" Cantidad="1" ClaveUnidad="H87" Descripcion="Acero estructural" ValorUnitario="${opts.subtotal.toFixed(2)}" Importe="${opts.subtotal.toFixed(2)}" />
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="${opts.iva.toFixed(2)}">
    <cfdi:Traslados>
      <cfdi:Traslado Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="${opts.iva.toFixed(2)}" />
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital UUID="${opts.uuid}" FechaTimbrado="${opts.fecha}T10:01:00" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

// ── PRUEBAS BLOQUE 2 ──

Deno.test("B2-A1: Nota de crédito 160 sobre factura 1,160 -> saldo 1,000; nota mayor rechazada; cancelar regresa a 1,160", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f1", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-1", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 1160, estado: "abierta" },
    ],
  });

  const nc = await registrarNotaCreditoMotor(client, ORG_ID, "u1", {
    proveedor_id: "p1",
    tipo: "nota_credito",
    fecha: "2026-01-15",
    folio: "NC-1",
    importe: 160,
    aplicaciones: [{ factura_id: "f1", monto: 160 }],
  });
  assertEquals(nc.monto_aplicado, 160);
  // No debe haber entrado a pagos_factura
  assertEquals(client.db.pagos_factura.length, 0);

  const { data: fDespues } = await client.from("v_facturas_proveedor_saldo").select("*").eq("id", "f1").single();
  assertEquals(fDespues.saldo, 1000);
  assertEquals(fDespues.notas_credito, 160);
  assertEquals(fDespues.pagado, 0);

  // Nota mayor al saldo (1,200 > 1,000) -> rechazada
  await assertRejects(
    async () => {
      await registrarNotaCreditoMotor(client, ORG_ID, "u1", {
        proveedor_id: "p1",
        tipo: "nota_credito",
        fecha: "2026-01-16",
        importe: 1200,
        aplicaciones: [{ factura_id: "f1", monto: 1200 }],
      });
    },
    Error,
    "excede el saldo"
  );

  // Cancelar la nota -> saldo regresa a 1,160
  await cancelarNotaCreditoMotor(client, ORG_ID, nc.nota_credito_id, "Error de emisión");
  const { data: fRest } = await client.from("v_facturas_proveedor_saldo").select("*").eq("id", "f1").single();
  assertEquals(fRest.saldo, 1160);
});

Deno.test("B2-A2: XML tipo E con 2 UUID relacionados se amarra a las dos facturas", async () => {
  const u1 = "11111111-1111-1111-1111-111111111111";
  const u2 = "22222222-2222-2222-2222-222222222222";
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f1", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-1", uuid_fiscal: u1, fecha_emision: "2026-01-05", fecha_vencimiento: "2026-02-04", moneda: "MXN", importe: 500, estado: "abierta" },
      { id: "f2", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-2", uuid_fiscal: u2, fecha_emision: "2026-01-06", fecha_vencimiento: "2026-02-05", moneda: "MXN", importe: 800, estado: "abierta" },
    ],
  });

  const xml = crearXmlTipoE({ uuid: "EEEE1111-1111-1111-1111-111111111111", total: 700, tipoRelacion: "03", uuidsRel: [u1, u2] });
  const parsed = parsearNotaCreditoXML(xml, RFC_LEOLCA);
  assert(parsed.ok);
  assertEquals(parsed.tipo, "devolucion");
  assertEquals(parsed.uuids_relacionados.length, 2);

  const imp = await importarNotasCreditoXMLMotor(client, ORG_ID, "u1", [{ nombre: "dev.xml", contenido: xml }]);
  assertEquals(imp.importadas, 1);
  assertEquals(imp.detalles[0].aplicaciones, 2);

  const { data: f1 } = await client.from("v_facturas_proveedor_saldo").select("*").eq("id", "f1").single();
  const { data: f2 } = await client.from("v_facturas_proveedor_saldo").select("*").eq("id", "f2").single();
  assertEquals(f1.saldo, 0);   // 500 - 500
  assertEquals(f2.saldo, 600); // 800 - 200
});

Deno.test("B2-A3: Conciliación descuenta notas antes y dentro del rango; REP no marca diferencia por nota", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f-dic", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "DIC-1", fecha_emision: "2025-12-10", fecha_vencimiento: "2026-01-09", moneda: "MXN", importe: 10000, estado: "abierta" },
      { id: "f-ene", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "ENE-1", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 20000, estado: "abierta" },
    ],
    cxp_notas_credito: [
      { id: "nc-dic", organizacion_id: ORG_ID, proveedor_id: "p1", fecha: "2025-12-20", importe: 2000, moneda: "MXN", tipo: "nota_credito", anulada: false },
      { id: "nc-ene", organizacion_id: ORG_ID, proveedor_id: "p1", fecha: "2026-01-15", importe: 3000, moneda: "MXN", tipo: "descuento", anulada: false },
    ],
    cxp_pagos_proveedor: [
      { id: "pp-ene", organizacion_id: ORG_ID, proveedor_id: "p1", fecha_pago: "2026-01-20", monto: 5000, moneda: "MXN", forma_pago: "transferencia", anulado: false },
    ],
  });

  const conc = await obtenerConciliacionGeneralMotor(client, ORG_ID, { desde: "2026-01-01", hasta: "2026-01-31" });
  // Saldo inicial: 10,000 - 2,000 (nota dic) = 8,000
  // Rango: +20,000 fact - 5,000 pagado - 3,000 nota = +12,000 -> Saldo final = 20,000
  assertEquals(conc.proveedores[0].saldo_inicial, 8000);
  assertEquals(conc.proveedores[0].total_notas_credito, 3000);
  assertEquals(conc.proveedores[0].saldo, 20000);
  assertEquals(conc.totales_generales.MXN.total_notas_credito, 3000);
  assertEquals(conc.totales_generales.MXN.saldo, 20000);

  // Estado fiscal y alerta de diferencia REP: factura de 1,160, nota 160, pago real 1,000, REP por 1,000 -> diferencia 0 (NO alerta)
  const evalFiscal = calcularEstadoFiscalFactura({
    tieneXml: true,
    metodoPago: "PPD",
    importeFactura: 1160,
    pagadoSistema: 1000, // solo pago real
    fechaUltimoPago: "2026-01-20",
    doctosRep: [{ imp_pagado: 1000, imp_saldo_insoluto: 0, num_parcialidad: 1 }],
    fechaHoy: "2026-02-10",
  });
  assertEquals(evalFiscal.diferencia_rep, 0);
  assertEquals(evalFiscal.alerta_diferencia_rep, false);
});

Deno.test("B2-B: Banco BBVA/HSBC - 300 cargos en lotes, asignación por cuenta/nombre/bandeja, reimportar 0 nuevos y abonos ignorados", async () => {
  const client = createFakeB2Client({
    proveedores: [
      { id: "p-cta", organizacion_id: ORG_ID, nombre: "PROVEEDOR CUENTA", rfc: "CTA010101AAA", activo: true },
      { id: "p-nom", organizacion_id: ORG_ID, nombre: "LAMINAS DEL NORTE", rfc: "LAM010101AAA", activo: true },
    ],
  });

  // Guardar cuenta bancaria de 10 dígitos en p-cta (ejemplo BBVA)
  await guardarCuentaBancariaProveedorMotor(client, ORG_ID, "p-cta", {
    banco: "BBVA",
    cuenta: "0123456789",
    alias: "Cuenta BBVA",
  });

  // 300 cargos (100 por cuenta destino últimos 10 dígitos, 100 por nombre único en concepto, 100 a bandeja) + 20 abonos ignorados
  const filas: any[] = [];
  for (let i = 0; i < 100; i++) {
    filas.push({ fila: i + 2, fecha: "01/12/2026", cargo: 18000, abono: 0, concepto: "traspaso pago leolca", cuenta_destino: "012180000123456789", referencia: `BBVA-CTA-${i}` });
  }
  for (let i = 0; i < 100; i++) {
    filas.push({ fila: 102 + i, fecha: "02/12/2026", cargo: 5000, abono: 0, concepto: "SPEI LAMINAS DEL NORTE SA", cuenta_destino: "", referencia: `BBVA-NOM-${i}` });
  }
  for (let i = 0; i < 100; i++) {
    filas.push({ fila: 202 + i, fecha: "03/12/2026", cargo: 1200, abono: 0, concepto: "TRANSFERENCIA VARIOS", cuenta_destino: "9988776655", referencia: `BBVA-BND-${i}` });
  }
  for (let i = 0; i < 20; i++) {
    filas.push({ fila: 302 + i, fecha: "04/12/2026", cargo: 0, abono: 99999, concepto: "DEPOSITO CLIENTE", referencia: `ABONO-${i}` });
  }

  let autoTotal = 0;
  let bandejaTotal = 0;
  let abonosTotal = 0;
  const res1 = await importarPagosEnLotes(
    filas,
    async (lote) => {
      const r = await importarMovimientosBancariosMotor(client, ORG_ID, "u1", { banco: "BBVA", filas: lote });
      autoTotal += r.asignados_auto;
      bandejaTotal += r.en_bandeja;
      abonosTotal += r.abonos_ignorados;
      return { importados: r.importados, repetidos: r.duplicados, errores: r.errores };
    },
    { tamanoLote: 50 }
  );

  assertEquals(res1.importados, 300);
  assertEquals(autoTotal, 200);
  assertEquals(bandejaTotal, 100);
  assertEquals(abonosTotal, 20);
  assertEquals(client.db.cxp_pagos_proveedor.length, 200);

  // Reimportar el mismo archivo -> 0 nuevos, 300 duplicados
  const res2 = await importarPagosEnLotes(
    filas,
    async (lote) => {
      const r = await importarMovimientosBancariosMotor(client, ORG_ID, "u1", { banco: "BBVA", filas: lote });
      return { importados: r.importados, repetidos: r.duplicados, errores: r.errores };
    },
    { tamanoLote: 50 }
  );
  assertEquals(res2.importados, 0);
  assertEquals(res2.repetidos, 300);

  // Asignar 1 movimiento de la bandeja guardando su cuenta en el proveedor, y descartar otro como "No es proveedor"
  const pendientes = client.db.cxp_movimientos_bancarios.filter((m) => m.estado === "pendiente");
  const asig = await asignarMovimientoBancarioMotor(client, ORG_ID, "u1", pendientes[0].id, {
    proveedor_id: "p-nom",
    guardar_cuenta: true,
  });
  assert(asig.exito);
  assert(asig.cuenta_guardada !== null);
  await descartarMovimientoBancarioMotor(client, ORG_ID, pendientes[1].id, "Comisión bancaria");
  assertEquals(client.db.cxp_movimientos_bancarios.find((m) => m.id === pendientes[1].id).estado, "no_proveedor");
});

Deno.test("B2-C: Nota de remisión $49,440 con anticipos $20k+$18k -> saldo $11,440; sugerencias y conversión con igual importe y +IVA", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p-rem", organizacion_id: ORG_ID, nombre: "PROVEEDOR REMISION", rfc: "REM010101AAA", activo: true }],
  });

  // 1-dic: dos anticipos ($20,000 y $18,000) antes de que exista la nota -> quedan como saldo a favor
  const p1 = await registrarPagoProveedorMotor(client, ORG_ID, "u1", { proveedor_id: "p-rem", fecha_pago: "2026-12-01", monto: 20000, referencia: "ANT-20K" });
  const p2 = await registrarPagoProveedorMotor(client, ORG_ID, "u1", { proveedor_id: "p-rem", fecha_pago: "2026-12-01", monto: 18000, referencia: "ANT-18K" });
  assertEquals(p1.saldo_a_favor, 20000);
  assertEquals(p2.saldo_a_favor, 18000);

  // 2-dic: nota de remisión de $49,440
  client.db.facturas_proveedor.push({
    id: "rem-1",
    organizacion_id: ORG_ID,
    proveedor_id: "p-rem",
    folio: "REM-49440",
    tipo_documento: "nota_remision",
    fecha_emision: "2026-12-02",
    fecha_vencimiento: "2027-01-01",
    moneda: "MXN",
    importe: 49440,
    estado: "abierta",
  });

  // Reaplicar los dos anticipos a la nota -> saldo $11,440
  await reaplicarPagoProveedorMotor(client, ORG_ID, p1.pago.id, [{ factura_id: "rem-1", monto: 20000 }]);
  await reaplicarPagoProveedorMotor(client, ORG_ID, p2.pago.id, [{ factura_id: "rem-1", monto: 18000 }]);

  const { data: remDespues } = await client.from("v_facturas_proveedor_saldo").select("*").eq("id", "rem-1").single();
  assertEquals(remDespues.saldo, 11440);
  assertEquals(remDespues.pagado, 38000);

  // Estado fiscal de nota de remisión sin XML -> "nota_sin_cfdi"
  const fiscalRem = calcularEstadoFiscalFactura({
    tieneXml: false,
    metodoPago: null,
    tipoDocumento: "nota_remision",
    importeFactura: 49440,
    pagadoSistema: 38000,
    fechaUltimoPago: "2026-12-01",
    doctosRep: [],
  });
  assertEquals(fiscalRem.estado_fiscal, "nota_sin_cfdi");

  // Sugerir al llegar XML con importe + IVA ($57,350.40)
  const xmlConIva = crearXmlFacturaI({
    uuid: "AAAA5555-5555-5555-5555-555555555555",
    folio: "F-57350",
    fecha: "2026-12-03",
    subtotal: 49440,
    iva: 7910.40,
    total: 57350.40,
  });
  const sug = await sugerirNotasRemisionParaXmlMotor(client, ORG_ID, xmlConIva);
  assertEquals(sug.sugerencias.length, 1);
  assertEquals(sug.sugerencias[0].factura_id, "rem-1");

  // Sin confirmar diferencia -> pide confirmación
  const sinConf = await convertirNotaRemisionAFacturaMotor(client, ORG_ID, "rem-1", xmlConIva, false);
  assertEquals(sinConf.requiere_confirmacion, true);

  // Confirmando -> convierte conservando los $38,000 pagados -> saldo $19,350.40
  const conv = await convertirNotaRemisionAFacturaMotor(client, ORG_ID, "rem-1", xmlConIva, true);
  assertEquals(conv.exito, true);
  assertEquals(conv.pagado_conservado, 38000);
  assertEquals(conv.saldo_actual, 19350.4);
});

Deno.test("B2-D/E: Complementos por pedir y columnas exactas del Excel (Estado de cuenta y hoja Facturas)", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f1", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-PPD", uuid_fiscal: "UUUU1111-1111-1111-1111-111111111111", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 10000, estado: "abierta", metodo_pago_manual: "PPD" },
    ],
    pagos_factura: [
      { id: "pf1", organizacion_id: ORG_ID, factura_id: "f1", fecha_pago: "2026-01-20", monto: 10000, anulado: false },
    ],
  });

  const pedir = await obtenerComplementosPorPedirMotor(client, ORG_ID, {
    desde: "2026-01-01",
    hasta: "2026-02-28",
    fecha_hoy: "2026-02-10", // pasado el 5 de febrero
  });
  assertEquals(pedir.total, 1);
  assertEquals(pedir.items[0].accion, "Pedir complemento al proveedor");

  // Columnas exactas del Estado de cuenta por proveedor
  const filasEc = construirFilasEstadoCuentaExcel({
    saldo_inicial: 5000,
    fecha_desde: "2026-01-01",
    facturas: [{ folio: "F-100", fecha_emision: "2026-01-10", importe: 10000, pagado: 6000, notas_credito: 1000, saldo: 3000 }],
    pagos: [{ fecha_pago: "2026-01-15", monto: 6000, referencia: "SPEI-1" }],
    notas_credito: [{ fecha: "2026-01-12", folio: "NC-1", importe: 1000, tipo: "nota_credito" }],
  });
  assertEquals(Object.keys(filasEc[0]), [
    "No. de factura",
    "Fecha",
    "Importe",
    "Pagado",
    "Notas de crédito",
    "Saldo por pagar",
    "Saldo acumulado",
  ]);
  assertEquals(filasEc[0]["No. de factura"], "SALDO INICIAL");
  assertEquals(filasEc[0]["Saldo acumulado"], 5000);
  assertEquals(filasEc[filasEc.length - 1]["No. de factura"], "TOTALES");
  assertEquals(filasEc[filasEc.length - 1]["Saldo acumulado"], 8000); // 5000 + 10000 - 1000 - 6000

  // Columnas exactas de la hoja "Facturas" del Excel general
  const filasFac = construirFilasFacturasGeneralExcel([
    { proveedor_nombre: "ACEROS", rfc: "ACE010101AAA", moneda: "MXN", folio: "F-100", fecha_emision: "2026-01-10", importe: 10000, pagado: 6000, notas_credito: 1000, saldo: 3000 },
  ]);
  assertEquals(Object.keys(filasFac[0]), [
    "Proveedor",
    "RFC",
    "Moneda",
    "No. de factura",
    "Fecha",
    "Importe",
    "Pagado",
    "Notas de crédito",
    "Saldo por pagar",
  ]);
});

// ── PRUEBAS BLOQUE 2 · RONDA 2 (D3-D8) ──

Deno.test("B2-R2-D3/D4: Nota sin proveedor hereda proveedor de factura y cuadra conciliación; cancelar factura con nota es rechazado", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    facturas_proveedor: [
      { id: "f1", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-1000", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 1000, estado: "abierta" },
    ],
  });

  // D3: Registrar nota con proveedor_id = null aplicada a f1 -> hereda p1 y conciliación da 700
  await registrarNotaCreditoMotor(client, ORG_ID, "u1", {
    proveedor_id: null,
    tipo: "nota_credito",
    fecha: "2026-01-15",
    folio: "NC-SIN-PROV",
    importe: 300,
    aplicaciones: [{ factura_id: "f1", monto: 300 }],
  });
  assertEquals(client.db.cxp_notas_credito[0].proveedor_id, "p1");

  const conc = await obtenerConciliacionGeneralMotor(client, ORG_ID, { desde: "2026-01-01", hasta: "2026-01-31" });
  assertEquals(conc.proveedores[0].saldo, 700);
  assertEquals(conc.proveedores[0].total_notas_credito, 300);

  // D4: Intentar cancelar f1 con nota activa -> rechazado con mensaje exacto
  await assertRejects(
    async () => {
      await cancelarFactura(client, ORG_ID, "f1");
    },
    Error,
    "Cancela o reasigna las notas de crédito antes de cancelar la factura"
  );
});

Deno.test("B2-R2-D5: Dos cargos idénticos sin referencia generan 2 movimientos y 2 pagos; reimportar -> 0 nuevos", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "LAMINAS DEL NORTE", rfc: "LAM010101AAA", activo: true }],
  });

  const archivo = [
    { fila: 2, fecha: "01/12/2026", cargo: 18000, concepto: "TRASPASO LAMINAS DEL NORTE", referencia: "" },
    { fila: 3, fecha: "01/12/2026", cargo: 18000, concepto: "TRASPASO LAMINAS DEL NORTE", referencia: "" },
  ];

  const r1 = await importarMovimientosBancariosMotor(client, ORG_ID, "u1", { banco: "BBVA", filas: archivo });
  assertEquals(r1.importados, 2);
  assertEquals(r1.asignados_auto, 2);
  assertEquals(client.db.cxp_movimientos_bancarios.length, 2);
  assertEquals(client.db.cxp_pagos_proveedor.length, 2);

  // Reimportar el mismo archivo -> 0 nuevos, 2 duplicados
  const r2 = await importarMovimientosBancariosMotor(client, ORG_ID, "u1", { banco: "BBVA", filas: archivo });
  assertEquals(r2.importados, 0);
  assertEquals(r2.duplicados, 2);
  assertEquals(client.db.cxp_pagos_proveedor.length, 2);
});

Deno.test("B2-R2-D6: Falla inyectada al guardar el movimiento bancario NO deja un pago huérfano", async () => {
  const client = createFakeB2Client(
    {
      proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "LAMINAS DEL NORTE", rfc: "LAM010101AAA", activo: true }],
    },
    {
      onInsert(table) {
        if (table === "cxp_movimientos_bancarios") {
          return { message: "Error simulado al insertar movimiento bancario" };
        }
        return null;
      },
    }
  );

  const res = await importarMovimientosBancariosMotor(client, ORG_ID, "u1", {
    banco: "BBVA",
    filas: [{ fila: 2, fecha: "01/12/2026", cargo: 18000, concepto: "SPEI LAMINAS DEL NORTE", referencia: "FOLIO-1" }],
  });
  assertEquals(res.errores, 1);
  assertEquals(res.importados, 0);
  // Ningún pago huérfano debe haberse creado
  assertEquals(client.db.cxp_pagos_proveedor.length, 0);
});

Deno.test("B2-R2-D7: Bandeja con 700 movimientos pendientes devuelve los 700 (no corta en 500)", async () => {
  const movs700 = Array.from({ length: 700 }, (_, i) => ({
    id: `mov-${String(i + 1).padStart(4, "0")}`,
    organizacion_id: ORG_ID,
    banco: "BBVA",
    fecha: "2026-01-15",
    importe: 500,
    moneda: "MXN",
    concepto: `Cargo ${i + 1}`,
    huella_dedup: `bbva|2026-01-15|500.00|r${i + 1}|`,
    estado: "pendiente",
  }));
  const client = createFakeB2Client({ cxp_movimientos_bancarios: movs700 });
  const lista = await listarMovimientosBancariosMotor(client, ORG_ID, "pendiente");
  assertEquals(lista.length, 700);
});

Deno.test("B2-R2-D8: Falla inyectada en cxp_notas_credito propaga error en conciliación (no devuelve saldo sin notas)", async () => {
  const client = createFakeB2Client(
    {
      proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "ACEROS", rfc: "ACE010101AAA", activo: true }],
    },
    {
      onSelect(table) {
        if (table === "cxp_notas_credito") return { message: "Falla simulada en tabla cxp_notas_credito" };
        return null;
      },
    }
  );

  await assertRejects(
    async () => {
      await obtenerConciliacionGeneralMotor(client, ORG_ID, { desde: "2026-01-01", hasta: "2026-01-31" });
    },
    Error,
    "Falla simulada en tabla cxp_notas_credito"
  );

  await assertRejects(
    async () => {
      await obtenerDetalleConciliacionProveedorMotor(client, ORG_ID, "p1", { desde: "2026-01-01", hasta: "2026-01-31" });
    },
    Error,
    "Falla simulada en tabla cxp_notas_credito"
  );
});

// ── PRUEBAS BLOQUE 2 · RONDA 3 (R1, R2, R3) ──

Deno.test("B2-R3-R1: guardarFacturaConPartidas traduce notas_asignadas_activas a 409 con mensaje exacto", async () => {
  const fakeService: any = {
    rpc(name: string) {
      if (name === "guardar_factura_con_partidas") {
        return Promise.resolve({
          data: null,
          error: { message: "notas_asignadas_activas: Cancela las notas de crédito aplicadas antes de modificar las partidas" },
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };

  let capturado: any = null;
  try {
    await guardarFacturaConPartidasMotor(fakeService, ORG_ID, "fac-1", {
      proveedor_id: "prov-1",
      folio: "F-1160",
      fecha_emision: "2026-01-10",
      dias_credito: 30,
      fecha_vencimiento: "2026-02-09",
      moneda: "MXN",
      importe: 1160,
      partidas: [{ tipo: "concepto", descripcion: "Acero", cantidad: 1, precio_unitario: 1160, importe: 1160 }],
    });
  } catch (err: any) {
    capturado = err;
  }

  assert(capturado !== null);
  assertEquals(capturado.status, 409);
  assertEquals(capturado.message, "Cancela las notas de crédito aplicadas antes de modificar las partidas");
});

Deno.test("B2-R3-R2: cancelarFactura lanza error y NO actualiza la factura si falla la consulta de cxp_notas_credito_aplicaciones", async () => {
  const client = createFakeB2Client(
    {
      facturas_proveedor: [
        { id: "f-r2", organizacion_id: ORG_ID, proveedor_id: "p1", folio: "F-R2", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 1000, estado: "abierta" },
      ],
    },
    {
      onSelect(table) {
        if (table === "cxp_notas_credito_aplicaciones") {
          return { message: "Falla simulada leyendo cxp_notas_credito_aplicaciones" };
        }
        return null;
      },
    }
  );

  await assertRejects(
    async () => {
      await cancelarFactura(client, ORG_ID, "f-r2");
    },
    Error,
    "Falla simulada leyendo cxp_notas_credito_aplicaciones"
  );

  // Confirmar que la factura NO fue cancelada
  assertEquals(client.db.facturas_proveedor[0].estado, "abierta");
});

Deno.test("B2-R3-R3: Si falla la asignación automática tras guardar el movimiento bancario, queda en_bandeja=1, errores=0 y estado pendiente", async () => {
  const client = createFakeB2Client({
    proveedores: [{ id: "p1", organizacion_id: ORG_ID, nombre: "LAMINAS DEL NORTE", rfc: "LAM010101AAA", activo: true }],
  });

  // serviceClient cuyo RPC asignar_movimiento_bancario falla después de que el movimiento ya fue insertado como pendiente
  const fakeServiceFail = {
    rpc(name: string) {
      if (name === "asignar_movimiento_bancario") {
        return Promise.resolve({
          data: { exito: false, error: "error_pago", mensaje: "Falla simulada al asignar automáticamente" },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    },
  };

  const res = await importarMovimientosBancariosMotor(
    client,
    ORG_ID,
    "u1",
    {
      banco: "BBVA",
      filas: [{ fila: 2, fecha: "01/12/2026", cargo: 18000, concepto: "SPEI LAMINAS DEL NORTE", referencia: "REF-R3" }],
    },
    fakeServiceFail
  );

  assertEquals(res.importados, 1);
  assertEquals(res.en_bandeja, 1);
  assertEquals(res.asignados_auto, 0);
  assertEquals(res.errores, 0);
  assertEquals(res.duplicados, 0);
  assertEquals(res.detalles[0].estado, "pendiente");
  assert(Boolean(res.detalles[0].movimiento_id));
  assert(String(res.detalles[0].motivo || "").includes("Falla simulada al asignar automáticamente"));
  assertEquals(client.db.cxp_movimientos_bancarios.length, 1);
  assertEquals(client.db.cxp_movimientos_bancarios[0].estado, "pendiente");
});

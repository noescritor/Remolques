import { assertEquals, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  parsearComplementoPagoXML,
  calcularEstadoFiscalFactura,
  fechaLimiteRepDia5,
  registrarPagoProveedorMotor,
  reaplicarPagoProveedorMotor,
  anularPagoProveedorMotor,
  previsualizarImportacionPagosMotor,
  importarPagosProveedorMotor,
  importarComplementosPagoMotor,
  obtenerConciliacionGeneralMotor,
  obtenerDetalleConciliacionProveedorMotor,
  marcarMetodoPagoFacturaMotor,
} from "./conciliacion_cxp.ts";

const ORG_ID = "org-leolca-test-1";
const RFC_LEOLCA = "LEO010101AAA";

// ── Cliente en memoria realista que emula Postgres + vista v_facturas_proveedor_saldo ──
function createFakeCxPClient(seed: Partial<Record<string, any[]>> = {}) {
  let seq = 1;
  const db: Record<string, any[]> = {
    ajustes: [{ id: ORG_ID, data: { rfc: RFC_LEOLCA } }],
    proveedores: [],
    facturas_proveedor: [],
    facturas_proveedor_cfdi: [],
    pagos_factura: [],
    cxp_pagos_proveedor: [],
    cxp_complementos_pago: [],
    cxp_complementos_pago_pagos: [],
    cxp_complementos_pago_doctos: [],
    ...seed,
  };

  function getTableRows(table: string): any[] {
    if (table === "v_facturas_proveedor_saldo") {
      return db.facturas_proveedor.map((f) => {
        const pagosActivos = db.pagos_factura.filter(
          (p) => p.factura_id === f.id && p.anulado === false
        );
        const pagado = Math.round(pagosActivos.reduce((s, p) => s + Number(p.monto || 0), 0) * 100) / 100;
        const saldo = Math.round((Number(f.importe || 0) - pagado) * 100) / 100;
        const fechas = pagosActivos.map((p) => String(p.fecha_pago).slice(0, 10)).sort();
        return {
          ...f,
          pagado,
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
    return db[table] || [];
  }

  function makeQuery(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    const orders: Array<{ col: string; asc: boolean }> = [];
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let limitN: number | null = null;
    let op: "select" | "insert" | "update" = "select";
    let payload: any = null;
    let isSingle = false;
    let isMaybeSingle = false;

    const api: any = {
      select() {
        return api;
      },
      insert(rows: any[]) {
        op = "insert";
        payload = rows;
        return api;
      },
      update(patch: any) {
        op = "update";
        payload = patch;
        return api;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return api;
      },
      neq(col: string, val: any) {
        filters.push((r) => r[col] !== val);
        return api;
      },
      gte(col: string, val: any) {
        filters.push((r) => String(r[col] ?? "").slice(0, 10) >= String(val).slice(0, 10));
        return api;
      },
      lte(col: string, val: any) {
        filters.push((r) => String(r[col] ?? "").slice(0, 10) <= String(val).slice(0, 10));
        return api;
      },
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
      or(expr: string) {
        const parts = expr.split(",");
        filters.push((r) =>
          parts.some((p) => {
            const mEq = p.match(/^(\w+)\.eq\.(.+)$/);
            if (mEq) return String(r[mEq[1]] || "") === mEq[2];
            const mIlike = p.match(/^(\w+)\.ilike\.(.+)$/);
            if (mIlike) return String(r[mIlike[1]] || "").toLowerCase() === mIlike[2].toLowerCase();
            return false;
          })
        );
        return api;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, asc: opts?.ascending !== false });
        return api;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        return api;
      },
      limit(n: number) {
        limitN = n;
        return api;
      },
      single() {
        isSingle = true;
        return api;
      },
      maybeSingle() {
        isMaybeSingle = true;
        return api;
      },
      then(resolve: any, reject: any) {
        try {
          let result: any[] = [];
          if (op === "insert") {
            const arr = db[table] || (db[table] = []);
            const inserted = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
              id: item.id || `${table}-${seq++}`,
              created_at: new Date().toISOString(),
              anulado: false,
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
          } else {
            result = getTableRows(table).filter((r) => filters.every((fn) => fn(r)));
            if (orders.length > 0) {
              result.sort((a, b) => {
                for (const o of orders) {
                  const va = a[o.col] ?? "";
                  const vb = b[o.col] ?? "";
                  const cmp = String(va).localeCompare(String(vb));
                  if (cmp !== 0) return o.asc ? cmp : -cmp;
                }
                return 0;
              });
            }
            if (rangeFrom !== null && rangeTo !== null) {
              result = result.slice(rangeFrom, rangeTo + 1);
            } else if (limitN !== null) {
              result = result.slice(0, limitN);
            }
          }

          if (isSingle) {
            if (result.length === 0) return resolve({ data: null, error: { message: "0 rows" } });
            return resolve({ data: result[0], error: null });
          }
          if (isMaybeSingle) {
            return resolve({ data: result[0] || null, error: null });
          }
          return resolve({ data: result, error: null });
        } catch (e) {
          return reject(e);
        }
      },
    };
    return api;
  }

  return {
    db,
    from: (table: string) => makeQuery(table),
  };
}

// ── XML reales con estructura oficial del SAT ──

function crearXmlRep20(opts: {
  uuidRep: string;
  rfcEmisor?: string;
  rfcReceptor?: string;
  doctos: Array<{
    idDocumento: string;
    folio: string;
    numParcialidad: number;
    impSaldoAnt: string;
    impPagado: string;
    impSaldoInsoluto: string;
    monedaDR?: string;
  }>;
}) {
  const doctosXml = opts.doctos
    .map(
      (d) =>
        `<pago20:DoctoRelacionado IdDocumento="${d.idDocumento}" Serie="F" Folio="${d.folio}" MonedaDR="${d.monedaDR || "MXN"}" EquivalenciaDR="1" NumParcialidad="${d.numParcialidad}" ImpSaldoAnt="${d.impSaldoAnt}" ImpPagado="${d.impPagado}" ImpSaldoInsoluto="${d.impSaldoInsoluto}" ObjetoImpDR="02"/>`
    )
    .join("\n        ");

  const montoTotal = opts.doctos
    .reduce((s, d) => s + Number(d.impPagado), 0)
    .toFixed(2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" xmlns:pago20="http://www.sat.gob.mx/Pagos20" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="4.0" Serie="REP" Folio="101" Fecha="2026-02-04T12:00:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="72000">
  <cfdi:Emisor Rfc="${opts.rfcEmisor || "ACE010101AAA"}" Nombre="ACEROS DEL CENTRO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${opts.rfcReceptor || RFC_LEOLCA}" Nombre="REMOLQUES LEOLCA SA DE CV" DomicilioFiscalReceptor="72000" RegimenFiscalReceptor="601" UsoCFDI="CP01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0" ObjetoImp="01"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <pago20:Pagos Version="2.0">
      <pago20:Totales MontoTotalPagos="${montoTotal}"/>
      <pago20:Pago FechaPago="2026-02-03T15:30:00" FormaDePagoP="03" MonedaP="MXN" TipoCambioP="1" Monto="${montoTotal}" NumOperacion="SPEI-998877">
        ${doctosXml}
      </pago20:Pago>
    </pago20:Pagos>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${opts.uuidRep}" FechaTimbrado="2026-02-04T12:01:00" RfcProvCertif="SAT970701NN3"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

const XML_REP_10 = `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/3" xmlns:pago10="http://www.sat.gob.mx/Pagos" xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="3.3" Serie="RP" Folio="55" Fecha="2026-02-02T10:00:00" SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" LugarExpedicion="72000">
  <cfdi:Emisor Rfc="ACE010101AAA" Nombre="ACEROS DEL CENTRO SA DE CV" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="${RFC_LEOLCA}" Nombre="REMOLQUES LEOLCA SA DE CV" UsoCFDI="P01"/>
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="84111506" Cantidad="1" ClaveUnidad="ACT" Descripcion="Pago" ValorUnitario="0" Importe="0"/>
  </cfdi:Conceptos>
  <cfdi:Complemento>
    <pago10:Pagos Version="1.0">
      <pago10:Pago FechaPago="2026-02-01T12:00:00" FormaDePagoP="03" MonedaP="MXN" Monto="25000.00">
        <pago10:DoctoRelacionado IdDocumento="AAAA1111-1111-1111-1111-111111111111" Serie="A" Folio="10" MonedaDR="MXN" MetodoDePagoDR="PPD" NumParcialidad="1" ImpSaldoAnt="25000.00" ImpPagado="25000.00" ImpSaldoInsoluto="0.00"/>
      </pago10:Pago>
    </pago10:Pagos>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="BBBB2222-2222-2222-2222-222222222222" FechaTimbrado="2026-02-02T10:01:00"/>
  </cfdi:Complemento>
</cfdi:Comprobante>`;

// ── PRUEBAS DE PAGOS AL PROVEEDOR ──

Deno.test("1. Pagos FIFO: facturas 70k, 80k, 100k y 200k + pagos 50k, 30k y 100k -> saldo 270k en orden FIFO", async () => {
  const client = createFakeCxPClient({
    proveedores: [{ id: "prov-1", organizacion_id: ORG_ID, nombre: "ACEROS SA", rfc: "ACE010101AAA" }],
    facturas_proveedor: [
      { id: "f-70", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-70", fecha_emision: "2026-01-05", fecha_vencimiento: "2026-01-20", moneda: "MXN", importe: 70000, estado: "abierta" },
      { id: "f-80", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-80", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-01-25", moneda: "MXN", importe: 80000, estado: "abierta" },
      { id: "f-100", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-100", fecha_emision: "2026-01-15", fecha_vencimiento: "2026-02-01", moneda: "MXN", importe: 100000, estado: "abierta" },
      { id: "f-200", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-200", fecha_emision: "2026-01-20", fecha_vencimiento: "2026-02-10", moneda: "MXN", importe: 200000, estado: "abierta" },
    ],
  });

  const p1 = await registrarPagoProveedorMotor(client, ORG_ID, "u1", {
    proveedor_id: "prov-1", fecha_pago: "2026-01-12", monto: 50000, moneda: "MXN", forma_pago: "transferencia", referencia: "REF-1",
  });
  assertEquals(p1.aplicaciones.length, 1);
  assertEquals(p1.aplicaciones[0].factura_id, "f-70");
  assertEquals(p1.aplicaciones[0].monto, 50000);
  assertEquals(p1.saldo_a_favor, 0);

  const p2 = await registrarPagoProveedorMotor(client, ORG_ID, "u1", {
    proveedor_id: "prov-1", fecha_pago: "2026-01-18", monto: 30000, moneda: "MXN", forma_pago: "transferencia", referencia: "REF-2",
  });
  // 20k liquidan f-70 y 10k van a f-80
  assertEquals(p2.aplicaciones.map((a) => [a.factura_id, a.monto]), [["f-70", 20000], ["f-80", 10000]]);

  const p3 = await registrarPagoProveedorMotor(client, ORG_ID, "u1", {
    proveedor_id: "prov-1", fecha_pago: "2026-01-28", monto: 100000, moneda: "MXN", forma_pago: "transferencia", referencia: "REF-3",
  });
  // 70k liquidan f-80 y 30k van a f-100
  assertEquals(p3.aplicaciones.map((a) => [a.factura_id, a.monto]), [["f-80", 70000], ["f-100", 30000]]);

  const concil = await obtenerConciliacionGeneralMotor(client, ORG_ID, {
    desde: "2026-01-01", hasta: "2026-01-31", fecha_hoy: "2026-02-10",
  });
  assertEquals(concil.proveedores.length, 1);
  assertEquals(concil.proveedores[0].total_facturado, 450000);
  assertEquals(concil.proveedores[0].total_pagado, 180000);
  assertEquals(concil.proveedores[0].saldo, 270000);
  assertEquals(concil.proveedores[0].saldo_a_favor, 0);
});

Deno.test("2. Pago mayor a todo lo abierto -> saldo a favor; anular restaura saldos; reaplicar a mano y MXN/USD separados", async () => {
  const client = createFakeCxPClient({
    proveedores: [{ id: "prov-1", organizacion_id: ORG_ID, nombre: "ACEROS SA", rfc: "ACE010101AAA" }],
    facturas_proveedor: [
      { id: "f-mxn-1", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "M-1", fecha_emision: "2026-01-05", fecha_vencimiento: "2026-01-20", moneda: "MXN", importe: 40000, estado: "abierta" },
      { id: "f-mxn-2", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "M-2", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-01-25", moneda: "MXN", importe: 60000, estado: "abierta" },
      { id: "f-usd-1", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "U-1", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-01-25", moneda: "USD", importe: 5000, estado: "abierta" },
    ],
  });

  // Pago MXN de 130k cubre 40k + 60k y deja 30k a favor (NO toca la factura USD)
  const pagoExceso = await registrarPagoProveedorMotor(client, ORG_ID, "u1", {
    proveedor_id: "prov-1", fecha_pago: "2026-01-15", monto: 130000, moneda: "MXN", forma_pago: "transferencia", referencia: "EXC-1",
  });
  assertEquals(pagoExceso.total_aplicado, 100000);
  assertEquals(pagoExceso.saldo_a_favor, 30000);
  assert(!pagoExceso.aplicaciones.some((a) => a.factura_id === "f-usd-1"));

  // Reaplicar a mano: aplicar solo 50k a f-mxn-2 y dejar 80k a favor (f-mxn-1 vuelve a 40k abierto)
  const reap = await reaplicarPagoProveedorMotor(client, ORG_ID, pagoExceso.pago.id, [
    { factura_id: "f-mxn-2", monto: 50000 },
  ]);
  assertEquals(reap.total_aplicado, 50000);
  assertEquals(reap.saldo_a_favor, 80000);

  // Verificar saldos tras reaplicación
  const { data: vSaldosReap } = await client.from("v_facturas_proveedor_saldo").select("*");
  assertEquals(vSaldosReap.find((x: any) => x.id === "f-mxn-1").saldo, 40000);
  assertEquals(vSaldosReap.find((x: any) => x.id === "f-mxn-2").saldo, 10000);
  assertEquals(vSaldosReap.find((x: any) => x.id === "f-usd-1").saldo, 5000);

  // Conciliación mantiene MXN y USD estrictamente separados
  const concil = await obtenerConciliacionGeneralMotor(client, ORG_ID, { desde: "2026-01-01", hasta: "2026-01-31" });
  assertEquals(concil.totales_generales.MXN.total_facturado, 100000);
  assertEquals(concil.totales_generales.MXN.total_pagado, 130000);
  assertEquals(concil.totales_generales.MXN.saldo_a_favor, 80000);
  assertEquals(concil.totales_generales.USD.total_facturado, 5000);
  assertEquals(concil.totales_generales.USD.total_pagado, 0);

  // Anular el pago restaura saldos exactamente como al inicio
  const anul = await anularPagoProveedorMotor(client, ORG_ID, pagoExceso.pago.id, "Transferencia devuelta");
  assertEquals(anul.exito, true);
  const { data: vSaldosAnul } = await client.from("v_facturas_proveedor_saldo").select("*");
  assertEquals(vSaldosAnul.find((x: any) => x.id === "f-mxn-1").saldo, 40000);
  assertEquals(vSaldosAnul.find((x: any) => x.id === "f-mxn-2").saldo, 60000);
});

Deno.test("3. Importación Excel de pagos: detecta errores y no duplica al importar dos veces", async () => {
  const client = createFakeCxPClient({
    proveedores: [{ id: "prov-1", organizacion_id: ORG_ID, nombre: "ACEROS SA", rfc: "ACE010101AAA" }],
    facturas_proveedor: [
      { id: "f-1", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-1", fecha_emision: "2026-01-05", fecha_vencimiento: "2026-01-20", moneda: "MXN", importe: 100000, estado: "abierta" },
    ],
  });

  const filasHoja = [
    { fila: 2, proveedor: "ACEROS SA", fecha: "2026-01-10", monto: 25000, moneda: "MXN", forma_pago: "transferencia", referencia: "SPEI-01" },
    { fila: 3, rfc: "NOEXISTE999", fecha: "2026-01-11", monto: 10000, moneda: "MXN", referencia: "SPEI-02" },
    { fila: 4, proveedor: "ACEROS SA", fecha: "2026-01-12", monto: 0, moneda: "MXN", referencia: "SPEI-03" },
    { fila: 5, proveedor: "ACEROS SA", fecha: "fecha-mala", monto: 5000, moneda: "MXN", referencia: "SPEI-04" },
  ];

  const prev = await previsualizarImportacionPagosMotor(client, ORG_ID, filasHoja);
  assertEquals(prev.validos, 1);
  assertEquals(prev.errores, 3);
  assertEquals(prev.repetidos, 0);

  const imp1 = await importarPagosProveedorMotor(client, ORG_ID, "u1", filasHoja);
  assertEquals(imp1.importados, 1);
  assertEquals(imp1.errores, 3);

  // Segunda importación de la MISMA hoja: el renglón válido ahora es repetido y NO duplica
  const imp2 = await importarPagosProveedorMotor(client, ORG_ID, "u1", filasHoja);
  assertEquals(imp2.importados, 0);
  assertEquals(imp2.repetidos, 1);
  assertEquals(client.db.cxp_pagos_proveedor.length, 1);
});

// ── PRUEBAS DE COMPLEMENTOS DE PAGO (REP XML SAT REALES) ──

Deno.test("4. REP Pagos 2.0 y 1.0: dos DoctoRelacionado (cerrada + parcial), duplicado, receptor ajeno y factura inexistente", async () => {
  const UUID_FAC_CERRADA = "11111111-AAAA-BBBB-CCCC-000000000001";
  const UUID_FAC_PARCIAL = "11111111-AAAA-BBBB-CCCC-000000000002";
  const UUID_FAC_INEXISTENTE = "99999999-DDDD-EEEE-FFFF-000000000099";

  const client = createFakeCxPClient({
    proveedores: [{ id: "prov-1", organizacion_id: ORG_ID, nombre: "ACEROS DEL CENTRO", rfc: "ACE010101AAA" }],
    facturas_proveedor: [
      { id: "f-cerr", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-1", fecha_emision: "2026-01-10", fecha_vencimiento: "2026-02-09", moneda: "MXN", importe: 50000, estado: "abierta", uuid_fiscal: UUID_FAC_CERRADA },
      { id: "f-parc", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "F-2", fecha_emision: "2026-01-12", fecha_vencimiento: "2026-02-11", moneda: "MXN", importe: 100000, estado: "abierta", uuid_fiscal: UUID_FAC_PARCIAL },
    ],
    facturas_proveedor_cfdi: [
      { id: "cfdi-1", organizacion_id: ORG_ID, factura_id: "f-cerr", uuid_fiscal: UUID_FAC_CERRADA, metodo_pago: "PPD", rfc_receptor: RFC_LEOLCA },
      { id: "cfdi-2", organizacion_id: ORG_ID, factura_id: "f-parc", uuid_fiscal: UUID_FAC_PARCIAL, metodo_pago: "PPD", rfc_receptor: RFC_LEOLCA },
    ],
  });

  const xml20 = crearXmlRep20({
    uuidRep: "REP20-UUID-0001-0001-000000000001",
    doctos: [
      { idDocumento: UUID_FAC_CERRADA, folio: "1", numParcialidad: 1, impSaldoAnt: "50000.00", impPagado: "50000.00", impSaldoInsoluto: "0.00" },
      { idDocumento: UUID_FAC_PARCIAL, folio: "2", numParcialidad: 1, impSaldoAnt: "100000.00", impPagado: "60000.00", impSaldoInsoluto: "40000.00" },
    ],
  });

  const xmlOtroReceptor = crearXmlRep20({
    uuidRep: "REP20-UUID-0002-0002-000000000002",
    rfcReceptor: "OTRO990101XXX",
    doctos: [
      { idDocumento: UUID_FAC_CERRADA, folio: "1", numParcialidad: 1, impSaldoAnt: "50000.00", impPagado: "50000.00", impSaldoInsoluto: "0.00" },
    ],
  });

  const xmlFacturaNoExiste = crearXmlRep20({
    uuidRep: "REP20-UUID-0003-0003-000000000003",
    doctos: [
      { idDocumento: UUID_FAC_INEXISTENTE, folio: "999", numParcialidad: 1, impSaldoAnt: "12000.00", impPagado: "12000.00", impSaldoInsoluto: "0.00" },
    ],
  });

  // 1) Importar los 3 + Pagos 1.0
  const imp = await importarComplementosPagoMotor(client, ORG_ID, [
    { nombre: "rep20_ok.xml", contenido: xml20 },
    { nombre: "rep_ajeno.xml", contenido: xmlOtroReceptor },
    { nombre: "rep_sin_factura.xml", contenido: xmlFacturaNoExiste },
    { nombre: "rep10_ok.xml", contenido: XML_REP_10 },
  ]);

  assertEquals(imp.importados, 3); // xml20 + xmlFacturaNoExiste + XML_REP_10
  assertEquals(imp.rechazados, 1); // xmlOtroReceptor
  assert(imp.detalles.find((d) => d.nombre === "rep_ajeno.xml")?.motivo?.includes("OTRO990101XXX"));
  assertEquals(imp.doctos_amarrados, 2); // f-cerr y f-parc
  assertEquals(imp.doctos_sin_factura, 2); // UUID_FAC_INEXISTENTE + AAAA1111 del REP 1.0

  // 2) Reimportar el mismo REP 2.0 -> no duplica
  const dup = await importarComplementosPagoMotor(client, ORG_ID, [
    { nombre: "rep20_ok_de_nuevo.xml", contenido: xml20 },
  ]);
  assertEquals(dup.importados, 0);
  assertEquals(dup.duplicados, 1);

  // 3) Verificar estados fiscales: f-cerr = ppd_cerrada, f-parc = ppd_parcial, y el REP sin factura queda visible
  const detalle = await obtenerDetalleConciliacionProveedorMotor(client, ORG_ID, "prov-1", {
    desde: "2026-01-01", hasta: "2026-03-01", fecha_hoy: "2026-03-01",
  });
  assertEquals(detalle.facturas.find((f: any) => f.id === "f-cerr")?.estado_fiscal, "ppd_cerrada");
  assertEquals(detalle.facturas.find((f: any) => f.id === "f-parc")?.estado_fiscal, "ppd_parcial");

  const repSinFac = detalle.complementos.find((c: any) => c.uuid_fiscal === "REP20-UUID-0003-0003-000000000003");
  assert(repSinFac !== undefined);
  assertEquals(repSinFac.doctos[0].sin_factura_en_sistema, true);
  assertEquals(repSinFac.doctos[0].etiqueta_estado, "Complemento de factura que no está en el sistema");

  // También verificar parseo directo de Pagos 1.0
  const parsed10 = parsearComplementoPagoXML(XML_REP_10, RFC_LEOLCA);
  assertEquals(parsed10.ok, true);
  assertEquals(parsed10.version_cfdi, "3.3");
  assertEquals(parsed10.version_pagos, "1.0");
  assertEquals(parsed10.pagos[0].doctos[0].imp_pagado, 25000);
});

// ── PRUEBAS DE ESTADO FISCAL Y ALERTA DÍA 5 ──

Deno.test("5. Estado fiscal: PUE, PPD cerrada/parcial/sin REP, Sin XML, alerta día 5 y diferencia REP", async () => {
  assertEquals(fechaLimiteRepDia5("2026-01-20"), "2026-02-05");
  assertEquals(fechaLimiteRepDia5("2026-12-15"), "2027-01-05");

  // PUE
  const pue = calcularEstadoFiscalFactura({
    tieneXml: true, metodoPago: "PUE", importeFactura: 10000, pagadoSistema: 10000, fechaUltimoPago: "2026-01-10", doctosRep: [], fechaHoy: "2026-03-01",
  });
  assertEquals(pue.estado_fiscal, "pue");
  assertEquals(pue.alerta_pagada_sin_rep, false);

  // PPD pagada el 2026-01-20 sin REP: el 2026-02-05 aún NO vence, el 2026-02-06 SÍ dispara alerta
  const enPlazo = calcularEstadoFiscalFactura({
    tieneXml: true, metodoPago: "PPD", importeFactura: 10000, pagadoSistema: 10000, fechaUltimoPago: "2026-01-20", doctosRep: [], fechaHoy: "2026-02-05",
  });
  assertEquals(enPlazo.estado_fiscal, "ppd_sin_complemento");
  assertEquals(enPlazo.alerta_pagada_sin_rep, false);

  const vencido = calcularEstadoFiscalFactura({
    tieneXml: true, metodoPago: "PPD", importeFactura: 10000, pagadoSistema: 10000, fechaUltimoPago: "2026-01-20", doctosRep: [], fechaHoy: "2026-02-06",
  });
  assertEquals(vencido.alerta_pagada_sin_rep, true);

  // Diferencia entre lo pagado en sistema (50,000) y lo reportado en REP (40,000)
  const dif = calcularEstadoFiscalFactura({
    tieneXml: true, metodoPago: "PPD", importeFactura: 50000, pagadoSistema: 50000, fechaUltimoPago: "2026-01-20",
    doctosRep: [{ imp_pagado: 40000, imp_saldo_insoluto: 10000 }],
    fechaHoy: "2026-02-10",
  });
  assertEquals(dif.estado_fiscal, "ppd_parcial");
  assertEquals(dif.alerta_diferencia_rep, true);
  assertEquals(dif.diferencia_rep, 10000);

  // Sin XML y marcado manual
  const sinXml = calcularEstadoFiscalFactura({
    tieneXml: false, metodoPago: null, importeFactura: 5000, pagadoSistema: 0, fechaUltimoPago: null, doctosRep: [], fechaHoy: "2026-02-10",
  });
  assertEquals(sinXml.estado_fiscal, "sin_xml");

  const client = createFakeCxPClient({
    facturas_proveedor: [{ id: "f-sinxml", organizacion_id: ORG_ID, proveedor_id: "prov-1", folio: "S-1", fecha_emision: "2026-01-05", fecha_vencimiento: "2026-01-20", moneda: "MXN", importe: 5000, estado: "abierta" }],
  });
  const marcada = await marcarMetodoPagoFacturaMotor(client, ORG_ID, "f-sinxml", "PPD");
  assertEquals(marcada.metodo_pago_manual, "PPD");
});

// ── PRUEBA DE CONCILIACIÓN: >1,000 FACTURAS, PAGINADO, POR MES ACUMULADO Y CANCELADAS FUERA ──

Deno.test("6. Conciliación con 1,050 facturas: lotes >1000 sin truncar, canceladas fuera y saldo acumulado mensual exacto", async () => {
  const facturas: any[] = [];
  for (let i = 1; i <= 1050; i++) {
    const mes = i <= 600 ? "01" : "02";
    const prov = i % 2 === 0 ? "prov-a" : "prov-b";
    facturas.push({
      id: `fac-${i}`,
      organizacion_id: ORG_ID,
      proveedor_id: prov,
      folio: `F-${i}`,
      fecha_emision: `2026-${mes}-15`,
      fecha_vencimiento: `2026-${mes}-28`,
      moneda: "MXN",
      importe: 1000,
      estado: "abierta",
    });
  }
  // Factura cancelada de 999,999 NO debe entrar en totales
  facturas.push({
    id: "fac-canc",
    organizacion_id: ORG_ID,
    proveedor_id: "prov-a",
    folio: "F-CANC",
    fecha_emision: "2026-01-15",
    fecha_vencimiento: "2026-01-28",
    moneda: "MXN",
    importe: 999999,
    estado: "cancelada",
  });

  const client = createFakeCxPClient({
    proveedores: [
      { id: "prov-a", organizacion_id: ORG_ID, nombre: "PROVEEDOR A", rfc: "AAA010101AAA" },
      { id: "prov-b", organizacion_id: ORG_ID, nombre: "PROVEEDOR B", rfc: "BBB010101BBB" },
    ],
    facturas_proveedor: facturas,
    cxp_pagos_proveedor: [
      { id: "pp-ene", organizacion_id: ORG_ID, proveedor_id: "prov-a", fecha_pago: "2026-01-20", monto: 200000, moneda: "MXN", forma_pago: "transferencia", anulado: false },
      { id: "pp-feb", organizacion_id: ORG_ID, proveedor_id: "prov-b", fecha_pago: "2026-02-20", monto: 150000, moneda: "MXN", forma_pago: "transferencia", anulado: false },
    ],
  });

  // Pedir página 1 con page_size = 1 para validar paginación sin afectar totales generales
  const res = await obtenerConciliacionGeneralMotor(client, ORG_ID, {
    desde: "2026-01-01",
    hasta: "2026-03-01",
    page: 1,
    page_size: 1,
  });

  assertEquals(res.total_proveedores, 2);
  assertEquals(res.total_pages, 2);
  assertEquals(res.proveedores.length, 1);

  // Totales generales sobre las 1,050 facturas activas (1,050 * 1,000 = 1,050,000), sin la cancelada
  assertEquals(res.totales_generales.MXN.num_facturas, 1050);
  assertEquals(res.totales_generales.MXN.total_facturado, 1050000);
  assertEquals(res.totales_generales.MXN.total_pagado, 350000);
  assertEquals(res.totales_generales.MXN.saldo, 700000);

  // Por mes acumulado:
  // Enero: facturado 600,000 - pagado 200,000 = 400,000 (acumulado 400,000)
  // Febrero: facturado 450,000 - pagado 150,000 = 300,000 (acumulado 700,000)
  const ene = res.por_mes.find((m) => m.mes === "2026-01" && m.moneda === "MXN");
  const feb = res.por_mes.find((m) => m.mes === "2026-02" && m.moneda === "MXN");
  assertEquals(ene?.facturado, 600000);
  assertEquals(ene?.pagado, 200000);
  assertEquals(ene?.saldo_acumulado, 400000);
  assertEquals(feb?.facturado, 450000);
  assertEquals(feb?.pagado, 150000);
  assertEquals(feb?.saldo_acumulado, 700000);
});

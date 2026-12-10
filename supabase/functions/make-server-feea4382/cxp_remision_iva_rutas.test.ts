import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import {
  calcularBaseIvaPartidas,
  calcularIvaAutomatico,
  descripcionIvaPorTasa,
  determinarModoIvaAlAbrir,
  recalcularIvasAutomaticos,
} from "../../../src/app/utils/cxpIvaPartidas.ts";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const PROV_ID = "p1000001-0000-4000-8000-000000000001";
const FACT_ID = "f1000001-0000-4000-8000-000000000001";

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function conMockCxpTipo(
  opts: {
    tipoExistente?: "factura" | "nota_remision" | "respaldo_nota";
    uuidExistente?: string | null;
    tieneRespaldosVigentes?: boolean;
    rpcError?: string | null;
  },
  fn: (ctx: {
    inserts: any[];
    updates: any[];
    rpcCalls: Array<{ rpc: string; body: any }>;
  }) => Promise<void>,
) {
  const inserts: any[] = [];
  const updates: any[] = [];
  const rpcCalls: Array<{ rpc: string; body: any }> = [];

  const server = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const accept = req.headers.get("accept") || "";
    const wantSingle = accept.includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return jsonRes({ id: USER_ID, email: "cxp@demo.local", user_metadata: { organizacion_id: ORG_ID } });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { usuario_id: USER_ID, organizacion_id: ORG_ID, rol: "admin", area_operativa: "Cuentas por pagar" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/proveedores") {
      const row = { id: PROV_ID, organizacion_id: ORG_ID, nombre: "Acero Demo" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/almacen_recepciones") {
      return jsonRes([]);
    }
    if (url.pathname === "/rest/v1/facturas_proveedor") {
      if (req.method === "POST") {
        const body = await req.json();
        inserts.push(body);
        const created = { id: FACT_ID, ...body };
        return jsonRes(wantSingle ? created : [created]);
      }
      if (req.method === "PATCH") {
        const body = await req.json();
        updates.push(body);
        const updated = {
          id: FACT_ID,
          organizacion_id: ORG_ID,
          proveedor_id: PROV_ID,
          folio: "F-001",
          importe: 1000,
          moneda: "MXN",
          estado: "abierta",
          tipo_documento: body.tipo_documento ?? opts.tipoExistente ?? "factura",
          ...body,
        };
        return jsonRes(wantSingle ? updated : [updated]);
      }
      // GET
      // Consulta de respaldos vigentes vinculados
      if (url.searchParams.get("nota_remision_id")) {
        return jsonRes(opts.tieneRespaldosVigentes ? [{ id: "resp-1" }] : []);
      }
      // Consulta de duplicados por folio o posible duplicado
      if (url.searchParams.get("folio") || url.searchParams.get("importe")) {
        return jsonRes([]);
      }
      // Consulta de factura existente por id
      if (url.searchParams.get("id")) {
        const row = {
          id: FACT_ID,
          organizacion_id: ORG_ID,
          proveedor_id: PROV_ID,
          sucursal: null,
          folio: "F-001",
          importe: 1000,
          moneda: "MXN",
          estado: "abierta",
          tipo_documento: opts.tipoExistente ?? "factura",
          uuid_fiscal: opts.uuidExistente ?? null,
          pagos: [],
        };
        return jsonRes(wantSingle ? row : [row]);
      }
      return jsonRes([]);
    }
    if (url.pathname === "/rest/v1/rpc/guardar_factura_con_partidas") {
      const body = await req.json();
      rpcCalls.push({ rpc: "guardar_factura_con_partidas", body });
      if (opts.rpcError) {
        return jsonRes({ code: "23514", message: opts.rpcError }, 400);
      }
      return jsonRes({
        ok: true,
        factura_id: body.p_factura_id || FACT_ID,
        tipo_documento: body.p_tipo_documento || opts.tipoExistente || "factura",
        importe: body.p_importe,
        partidas_guardadas: (body.p_partidas || []).length,
      });
    }
    return jsonRes([]);
  });

  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${server.addr.port}`);
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon");
  try {
    await fn({ inserts, updates, rpcCalls });
  } finally {
    if (prevUrl !== undefined) Deno.env.set("SUPABASE_URL", prevUrl); else Deno.env.delete("SUPABASE_URL");
    if (prevKey !== undefined) Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevKey); else Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    if (prevAnon !== undefined) Deno.env.set("SUPABASE_ANON_KEY", prevAnon); else Deno.env.delete("SUPABASE_ANON_KEY");
    await server.shutdown();
  }
}

const HEADERS = {
  authorization: "Bearer test-token",
  "content-type": "application/json",
};

const BASE_FACT = {
  proveedor_id: PROV_ID,
  folio: "NR-100",
  fecha_emision: "2026-12-09",
  dias_credito: 30,
  moneda: "MXN",
  importe: 1000,
};

const PARTIDAS_1000 = [
  { tipo: "concepto", descripcion: "Placa acero", cantidad: 1, precio_unitario: 1000, importe: 1000 },
];

Deno.test("CxP POST /cxp/facturas guarda tipo_documento='nota_remision' sin y con partidas, y rechaza respaldo_nota", async () => {
  await conMockCxpTipo({}, async ({ inserts, rpcCalls }) => {
    // 1. Sin partidas -> nota_remision llega al INSERT
    const rSin = await app.request("/cxp/facturas", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "nota_remision" }),
    });
    assertEquals(rSin.status, 201);
    assertEquals(inserts.length, 1);
    assertEquals(inserts[0].tipo_documento, "nota_remision");

    // 2. Con partidas -> p_tipo_documento='nota_remision' llega al RPC
    const rCon = await app.request("/cxp/facturas", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "nota_remision", partidas: PARTIDAS_1000 }),
    });
    assertEquals(rCon.status, 201);
    assertEquals(rpcCalls.length, 1);
    assertEquals(rpcCalls[0].body.p_tipo_documento, "nota_remision");

    // 3. respaldo_nota en alta -> 400 tipo_documento_invalido (sin y con partidas)
    const rBad1 = await app.request("/cxp/facturas", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "respaldo_nota" }),
    });
    assertEquals(rBad1.status, 400);
    assertEquals((await rBad1.json()).codigo, "tipo_documento_invalido");

    const rBad2 = await app.request("/cxp/facturas", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "respaldo_nota", partidas: PARTIDAS_1000 }),
    });
    assertEquals(rBad2.status, 400);
    assertEquals((await rBad2.json()).codigo, "tipo_documento_invalido");
  });
});

Deno.test("CxP PUT /cxp/facturas/:id cambia tipo factura <-> nota_remision por ambos caminos", async () => {
  // Sin partidas: factura -> nota_remision
  await conMockCxpTipo({ tipoExistente: "factura" }, async ({ updates }) => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ tipo_documento: "nota_remision" }),
    });
    assertEquals(r.status, 200);
    assertEquals(updates[0].tipo_documento, "nota_remision");
  });

  // Sin partidas: nota_remision -> factura (sin respaldos)
  await conMockCxpTipo({ tipoExistente: "nota_remision", tieneRespaldosVigentes: false }, async ({ updates }) => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ tipo_documento: "factura" }),
    });
    assertEquals(r.status, 200);
    assertEquals(updates[0].tipo_documento, "factura");
  });

  // Con partidas: factura -> nota_remision y nota_remision -> factura pasan p_tipo_documento al RPC
  await conMockCxpTipo({ tipoExistente: "factura" }, async ({ rpcCalls }) => {
    const r1 = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "nota_remision", partidas: PARTIDAS_1000 }),
    });
    assertEquals(r1.status, 200);
    assertEquals(rpcCalls[0].body.p_tipo_documento, "nota_remision");

    const r2 = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "factura", partidas: PARTIDAS_1000 }),
    });
    assertEquals(r2.status, 200);
    assertEquals(rpcCalls[1].body.p_tipo_documento, "factura");
  });
});

Deno.test("CxP PUT /cxp/facturas/:id aplica los 3 candados por ambos caminos con código 409", async () => {
  // Candado 1: respaldo_nota -> 409 tipo_documento_respaldo (sin y con partidas)
  await conMockCxpTipo({ tipoExistente: "respaldo_nota" }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ tipo_documento: "factura" }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "tipo_documento_respaldo");
  });
  await conMockCxpTipo({ rpcError: "tipo_documento_respaldo: Una factura de respaldo no puede cambiar de tipo" }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "factura", partidas: PARTIDAS_1000 }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "tipo_documento_respaldo");
  });

  // Candado 2: nota con respaldos -> 409 nota_con_respaldos_tipo (sin y con partidas)
  await conMockCxpTipo({ tipoExistente: "nota_remision", tieneRespaldosVigentes: true }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ tipo_documento: "factura" }),
    });
    assertEquals(r.status, 409);
    const b = await r.json();
    assertEquals(b.codigo, "nota_con_respaldos_tipo");
    assertEquals(b.error, "Desvincula las facturas de respaldo antes de cambiar el tipo");
  });
  await conMockCxpTipo({ rpcError: "nota_con_respaldos_tipo: Desvincula las facturas de respaldo antes de cambiar el tipo" }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "factura", partidas: PARTIDAS_1000 }),
    });
    assertEquals(r.status, 409);
    const b = await r.json();
    assertEquals(b.codigo, "nota_con_respaldos_tipo");
    assertEquals(b.error, "Desvincula las facturas de respaldo antes de cambiar el tipo");
  });

  // Candado 3: factura con XML -> 409 factura_con_xml_tipo (sin y con partidas)
  await conMockCxpTipo({ tipoExistente: "factura", uuidExistente: "AAAA1111-2222-3333-4444-555566667777" }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ tipo_documento: "nota_remision" }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "factura_con_xml_tipo");
  });
  await conMockCxpTipo({ rpcError: "factura_con_xml_tipo: Una factura con XML no puede cambiarse a nota de remisión" }, async () => {
    const r = await app.request(`/cxp/facturas/${FACT_ID}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ ...BASE_FACT, tipo_documento: "nota_remision", partidas: PARTIDAS_1000 }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "factura_con_xml_tipo");
  });
});

Deno.test("CxP función pura de IVA automático: descuentos, tasas 16/8/0, redondeo, cero conceptos y modo al abrir", () => {
  // Base con descuentos
  const conDesc = [
    { tipo: "concepto", importe: 1000 },
    { tipo: "descuento", importe: 150 },
    { tipo: "otro_cargo", importe: 200 },
  ];
  assertEquals(calcularBaseIvaPartidas(conDesc), 850);
  assertEquals(calcularIvaAutomatico(conDesc, 0.16), 136);
  assertEquals(calcularIvaAutomatico(conDesc, 0.08), 68);
  assertEquals(calcularIvaAutomatico(conDesc, 0), 0);
  assertEquals(descripcionIvaPorTasa(0.16), "IVA 16%");
  assertEquals(descripcionIvaPorTasa(0.08), "IVA 8%");
  assertEquals(descripcionIvaPorTasa(0), "IVA 0%");

  // Redondeo: 3 conceptos de 33.33 al 16% = 99.99 * 0.16 = 15.9984 -> 16.00
  const tres = [
    { tipo: "concepto", importe: 33.33 },
    { tipo: "concepto", importe: 33.33 },
    { tipo: "concepto", importe: 33.33 },
  ];
  assertEquals(calcularIvaAutomatico(tres, 0.16), 16);

  // Cero conceptos -> 0
  assertEquals(calcularIvaAutomatico([], 0.16), 0);
  assertEquals(calcularIvaAutomatico([{ tipo: "otro_cargo", importe: 500 }], 0.16), 0);

  // Modo al abrir: XML siempre manual; sin XML coincide +-0.01 -> auto; si difiere -> manual
  const ivaCoincide = { tipo: "impuesto_trasladado", importe: 136.01, tasa_o_cuota: 0.16 };
  const ivaDifiere = { tipo: "impuesto_trasladado", importe: 140, tasa_o_cuota: 0.16 };
  assertEquals(determinarModoIvaAlAbrir(ivaCoincide, [...conDesc, ivaCoincide], true), "manual");
  assertEquals(determinarModoIvaAlAbrir(ivaCoincide, [...conDesc, ivaCoincide], false), "auto");
  assertEquals(determinarModoIvaAlAbrir(ivaDifiere, [...conDesc, ivaDifiere], false), "manual");

  // Recalcular solo toca modo auto, nunca manual
  const mix = [
    { tipo: "concepto", importe: 500 },
    { tipo: "impuesto_trasladado", importe: 0, tasa_o_cuota: 0.16, _ivaModo: "auto" as const },
    { tipo: "impuesto_trasladado", importe: 99.99, tasa_o_cuota: 0.16, _ivaModo: "manual" as const },
  ];
  const recalc = recalcularIvasAutomaticos(mix);
  assertEquals(recalc[1].importe, 80);
  assertEquals(recalc[2].importe, 99.99);
});

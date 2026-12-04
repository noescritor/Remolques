import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const REP_UUID = "11111111-1111-4111-8111-111111111111";
const EQ_UUID = "22222222-2222-4222-8222-222222222222";
const COT_UUID = "33333333-3333-4333-8333-333333333333";

interface MockStore {
  equipos_cliente: Array<Record<string, unknown>>;
  reparacion_tipos: Array<Record<string, unknown>>;
  reparaciones: Array<Record<string, unknown>>;
  reparacion_equipos: Array<Record<string, unknown>>;
  reparacion_cotizaciones: Array<Record<string, unknown>>;
  reparacion_cotizacion_mano_obra: Array<Record<string, unknown>>;
  reparacion_cotizacion_conceptos: Array<Record<string, unknown>>;
  clientes: Array<Record<string, unknown>>;
}

async function conMockReparaciones(
  store: MockStore,
  fn: (rpcs: Array<{ name: string; body: any }>) => Promise<void>,
) {
  const rpcs: Array<{ name: string; body: any }> = [];
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return json({ id: "u-a", email: "u-a@test.local" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-a", rol: "admin" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;
      rpcs.push({ name, body });
      if (name === "crear_reparacion") {
        return json({
          reparacion: { id: REP_UUID, folio: "REP-0001", cliente_id: body.p_cliente_id, estatus: "recibida" },
          trabajos_creados: 2,
        });
      }
      if (name === "cancelar_reparacion") {
        return json({
          ya_cancelada: false,
          reparacion: { id: body.p_reparacion_id, estatus: "cancelada", motivo_cancelacion: body.p_motivo },
        });
      }
      return json({ ok: true });
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.slice("/rest/v1/".length) as keyof MockStore;
      if (req.method === "POST") {
        const body = await req.json();
        const items = Array.isArray(body) ? body : [body];
        const inserted = items.map((x, idx) => ({ id: x.id || `44444444-4444-4444-8444-44444444444${idx}`, ...x }));
        store[table].push(...inserted);
        return json(wantSingle ? inserted[0] : inserted, 201);
      }
      if (req.method === "PATCH") {
        const patch = await req.json();
        const matched = store[table].filter((r) => {
          for (const [k, v] of url.searchParams.entries()) {
            if (v.startsWith("eq.") && String(r[k] ?? "") !== v.slice(3)) return false;
          }
          return true;
        });
        for (const r of matched) Object.assign(r, patch);
        return json(wantSingle ? matched[0] : matched);
      }
      if (req.method === "DELETE") {
        store[table] = store[table].filter((r) => {
          for (const [k, v] of url.searchParams.entries()) {
            if (v.startsWith("eq.") && String(r[k] ?? "") !== v.slice(3)) return true;
          }
          return false;
        });
        return json([]);
      }
      // GET
      let rows = [...(store[table] || [])];
      for (const [k, v] of url.searchParams.entries()) {
        if (k === "select" || k === "order" || k === "limit") continue;
        if (v.startsWith("eq.")) {
          const target = v.slice(3);
          rows = rows.filter((r) => String(r[k] ?? "") === target);
        } else if (v.startsWith("in.(") && v.endsWith(")")) {
          const vals = new Set(v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, "")));
          rows = rows.filter((r) => vals.has(String(r[k] ?? "")));
        }
      }
      return json(wantSingle ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  const addr = server.addr as Deno.NetAddr;
  const prev = {
    url: Deno.env.get("SUPABASE_URL"),
    anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  };
  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${addr.port}`);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  try {
    await fn(rpcs);
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

function makeBaseStore(): MockStore {
  return {
    clientes: [{ id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Fletes Demo" }],
    equipos_cliente: [{ id: EQ_UUID, organizacion_id: ORG_A, cliente_id: "cli-1", tipo: "Remolque", placas: "ABC-12", niv: "NIV1", activo: true }],
    reparacion_tipos: [{ id: "t-1", organizacion_id: ORG_A, nombre: "Alineación", activo: true, orden: 10 }],
    reparaciones: [{
      id: REP_UUID, organizacion_id: ORG_A, folio: "REP-0001", cliente_id: "cli-1",
      fecha_entrada: "2026-12-04", fecha_salida: null, estatus: "recibida",
      es_garantia: false, sin_cobro: false, motivo_sin_cobro: null,
    }],
    reparacion_equipos: [{
      id: "re-1", organizacion_id: ORG_A, reparacion_id: REP_UUID, equipo_cliente_id: EQ_UUID,
      tipo_id: "t-1", trabajo: "Alineación", estatus: "pendiente", orden: 1,
    }],
    reparacion_cotizaciones: [{
      id: COT_UUID, organizacion_id: ORG_A, reparacion_id: REP_UUID, numero: 1, estado: "aprobada",
      utilidad_pct: 30, iva_pct: 16, subtotal_mano_obra: 225, subtotal_materiales: 0, subtotal_servicios: 100,
      utilidad: 97.5, subtotal: 422.5, iva: 67.6, total: 490.1,
    }],
    reparacion_cotizacion_mano_obra: [],
    reparacion_cotizacion_conceptos: [],
  };
}

Deno.test("Rutas /reparaciones: POST pasa todos los campos a crear_reparacion, GET lista/detalle y POST cancelar exige motivo", async () => {
  await conMockReparaciones(makeBaseStore(), async (rpcs) => {
    const resCreate = await app.request("/reparaciones", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        cliente_id: "cli-1",
        fecha_entrada: "2026-12-04",
        es_garantia: true,
        sin_cobro: true,
        motivo_sin_cobro: "Garantía de alineación",
        observacion: "Urgente",
        equipos: [{ equipo_cliente_id: EQ_UUID, trabajos: [{ trabajo: "Alineación" }] }],
      }),
    });
    assertEquals(resCreate.status, 201);
    const rpcCrear = rpcs.find((r) => r.name === "crear_reparacion");
    assertEquals(rpcCrear?.body?.p_es_garantia, true);
    assertEquals(rpcCrear?.body?.p_sin_cobro, true);
    assertEquals(rpcCrear?.body?.p_motivo_sin_cobro, "Garantía de alineación");

    // Fecha invalida -> 400 fecha_invalida
    const resBadFecha = await app.request("/reparaciones", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        cliente_id: "cli-1",
        fecha_entrada: "2026-02-31",
        equipos: [{ equipo_cliente_id: EQ_UUID, trabajos: [{ trabajo: "Alineación" }] }],
      }),
    });
    assertEquals(resBadFecha.status, 400);
    assertEquals((await resBadFecha.json()).codigo, "fecha_invalida");

    // GET /reparaciones?q=ABC-12
    const resList = await app.request("/reparaciones?q=ABC-12", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(resList.status, 200);
    const lista = await resList.json();
    assertEquals(lista.length, 1);
    assertEquals(lista[0].total_vigente, 490.1);

    // POST /reparaciones/:id/cancelar sin motivo -> 400; con motivo -> 200
    const resNoMotivo = await app.request(`/reparaciones/${REP_UUID}/cancelar`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ motivo: "" }),
    });
    assertEquals(resNoMotivo.status, 400);

    const resCancel = await app.request(`/reparaciones/${REP_UUID}/cancelar`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ motivo: "Cliente desistió" }),
    });
    assertEquals(resCancel.status, 200);
    const rpcCan = rpcs.find((r) => r.name === "cancelar_reparacion");
    assertEquals(rpcCan?.body?.p_motivo, "Cliente desistió");
  });
});

Deno.test("Rutas /reparaciones/:id/cotizaciones y /equipos-cliente: recalculo servidor y bloqueo 409 en aprobada", async () => {
  await conMockReparaciones(makeBaseStore(), async () => {
    // PUT sobre cotizacion aprobada -> 409
    const resEditAprob = await app.request(`/reparaciones/${REP_UUID}/cotizaciones/${COT_UUID}`, {
      method: "PUT",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ utilidad_pct: 20, iva_pct: 16, mano_obra: [], conceptos: [] }),
    });
    assertEquals(resEditAprob.status, 409);
    assertEquals((await resEditAprob.json()).codigo, "cotizacion_aprobada_inmutable");

    // POST nueva version -> recalcula en servidor (hoja #105 = 490.10)
    const resNueva = await app.request(`/reparaciones/${REP_UUID}/cotizaciones`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        utilidad_pct: 30,
        iva_pct: 16,
        mano_obra: [{ trabajador: "Operario A", horas: 2, tarifa_hora: 112.5 }],
        conceptos: [{ tipo: "serv", descripcion: "Soldadura", cantidad: 1, precio_unitario: 100 }],
      }),
    });
    assertEquals(resNueva.status, 201);
    const bodyCot = await resNueva.json();
    assertEquals(bodyCot.numero, 2);
    assertEquals(bodyCot.total, 490.1);

    // GET /equipos-cliente?q=ABC
    const resEq = await app.request("/equipos-cliente?q=ABC", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(resEq.status, 200);
    assertEquals((await resEq.json()).length, 1);
  });
});

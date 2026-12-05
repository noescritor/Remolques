import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const ORG_B = "00000000-0000-0000-0000-000000000002";
const REP_UUID = "11111111-1111-4111-8111-111111111111";
const REP_ORGB = "11111111-1111-4111-8111-999999999999";
const EQ_UUID = "22222222-2222-4222-8222-222222222222";
const COT_UUID = "33333333-3333-4333-8333-333333333333";
const NO_EXISTE_UUID = "99999999-9999-4999-8999-999999999999";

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
      if (name === "guardar_cotizacion_reparacion") {
        if (body.p_cotizacion_id === COT_UUID) {
          return json({ message: "cotizacion_aprobada_inmutable: Una cotización aprobada no se puede editar; crea una nueva versión" }, 400);
        }
        const nueva = {
          id: "44444444-4444-4444-8444-444444444441",
          organizacion_id: body.p_org_id,
          reparacion_id: body.p_reparacion_id,
          numero: 2,
          estado: "borrador",
          utilidad_pct: body.p_utilidad_pct,
          iva_pct: body.p_iva_pct,
          subtotal_mano_obra: body.p_subtotal_mano_obra,
          subtotal_materiales: body.p_subtotal_materiales,
          subtotal_servicios: body.p_subtotal_servicios,
          utilidad: body.p_utilidad,
          subtotal: body.p_subtotal,
          iva: body.p_iva,
          total: body.p_total,
          notas: body.p_notas,
          valida_hasta: body.p_valida_hasta,
        };
        store.reparacion_cotizaciones.push(nueva);
        for (const m of body.p_mano_obra || []) {
          store.reparacion_cotizacion_mano_obra.push({ id: "mo-1", organizacion_id: body.p_org_id, cotizacion_id: nueva.id, ...m });
        }
        for (const c of body.p_conceptos || []) {
          store.reparacion_cotizacion_conceptos.push({ id: "co-1", organizacion_id: body.p_org_id, cotizacion_id: nueva.id, ...c });
        }
        return json(nueva);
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
        if (wantSingle) {
          if (matched.length === 0) return json({ code: "PGRST116", message: "0 rows" }, 406);
          return json(matched[0]);
        }
        return json(matched);
      }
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
      if (wantSingle) {
        if (rows.length === 0) return json({ code: "PGRST116", message: "0 rows" }, 406);
        return json(rows[0]);
      }
      return json(rows);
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
    clientes: [
      { id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Fletes Demo" },
      { id: "cli-b", organizacion_id: ORG_B, nombre_razon_social: "Ajeno SA" },
    ],
    equipos_cliente: [{ id: EQ_UUID, organizacion_id: ORG_A, cliente_id: "cli-1", tipo: "Remolque", placas: "ABC-12", niv: "NIV1", activo: true }],
    reparacion_tipos: [{ id: "t-1", organizacion_id: ORG_A, nombre: "Alineación", activo: true, orden: 10 }],
    reparaciones: [
      {
        id: REP_UUID, organizacion_id: ORG_A, folio: "REP-0001", cliente_id: "cli-1",
        fecha_entrada: "2026-12-04", fecha_salida: null, estatus: "recibida",
        es_garantia: false, sin_cobro: false, motivo_sin_cobro: null,
      },
      // D4: reparacion de otra organizacion
      {
        id: REP_ORGB, organizacion_id: ORG_B, folio: "REP-OTRA", cliente_id: "cli-b",
        fecha_entrada: "2026-12-04", fecha_salida: null, estatus: "recibida",
        es_garantia: false, sin_cobro: false, motivo_sin_cobro: null,
      },
    ],
    reparacion_equipos: [{
      id: "re-1", organizacion_id: ORG_A, reparacion_id: REP_UUID, equipo_cliente_id: EQ_UUID,
      tipo_id: "t-1", trabajo: "Alineación", estatus: "pendiente", orden: 1,
    }],
    reparacion_cotizaciones: [
      {
        id: COT_UUID, organizacion_id: ORG_A, reparacion_id: REP_UUID, numero: 1, estado: "aprobada",
        utilidad_pct: 30, iva_pct: 16, subtotal_mano_obra: 225, subtotal_materiales: 0, subtotal_servicios: 100,
        utilidad: 97.5, subtotal: 422.5, iva: 67.6, total: 490.1,
      },
      {
        id: "33333333-3333-4333-8333-999999999999", organizacion_id: ORG_B, reparacion_id: REP_ORGB, numero: 1, estado: "borrador",
        utilidad_pct: 30, iva_pct: 16, subtotal_mano_obra: 100, subtotal_materiales: 0, subtotal_servicios: 0,
        utilidad: 30, subtotal: 130, iva: 20.8, total: 150.8,
      },
    ],
    reparacion_cotizacion_mano_obra: [],
    reparacion_cotizacion_conceptos: [],
  };
}

Deno.test("Rutas /reparaciones (D4 + validaciones): lista/detalle/cotizaciones excluyen otra org, POST pasa campos a RPC", async () => {
  await conMockReparaciones(makeBaseStore(), async (rpcs) => {
    // D4: GET /reparaciones NO devuelve REP_ORGB
    const resTodas = await app.request("/reparaciones", { headers: { Authorization: "Bearer tok-a" } });
    assertEquals(resTodas.status, 200);
    const todas = await resTodas.json();
    assertEquals(todas.length, 1);
    assertEquals(todas[0].id, REP_UUID);

    // D4: GET /reparaciones/:id de otra org -> 404
    const resDetAjena = await app.request(`/reparaciones/${REP_ORGB}`, { headers: { Authorization: "Bearer tok-a" } });
    assertEquals(resDetAjena.status, 404);

    // D4: GET /reparaciones/:id/cotizaciones de otra org -> []
    const resCotAjena = await app.request(`/reparaciones/${REP_ORGB}/cotizaciones`, { headers: { Authorization: "Bearer tok-a" } });
    assertEquals(resCotAjena.status, 200);
    assertEquals((await resCotAjena.json()).length, 0);

    // POST /reparaciones pasa todos los campos a crear_reparacion
    const resCreate = await app.request("/reparaciones", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        cliente_id: "cli-1",
        fecha_entrada: "2026-12-04",
        es_garantia: true,
        sin_cobro: true,
        motivo_sin_cobro: "Garantía de alineación",
        equipos: [{ equipo_cliente_id: EQ_UUID, trabajos: [{ trabajo: "Alineación" }] }],
      }),
    });
    assertEquals(resCreate.status, 201);
    const rpcCrear = rpcs.find((r) => r.name === "crear_reparacion");
    assertEquals(rpcCrear?.body?.p_es_garantia, true);
    assertEquals(rpcCrear?.body?.p_motivo_sin_cobro, "Garantía de alineación");

    // POST /reparaciones/:id/cancelar con motivo
    const resCancel = await app.request(`/reparaciones/${REP_UUID}/cancelar`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ motivo: "Cliente desistió" }),
    });
    assertEquals(resCancel.status, 200);
  });
});

Deno.test("Rutas cotizaciones (D1 + D2) y N1 (404 en PUT inexistente)", async () => {
  await conMockReparaciones(makeBaseStore(), async (rpcs) => {
    // PUT sobre cotizacion aprobada -> 409 desde RPC
    const resEditAprob = await app.request(`/reparaciones/${REP_UUID}/cotizaciones/${COT_UUID}`, {
      method: "PUT",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ utilidad_pct: 20, iva_pct: 16, mano_obra: [], conceptos: [] }),
    });
    assertEquals(resEditAprob.status, 409);
    assertEquals((await resEditAprob.json()).codigo, "cotizacion_aprobada_inmutable");

    // D2: 1.333 horas y precio 10.555 llegan normalizados a la RPC (1.33 y 10.56)
    const resNueva = await app.request(`/reparaciones/${REP_UUID}/cotizaciones`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        utilidad_pct: 30,
        iva_pct: 16,
        mano_obra: [{ trabajador: "Operario A", horas: 1.333, tarifa_hora: 100 }],
        conceptos: [{ tipo: "pza", descripcion: "Tornillo", cantidad: 1, precio_unitario: 10.555 }],
      }),
    });
    assertEquals(resNueva.status, 201);
    const rpcGuardar = rpcs.find((r) => r.name === "guardar_cotizacion_reparacion" && r.body.p_cotizacion_id === null);
    assertEquals(rpcGuardar?.body?.p_mano_obra[0].horas, 1.33);
    assertEquals(rpcGuardar?.body?.p_conceptos[0].precio_unitario, 10.56);

    // D2: 0.004 horas -> 400 horas_invalidas; cantidad 123456789 -> 400 numero_fuera_de_rango
    const res004 = await app.request(`/reparaciones/${REP_UUID}/cotizaciones`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        utilidad_pct: 30, iva_pct: 16,
        mano_obra: [{ trabajador: "Operario A", horas: 0.004, tarifa_hora: 100000 }],
        conceptos: [],
      }),
    });
    assertEquals(res004.status, 400);
    assertEquals((await res004.json()).codigo, "horas_invalidas");

    const resOverflow = await app.request(`/reparaciones/${REP_UUID}/cotizaciones`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        utilidad_pct: 30, iva_pct: 16,
        mano_obra: [],
        conceptos: [{ tipo: "pza", descripcion: "Enorme", cantidad: 123456789, precio_unitario: 1 }],
      }),
    });
    assertEquals(resOverflow.status, 400);
    assertEquals((await resOverflow.json()).codigo, "numero_fuera_de_rango");

    // N1: PUT /equipos-cliente/:id y PUT /reparacion-tipos/:id inexistentes -> 404 (no 500)
    const resEq404 = await app.request(`/equipos-cliente/${NO_EXISTE_UUID}`, {
      method: "PUT",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ activo: false }),
    });
    assertEquals(resEq404.status, 404);
    assertEquals((await resEq404.json()).codigo, "equipo_no_encontrado");

    const resTip404 = await app.request(`/reparacion-tipos/${NO_EXISTE_UUID}`, {
      method: "PUT",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ nombre: "Inexistente" }),
    });
    assertEquals(resTip404.status, 404);
    assertEquals((await resTip404.json()).codigo, "tipo_no_encontrado");
  });
});

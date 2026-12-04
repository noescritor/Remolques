import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const SEG_UUID = "11111111-1111-4111-8111-111111111111";

interface MockData {
  v_cartera_cotizacion?: Array<Record<string, unknown>>;
  v_cartera_parcialidades?: Array<Record<string, unknown>>;
  clientes?: Array<Record<string, unknown>>;
  cobranza_seguimientos?: Array<Record<string, unknown>>;
  cotizaciones?: Array<Record<string, unknown>>;
  pagos?: Array<Record<string, unknown>>;
  ordenes_trabajo?: Array<Record<string, unknown>>;
}

async function conMockCartera(
  data: MockData,
  fn: (rpcs: Array<{ name: string; body: any }>) => Promise<void>,
) {
  const rpcs: Array<{ name: string; body: any }> = [];
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });

    if (url.pathname === "/auth/v1/user") return json({ id: "u-a", email: "u-a@test.local" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-a", rol: "admin" };
      const single = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");
      return json(single ? row : [row]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;
      rpcs.push({ name, body });
      if (name === "registrar_seguimiento_cobranza") {
        return json({ id: SEG_UUID, cliente_id: body.p_cliente_id, medio: body.p_medio, resultado: body.p_resultado, estado: "vigente" });
      }
      if (name === "anular_seguimiento_cobranza") {
        return json({ ya_anulado: false, seguimiento: { id: body.p_seguimiento_id, estado: "anulado", motivo_anulacion: body.p_motivo } });
      }
      return json({ ok: true });
    }
    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.slice("/rest/v1/".length) as keyof MockData;
      let rows = [...(data[table] || [])];
      for (const [k, v] of url.searchParams.entries()) {
        if (k === "select" || k === "order") continue;
        if (v.startsWith("eq.")) {
          const target = v.slice(3);
          rows = rows.filter((r) => String(r[k] ?? "") === target);
        } else if (v.startsWith("neq.")) {
          const target = v.slice(4);
          rows = rows.filter((r) => String(r[k] ?? "") !== target);
        } else if (v === "is.null") {
          rows = rows.filter((r) => r[k] === null || r[k] === undefined);
        } else if (v.startsWith("in.(") && v.endsWith(")")) {
          const vals = new Set(v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, "")));
          rows = rows.filter((r) => vals.has(String(r[k] ?? "")));
        }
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

const SAMPLE_DATA: MockData = {
  v_cartera_cotizacion: [
    {
      cotizacion_id: "cot-1", organizacion_id: ORG_A, cliente_id: "cli-1", folio: "F-01", estado: "Aprobada",
      total: 100000, cobrado: 20000, saldo: 80000, vencido: 30000, por_vencer: 50000, sin_fecha: 0,
      bucket_1_30: 30000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
      parcialidad_mas_vieja: "2026-11-15", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 50,
      anomalia_plan_excede_saldo: false, origen: "cotizacion",
    },
    {
      cotizacion_id: "cot-2", organizacion_id: ORG_A, cliente_id: "cli-2", folio: "F-02", estado: "Aprobada",
      total: 40000, cobrado: 0, saldo: 40000, vencido: 0, por_vencer: 0, sin_fecha: 40000,
      bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
      parcialidad_mas_vieja: null, fecha_aprobacion_ref: "2026-11-10", dias_desde_aprobacion: 20,
      anomalia_plan_excede_saldo: false, origen: "cotizacion",
    },
  ],
  v_cartera_parcialidades: [],
  clientes: [
    { id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Alpha Transportes" },
    { id: "cli-2", organizacion_id: ORG_A, nombre_razon_social: "Beta Logistica" },
  ],
  cobranza_seguimientos: [],
  cotizaciones: [
    { id: "cot-1", organizacion_id: ORG_A, cliente_id: "cli-1", estado: "Aprobada" },
    { id: "cot-2", organizacion_id: ORG_A, cliente_id: "cli-2", estado: "Aprobada" },
    { id: "cot-sin-cli", organizacion_id: ORG_A, cliente_id: null, estado: "Aprobada" },
  ],
  pagos: [],
  ordenes_trabajo: [],
};

Deno.test("Ruta GET /cartera?solo_vencidos=1&q=&bucket= y GET /cartera/resumen", async () => {
  await conMockCartera(SAMPLE_DATA, async () => {
    const res = await app.request("/cartera?solo_vencidos=1&q=alpha&bucket=1_30", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.clientes.length, 1);
    assertEquals(body.clientes[0].cliente_id, "cli-1");
    assertEquals(body.resumen.cotizaciones_sin_cliente, 1);

    const resResumen = await app.request("/cartera/resumen", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(resResumen.status, 200);
    const bodyRes = await resResumen.json();
    assertEquals(bodyRes.clientes_con_vencido, 1);
    assertEquals(bodyRes.total_vencido, 30000);
    assertEquals(bodyRes.cotizaciones_sin_cliente, 1);
  });
});

Deno.test("Ruta GET /cartera/cliente/:clienteId", async () => {
  await conMockCartera(SAMPLE_DATA, async () => {
    const res = await app.request("/cartera/cliente/cli-1", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.cliente.id, "cli-1");
    assertEquals(body.cotizaciones.length, 1);
    assertEquals(body.resumen.vencido, 30000);

    const res404 = await app.request("/cartera/cliente/cli-inexistente", {
      headers: { Authorization: "Bearer tok-a" },
    });
    assertEquals(res404.status, 404);
  });
});

Deno.test("Ruta POST /cobranza/seguimientos: valido -> 201 y fechas invalidas -> 400 fecha_invalida", async () => {
  await conMockCartera(SAMPLE_DATA, async (rpcs) => {
    // Valido
    const resOk = await app.request("/cobranza/seguimientos", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({
        cliente_id: "cli-1",
        fecha_contacto: "2026-12-03T15:00:00Z",
        medio: "llamada",
        resultado: "promesa_pago",
        promesa_fecha: "2026-12-10",
        promesa_monto: 15000,
      }),
    });
    assertEquals(resOk.status, 201);
    assertEquals(rpcs.filter((r) => r.name === "registrar_seguimiento_cobranza").length, 1);

    // Fechas invalidas ("hola" y "2026-02-31") -> 400 sin llamar RPC
    for (const bad of ["hola", "2026-02-31"]) {
      const resBad = await app.request("/cobranza/seguimientos", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
        body: JSON.stringify({
          cliente_id: "cli-1",
          medio: "llamada",
          resultado: "promesa_pago",
          promesa_fecha: bad,
          promesa_monto: 15000,
        }),
      });
      assertEquals(resBad.status, 400);
      const errBody = await resBad.json();
      assertEquals(errBody.codigo, "fecha_invalida");
    }
    assertEquals(rpcs.filter((r) => r.name === "registrar_seguimiento_cobranza").length, 1);
  });
});

Deno.test("Ruta POST /cobranza/seguimientos/:id/anular: valido -> 200 y UUID invalido -> 400", async () => {
  await conMockCartera(SAMPLE_DATA, async (rpcs) => {
    const resOk = await app.request(`/cobranza/seguimientos/${SEG_UUID}/anular`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ motivo: "Captura duplicada" }),
    });
    assertEquals(resOk.status, 200);
    const rpc = rpcs.find((r) => r.name === "anular_seguimiento_cobranza");
    assertEquals(rpc?.body?.p_motivo, "Captura duplicada");

    const resBad = await app.request("/cobranza/seguimientos/no-es-uuid/anular", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-a" },
      body: JSON.stringify({ motivo: "Error" }),
    });
    assertEquals(resBad.status, 400);
    const errBody = await resBad.json();
    assertEquals(errBody.codigo, "uuid_invalido");
  });
});

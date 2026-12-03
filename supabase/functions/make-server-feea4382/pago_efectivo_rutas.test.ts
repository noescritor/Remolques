import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

// Prueba de la RUTA real POST /cxp/facturas/:id/pagos (no solo del motor):
// la ruta arma su propio payload y antes descartaba recibido_por (hotfix 2026-12-03).

const ORG_A = "00000000-0000-0000-0000-000000000001";

async function conMockRpc(fn: (rpcs: Array<{ name: string; body: any }>) => Promise<void>) {
  const rpcs: Array<{ name: string; body: any }> = [];
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

    if (url.pathname === "/auth/v1/user") return json({ id: "u-a", email: "u-a@test.local" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-a", rol: "admin" };
      const single = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");
      return json(single ? row : [row]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      rpcs.push({ name, body: txt ? JSON.parse(txt) : null });
      return json({ exito: true, pago_id: "pago-1" });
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

const pagoEfectivo = (extra: Record<string, unknown> = {}) => ({
  fecha_pago: "2026-12-03",
  monto: 100,
  metodo_pago: "Efectivo",
  referencia: "REC-1",
  complemento_pago: "",
  notas: "",
  ...extra,
});

Deno.test("Ruta POST /cxp/facturas/:id/pagos: en efectivo pasa recibido_por hasta la RPC", async () => {
  await conMockRpc(async (rpcs) => {
    const res = await app.request("/cxp/facturas/fac-1/pagos", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify(pagoEfectivo({ recibido_por: "Angel" })),
    });
    assertEquals(res.status, 201, await res.clone().text());
    const rpc = rpcs.find((r) => r.name === "registrar_pago_factura");
    assertEquals(rpc?.body?.p_recibido_por, "Angel");
  });
});

Deno.test("Ruta POST /cxp/facturas/:id/pagos: en efectivo sin recibido_por responde 400 y no llama la RPC", async () => {
  await conMockRpc(async (rpcs) => {
    const res = await app.request("/cxp/facturas/fac-1/pagos", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify(pagoEfectivo()),
    });
    assertEquals(res.status, 400);
    assertStringIncludes(await res.text(), "quién recibió el dinero");
    assertEquals(rpcs.filter((r) => r.name === "registrar_pago_factura").length, 0);
  });
});

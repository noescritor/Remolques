import { assertEquals, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const ORG_OTRA = "00000000-0000-0000-0000-0000000000bb";

interface Opciones {
  rol?: string;
  rpcStatus?: number;
  rpcBody?: unknown;
}

async function conMockPrecios(
  opts: Opciones,
  fn: (rpcs: Array<{ name: string; body: any }>) => Promise<void>,
) {
  const rpcs: Array<{ name: string; body: any }> = [];
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (payload: unknown, status = 200) =>
      new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });

    if (url.pathname === "/auth/v1/user") return json({ id: "u-a", email: "u-a@test.local" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-a", rol: opts.rol ?? "admin" };
      const single = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");
      return json(single ? row : [row]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      rpcs.push({ name, body: txt ? JSON.parse(txt) : null });
      if (name === "recalcular_precios_venta") {
        return json(opts.rpcBody ?? 7, opts.rpcStatus ?? 200);
      }
      return json(null);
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
    for (const [k, v] of [
      ["SUPABASE_URL", prev.url],
      ["SUPABASE_ANON_KEY", prev.anon],
      ["SUPABASE_SERVICE_ROLE_KEY", prev.service],
    ] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

const post = (body?: unknown) => ({
  method: "POST",
  headers: { Authorization: "Bearer tok-ok", "Content-Type": "application/json" },
  body: JSON.stringify(body ?? {}),
});

Deno.test("Ruta real: POST /catalogo-costos/recalcular-precios-venta usa la organización del contexto, nunca la del cuerpo", async () => {
  await conMockPrecios({ rpcBody: 7 }, async (rpcs) => {
    const res = await app.request("/catalogo-costos/recalcular-precios-venta", post({ p_org: ORG_OTRA, organizacion_id: ORG_OTRA }));
    assertEquals(res.status, 200);
    assertEquals(await res.json(), { actualizados: 7 });
    const llamadas = rpcs.filter((r) => r.name === "recalcular_precios_venta");
    assertEquals(llamadas.length, 1);
    assertEquals(llamadas[0].body, { p_org: ORG_A });
  });
});

Deno.test("Ruta real: recalcular-precios-venta rechaza con 403 a quien no es admin/propietario y no llama la RPC", async () => {
  await conMockPrecios({ rol: "usuario" }, async (rpcs) => {
    const res = await app.request("/catalogo-costos/recalcular-precios-venta", post());
    assertEquals(res.status, 403);
    const body = await res.json();
    assertEquals(body.error, "No tienes permiso para editar costos");
    assertEquals(rpcs.filter((r) => r.name === "recalcular_precios_venta").length, 0);
  });
});

Deno.test("Ruta real: recalcular-precios-venta mapea el error de la RPC a 500 con mensaje en español", async () => {
  await conMockPrecios({ rpcStatus: 400, rpcBody: { message: "falla interna", code: "XX000" } }, async () => {
    const res = await app.request("/catalogo-costos/recalcular-precios-venta", post());
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(body.error, "No se pudieron recalcular los precios.");
    assertEquals(body.codigo, "recalculo_fallido");
    assert(!String(body.error).includes("falla interna"));
  });
});

Deno.test("Ruta real: PUT /catalogo-costos/parametros valida margen_venta_pct (400 con valor fuera de rango)", async () => {
  await conMockPrecios({}, async () => {
    for (const malo of [{ general: 11 }, { general: -0.1 }, { general: "0.35" }, {}]) {
      const res = await app.request("/catalogo-costos/parametros", {
        method: "PUT",
        headers: { Authorization: "Bearer tok-ok", "Content-Type": "application/json" },
        body: JSON.stringify({ margen_venta_pct: malo }),
      });
      assertEquals(res.status, 400, JSON.stringify(malo));
    }
  });
});

import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG = "00000000-0000-0000-0000-000000000001";

function crearMockRutasAcero() {
  const ultimosPayloadsProveedor: any[] = [];
  const tablas: Record<string, any[]> = {
    proveedores: [
      { id: "p-acero", organizacion_id: ORG, nombre: "Aceros del Centro", rfc: "ADC010101AAA", es_acero: true, activo: true },
    ],
    facturas_proveedor: [
      { id: "f-1", organizacion_id: ORG, proveedor_id: "p-acero", folio: "F-RIEL", fecha_emision: "2026-01-31", moneda: "MXN", importe: 21390.4, estado: "abierta", tipo_documento: "factura", nota_remision_id: null },
    ],
    factura_proveedor_partidas: [
      { id: "pt-1", organizacion_id: ORG, factura_id: "f-1", tipo: "concepto", descripcion: "RIELES", cantidad: 420, precio_unitario: 42, importe: 17640, clave_unidad: "KGM", orden: 1 },
      { id: "pt-2", organizacion_id: ORG, factura_id: "f-1", tipo: "concepto", descripcion: "FLETE", cantidad: 1, precio_unitario: 800, importe: 800, clave_unidad: "E48", orden: 2 },
    ],
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const accept = req.headers.get("accept") || "";
    const isSingle = accept.includes("application/vnd.pgrst.object+json");

    if (pathname === "/auth/v1/user") {
      return new Response(JSON.stringify({ id: "u-ac-1", email: "contadora@leolca.mx" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG, usuario_id: "u-ac-1", rol: "admin" };
      return new Response(JSON.stringify(isSingle ? row : [row]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/rest/v1/proveedores" && (req.method === "POST" || req.method === "PATCH")) {
      const body = await req.json();
      ultimosPayloadsProveedor.push({ method: req.method, body });
      const saved = { id: "p-nuevo", organizacion_id: ORG, ...body };
      return new Response(JSON.stringify(isSingle ? saved : [saved]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname.startsWith("/rest/v1/")) {
      const table = pathname.slice("/rest/v1/".length);
      let rows = [...(tablas[table] || [])];
      for (const [k, v] of url.searchParams.entries()) {
        if (k === "select" || k === "order" || k === "offset" || k === "limit") continue;
        if (v.startsWith("eq.")) {
          const raw = v.slice(3);
          const expected = raw === "true" ? true : raw === "false" ? false : raw;
          rows = rows.filter((r) => r[k] === expected);
        } else if (v.startsWith("neq.")) {
          rows = rows.filter((r) => r[k] !== v.slice(4));
        } else if (v.startsWith("gte.")) {
          const val = v.slice(4).slice(0, 10);
          rows = rows.filter((r) => String(r[k] || "").slice(0, 10) >= val);
        } else if (v.startsWith("lte.")) {
          const val = v.slice(4).slice(0, 10);
          rows = rows.filter((r) => String(r[k] || "").slice(0, 10) <= val);
        } else if (v.startsWith("in.(") && v.endsWith(")")) {
          const set = new Set(v.slice(4, -1).split(","));
          rows = rows.filter((r) => set.has(String(r[k])));
        }
      }
      return new Response(JSON.stringify(isSingle ? rows[0] ?? null : rows), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const addr = server.addr as Deno.NetAddr;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}`, ultimosPayloadsProveedor };
}

async function conMockAcero(fn: (ultimos: any[]) => Promise<void>) {
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const { server, baseUrl, ultimosPayloadsProveedor } = crearMockRutasAcero();
  Deno.env.set("SUPABASE_URL", baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    await fn(ultimosPayloadsProveedor);
  } finally {
    await server.shutdown();
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevService === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevService);
  }
}

Deno.test("Ruta real: GET /cxp/acero/kilos recibe desde/hasta y devuelve columnas de kilos y precios", async () => {
  await conMockAcero(async () => {
    const res = await app.request("/cxp/acero/kilos?desde=2026-01&hasta=2026-12", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.rango.desde_mes, "2026-01");
    assertEquals(body.rango.hasta_mes, "2026-12");
    assertEquals(body.totales.kilos_totales, 420);
    assertEquals(body.totales.por_moneda.MXN.importe_acero, 17640);
    assertEquals(body.totales.por_moneda.MXN.otros_cargos, 800);
    assertEquals(body.totales.por_moneda.MXN.precio_sin_cargos, 42);
    assertEquals(body.totales.por_moneda.MXN.precio_con_cargos, 43.9);
    assertEquals(body.meses[0].mes, "2026-01");
  });
});

Deno.test("Ruta real: POST /proveedores y PUT /proveedores/:id conservan es_acero: true hasta la base", async () => {
  await conMockAcero(async (ultimos) => {
    const resPost = await app.request("/proveedores", {
      method: "POST",
      headers: {
        Authorization: "Bearer tok-ok",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ nombre: "Aceros Prueba", es_acero: true }),
    });
    assertEquals(resPost.status, 200);
    const bodyPost = await resPost.json();
    assertEquals(bodyPost.es_acero, true);
    assertEquals(ultimos[0].body.es_acero, true);

    const resPut = await app.request("/proveedores/p-acero", {
      method: "PUT",
      headers: {
        Authorization: "Bearer tok-ok",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ es_acero: true }),
    });
    assertEquals(resPut.status, 200);
    assertEquals(ultimos[1].body.es_acero, true);
  });
});

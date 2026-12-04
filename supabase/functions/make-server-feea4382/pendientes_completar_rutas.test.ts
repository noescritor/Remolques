import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";

function iniciarMockPendientes(opts: {
  ordenes?: any[];
  productos?: any[];
  proyectos?: any[];
  fallarTabla?: string;
}) {
  const ordenes = opts.ordenes ?? [];
  const productos = opts.productos ?? [];
  const proyectos = opts.proyectos ?? [];

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const accept = req.headers.get("accept") || "";
    const isSingle = accept.includes("application/vnd.pgrst.object+json");

    if (pathname === "/auth/v1/user") {
      return new Response(JSON.stringify({ id: "u-test-1", email: "test@leolca.mx" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-test-1", rol: "admin" };
      return new Response(JSON.stringify(isSingle ? row : [row]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (
      pathname === "/rest/v1/ordenes_trabajo" ||
      pathname === "/rest/v1/productos" ||
      pathname === "/rest/v1/proyectos_pedido"
    ) {
      const table = pathname.slice("/rest/v1/".length);
      if (opts.fallarTabla === table) {
        return new Response(JSON.stringify({ message: `Fallo BD en ${table}` }), {
          status: 500,
          headers: { "content-type": "application/json" },
        });
      }

      let from = 0;
      let to = 999;
      const offsetParam = url.searchParams.get("offset");
      const limitParam = url.searchParams.get("limit");
      if (offsetParam !== null || limitParam !== null) {
        from = Number(offsetParam) || 0;
        const limit = Number(limitParam) || 1000;
        to = from + limit - 1;
      } else {
        const rangeHeader = req.headers.get("range") || "0-999";
        const [fromStr, toStr] = rangeHeader.replace(/^items=/i, "").split("-");
        from = Number(fromStr) || 0;
        to = Number(toStr) || 999;
      }

      const src =
        table === "ordenes_trabajo"
          ? ordenes
          : table === "proyectos_pedido"
            ? proyectos
            : productos;
      const orgParam = (url.searchParams.get("organizacion_id") || "").replace(/^eq\./, "");
      const cancParam = url.searchParams.get("cancelada_el") || "";
      const estadoParam = (url.searchParams.get("estado") || "").replace(/^eq\./, "");
      const nombreParam = url.searchParams.get("nombre") || "";

      const filtered = src.filter((row: any) => {
        if (orgParam && row.organizacion_id !== orgParam) return false;
        if (cancParam === "is.null" && row.cancelada_el !== null && row.cancelada_el !== undefined) {
          return false;
        }
        if (estadoParam && row.estado !== estadoParam) return false;
        if (nombreParam.startsWith("ilike.")) {
          const needle = nombreParam.slice("ilike.".length).replace(/\*/g, "").replace(/%/g, "").toLowerCase();
          if (!String(row.nombre ?? "").toLowerCase().includes(needle)) return false;
        }
        return true;
      });

      const slice = filtered.slice(from, to + 1);
      return new Response(JSON.stringify(slice), {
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
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function conMock(
  opts: { ordenes?: any[]; productos?: any[]; proyectos?: any[]; fallarTabla?: string },
  fn: () => Promise<void>,
) {
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const { server, baseUrl } = iniciarMockPendientes(opts);
  Deno.env.set("SUPABASE_URL", baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    await fn();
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

Deno.test("Ruta GET /pendientes-completar: pagina >1000 filas y excluye cancelados", async () => {
  const ordenes: any[] = [];
  for (let i = 1; i <= 1050; i++) {
    ordenes.push({
      id: `ot-${i}`,
      organizacion_id: ORG_A,
      nomenclatura_id: `${i}-INV011126-1`,
      etiqueta: i <= 1005 ? `Eq ${i} · POR CONFIRMAR` : `Eq ${i}`,
      modelo: i <= 10 ? null : "40FT",
      estado: "Pendiente",
      origen: "manual",
      cliente_id: i <= 5 ? null : "cli-1",
      fecha_pedido: "2026-11-01",
      fecha_compromiso: "2026-12-01",
      cancelada_el: null,
    });
  }
  ordenes.push({
    id: "ot-canc",
    organizacion_id: ORG_A,
    nomenclatura_id: "9999-INV011126-1",
    etiqueta: "Cancelado · POR CONFIRMAR",
    modelo: null,
    estado: "Pendiente",
    origen: "manual",
    cliente_id: null,
    fecha_pedido: null,
    fecha_compromiso: null,
    cancelada_el: "2026-11-27T00:00:00Z",
  });

  const proyectos = [
    {
      id: "pry-1",
      organizacion_id: ORG_A,
      folio: "PRY-0008",
      nombre: "CLIENTE SIN FECHA · POR CONFIRMAR",
      estado: "activo",
      origen: "carga_inicial",
      cliente_id: "cli-1",
      fecha_pedido: null,
      cliente: { id: "cli-1", nombre_razon_social: "CLIENTE SIN FECHA" },
    },
    {
      id: "pry-2",
      organizacion_id: ORG_A,
      folio: "PRY-0009",
      nombre: "CLIENTE CON FECHA",
      estado: "activo",
      origen: "carga_inicial",
      cliente_id: "cli-1",
      fecha_pedido: "2026-11-01",
    },
  ];

  await conMock({ ordenes, productos: [{ id: "p1", organizacion_id: ORG_A, nombre: "Acero", costo: null }], proyectos }, async () => {
    const res = await app.request("/pendientes-completar", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.contadores.proyectos_por_confirmar, 1);
    assertEquals(body.secciones.proyectos_por_confirmar[0].folio, "PRY-0008");
    assertEquals(body.contadores.por_confirmar, 1005);
    assertEquals(body.contadores.sin_cliente, 5);
    assertEquals(body.contadores.sin_modelo_medida, 10);
    assertEquals(body.contadores.productos_sin_costo, 1);
  });
});

Deno.test("Ruta GET /pendientes-completar: si falla una consulta devuelve 500 y nunca sin pendientes", async () => {
  await conMock({ fallarTabla: "productos" }, async () => {
    const res = await app.request("/pendientes-completar", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(typeof body.error, "string");
  });

  await conMock({ fallarTabla: "proyectos_pedido" }, async () => {
    const res = await app.request("/pendientes-completar", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(typeof body.error, "string");
  });
});

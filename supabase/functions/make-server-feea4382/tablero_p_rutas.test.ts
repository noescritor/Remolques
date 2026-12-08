import { assertEquals, assertRejects } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import {
  obtenerPorEntrarMotor,
  cambiarEtapaOrdenMotor,
  mapearErrorEtapa,
  TableroEtapaError,
} from "./motor/tablero_produccion.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const LIN_PLAT = "22220001-0000-4000-8000-000000000001";
const ORD_1 = "33330001-0000-4000-8000-000000000001";
const ORD_2 = "33330002-0000-4000-8000-000000000002";

const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-tablero-p" };

// ── Pruebas unitarias de mapeo de errores y paginación >1000 ────────────────

Deno.test("mapearErrorEtapa traduce códigos RPC a HTTP y español sin filtrar SQL crudo", () => {
  const eAv = mapearErrorEtapa({ message: "orden_con_avance: detalle interno" });
  assertEquals(eAv.status, 409);
  assertEquals(eAv.codigo, "orden_con_avance");

  const eCanc = mapearErrorEtapa({ message: "orden_cancelada: detalle" });
  assertEquals(eCanc.status, 409);
  assertEquals(eCanc.codigo, "orden_cancelada");

  const eInv = mapearErrorEtapa({ message: "etapa_invalida: xxx" });
  assertEquals(eInv.status, 400);
  assertEquals(eInv.codigo, "etapa_invalida");

  const eRaw = mapearErrorEtapa({ message: "ERROR: syntax error at or near SELECT" });
  assertEquals(eRaw.status, 500);
  assertEquals(eRaw.codigo, "error_interno");
  assertEquals(eRaw.message.includes("SELECT"), false);
});

Deno.test("obtenerPorEntrarMotor pagina automáticamente cuando hay más de 1,000 filas", async () => {
  const rangos: Array<[number, number]> = [];
  const makeRow = (i: number) => ({
    id: `ord-${i}`,
    nomenclatura_id: `01-CLI-${i}`,
    etiqueta: `EQ-${i}`,
    cliente_id: null,
    cotizacion_id: null,
    proyecto_id: "pry-1",
    modelo: "Plataforma 40",
    tipo_equipo: "01",
    origen: "manual",
    fecha_compromiso: "2026-12-20",
    fecha_pedido: "2026-12-01",
    material_faltante: null,
    estado: "Pendiente",
    etapa: "por_entrar",
    created_at: "2026-12-01T10:00:00Z",
    cliente: { id: "c1", nombre_razon_social: "Cliente Uno", nombre_contacto: null },
    proyecto: { id: "pry-1", folio: "PRY-0001", nombre: "Pedido Uno" },
    cotizacion: null,
  });

  const mockSupabase: any = {
    from: (table: string) => {
      if (table === "lineas_producto") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: LIN_PLAT, clave: "plataforma", nombre: "Plataforma" }, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "ordenes_trabajo") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          is: () => chain,
          neq: () => chain,
          order: () => chain,
          range: (from: number, to: number) => {
            rangos.push([from, to]);
            if (from === 0) {
              return Promise.resolve({ data: Array.from({ length: 1000 }, (_, i) => makeRow(i)), error: null });
            }
            return Promise.resolve({ data: [makeRow(1000), makeRow(1001)], error: null });
          },
        };
        return chain;
      }
      throw new Error(`Tabla inesperada: ${table}`);
    },
  };

  const res = await obtenerPorEntrarMotor(mockSupabase, ORG_A, "plataforma");
  assertEquals(res.total, 1002);
  assertEquals(res.ordenes[0].proyecto_folio, "PRY-0001");
  assertEquals(rangos, [[0, 999], [1000, 1999]]);
});

Deno.test("cambiarEtapaOrdenMotor rechaza etapa inválida antes de tocar la RPC", async () => {
  let rpcCalled = false;
  const mockClient: any = {
    rpc: () => {
      rpcCalled = true;
      return Promise.resolve({ data: null, error: null });
    },
  };
  await assertRejects(
    () => cambiarEtapaOrdenMotor(mockClient, ORG_A, ORD_1, "invalida", U_A),
    TableroEtapaError,
    "etapa"
  );
  assertEquals(rpcCalled, false);
});

// ── Pruebas de rutas reales (app.request) ───────────────────────────────────

interface MockTableroOpts {
  rpcError?: string | null;
  sinCambios?: boolean;
  fallarAviso?: boolean;
}

async function conMockTableroP(
  opts: MockTableroOpts,
  fn: (ctx: {
    avisosCreados: Array<Record<string, unknown>>;
    rpcs: Array<{ name: string; body: any }>;
    insertedOrdenes: Array<Record<string, unknown>>;
    matrizQueries: string[];
  }) => Promise<void>,
) {
  const avisosCreados: Array<Record<string, unknown>> = [];
  const rpcs: Array<{ name: string; body: any }> = [];
  const insertedOrdenes: Array<Record<string, unknown>> = [];
  const matrizQueries: string[] = [];

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return json({ id: U_A, email: "prod@leolca.test" });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/lineas_producto") {
      const row = { id: LIN_PLAT, clave: "plataforma", nombre: "Plataforma" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/fases_produccion") {
      return json([
        { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal", requiere_grupo: null, duracion_dias: 3 },
      ]);
    }
    if (url.pathname === "/rest/v1/orden_fases") {
      return json([]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      if (req.method === "POST") {
        const body = await req.json();
        const row = Array.isArray(body) ? body[0] : body;
        insertedOrdenes.push(row);
        const created = { id: ORD_2, ...row };
        return json(wantSingle ? created : [created], 201);
      }
      matrizQueries.push(url.search);
      const etapaFilter = url.searchParams.get("etapa");
      const todas = [
        {
          id: ORD_1,
          nomenclatura_id: "01-LEO-1",
          etiqueta: "Leolca #1",
          cliente_id: "cli-1",
          cotizacion_id: null,
          proyecto_id: "pry-1",
          modelo: "Plataforma 40",
          tipo_equipo: "01",
          origen: "manual",
          fecha_compromiso: "2026-12-20",
          fecha_pedido: "2026-12-01",
          fecha_inicio: null,
          material_faltante: "Ejes",
          estado: "Pendiente",
          estado_kanban: "pendiente",
          etapa: "en_produccion",
          ingresada_el: "2026-12-08T01:00:00Z",
          created_at: "2026-12-01T10:00:00Z",
          cliente: { id: "cli-1", nombre_razon_social: "Transportes Uno", nombre_contacto: null },
          proyecto: { id: "pry-1", folio: "PRY-0010", nombre: "Pedido 10" },
          cotizacion: null,
        },
        {
          id: ORD_2,
          nomenclatura_id: "01-LEO-2",
          etiqueta: "Leolca #2",
          cliente_id: "cli-1",
          cotizacion_id: null,
          proyecto_id: "pry-2",
          modelo: "Plataforma 40",
          tipo_equipo: "01",
          origen: "manual",
          fecha_compromiso: "2026-12-28",
          fecha_pedido: "2026-12-02",
          fecha_inicio: null,
          material_faltante: "Placas",
          estado: "Pendiente",
          estado_kanban: "pendiente",
          etapa: "por_entrar",
          ingresada_el: null,
          created_at: "2026-12-02T10:00:00Z",
          cliente: { id: "cli-1", nombre_razon_social: "Transportes Uno", nombre_contacto: null },
          proyecto: { id: "pry-2", folio: "PRY-0011", nombre: "Pedido 11" },
          cotizacion: null,
        },
      ];
      if (etapaFilter === "eq.en_produccion") {
        return json(todas.filter((o) => o.etapa === "en_produccion"));
      }
      if (etapaFilter === "eq.por_entrar") {
        return json(todas.filter((o) => o.etapa === "por_entrar"));
      }
      return json(todas);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;
      rpcs.push({ name, body });

      if (name === "cambiar_etapa_orden") {
        if (opts.rpcError) {
          return json({ message: opts.rpcError }, 400);
        }
        return json({
          ok: true,
          sin_cambios: Boolean(opts.sinCambios),
          orden: {
            id: body.p_orden,
            nomenclatura_id: "01-LEO-2",
            etiqueta: "Leolca #2",
            proyecto_id: "pry-2",
            estado: "Pendiente",
            etapa: body.p_etapa,
            ingresada_el: body.p_etapa === "en_produccion" ? "2026-12-08T02:00:00Z" : null,
          },
        });
      }
      if (name === "crear_aviso_area") {
        if (opts.fallarAviso) return json({ message: "aviso_fallo_simulado" }, 500);
        const av = {
          area_destino: body.p_area_destino,
          evento_codigo: body.p_evento_codigo,
          clave_dedup: body.p_clave_dedup,
          orden_trabajo_id: body.p_orden_trabajo_id,
        };
        avisosCreados.push(av);
        return json({ insertado: true, duplicado: false, aviso: av });
      }
      if (name === "obtener_siguiente_produccion") return json(501);
      if (name === "crear_fases_orden") return json({ ok: true });
      return json({ ok: true });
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
    await fn({ avisosCreados, rpcs, insertedOrdenes, matrizQueries });
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

Deno.test("GET /produccion/matriz solo devuelve etapa=en_produccion y GET /produccion/por-entrar solo por_entrar", async () => {
  await conMockTableroP({}, async ({ matrizQueries }) => {
    const rMat = await app.request("/produccion/matriz?linea=plataforma", { headers: HEADERS });
    assertEquals(rMat.status, 200);
    const jMat = await rMat.json();
    assertEquals(jMat.filas.length, 1);
    assertEquals(jMat.filas[0].orden_id, ORD_1);
    assertEquals(matrizQueries.some((q) => q.includes("etapa=eq.en_produccion")), true);

    const rPor = await app.request("/produccion/por-entrar?linea=plataforma", { headers: HEADERS });
    assertEquals(rPor.status, 200);
    const jPor = await rPor.json();
    assertEquals(jPor.total, 1);
    assertEquals(jPor.ordenes[0].orden_id, ORD_2);
    assertEquals(jPor.ordenes[0].proyecto_folio, "PRY-0011");
  });
});

Deno.test("POST /produccion/ordenes/:id/etapa: ingresar avisa a Almacén y Producción; regresar a por_entrar NO avisa", async () => {
  await conMockTableroP({}, async ({ avisosCreados, rpcs }) => {
    const rIn = await app.request(`/produccion/ordenes/${ORD_2}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(rIn.status, 200, await rIn.clone().text());
    const rpc = rpcs.find((r) => r.name === "cambiar_etapa_orden");
    assertEquals(rpc?.body?.p_etapa, "en_produccion");
    assertEquals(avisosCreados.length, 2);
    assertEquals(avisosCreados.map((a) => a.area_destino).sort(), ["Almacén", "Producción"]);

    // Regresar a por_entrar -> NO genera avisos
    const rBack = await app.request(`/produccion/ordenes/${ORD_2}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "por_entrar" }),
    });
    assertEquals(rBack.status, 200);
    assertEquals(avisosCreados.length, 2);
  });
});

Deno.test("POST /produccion/ordenes/:id/etapa: sin_cambios no avisa; fallo de aviso no revierte ingreso", async () => {
  await conMockTableroP({ sinCambios: true }, async ({ avisosCreados }) => {
    const rDup = await app.request(`/produccion/ordenes/${ORD_2}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(rDup.status, 200);
    assertEquals(avisosCreados.length, 0);
  });

  await conMockTableroP({ fallarAviso: true }, async () => {
    const rOk = await app.request(`/produccion/ordenes/${ORD_2}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(rOk.status, 200);
  });
});

Deno.test("POST /produccion/ordenes/:id/etapa mapea orden_con_avance (409), orden_cancelada (409) y etapa_invalida (400)", async () => {
  await conMockTableroP({ rpcError: "orden_con_avance: ya inició" }, async () => {
    const r = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "por_entrar" }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "orden_con_avance");
  });

  await conMockTableroP({ rpcError: "orden_cancelada: cancelada" }, async () => {
    const r = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(r.status, 409);
    assertEquals((await r.json()).codigo, "orden_cancelada");
  });

  await conMockTableroP({}, async () => {
    const r = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "cualquier_cosa" }),
    });
    assertEquals(r.status, 400);
    assertEquals((await r.json()).codigo, "etapa_invalida");
  });
});

Deno.test("POST /produccion/ordenes pasa etapa='en_produccion' cuando se envía y nace 'por_entrar' por defecto", async () => {
  await conMockTableroP({}, async ({ insertedOrdenes }) => {
    const r1 = await app.request("/produccion/ordenes", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ linea: "plataforma", etiqueta: "Stock 1", etapa: "en_produccion" }),
    });
    assertEquals(r1.status, 201, await r1.clone().text());
    assertEquals(insertedOrdenes[0].etapa, "en_produccion");

    const r2 = await app.request("/produccion/ordenes", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ linea: "plataforma", etiqueta: "Stock 2" }),
    });
    assertEquals(r2.status, 201);
    assertEquals(insertedOrdenes[1].etapa, "por_entrar");
  });
});

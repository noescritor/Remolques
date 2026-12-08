import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import { parsearFechaPartes, formatearFechaCorta } from "../../../src/app/utils/tableroProduccion.ts";
import { formatearFechaPdf } from "../../../src/app/utils/tableroPdfUtils.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const LIN_PLAT = "22220001-0000-4000-8000-000000000001";
const ORD_1 = "33330001-0000-4000-8000-000000000001";
const COT_1 = "44440001-0000-4000-8000-000000000001";
const FASE_1 = "55550001-0000-4000-8000-000000000001";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-afinaciones" };

// ── N3: Fechas en America/Mexico_City vs fechas solas ───────────────────────

Deno.test("N3: parsearFechaPartes convierte timestamp UTC después de 18:00 MX al día local y deja YYYY-MM-DD intacta", () => {
  // 2026-12-09T01:30:00Z = 2026-12-08 19:30 hora México (UTC-6) -> 08/12
  assertEquals(parsearFechaPartes("2026-12-09T01:30:00Z"), { anio: 2026, mes: 12, dia: 8 });
  assertEquals(formatearFechaCorta("2026-12-09T01:30:00Z"), "08 dic");

  // Fecha sola YYYY-MM-DD -> 09/12
  assertEquals(parsearFechaPartes("2026-12-09"), { anio: 2026, mes: 12, dia: 9 });
  assertEquals(formatearFechaCorta("2026-12-09"), "09 dic");
});

Deno.test("N3: formatearFechaPdf convierte timestamp UTC a America/Mexico_City y deja YYYY-MM-DD intacta", () => {
  assertEquals(formatearFechaPdf("2026-12-09T01:30:00Z"), "08-dic");
  assertEquals(formatearFechaPdf("2026-12-09"), "09-dic");
});

// ── N1 y N2 por rutas reales (app.request) ──────────────────────────────────

async function conMockN1N2(
  opts: { etapaPrevia?: "por_entrar" | "en_produccion"; ingresadaEl?: string },
  fn: (ctx: { avisos: Array<Record<string, unknown>> }) => Promise<void>
) {
  const avisos: Array<Record<string, unknown>> = [];
  const dedup = new Set<string>();
  let etapaActual = opts.etapaPrevia || "por_entrar";
  const ingresadaEl = opts.ingresadaEl || "2026-12-09T12:00:00Z";

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return json({ id: U_A, email: "prod@leolca.test" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/lineas_producto") {
      const row = { id: LIN_PLAT, clave: "plataforma", nombre: "Plataforma" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/cotizaciones") {
      const row = {
        id: COT_1,
        organizacion_id: ORG_A,
        folio: "COT-99",
        estado: "Aprobada",
        cliente_id: null,
        cliente: { nombre_razon_social: "Cliente N2" },
        items: [{ id: "it-1", descripcion: "Dolly 2 ejes", cantidad: 1, producto_id: null }],
      };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      if (req.method === "POST") {
        const body = await req.json();
        const row = Array.isArray(body) ? body[0] : body;
        const created = {
          id: ORD_1,
          nomenclatura_id: row.nomenclatura_id || "01-N1-1",
          etiqueta: row.etiqueta || "Eq N1",
          etapa: row.etapa || "por_entrar",
          ingresada_el: row.etapa === "en_produccion" ? ingresadaEl : null,
          proyecto_id: null,
        };
        return json(wantSingle ? created : [created], 201);
      }
      if (url.searchParams.get("cotizacion_id")) return json([]);
      const row = {
        id: ORD_1,
        organizacion_id: ORG_A,
        nomenclatura_id: "01-N1-1",
        etiqueta: "Eq N1",
        etapa: etapaActual,
        proyecto_id: null,
      };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;

      if (name === "crear_aviso_area") {
        const k = body?.p_clave_dedup ? `${body.p_org}:${body.p_clave_dedup}` : null;
        if (k && dedup.has(k)) return json({ insertado: false, duplicado: true, aviso: null });
        if (k) dedup.add(k);
        const av = {
          area_destino: body.p_area_destino,
          evento_codigo: body.p_evento_codigo,
          clave_dedup: body.p_clave_dedup,
          mensaje: body.p_mensaje,
        };
        avisos.push(av);
        return json({ insertado: true, duplicado: false, aviso: av });
      }
      if (name === "cambiar_etapa_orden") {
        etapaActual = body.p_etapa;
        return json({
          ok: true,
          sin_cambios: false,
          orden: {
            id: body.p_orden,
            nomenclatura_id: "01-N1-1",
            etiqueta: "Eq N1",
            etapa: etapaActual,
            ingresada_el: etapaActual === "en_produccion" ? ingresadaEl : null,
            proyecto_id: null,
          },
        });
      }
      if (name === "actualizar_fase_orden") {
        etapaActual = "en_produccion";
        return json({
          ok: true,
          fase: { id: "of-1", fase_id: body.p_fase, estado: body.p_estado },
          orden: {
            id: body.p_orden,
            estado: "En Proceso",
            estado_kanban: "en_proceso",
            etapa: "en_produccion",
            ingresada_el: ingresadaEl,
          },
          avisos: [],
        });
      }
      if (name === "obtener_siguiente_produccion") return json(777);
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
    await fn({ avisos });
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

Deno.test("N1 camino 1 (POST /produccion/ordenes/:id/etapa): avisa 1 sola vez con clave ingresada_el y NO avisa al regresar a por_entrar", async () => {
  await conMockN1N2({ etapaPrevia: "por_entrar", ingresadaEl: "2026-12-09T12:00:00Z" }, async ({ avisos }) => {
    const r1 = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(r1.status, 200);
    assertEquals(avisos.length, 2);
    assertEquals(avisos[0].clave_dedup, `equipo_ingresado_produccion:${ORD_1}:2026-12-09T12:00:00Z:Almacén`);

    // Misma petición duplicada simultánea (mismo ingresada_el) -> dedup bloquea duplicado
    const rDup = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(rDup.status, 200);
    assertEquals(avisos.length, 2);

    // Regresar a por_entrar -> NO avisa
    const rBack = await app.request(`/produccion/ordenes/${ORD_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "por_entrar" }),
    });
    assertEquals(rBack.status, 200);
    assertEquals(avisos.length, 2);
  });
});

Deno.test("N1 camino 2 (POST /produccion/ordenes): avisa cuando nace en_produccion y NO avisa cuando nace por_entrar", async () => {
  await conMockN1N2({ ingresadaEl: "2026-12-09T13:00:00Z" }, async ({ avisos }) => {
    const rIn = await app.request("/produccion/ordenes", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ linea: "plataforma", etiqueta: "Stock directo", etapa: "en_produccion" }),
    });
    assertEquals(rIn.status, 201);
    assertEquals(avisos.length, 2);
    assertEquals(avisos.map((a) => a.area_destino).sort(), ["Almacén", "Producción"]);

    const rPor = await app.request("/produccion/ordenes", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ linea: "plataforma", etiqueta: "Stock espera", etapa: "por_entrar" }),
    });
    assertEquals(rPor.status, 201);
    assertEquals(avisos.length, 2);
  });
});

Deno.test("N1 camino 3 (PUT /produccion/ordenes/:id/fases/:faseId): avisa cuando auto-ingresa de por_entrar a en_produccion", async () => {
  await conMockN1N2({ etapaPrevia: "por_entrar", ingresadaEl: "2026-12-09T14:00:00Z" }, async ({ avisos }) => {
    const r1 = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "en_proceso" }),
    });
    assertEquals(r1.status, 200);
    assertEquals(avisos.length, 2);
    assertEquals(avisos.map((a) => a.area_destino).sort(), ["Almacén", "Producción"]);
    assertEquals(avisos[0].clave_dedup, `equipo_ingresado_produccion:${ORD_1}:2026-12-09T14:00:00Z:Almacén`);

    // Segunda actualización cuando ya está en_produccion -> NO vuelve a avisar
    const r2 = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "pausada" }),
    });
    assertEquals(r2.status, 200);
    assertEquals(avisos.length, 2);
  });
});

Deno.test("N1 camino 3 (revisión): si el equipo ya estaba en producción, cambiar fase NO avisa ingreso", async () => {
  await conMockN1N2({ etapaPrevia: "en_produccion", ingresadaEl: "2026-12-01T09:00:00Z" }, async ({ avisos }) => {
    const r = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "en_proceso" }),
    });
    assertEquals(r.status, 200);
    assertEquals(avisos.filter((a) => a.evento_codigo === "equipo_ingresado_produccion").length, 0);
  });
});

Deno.test("N2: aviso de cotizacion_aprobada indica que los equipos quedaron en Por entrar", async () => {
  await conMockN1N2({}, async ({ avisos }) => {
    const r = await app.request(`/cotizaciones/${COT_1}/generar-ordenes`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({}),
    });
    assertEquals(r.status, 200);
    assertEquals(avisos.length, 2);
    assertStringIncludes(String(avisos[0].mensaje), "Por entrar");
  });
});

Deno.test("Ruta GET /ordenes-trabajo/:id/estado-produccion responde 200 con fase actual y 404 para otra org", async () => {
  let existeEnOrg = true;
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return json({ id: U_A, email: "alm@leolca.test" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "usuario", area_operativa: "Almacén" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      if (!existeEnOrg) return json(wantSingle ? null : [], wantSingle ? 406 : 200);
      const row = {
        id: ORD_1,
        organizacion_id: ORG_A,
        linea_producto_id: LIN_PLAT,
        etapa: "en_produccion",
        ingresada_el: "2026-12-08T10:00:00Z",
        fase_actual_id: "f2",
      };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/fases_produccion") {
      return json([
        { id: "f1", orden: 1, nombre: "Corte", grupo: "principal" },
        { id: "f2", orden: 2, nombre: "Chasis", grupo: "principal" },
      ]);
    }
    if (url.pathname === "/rest/v1/orden_fases") {
      return json([
        { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-07T15:00:00Z" },
        { fase_id: "f2", estado: "en_proceso", fecha_fin: null },
      ]);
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
    const rOk = await app.request(`/ordenes-trabajo/${ORD_1}/estado-produccion`, { headers: HEADERS });
    assertEquals(rOk.status, 200, await rOk.clone().text());
    const j = await rOk.json();
    assertEquals(j.etapa, "en_produccion");
    assertEquals(j.fase_actual.nombre, "Chasis");
    assertEquals(j.fases.length, 2);

    existeEnOrg = false;
    const r404 = await app.request(`/ordenes-trabajo/${ORD_1}/estado-produccion`, { headers: HEADERS });
    assertEquals(r404.status, 404);
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});

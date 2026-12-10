import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import * as motorTablero from "./motor/tablero_produccion.ts";
import * as srcTablero from "../../../src/app/utils/tableroProduccion.ts";
import { formatearCeldaFasePdf } from "../../../src/app/utils/tableroPdfUtils.ts";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const LINEA_ID = "a1000001-0000-4000-8000-000000000001";
const FASE_1 = "f1000001-0000-4000-8000-000000000001";
const FASE_2 = "f2000001-0000-4000-8000-000000000002";
const ORD_1 = "e1000001-0000-4000-8000-000000000001";

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function conMockTableroCaptura(
  fn: (ctx: { rpcCalls: Array<{ rpc: string; body: any }> }) => Promise<void>,
) {
  const rpcCalls: Array<{ rpc: string; body: any }> = [];

  const server = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const accept = req.headers.get("accept") || "";
    const wantSingle = accept.includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return jsonRes({ id: USER_ID, email: "prod@demo.local", user_metadata: { organizacion_id: ORG_ID, nombre: "Prod Demo" } });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { usuario_id: USER_ID, organizacion_id: ORG_ID, rol: "admin", area_operativa: "Producción" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/lineas_producto") {
      const row = { id: LINEA_ID, clave: "plataforma", nombre: "Plataformas" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/fases_produccion") {
      return jsonRes([
        { id: FASE_1, orden: 1, nombre: "Chasis", grupo: "principal", requiere_grupo: null, duracion_dias: 2 },
        { id: FASE_2, orden: 2, nombre: "Pintura", grupo: "principal", requiere_grupo: null, duracion_dias: 2 },
      ]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      const row = {
        id: ORD_1,
        nomenclatura_id: "PLAT-01",
        etiqueta: "Plataforma Demo #1",
        cliente_id: null,
        cotizacion_id: null,
        modelo: "Plataforma 40ft",
        tipo_equipo: "01",
        origen: "manual",
        fecha_compromiso: "2026-12-20",
        fecha_pedido: "2026-12-01",
        fecha_inicio: "2026-12-02T18:00:00Z",
        material_faltante: null,
        estado: "En Producción",
        estado_kanban: "en_proceso",
        etapa: "en_produccion",
        ingresada_el: "2026-12-02T18:00:00Z",
        created_at: "2026-12-01T12:00:00Z",
        cliente: null,
        cotizacion: null,
      };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/orden_fases") {
      return jsonRes([
        {
          orden_trabajo_id: ORD_1,
          fase_id: FASE_1,
          estado: "terminada",
          no_aplica: false,
          fecha_propuesta: null,
          fecha_fin: "2026-12-05T18:00:00Z",
          nota: null,
        },
        {
          orden_trabajo_id: ORD_1,
          fase_id: FASE_2,
          estado: "terminada",
          no_aplica: true,
          fecha_propuesta: null,
          fecha_fin: null,
          nota: "No aplica",
        },
      ]);
    }
    if (url.pathname === "/rest/v1/rpc/actualizar_fase_orden") {
      const body = await req.json();
      rpcCalls.push({ rpc: "actualizar_fase_orden", body });
      return jsonRes({
        ok: true,
        fase: {
          orden_trabajo_id: ORD_1,
          fase_id: body.p_fase,
          estado: body.p_estado,
          no_aplica: body.p_no_aplica,
          fecha_fin: body.p_no_aplica ? null : (body.p_fecha_fin ? `${body.p_fecha_fin}T18:00:00Z` : "2026-12-09T18:00:00Z"),
        },
        orden: {
          id: ORD_1,
          estado: "En Producción",
          estado_kanban: "en_proceso",
          etapa: "en_produccion",
        },
        avisos: [],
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
    await fn({ rpcCalls });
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

Deno.test("Tablero captura: fecha_fin mal formada, futura, sin terminar y con no_aplica devuelven 400 con código", async () => {
  await conMockTableroCaptura(async ({ rpcCalls }) => {
    // 1. Fecha mal formada
    for (const mala of ["hola", "2026-02-31", "07/12/2026", 12345]) {
      const r = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
        method: "PUT",
        headers: HEADERS,
        body: JSON.stringify({ estado: "terminada", fecha_fin: mala }),
      });
      assertEquals(r.status, 400);
      assertEquals((await r.json()).codigo, "fecha_invalida");
    }

    // 2. Fecha futura
    const manana = srcTablero.sumarDiasAFecha(srcTablero.obtenerHoyMexico(), 1);
    const rFut = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada", fecha_fin: manana }),
    });
    assertEquals(rFut.status, 400);
    assertEquals((await rFut.json()).codigo, "fecha_fin_futura");

    // 3. fecha_fin con estado != terminada
    const rSin = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "en_proceso", fecha_fin: "2026-12-01" }),
    });
    assertEquals(rSin.status, 400);
    assertEquals((await rSin.json()).codigo, "fecha_fin_sin_terminar");

    // 4. fecha_fin con no_aplica=true
    const rNaF = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada", no_aplica: true, fecha_fin: "2026-12-01" }),
    });
    assertEquals(rNaF.status, 400);
    assertEquals((await rNaF.json()).codigo, "fecha_fin_no_aplica");

    assertEquals(rpcCalls.length, 0);
  });
});

Deno.test("Tablero captura: fecha_fin válida y no_aplica llegan al RPC y GET /produccion/matriz los devuelve", async () => {
  await conMockTableroCaptura(async ({ rpcCalls }) => {
    const hace2 = srcTablero.sumarDiasAFecha(srcTablero.obtenerHoyMexico(), -2);

    const rFecha = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada", fecha_fin: hace2 }),
    });
    assertEquals(rFecha.status, 200);
    assertEquals(rpcCalls[0].body.p_fecha_fin, hace2);
    assertEquals(rpcCalls[0].body.p_no_aplica, false);

    const rNa = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_2}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada", no_aplica: true }),
    });
    assertEquals(rNa.status, 200);
    assertEquals(rpcCalls[1].body.p_no_aplica, true);
    assertEquals(rpcCalls[1].body.p_fecha_fin, null);
    assertEquals(rpcCalls[1].body.p_estado, "terminada");

    // Matriz incluye no_aplica y fecha_fin por celda
    const rMat = await app.request("/produccion/matriz?linea=plataforma", { headers: HEADERS });
    assertEquals(rMat.status, 200);
    const mat = await rMat.json();
    assertEquals(mat.filas[0].celdas[FASE_1].no_aplica, false);
    assertEquals(mat.filas[0].celdas[FASE_1].fecha_fin, "2026-12-05T18:00:00Z");
    assertEquals(mat.filas[0].celdas[FASE_2].no_aplica, true);
    assertEquals(mat.filas[0].celdas[FASE_2].fecha_fin, null);
  });
});

Deno.test("Tablero captura: paridad motor/src y render visual/PDF de N/A y fecha atrasada", () => {
  // Paridad exacta de exports compartidos
  assertEquals(motorTablero.calcularSemaforo, srcTablero.calcularSemaforo);
  assertEquals(motorTablero.obtenerHoyMexico, srcTablero.obtenerHoyMexico);

  // Visual de matriz: No aplica -> N/A en gris (distinto de ✓)
  const visNa = srcTablero.calcularEstadoVisualCelda({ estado: "terminada", no_aplica: true, fecha_fin: null }, "Pintura");
  assertEquals(visNa.texto, "N/A");
  assertEquals(visNa.simbolo, "N/A");

  // Visual de matriz: Terminada con fecha atrasada
  const visTerm = srcTablero.calcularEstadoVisualCelda(
    { estado: "terminada", no_aplica: false, fecha_fin: "2026-12-01T18:00:00Z" },
    "Chasis",
  );
  assertEquals(visTerm.texto, "✓ 01 dic");

  // PDF: No aplica -> N/A con tono 'na'
  const pdfNa = formatearCeldaFasePdf({ estado: "terminada", no_aplica: true, fecha_fin: null });
  assertEquals(pdfNa.texto, "N/A");
  assertEquals(pdfNa.tono, "na");

  const pdfTerm = formatearCeldaFasePdf({ estado: "terminada", no_aplica: false, fecha_fin: "2026-12-01T18:00:00Z" });
  assertEquals(pdfTerm.texto, "01-dic");
  assertEquals(pdfTerm.tono, "terminada");
});

import { assertEquals, assertMatch } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const LINEA_ID = "a1000001-0000-4000-8000-000000000001";
const CLI_1 = "c1000001-0000-4000-8000-000000000001";
const FASE_1 = "f1000001-0000-4000-8000-000000000001";
const FASE_2 = "f2000001-0000-4000-8000-000000000002";
const ORD_ACTIVA = "e1000001-0000-4000-8000-000000000001";
const ORD_LIB_OT = "e2000001-0000-4000-8000-000000000002";
const ORD_SALIO_1 = "e3000001-0000-4000-8000-000000000003";
const ORD_SALIO_2 = "e4000001-0000-4000-8000-000000000004";

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function conMockTableroSalida(
  rpcHandler: (rpc: string, body: any) => Response,
  fn: (ctx: { rpcCalls: Array<{ rpc: string; body: any }> }) => Promise<void>,
) {
  const rpcCalls: Array<{ rpc: string; body: any }> = [];

  const ordenesMock = [
    {
      id: ORD_ACTIVA,
      organizacion_id: ORG_ID,
      linea_producto_id: LINEA_ID,
      nomenclatura_id: "PLAT-01",
      etiqueta: null,
      cliente_id: CLI_1,
      cotizacion_id: null,
      modelo: "Plataforma 40ft",
      tipo_equipo: "01",
      origen: "manual",
      fecha_compromiso: "2026-12-20",
      fecha_pedido: "2026-12-01",
      fecha_inicio: "2026-12-02T12:00:00Z",
      material_faltante: null,
      estado: "Terminado",
      estado_kanban: "completada",
      etapa: "en_produccion",
      ingresada_el: "2026-12-02T12:00:00Z",
      salio_el: null,
      salio_por: null,
      cancelada_el: null,
      created_at: "2026-12-01T10:00:00Z",
      cliente: { id: CLI_1, nombre_razon_social: "Transportes Norte", nombre_contacto: null },
      cotizacion: null,
    },
    {
      id: ORD_LIB_OT,
      organizacion_id: ORG_ID,
      linea_producto_id: LINEA_ID,
      nomenclatura_id: "PLAT-02",
      etiqueta: null,
      cliente_id: CLI_1,
      cotizacion_id: null,
      modelo: "Plataforma 40ft",
      tipo_equipo: "01",
      origen: "manual",
      fecha_compromiso: "2026-12-18",
      fecha_pedido: "2026-12-01",
      fecha_inicio: "2026-12-02T12:00:00Z",
      material_faltante: null,
      estado: "Liberado",
      estado_kanban: "completada",
      etapa: "en_produccion",
      ingresada_el: "2026-12-02T12:00:00Z",
      salio_el: null,
      salio_por: null,
      cancelada_el: null,
      created_at: "2026-12-01T11:00:00Z",
      cliente: { id: CLI_1, nombre_razon_social: "Transportes Norte", nombre_contacto: null },
      cotizacion: null,
    },
    {
      id: ORD_SALIO_1,
      organizacion_id: ORG_ID,
      linea_producto_id: LINEA_ID,
      nomenclatura_id: "PLAT-03",
      etiqueta: null,
      cliente_id: CLI_1,
      cotizacion_id: null,
      modelo: "Plataforma 40ft",
      tipo_equipo: "01",
      origen: "manual",
      fecha_compromiso: "2026-12-15",
      fecha_pedido: "2026-12-01",
      fecha_inicio: "2026-12-02T12:00:00Z",
      material_faltante: null,
      estado: "Liberado",
      estado_kanban: "completada",
      etapa: "en_produccion",
      ingresada_el: "2026-12-02T12:00:00Z",
      salio_el: "2026-12-08T10:00:00Z",
      salio_por: USER_ID,
      cancelada_el: null,
      created_at: "2026-12-01T12:00:00Z",
      cliente: { id: CLI_1, nombre_razon_social: "Transportes Norte", nombre_contacto: null },
      cotizacion: null,
    },
    {
      id: ORD_SALIO_2,
      organizacion_id: ORG_ID,
      linea_producto_id: LINEA_ID,
      nomenclatura_id: "PLAT-04",
      etiqueta: null,
      cliente_id: CLI_1,
      cotizacion_id: null,
      modelo: "Plataforma 40ft",
      tipo_equipo: "01",
      origen: "manual",
      fecha_compromiso: "2026-12-16",
      fecha_pedido: "2026-12-01",
      fecha_inicio: "2026-12-02T12:00:00Z",
      material_faltante: null,
      estado: "Liberado",
      estado_kanban: "completada",
      etapa: "en_produccion",
      ingresada_el: "2026-12-02T12:00:00Z",
      salio_el: "2026-12-10T15:00:00Z",
      salio_por: USER_ID,
      cancelada_el: null,
      created_at: "2026-12-01T13:00:00Z",
      cliente: { id: CLI_1, nombre_razon_social: "Transportes Norte", nombre_contacto: null },
      cotizacion: null,
    },
  ];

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
      let rows = [...ordenesMock];
      const estadoParam = url.searchParams.get("estado");
      const salioElParam = url.searchParams.get("salio_el");
      const etapaParam = url.searchParams.get("etapa");
      if (estadoParam === "neq.Liberado") rows = rows.filter((r) => r.estado !== "Liberado");
      if (estadoParam === "eq.Liberado") rows = rows.filter((r) => r.estado === "Liberado");
      if (salioElParam === "not.is.null") rows = rows.filter((r) => r.salio_el !== null);
      if (etapaParam === "eq.en_produccion") rows = rows.filter((r) => r.etapa === "en_produccion");
      return jsonRes(wantSingle ? rows[0] ?? null : rows);
    }
    if (url.pathname === "/rest/v1/orden_fases") {
      return jsonRes(
        ordenesMock.flatMap((o) => [
          { orden_trabajo_id: o.id, fase_id: FASE_1, estado: "terminada", no_aplica: false, fecha_propuesta: null, fecha_fin: "2026-12-05T18:00:00Z", nota: null },
          { orden_trabajo_id: o.id, fase_id: FASE_2, estado: "terminada", no_aplica: true, fecha_propuesta: null, fecha_fin: null, nota: "No aplica" },
        ]),
      );
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const rpc = url.pathname.replace("/rest/v1/rpc/", "");
      const body = await req.json().catch(() => ({}));
      rpcCalls.push({ rpc, body });
      return rpcHandler(rpc, body);
    }
    return jsonRes([]);
  });

  const addr = server.addr as Deno.NetAddr;
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevSrv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${addr.port}`);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    await fn({ rpcCalls });
  } finally {
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevSrv === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevSrv);
    await server.shutdown();
  }
}

Deno.test("POST /produccion/ordenes/:id/salida — éxito, fases_pendientes, ya_salio, salida_no_permitida y 404", async () => {
  await conMockTableroSalida(
    (rpc, body) => {
      if (rpc === "marcar_salida_orden") {
        if (body.p_orden === ORD_ACTIVA) {
          return jsonRes({
            ok: true,
            orden: { id: ORD_ACTIVA, estado: "Liberado", salio_el: "2026-12-10T18:00:00Z", salio_por: USER_ID },
          });
        }
        if (body.p_orden === ORD_LIB_OT) {
          return jsonRes({ message: "fases_pendientes: Faltan 2 fase(s) por terminar antes de marcar la salida." }, 400);
        }
        if (body.p_orden === ORD_SALIO_1) {
          return jsonRes({ message: "ya_salio: Este equipo ya fue marcado como entregado." }, 400);
        }
        if (body.p_orden === ORD_SALIO_2) {
          return jsonRes({ message: "salida_no_permitida: Solo se puede marcar la salida de equipos activos." }, 400);
        }
        return jsonRes({ code: "P0002", message: "orden_no_encontrada: no existe" }, 404);
      }
      return jsonRes({ ok: true });
    },
    async ({ rpcCalls }) => {
      const headers = { Authorization: "Bearer tok" };

      // 1. Éxito
      const r1 = await app.request(`/produccion/ordenes/${ORD_ACTIVA}/salida`, { method: "POST", headers });
      assertEquals(r1.status, 200);
      const j1 = await r1.json();
      assertEquals(j1.ok, true);
      assertEquals(j1.orden.estado, "Liberado");
      assertEquals(rpcCalls[0].rpc, "marcar_salida_orden");
      assertEquals(rpcCalls[0].body, { p_org: ORG_ID, p_orden: ORD_ACTIVA, p_usuario: USER_ID });

      // 2. Fases pendientes -> 409 con conteo
      const r2 = await app.request(`/produccion/ordenes/${ORD_LIB_OT}/salida`, { method: "POST", headers });
      assertEquals(r2.status, 409);
      const j2 = await r2.json();
      assertEquals(j2.codigo, "fases_pendientes");
      assertMatch(j2.error, /2 fases/);

      // 3. Ya salió -> 409 ya_salio
      const r3 = await app.request(`/produccion/ordenes/${ORD_SALIO_1}/salida`, { method: "POST", headers });
      assertEquals(r3.status, 409);
      assertEquals((await r3.json()).codigo, "ya_salio");

      // 4. Cancelado / por_entrar -> 409 salida_no_permitida
      const r4 = await app.request(`/produccion/ordenes/${ORD_SALIO_2}/salida`, { method: "POST", headers });
      assertEquals(r4.status, 409);
      assertEquals((await r4.json()).codigo, "salida_no_permitida");

      // 5. Otra organización -> 404 orden_no_encontrada
      const r5 = await app.request(`/produccion/ordenes/99999999-9999-4999-8999-999999999999/salida`, { method: "POST", headers });
      assertEquals(r5.status, 404);
      assertEquals((await r5.json()).codigo, "orden_no_encontrada");

      // 6. UUID inválido -> 400
      const r6 = await app.request(`/produccion/ordenes/no-es-uuid/salida`, { method: "POST", headers });
      assertEquals(r6.status, 400);
      assertEquals((await r6.json()).codigo, "parametro_invalido");
    },
  );
});

Deno.test("POST /produccion/ordenes/:id/salida/deshacer — éxito y rechazo sin salio_el", async () => {
  await conMockTableroSalida(
    (rpc, body) => {
      if (rpc === "deshacer_salida_orden") {
        if (body.p_orden === ORD_SALIO_1) {
          return jsonRes({
            ok: true,
            orden: { id: ORD_SALIO_1, estado: "Terminado", salio_el: null, salio_por: null },
          });
        }
        return jsonRes({ message: "deshacer_no_permitido: Solo equipos entregados desde el tablero." }, 400);
      }
      return jsonRes({ ok: true });
    },
    async () => {
      const headers = { Authorization: "Bearer tok" };

      const r1 = await app.request(`/produccion/ordenes/${ORD_SALIO_1}/salida/deshacer`, { method: "POST", headers });
      assertEquals(r1.status, 200);
      const j1 = await r1.json();
      assertEquals(j1.orden.estado, "Terminado");
      assertEquals(j1.orden.salio_el, null);

      const r2 = await app.request(`/produccion/ordenes/${ORD_LIB_OT}/salida/deshacer`, { method: "POST", headers });
      assertEquals(r2.status, 409);
      assertEquals((await r2.json()).codigo, "deshacer_no_permitido");
    },
  );
});

Deno.test("GET /produccion/matriz — normal excluye Liberado; ver_salidos=true trae solo salidos con salio_el ordenados DESC y misma numeración", async () => {
  await conMockTableroSalida(
    () => jsonRes({ ok: true }),
    async () => {
      const headers = { Authorization: "Bearer tok" };

      // Normal: solo ORD_ACTIVA (sin Liberado)
      const rNorm = await app.request("/produccion/matriz?linea=plataforma", { headers });
      assertEquals(rNorm.status, 200);
      const jNorm = await rNorm.json();
      assertEquals(jNorm.filas.map((f: any) => f.orden_id), [ORD_ACTIVA]);
      assertEquals(jNorm.filas[0].etiqueta, "Transportes Norte #1");

      // ver_salidos=true: solo ORD_SALIO_2 y ORD_SALIO_1 (sin ORD_LIB_OT que tiene salio_el=null), ordenados por salio_el DESC
      const rSal = await app.request("/produccion/matriz?linea=plataforma&ver_salidos=true", { headers });
      assertEquals(rSal.status, 200);
      const jSal = await rSal.json();
      assertEquals(jSal.filas.map((f: any) => f.orden_id), [ORD_SALIO_2, ORD_SALIO_1]);
      assertEquals(jSal.filas[0].salio_el, "2026-12-10T15:00:00Z");
      assertEquals(jSal.filas[1].salio_el, "2026-12-08T10:00:00Z");
      // Numeración consecutiva sobre todas las órdenes de la línea (#4 y #3)
      assertEquals(jSal.filas[0].etiqueta, "Transportes Norte #4");
      assertEquals(jSal.filas[1].etiqueta, "Transportes Norte #3");
    },
  );
});

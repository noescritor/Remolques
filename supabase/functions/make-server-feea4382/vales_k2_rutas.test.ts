import { assertEquals, assertExists, assertFalse } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const ALM_PRIN = "a1000001-0000-4000-8000-000000000001";
const ALM_PROD = "a1000002-0000-4000-8000-000000000002";
const ORD_1 = "e1000001-0000-4000-8000-000000000001";
const VALE_1 = "f1000001-0000-4000-8000-000000000001";
const LINEA_DESP = "d1000001-0000-4000-8000-000000000001";

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function conMockK2(
  opts: {
    rol?: string;
    areaOperativa?: string | null;
    fallarRpc?: boolean;
    faltanteRpc?: boolean;
    yaCanceladoRpc?: boolean;
    valeDeDespieceRpc?: boolean;
  },
  fn: (ctx: { rpcCalls: Array<{ rpc: string; body: any }> }) => Promise<void>,
) {
  const rpcCalls: Array<{ rpc: string; body: any }> = [];

  const server = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const accept = req.headers.get("accept") || "";
    const wantSingle = accept.includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return jsonRes({ id: USER_ID, email: "op@demo.local", user_metadata: { organizacion_id: ORG_A, nombre: "Operador Demo" } });
    }
    if (url.pathname === "/auth/v1/admin/users") {
      return jsonRes({ users: [{ id: USER_ID, email: "op@demo.local", user_metadata: { nombre: "Operador Demo" } }] });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = {
        usuario_id: USER_ID,
        organizacion_id: ORG_A,
        rol: opts.rol ?? "usuario",
        area_operativa: opts.areaOperativa ?? null,
      };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/vales_almacen") {
      const rows = [
        {
          id: VALE_1,
          organizacion_id: ORG_A,
          folio: "VA-0001",
          tipo: "traspaso",
          almacen_origen_id: ALM_PRIN,
          almacen_destino_id: ALM_PROD,
          orden_trabajo_id: ORD_1,
          estado: "entregado",
          solicitado_por_texto: "Carlos",
          entregado_por: USER_ID,
          entregado_at: "2026-12-09T10:00:00Z",
          cancelado_por: null,
          cancelado_at: null,
          motivo_cancelacion: null,
          motivo_ajuste: null,
          notas: "Para chasis",
          created_at: "2026-12-09T10:00:00Z",
        },
        {
          id: "f2000001-0000-4000-8000-000000000002",
          organizacion_id: ORG_B,
          folio: "VA-9999",
          tipo: "salida",
          almacen_origen_id: ALM_PRIN,
          almacen_destino_id: null,
          orden_trabajo_id: ORD_1,
          estado: "entregado",
          entregado_at: "2026-12-09T10:00:00Z",
          created_at: "2026-12-09T10:00:00Z",
        },
      ].filter((r) => url.searchParams.get("organizacion_id") !== `eq.${ORG_A}` || r.organizacion_id === ORG_A);
      return jsonRes(rows);
    }
    if (url.pathname === "/rest/v1/vales_almacen_lineas") {
      return jsonRes([
        {
          id: "l1000001-0000-4000-8000-000000000001",
          organizacion_id: ORG_A,
          vale_id: VALE_1,
          producto_id: "prod-1",
          cantidad: 4,
          despiece_linea_id: null,
          ajuste_faltante: 0,
          cantidad_de_apartado: 0,
          cantidad_de_libre: 4,
        },
      ]);
    }
    if (url.pathname === "/rest/v1/almacenes") {
      return jsonRes([
        { id: ALM_PRIN, organizacion_id: ORG_A, nombre: "Principal", tipo: "principal" },
        { id: ALM_PROD, organizacion_id: ORG_A, nombre: "Producción", tipo: "produccion" },
      ]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      const row = { id: ORD_1, organizacion_id: ORG_A, nomenclatura_id: "PLAT-01", etiqueta: "Plataforma Norte #1", modelo: "Plataforma" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/productos") {
      return jsonRes([
        { id: "prod-1", organizacion_id: ORG_A, nombre: "Placa 1/4", unidad: "PZA" },
      ]);
    }
    if (url.pathname === "/rest/v1/orden_despiece_lineas") {
      const row = { id: LINEA_DESP, orden_trabajo_id: ORD_1, organizacion_id: ORG_A };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/fases_despiece") {
      const row = { clave: "paso_1", nombre: "Paso 1", organizacion_id: ORG_A };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/registrar_vale_almacen") {
      const body = await req.json();
      rpcCalls.push({ rpc: "registrar_vale_almacen", body });
      if (opts.fallarRpc) {
        return jsonRes({ code: "XX000", message: "pg_secret_internal_error_vales" }, 500);
      }
      if (opts.faltanteRpc) {
        return jsonRes({
          code: "P0001",
          message: 'existencia_insuficiente: Existencia insuficiente de "Placa 1/4" en almacén "Principal" (disponible: 2, pedido: 5)',
          details: JSON.stringify([
            {
              producto_id: "prod-1",
              producto_nombre: "Placa 1/4",
              almacen_id: ALM_PRIN,
              almacen_nombre: "Principal",
              disponible: 2,
              disponible_libre: 2,
              disponible_apartado: 0,
              pedido: 5,
              faltante: 3,
              en_otros_almacenes: [
                { almacen_id: ALM_PROD, almacen_nombre: "Producción", disponible_libre: 12 },
              ],
            },
          ]),
        }, 400);
      }
      return jsonRes({ ok: true, vale_id: VALE_1, folio: "VA-0001", tipo: body.p_vale.tipo, estado: "entregado", lineas: [] });
    }
    if (url.pathname === "/rest/v1/rpc/cancelar_vale_almacen") {
      const body = await req.json();
      rpcCalls.push({ rpc: "cancelar_vale_almacen", body });
      if (opts.yaCanceladoRpc) {
        return jsonRes({ code: "P0001", message: "vale_ya_cancelado: El vale VA-0001 ya fue cancelado" }, 400);
      }
      if (opts.valeDeDespieceRpc) {
        return jsonRes({
          code: "P0001",
          message: "vale_de_despiece: Este vale viene de una entrega de despiece; anúlala desde el checklist del equipo",
        }, 400);
      }
      return jsonRes({ ok: true, vale_id: VALE_1, folio: "VA-0001", estado: "cancelado" });
    }
    if (url.pathname === "/rest/v1/rpc/entregar_fase_despiece") {
      const body = await req.json();
      rpcCalls.push({ rpc: "entregar_fase_despiece", body });
      if (opts.faltanteRpc) {
        return jsonRes({
          code: "P0001",
          message: "existencia_insuficiente: Existencia insuficiente para entregar la fase completa (2 productos con faltante)",
          details: JSON.stringify([
            {
              producto_id: "prod-1",
              producto_nombre: "Placa 1/4",
              almacen_id: ALM_PROD,
              almacen_nombre: "Producción",
              disponible: 0,
              pedido: 4,
              faltante: 4,
              en_otros_almacenes: [
                { almacen_id: ALM_PRIN, almacen_nombre: "Principal", disponible_libre: 50 },
              ],
            },
            {
              producto_id: "prod-2",
              producto_nombre: "Canal 6",
              almacen_id: ALM_PROD,
              almacen_nombre: "Producción",
              disponible: 1,
              pedido: 3,
              faltante: 2,
              en_otros_almacenes: [],
            },
          ]),
        }, 400);
      }
      return jsonRes({ success: true, entregas_creadas: 3, vales_creados: 2 });
    }
    if (url.pathname === "/rest/v1/rpc/registrar_entrega_despiece") {
      const body = await req.json();
      rpcCalls.push({ rpc: "registrar_entrega_despiece", body });
      if (opts.faltanteRpc) {
        return jsonRes({
          code: "P0001",
          message: 'existencia_insuficiente: Existencia insuficiente de "Placa 1/4" en almacén "Producción" (disponible: 1, pedido: 4)',
          details: JSON.stringify([
            {
              producto_id: "prod-1",
              producto_nombre: "Placa 1/4",
              almacen_id: ALM_PROD,
              almacen_nombre: "Producción",
              disponible: 1,
              pedido: 4,
              faltante: 3,
            },
          ]),
        }, 400);
      }
      return jsonRes({ success: true, entrega_id: "e1", vale_id: VALE_1, vale_folio: "VA-0002" });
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

Deno.test("K2 POST /vales-almacen: 403 para usuario sin área Almacén o Producción", async () => {
  await conMockK2({ rol: "usuario", areaOperativa: "Ventas" }, async ({ rpcCalls }) => {
    const r = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "traspaso",
        almacen_origen_id: ALM_PRIN,
        almacen_destino_id: ALM_PROD,
        lineas: [{ producto_id: "prod-1", cantidad: 2 }],
      }),
    });
    assertEquals(r.status, 403);
    const body = await r.json();
    assertEquals(body.codigo, "sin_permiso_vales");
    assertEquals(rpcCalls.length, 0);

    const rCan = await app.request(`/vales-almacen/${VALE_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "No procede" }),
    });
    assertEquals(rCan.status, 403);
  });
});

Deno.test("K2 POST /vales-almacen: 200 para área Producción y cancelación 200", async () => {
  await conMockK2({ rol: "usuario", areaOperativa: "Producción" }, async ({ rpcCalls }) => {
    const r = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "traspaso",
        almacen_origen_id: ALM_PRIN,
        almacen_destino_id: ALM_PROD,
        orden_trabajo_id: ORD_1,
        lineas: [{ producto_id: "prod-1", cantidad: 4 }],
      }),
    });
    assertEquals(r.status, 200);
    const body = await r.json();
    assertEquals(body.folio, "VA-0001");
    assertEquals(rpcCalls.length, 1);
    assertEquals(rpcCalls[0].rpc, "registrar_vale_almacen");

    const rCan = await app.request(`/vales-almacen/${VALE_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Equivocación" }),
    });
    assertEquals(rCan.status, 200);
    const bCan = await rCan.json();
    assertEquals(bCan.estado, "cancelado");
  });
});

Deno.test("K2 POST /vales-almacen: 409 con detalle del faltante y validaciones 400 / 500 sin fuga", async () => {
  await conMockK2({ rol: "usuario", areaOperativa: "Almacén", faltanteRpc: true }, async () => {
    const r = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "salida",
        almacen_origen_id: ALM_PRIN,
        orden_trabajo_id: ORD_1,
        lineas: [{ producto_id: "prod-1", cantidad: 5 }],
      }),
    });
    assertEquals(r.status, 409);
    const body = await r.json();
    assertEquals(body.codigo, "existencia_insuficiente");
    assertExists(body.faltantes);
    assertEquals(body.faltantes.length, 1);
    assertEquals(body.faltantes[0].faltante, 3);
    assertEquals(body.faltantes[0].disponible, 2);

    // 400 si ajustar_faltante=true sin motivo
    const rMot = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "salida",
        almacen_origen_id: ALM_PRIN,
        orden_trabajo_id: ORD_1,
        ajustar_faltante: true,
        motivo_ajuste: "   ",
        lineas: [{ producto_id: "prod-1", cantidad: 5 }],
      }),
    });
    assertEquals(rMot.status, 400);
    assertEquals((await rMot.json()).codigo, "motivo_ajuste_requerido");

    // 400 almacenes iguales
    const rIg = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "traspaso",
        almacen_origen_id: ALM_PRIN,
        almacen_destino_id: ALM_PRIN,
        lineas: [{ producto_id: "prod-1", cantidad: 1 }],
      }),
    });
    assertEquals(rIg.status, 400);
    assertEquals((await rIg.json()).codigo, "almacenes_iguales");
  });

  // 500 sin texto interno
  await conMockK2({ rol: "admin", fallarRpc: true }, async () => {
    const r = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "salida",
        almacen_origen_id: ALM_PRIN,
        orden_trabajo_id: ORD_1,
        lineas: [{ producto_id: "prod-1", cantidad: 1 }],
      }),
    });
    assertEquals(r.status, 500);
    const b = await r.json();
    assertEquals(b.codigo, "error_interno");
    assertFalse(String(b.error || "").includes("pg_secret_internal_error_vales"));
  });
});

Deno.test("K2 GET /vales-almacen enriquece nombres y filtra por organización", async () => {
  await conMockK2({ rol: "usuario", areaOperativa: "Ventas" }, async () => {
    const r = await app.request("/vales-almacen", { headers: HEADERS });
    assertEquals(r.status, 200);
    const body = await r.json();
    assertEquals(body.vales.length, 1);
    assertEquals(body.vales[0].folio, "VA-0001");
    assertEquals(body.vales[0].almacen_origen_nombre, "Principal");
    assertEquals(body.vales[0].almacen_destino_nombre, "Producción");
    assertEquals(body.vales[0].equipo_etiqueta, "Plataforma Norte #1");
    assertEquals(body.vales[0].lineas[0].producto_nombre, "Placa 1/4");
  });
});

Deno.test("K2 POST /ordenes-trabajo/:id/despiece/entregar envía almacen_id/ajuste y mapea 409 faltante", async () => {
  await conMockK2({ rol: "admin", faltanteRpc: true }, async ({ rpcCalls }) => {
    const rFalt = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        linea_id: LINEA_DESP,
        cantidad: 4,
        almacen_id: ALM_PROD,
        ajustar_faltante: false,
      }),
    });
    assertEquals(rFalt.status, 409);
    const bFalt = await rFalt.json();
    assertEquals(bFalt.codigo, "existencia_insuficiente");
    assertExists(bFalt.faltantes);
    assertEquals(bFalt.faltantes[0].faltante, 3);
    assertEquals(rpcCalls[0].body.p_almacen_id, ALM_PROD);
    assertEquals(rpcCalls[0].body.p_ajustar_faltante, false);
  });

  await conMockK2({ rol: "admin", faltanteRpc: false }, async ({ rpcCalls }) => {
    const rOk = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        linea_id: LINEA_DESP,
        cantidad: 4,
        almacen_id: ALM_PROD,
        ajustar_faltante: true,
        motivo_ajuste: "Conteo pendiente",
      }),
    });
    assertEquals(rOk.status, 200);
    assertEquals(rpcCalls[0].body.p_almacen_id, ALM_PROD);
    assertEquals(rpcCalls[0].body.p_ajustar_faltante, true);
    assertEquals(rpcCalls[0].body.p_motivo_ajuste, "Conteo pendiente");
  });
});

Deno.test("K2 R2 B1: cancelar vale de despiece responde 409 vale_de_despiece", async () => {
  await conMockK2({ rol: "admin", valeDeDespieceRpc: true }, async () => {
    const r = await app.request(`/vales-almacen/${VALE_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Intento directo" }),
    });
    assertEquals(r.status, 409);
    const body = await r.json();
    assertEquals(body.codigo, "vale_de_despiece");
  });
});

Deno.test("K2 R2 B3: faltante en POST /vales-almacen preserva en_otros_almacenes", async () => {
  await conMockK2({ rol: "admin", faltanteRpc: true }, async () => {
    const r = await app.request("/vales-almacen", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        tipo: "salida",
        almacen_origen_id: ALM_PRIN,
        orden_trabajo_id: ORD_1,
        lineas: [{ producto_id: "prod-1", cantidad: 5 }],
      }),
    });
    assertEquals(r.status, 409);
    const body = await r.json();
    assertEquals(body.faltantes[0].en_otros_almacenes.length, 1);
    assertEquals(body.faltantes[0].en_otros_almacenes[0].almacen_nombre, "Producción");
    assertEquals(body.faltantes[0].en_otros_almacenes[0].disponible_libre, 12);
  });
});

Deno.test("K2 R2 B4: /despiece/entregar con ajustar_faltante=true exige permiso de vales", async () => {
  // Usuario sin área + ajustar_faltante=true -> 403 sin llamar RPC
  await conMockK2({ rol: "usuario", areaOperativa: null }, async ({ rpcCalls }) => {
    const r = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        linea_id: LINEA_DESP,
        cantidad: 2,
        almacen_id: ALM_PROD,
        ajustar_faltante: true,
        motivo_ajuste: "Intento sin permiso",
      }),
    });
    assertEquals(r.status, 403);
    const body = await r.json();
    assertEquals(body.codigo, "sin_permiso_vales");
    assertEquals(rpcCalls.length, 0);

    // Sin ajustar_faltante -> 200 permitido
    const rSin = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        linea_id: LINEA_DESP,
        cantidad: 2,
        almacen_id: ALM_PROD,
        ajustar_faltante: false,
      }),
    });
    assertEquals(rSin.status, 200);
    assertEquals(rpcCalls.length, 1);
  });

  // Usuario con área Producción + ajustar_faltante=true -> 200
  await conMockK2({ rol: "usuario", areaOperativa: "Producción" }, async ({ rpcCalls }) => {
    const r = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        linea_id: LINEA_DESP,
        cantidad: 2,
        almacen_id: ALM_PROD,
        ajustar_faltante: true,
        motivo_ajuste: "Ajuste autorizado",
      }),
    });
    assertEquals(r.status, 200);
    assertEquals(rpcCalls.length, 1);
    assertEquals(rpcCalls[0].body.p_ajustar_faltante, true);
  });
});

Deno.test("K2 R2 B4 (Claude): ajustar_faltante no booleano no brinca el permiso ni ajusta", async () => {
  // Usuario sin área manda "true" / 1: no debe llegar a la RPC con p_ajustar_faltante=true
  for (const valor of ["true", 1, "1"]) {
    await conMockK2({ rol: "usuario", areaOperativa: null }, async ({ rpcCalls }) => {
      const r1 = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar`, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify({
          linea_id: LINEA_DESP,
          cantidad: 2,
          almacen_id: ALM_PROD,
          ajustar_faltante: valor,
          motivo_ajuste: "Intento con texto",
        }),
      });
      await r1.body?.cancel();
      const r2 = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar-fase`, {
        method: "POST",
        headers: HEADERS,
        body: JSON.stringify({
          fase_clave: "paso_1",
          almacen_id: ALM_PROD,
          ajustar_faltante: valor,
          motivo_ajuste: "Intento con texto",
        }),
      });
      await r2.body?.cancel();
      const conAjuste = rpcCalls.filter((c: any) => c.body?.p_ajustar_faltante === true);
      assertEquals(conAjuste.length, 0, `ajustar_faltante=${JSON.stringify(valor)} llegó a la RPC como true`);
    });
  }
});

Deno.test("K2 R2 B2+B3+B4: /despiece/entregar-fase pasa params, mapea faltantes y exige permiso al ajustar", async () => {
  // Usuario sin área + ajustar_faltante=true -> 403 sin llamar RPC
  await conMockK2({ rol: "usuario", areaOperativa: null }, async ({ rpcCalls }) => {
    const r = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar-fase`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        fase_clave: "paso_1",
        almacen_id: ALM_PROD,
        ajustar_faltante: true,
        motivo_ajuste: "Intento sin permiso",
      }),
    });
    assertEquals(r.status, 403);
    assertEquals((await r.json()).codigo, "sin_permiso_vales");
    assertEquals(rpcCalls.length, 0);
  });

  // Usuario con área Producción + ajustar_faltante=true -> 200 y parámetros llegan a la RPC
  await conMockK2({ rol: "usuario", areaOperativa: "Producción" }, async ({ rpcCalls }) => {
    const r = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar-fase`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        fase_clave: "paso_1",
        almacen_id: ALM_PROD,
        ajustar_faltante: true,
        motivo_ajuste: "Conteo físico",
      }),
    });
    assertEquals(r.status, 200);
    assertEquals(rpcCalls.length, 1);
    assertEquals(rpcCalls[0].rpc, "entregar_fase_despiece");
    assertEquals(rpcCalls[0].body.p_almacen_id, ALM_PROD);
    assertEquals(rpcCalls[0].body.p_ajustar_faltante, true);
    assertEquals(rpcCalls[0].body.p_motivo_ajuste, "Conteo físico");
  });

  // Faltante en fase completa -> 409 con 2 faltantes y en_otros_almacenes
  await conMockK2({ rol: "admin", faltanteRpc: true }, async () => {
    const r = await app.request(`/ordenes-trabajo/${ORD_1}/despiece/entregar-fase`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        fase_clave: "paso_1",
        almacen_id: ALM_PROD,
      }),
    });
    assertEquals(r.status, 409);
    const body = await r.json();
    assertEquals(body.codigo, "existencia_insuficiente");
    assertEquals(body.faltantes.length, 2);
    assertEquals(body.faltantes[0].en_otros_almacenes[0].almacen_nombre, "Principal");
    assertEquals(body.faltantes[0].en_otros_almacenes[0].disponible_libre, 50);
  });
});

import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

// Pruebas de extremo a extremo por las RUTAS reales de Hono (app.request(...)):
// - Cada uno de los 4 eventos automáticos crea avisos, el reintento NO duplica.
// - Fallo inyectado al crear aviso NO revierte ni falla la operación principal.
// - Solo admin/propietario cambia el área operativa de un miembro.
// - Conteo y lista filtrados por organización y área.

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_ADMIN_A = "aaaa0001-0000-4000-8000-000000000001";
const U_PROD_A = "aaaa0002-0000-4000-8000-000000000002";
const U_ALM_A = "aaaa0003-0000-4000-8000-000000000003";
const FAC_1 = "55550001-0000-4000-8000-000000000001";
const PART_1 = "55550002-0000-4000-8000-000000000002";
const COMP_1 = "66660001-0000-4000-8000-000000000001";
const COT_1 = "77770001-0000-4000-8000-000000000001";
const ORD_1 = "88880001-0000-4000-8000-000000000001";
const FASE_INT = "99990000-0000-4000-8000-000000000000";
const FASE_ULT = "99990001-0000-4000-8000-000000000001";

interface MockEnvOpts {
  userId?: string;
  userEmail?: string;
  orgId?: string;
  rol?: "propietario" | "admin" | "usuario";
  area?: string | null;
  fallarCrearAviso?: boolean;
  facturaConEquipo?: boolean;
  cotizacionYaExistia?: boolean;
  compraYaRecibida?: boolean;
  avisosEnBd?: Array<Record<string, unknown>>;
}

async function conMockSupabase(
  opts: MockEnvOpts,
  fn: (ctx: {
    avisosCreados: Array<Record<string, unknown>>;
    rpcs: Array<{ name: string; body: any }>;
  }) => Promise<void>,
) {
  const userId = opts.userId || U_ADMIN_A;
  const userEmail = opts.userEmail || "admin@org-a.test";
  const orgId = opts.orgId || ORG_A;
  const rol = opts.rol || "admin";
  const area = opts.area !== undefined ? opts.area : "Dirección";

  const avisosCreados: Array<Record<string, unknown>> = [];
  const dedupKeys = new Set<string>();
  const rpcs: Array<{ name: string; body: any }> = [];
  let ordenCancelada = false;
  let cancelSeq = 0;
  let clienteActual: string | null = "cli-A";

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return json({ id: userId, email: userEmail, user_metadata: { nombre: userEmail } });
    }

    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: orgId, usuario_id: userId, rol, area_operativa: area };
      return json(wantSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/facturas_proveedor") {
      const row = opts.facturaConEquipo === false
        ? { id: FAC_1, folio: "F-SIN-EQ", compra_id: null, proyecto_id: null }
        : { id: FAC_1, folio: "F-001", compra_id: COMP_1, proyecto_id: null };
      return json(wantSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/compras_proveedor") {
      const row = {
        id: COMP_1,
        organizacion_id: orgId,
        folio: "OC-001",
        estado: req.method === "GET" ? "Pendiente" : "Recibida",
        orden_trabajo_id: ORD_1,
        cotizacion_id: null,
        proyecto_id: null,
      };
      return json(wantSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/cotizaciones") {
      const row = {
        id: COT_1,
        organizacion_id: orgId,
        folio: "COT-01",
        estado: "Aprobada",
        cliente_id: null,
        cliente: { nombre_razon_social: "Cliente Test" },
        items: [{ id: "it-1", descripcion: "Dolly 2 ejes", cantidad: 1, producto_id: null }],
      };
      return json(wantSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/lineas_producto") {
      return json([{ id: "lin-1", clave: "plataforma", nombre: "Plataforma" }]);
    }

    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      if (req.method === "POST") {
        const created = [{ id: ORD_1, nomenclatura_id: "01-CLI011226-1", etiqueta: null, proyecto_id: null }];
        return json(created, 201);
      }
      // GET ordenes_trabajo: si busca por cotizacion_id
      const cotFilter = url.searchParams.get("cotizacion_id");
      if (cotFilter) {
        if (opts.cotizacionYaExistia) {
          return json([{ id: ORD_1, nomenclatura_id: "01-CLI011226-1", cancelada_el: null }]);
        }
        return json([]);
      }
      const row = { id: ORD_1, organizacion_id: orgId, nomenclatura_id: "01-CLI011226-1", etiqueta: null, proyecto_id: null };
      return json(wantSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/avisos_area") {
      let rows = (opts.avisosEnBd || []).slice();
      const orgEq = url.searchParams.get("organizacion_id");
      if (orgEq?.startsWith("eq.")) {
        const targetOrg = orgEq.slice(3);
        rows = rows.filter((r) => r.organizacion_id === targetOrg);
      }
      const destParam = url.searchParams.get("area_destino");
      if (destParam?.startsWith("eq.")) {
        const d = destParam.slice(3);
        rows = rows.filter((r) => r.area_destino === d);
      } else if (destParam?.startsWith("in.(") && destParam.endsWith(")")) {
        const vals = destParam.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
        rows = rows.filter((r) => vals.includes(String(r.area_destino)));
      }
      return json(rows);
    }

    if (url.pathname === "/rest/v1/avisos_lecturas") {
      return json([]);
    }

    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;
      rpcs.push({ name, body });

      if (name === "crear_aviso_area") {
        if (opts.fallarCrearAviso) {
          return json({ message: "error_simulado_aviso: fallo intencional" }, 500);
        }
        const key = body?.p_clave_dedup ? `${body.p_org}:${body.p_clave_dedup}` : null;
        if (key && dedupKeys.has(key)) {
          return json({ insertado: false, duplicado: true, aviso: null });
        }
        if (key) dedupKeys.add(key);
        const av = {
          id: `av-${avisosCreados.length + 1}`,
          organizacion_id: body.p_org,
          area_destino: body.p_area_destino,
          titulo: body.p_titulo,
          mensaje: body.p_mensaje,
          tipo: body.p_tipo,
          evento_codigo: body.p_evento_codigo,
          clave_dedup: body.p_clave_dedup,
          orden_trabajo_id: body.p_orden_trabajo_id,
        };
        avisosCreados.push(av);
        return json({ insertado: true, duplicado: false, aviso: av });
      }

      if (name === "recibir_factura_almacen") {
        return json({ recepcion_id: "rec-1", total_lineas: 1, lineas: [] });
      }
      if (name === "recibir_compra_proveedor") {
        return json({ ok: true, ya_recibida: Boolean(opts.compraYaRecibida) });
      }
      if (name === "obtener_siguiente_produccion") {
        return json(101);
      }
      if (name === "crear_fases_orden") {
        return json({ ok: true });
      }
      if (name === "cancelar_orden_trabajo") {
        if (ordenCancelada) {
          return json({
            ok: true,
            ya_cancelada: true,
            orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", cancelada_el: `2026-12-04T12:0${cancelSeq}:00Z`, proyecto_id: null },
          });
        }
        ordenCancelada = true;
        cancelSeq++;
        return json({
          ok: true,
          ya_cancelada: false,
          orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", cancelada_el: `2026-12-04T12:0${cancelSeq}:00Z`, proyecto_id: null },
        });
      }
      if (name === "reactivar_orden_trabajo") {
        if (!ordenCancelada) {
          return json({
            ok: true,
            ya_activa: true,
            orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", proyecto_id: null },
          });
        }
        ordenCancelada = false;
        // Respuesta real de la RPC: NO trae cambio_id ni updated_at
        return json({
          ok: true,
          ya_activa: false,
          orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", proyecto_id: null },
        });
      }
      if (name === "cambiar_cliente_orden_trabajo") {
        const nuevoCli = body?.p_cliente_id ?? null;
        if (nuevoCli === clienteActual) {
          return json({
            ok: true,
            sin_cambios: true,
            orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", cliente_id: clienteActual, proyecto_id: null },
          });
        }
        clienteActual = nuevoCli;
        // Respuesta real de la RPC: NO trae cambio_id
        return json({
          ok: true,
          sin_cambios: false,
          orden: { id: ORD_1, nomenclatura_id: "01-CLI011226-1", cliente_id: clienteActual, proyecto_id: null },
        });
      }
      if (name === "actualizar_fase_orden") {
        const esUltima = body?.p_fase === FASE_ULT;
        return json({
          ok: true,
          fase: { id: "of-1", fase_id: body?.p_fase, estado: body?.p_estado || "terminada" },
          orden: esUltima
            ? { id: ORD_1, estado: "Terminado", estado_kanban: "completada" }
            : { id: ORD_1, estado: "En Proceso", estado_kanban: "en_proceso" },
          avisos: [],
        });
      }
      if (name === "actualizar_area_miembro") {
        return json({ usuario_id: body.p_usuario_id, area_operativa: body.p_area_operativa });
      }
      if (name === "contar_avisos_no_leidos") {
        const list = (opts.avisosEnBd || []).filter(
          (a) =>
            a.organizacion_id === body.p_org &&
            (rol === "admin" || rol === "propietario" || a.area_destino === "Todos" || a.area_destino === area),
        );
        return json(list.length);
      }
      if (name === "marcar_aviso_leido") {
        return json({ ok: true, aviso_id: body.p_aviso_id });
      }
      if (name === "marcar_todos_avisos_leidos") {
        return json({ ok: true, marcados: 2 });
      }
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
    await fn({ avisosCreados, rpcs });
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-test" };

Deno.test("Evento 1a (Almacén factura ligada): emite 1 aviso a Producción y reintento no duplica", async () => {
  await conMockSupabase({ facturaConEquipo: true }, async ({ avisosCreados }) => {
    const body = JSON.stringify({ lineas: [{ partida_id: PART_1, producto_id: "prod-1", cantidad_recibida: 2 }] });
    const r1 = await app.request(`/almacen/facturas/${FAC_1}/recibir`, { method: "POST", headers: HEADERS, body });
    assertEquals(r1.status, 201, await r1.clone().text());
    const j1 = await r1.json();
    assertEquals(j1.equipos_vinculados.length, 1);
    assertEquals(avisosCreados.length, 1);
    assertEquals(avisosCreados[0].area_destino, "Producción");
    assertStringIncludes(String(avisosCreados[0].mensaje), "01-CLI011226-1");

    // Reintento con misma recepción -> NO duplica gracias a clave_dedup
    const r2 = await app.request(`/almacen/facturas/${FAC_1}/recibir`, { method: "POST", headers: HEADERS, body });
    assertEquals(r2.status, 201);
    assertEquals(avisosCreados.length, 1);
  });
});

Deno.test("Evento 1a (Almacén factura SIN equipo): no inventa vínculo ni crea aviso automático", async () => {
  await conMockSupabase({ facturaConEquipo: false }, async ({ avisosCreados }) => {
    const body = JSON.stringify({ lineas: [{ partida_id: PART_1, producto_id: "prod-1", cantidad_recibida: 2 }] });
    const r1 = await app.request(`/almacen/facturas/${FAC_1}/recibir`, { method: "POST", headers: HEADERS, body });
    assertEquals(r1.status, 201);
    const j1 = await r1.json();
    assertEquals(j1.equipos_vinculados.length, 0);
    assertEquals(avisosCreados.length, 0);
  });
});

Deno.test("Evento 1b (Compra proveedor Recibida): emite 1 aviso a Producción y reintento no duplica", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    const body = JSON.stringify({ estado: "Recibida" });
    const r1 = await app.request(`/compras-proveedor/${COMP_1}`, { method: "PUT", headers: HEADERS, body });
    assertEquals(r1.status, 200, await r1.clone().text());
    assertEquals(avisosCreados.length, 1);
    assertEquals(avisosCreados[0].area_destino, "Producción");

    const r2 = await app.request(`/compras-proveedor/${COMP_1}`, { method: "PUT", headers: HEADERS, body });
    assertEquals(r2.status, 200);
    assertEquals(avisosCreados.length, 1);
  });
});

Deno.test("Evento 2 (Cotización aprobada -> generar órdenes): avisa a Producción y Almacén, reintento no duplica", async () => {
  await conMockSupabase({ cotizacionYaExistia: false }, async ({ avisosCreados }) => {
    const r1 = await app.request(`/cotizaciones/${COT_1}/generar-ordenes`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({}),
    });
    assertEquals(r1.status, 200, await r1.clone().text());
    assertEquals(avisosCreados.length, 2);
    assertEquals(avisosCreados.map((a) => a.area_destino).sort(), ["Almacén", "Producción"]);

    // Reintento sobre la misma cotización -> dedup bloquea duplicados
    const r2 = await app.request(`/cotizaciones/${COT_1}/generar-ordenes`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({}),
    });
    assertEquals(r2.status, 200);
    assertEquals(avisosCreados.length, 2);
  });
});

Deno.test("Evento 3 (Cancelar, reactivar y cambiar cliente de equipo): avisa a Producción, Almacén y CxC sin duplicar", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    const rCanc = await app.request(`/ordenes-trabajo/${ORD_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Cliente canceló pedido" }),
    });
    assertEquals(rCanc.status, 200, await rCanc.clone().text());
    assertEquals(avisosCreados.length, 3);
    assertEquals(avisosCreados.map((a) => a.area_destino).sort(), ["Almacén", "Cuentas por cobrar", "Producción"]);

    // Reintento cancelar -> no duplica
    await app.request(`/ordenes-trabajo/${ORD_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Cliente canceló pedido" }),
    });
    assertEquals(avisosCreados.length, 3);

    const rReac = await app.request(`/ordenes-trabajo/${ORD_1}/reactivar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Se retoma" }),
    });
    assertEquals(rReac.status, 200, await rReac.clone().text());
    assertEquals(avisosCreados.length, 6);

    const rCli = await app.request(`/ordenes-trabajo/${ORD_1}/cliente`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ cliente_id: "cli-2", motivo: "Reasignación" }),
    });
    assertEquals(rCli.status, 200, await rCli.clone().text());
    assertEquals(avisosCreados.length, 9);
  });
});

Deno.test("Evento 4 (Última fase terminada): avisa a Ventas y Cuentas por cobrar, reintento no duplica", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    const body = JSON.stringify({ estado: "terminada" });
    const r1 = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_ULT}`, {
      method: "PUT",
      headers: HEADERS,
      body,
    });
    assertEquals(r1.status, 200, await r1.clone().text());
    assertEquals(avisosCreados.length, 2);
    assertEquals(avisosCreados.map((a) => a.area_destino).sort(), ["Cuentas por cobrar", "Ventas"]);

    const r2 = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_ULT}`, {
      method: "PUT",
      headers: HEADERS,
      body,
    });
    assertEquals(r2.status, 200);
    assertEquals(avisosCreados.length, 2);
  });
});

Deno.test("Fallo inyectado al crear aviso NO revierte ni falla la operación principal", async () => {
  await conMockSupabase({ fallarCrearAviso: true, facturaConEquipo: true }, async ({ avisosCreados }) => {
    const rAlmacen = await app.request(`/almacen/facturas/${FAC_1}/recibir`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ lineas: [{ partida_id: PART_1, producto_id: "prod-1", cantidad_recibida: 1 }] }),
    });
    assertEquals(rAlmacen.status, 201);

    const rFase = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_ULT}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada" }),
    });
    assertEquals(rFase.status, 200);

    const rCanc = await app.request(`/ordenes-trabajo/${ORD_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Motivo válido" }),
    });
    assertEquals(rCanc.status, 200);

    assertEquals(avisosCreados.length, 0);
  });
});

Deno.test("PUT /equipo/:usuarioId/area: solo admin/propietario puede cambiar el área", async () => {
  await conMockSupabase({ userId: U_PROD_A, rol: "usuario", area: "Producción" }, async () => {
    const rDenied = await app.request(`/equipo/${U_ALM_A}/area`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ area_operativa: "Ventas" }),
    });
    assertEquals(rDenied.status, 403);
  });

  await conMockSupabase({ userId: U_ADMIN_A, rol: "admin", area: "Dirección" }, async () => {
    const rOk = await app.request(`/equipo/${U_ALM_A}/area`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ area_operativa: "Almacén" }),
    });
    assertEquals(rOk.status, 200);
    const data = await rOk.json();
    assertEquals(data.ok, true);
    assertEquals(data.miembro.area_operativa, "Almacén");
  });
});

Deno.test("GET /avisos/conteo y GET /avisos filtran por organización y área del usuario", async () => {
  const avisosEnBd = [
    { id: "a1", organizacion_id: ORG_A, area_destino: "Producción", titulo: "Para Prod", mensaje: "M1", tipo: "manual", created_at: "2026-12-04T10:00:00Z" },
    { id: "a2", organizacion_id: ORG_A, area_destino: "Almacén", titulo: "Para Alm", mensaje: "M2", tipo: "manual", created_at: "2026-12-04T10:01:00Z" },
    { id: "a3", organizacion_id: ORG_A, area_destino: "Todos", titulo: "Para Todos", mensaje: "M3", tipo: "manual", created_at: "2026-12-04T10:02:00Z" },
    { id: "b1", organizacion_id: ORG_B, area_destino: "Todos", titulo: "Otra Org", mensaje: "M4", tipo: "manual", created_at: "2026-12-04T10:03:00Z" },
  ];

  // Usuario de Producción en Org A -> solo ve a1 y a3 (conteo = 2)
  await conMockSupabase({ userId: U_PROD_A, orgId: ORG_A, rol: "usuario", area: "Producción", avisosEnBd }, async () => {
    const rc = await app.request("/avisos/conteo", { headers: HEADERS });
    assertEquals(rc.status, 200);
    assertEquals((await rc.json()).no_leidos, 2);

    const rl = await app.request("/avisos", { headers: HEADERS });
    assertEquals(rl.status, 200);
    const jl = await rl.json();
    assertEquals(jl.avisos.map((x: any) => x.id).sort(), ["a1", "a3"]);
  });

  // Admin en Org A -> ve a1, a2, a3 (conteo = 3), nunca b1
  await conMockSupabase({ userId: U_ADMIN_A, orgId: ORG_A, rol: "admin", area: "Dirección", avisosEnBd }, async () => {
    const rc = await app.request("/avisos/conteo", { headers: HEADERS });
    assertEquals(rc.status, 200);
    assertEquals((await rc.json()).no_leidos, 3);

    const rl = await app.request("/avisos", { headers: HEADERS });
    assertEquals(rl.status, 200);
    const jl = await rl.json();
    assertEquals(jl.avisos.map((x: any) => x.id).sort(), ["a1", "a2", "a3"]);
  });
});

Deno.test("POST /avisos y POST /avisos/leer-todos validan y responden correctamente", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    const rBad = await app.request("/avisos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ areas_destino: ["Producción"], mensaje: "x".repeat(501) }),
    });
    assertEquals(rBad.status, 400);

    const rOk = await app.request("/avisos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        areas_destino: ["Producción", "Calidad"],
        orden_trabajo_id: ORD_1,
        mensaje: "Revisar soldadura del chasis",
      }),
    });
    assertEquals(rOk.status, 201);
    assertEquals(avisosCreados.length, 2);

    const rLeerTodos = await app.request("/avisos/leer-todos", { method: "POST", headers: HEADERS });
    assertEquals(rLeerTodos.status, 200);
  });
});

Deno.test("D1: dos ciclos cancelar -> reactivar emiten 2 avisos de cada uno por área, y reactivar 2 veces seguidas no avisa", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    // Ciclo 1: cancelar -> reactivar
    const c1 = await app.request(`/ordenes-trabajo/${ORD_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Cancelación 1" }),
    });
    assertEquals(c1.status, 200);
    const r1 = await app.request(`/ordenes-trabajo/${ORD_1}/reactivar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Reactivación 1" }),
    });
    assertEquals(r1.status, 200);

    // Reintento inmediato de reactivar: RPC responde ya_activa=true y NO emite avisos
    const r1Dup = await app.request(`/ordenes-trabajo/${ORD_1}/reactivar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Doble clic" }),
    });
    assertEquals(r1Dup.status, 200);
    assertEquals((await r1Dup.json()).ya_activa, true);
    assertEquals(avisosCreados.filter((a) => a.evento_codigo === "equipo_reactivado").length, 3);

    // Ciclo 2: cancelar -> reactivar nuevamente
    const c2 = await app.request(`/ordenes-trabajo/${ORD_1}/cancelar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Cancelación 2" }),
    });
    assertEquals(c2.status, 200);
    const r2 = await app.request(`/ordenes-trabajo/${ORD_1}/reactivar`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ motivo: "Reactivación 2" }),
    });
    assertEquals(r2.status, 200);

    // 2 cancelaciones * 3 áreas = 6; 2 reactivaciones * 3 áreas = 6
    assertEquals(avisosCreados.filter((a) => a.evento_codigo === "equipo_cancelado").length, 6);
    assertEquals(avisosCreados.filter((a) => a.evento_codigo === "equipo_reactivado").length, 6);
  });
});

Deno.test("D1: cambio de cliente A -> B -> A -> B emite 3 avisos por área (9 total)", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    for (const cli of ["cli-B", "cli-A", "cli-B"]) {
      const r = await app.request(`/ordenes-trabajo/${ORD_1}/cliente`, {
        method: "PUT",
        headers: HEADERS,
        body: JSON.stringify({ cliente_id: cli, motivo: `Cambio a ${cli}` }),
      });
      assertEquals(r.status, 200);
    }
    assertEquals(avisosCreados.filter((a) => a.evento_codigo === "equipo_cambio_cliente").length, 9);
  });
});

Deno.test("D2: terminar una fase intermedia NO genera aviso; terminar la última fase sí avisa a Ventas y CxC", async () => {
  await conMockSupabase({}, async ({ avisosCreados }) => {
    // Fase intermedia: orden sigue "En Proceso" / "en_proceso"
    const rInt = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_INT}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada" }),
    });
    assertEquals(rInt.status, 200);
    const jInt = await rInt.json();
    assertEquals(jInt.orden.estado, "En Proceso");
    assertEquals(avisosCreados.length, 0);

    // Última fase: orden pasa a "Terminado" / "completada"
    const rUlt = await app.request(`/produccion/ordenes/${ORD_1}/fases/${FASE_ULT}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "terminada" }),
    });
    assertEquals(rUlt.status, 200);
    const jUlt = await rUlt.json();
    assertEquals(jUlt.orden.estado, "Terminado");
    assertEquals(avisosCreados.length, 2);
    assertEquals(avisosCreados.map((a) => a.area_destino).sort(), ["Cuentas por cobrar", "Ventas"]);
  });
});

Deno.test("N1: compra ya recibida enviada de nuevo como Recibida NO genera aviso", async () => {
  await conMockSupabase({ compraYaRecibida: true }, async ({ avisosCreados }) => {
    const r = await app.request(`/compras-proveedor/${COMP_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "Recibida" }),
    });
    assertEquals(r.status, 200);
    assertEquals(avisosCreados.length, 0);
  });
});

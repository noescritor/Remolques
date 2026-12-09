import { assert, assertEquals, assertExists, assertFalse } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const ALM_PRIN = "a1000001-0000-4000-8000-000000000001";
const ALM_PROD = "a1000002-0000-4000-8000-000000000002";
const ALM_INAC = "a1000003-0000-4000-8000-000000000003";
const ALM_OTRA = "a2000099-0000-4000-8000-000000000099";
const EQ_1 = "e1000001-0000-4000-8000-000000000001";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-k1" };

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function conMockK1(
  opts: {
    fallarRpc?: boolean;
    fallarExistencias?: boolean;
  },
  fn: (ctx: {
    rpcCalls: any[];
    productoWrites: Array<{ method: string; body: any }>;
  }) => Promise<void>,
) {
  const rpcCalls: any[] = [];
  const productoWrites: Array<{ method: string; body: any }> = [];

  const almacenes = [
    { id: ALM_PRIN, organizacion_id: ORG_A, nombre: "Principal", tipo: "principal", activo: true, es_principal: true, created_at: "2026-12-09T00:00:00Z" },
    { id: ALM_PROD, organizacion_id: ORG_A, nombre: "Producción", tipo: "produccion", activo: true, es_principal: false, created_at: "2026-12-09T00:00:00Z" },
    { id: ALM_INAC, organizacion_id: ORG_A, nombre: "Bodega Vieja", tipo: "corte", activo: false, es_principal: false, created_at: "2026-12-09T00:00:00Z" },
    { id: ALM_OTRA, organizacion_id: ORG_B, nombre: "Principal Org B", tipo: "principal", activo: true, es_principal: true, created_at: "2026-12-09T00:00:00Z" },
  ];

  const existencias = [
    { id: "ex-1", organizacion_id: ORG_A, almacen_id: ALM_PRIN, producto_id: "prod-1", orden_trabajo_id: null, cantidad: 15, updated_at: "2026-12-09T10:00:00Z" },
    { id: "ex-2", organizacion_id: ORG_A, almacen_id: ALM_PROD, producto_id: "prod-1", orden_trabajo_id: EQ_1, cantidad: 5, updated_at: "2026-12-09T10:00:00Z" },
    { id: "ex-b", organizacion_id: ORG_B, almacen_id: ALM_OTRA, producto_id: "prod-1", orden_trabajo_id: null, cantidad: 99, updated_at: "2026-12-09T10:00:00Z" },
  ];

  const ordenes = [
    { id: EQ_1, organizacion_id: ORG_A, etiqueta: "Plataforma Norte #1", nomenclatura_id: "01-NOR-1", modelo: "Plat 40" },
  ];

  const filtrar = (rows: any[], sp: URLSearchParams) => {
    let out = [...rows];
    for (const [k, v] of sp.entries()) {
      if (["select", "order", "limit", "offset"].includes(k)) continue;
      if (v.startsWith("eq.")) {
        const val = v.slice(3);
        out = out.filter((r) => String(r[k] ?? "") === val);
      } else if (v.startsWith("in.(") && v.endsWith(")")) {
        const vals = v.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
        out = out.filter((r) => vals.includes(String(r[k] ?? "")));
      }
    }
    return out;
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "almacen@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      return jsonRes(wantSingle ? { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin" } : [{ organizacion_id: ORG_A, usuario_id: U_A, rol: "admin" }]);
    }
    if (url.pathname === "/rest/v1/almacenes") {
      const out = filtrar(almacenes, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out);
    }
    if (url.pathname === "/rest/v1/existencias") {
      if (opts.fallarExistencias) {
        return jsonRes({ code: "XX000", message: "pg_internal_secret_crash_existencias" }, 500);
      }
      const out = filtrar(existencias, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      const out = filtrar(ordenes, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out);
    }
    if (url.pathname === "/rest/v1/productos") {
      if (req.method === "POST" || req.method === "PATCH") {
        const body = await req.json();
        productoWrites.push({ method: req.method, body });
        return jsonRes({ id: "prod-1", nombre: "Placa", stock_actual: 20, ...body });
      }
      return jsonRes([]);
    }
    if (url.pathname === "/rest/v1/movimientos_inventario") {
      return jsonRes(wantSingle ? {
        id: "10000000-0000-4000-8000-000000000001",
        organizacion_id: ORG_A,
        producto_id: "prod-1",
        almacen_id: ALM_PRIN,
        tipo_movimiento: "Entrada",
        cantidad: 5,
        referencia: "Manual",
        producto: { nombre: "Placa" },
        almacen: { id: ALM_PRIN, nombre: "Principal", tipo: "principal" },
      } : []);
    }
    if (url.pathname === "/rest/v1/rpc/recibir_factura_almacen") {
      const body = await req.json();
      rpcCalls.push({ rpc: "recibir_factura_almacen", body });
      return jsonRes({ ok: true, recepcion_id: "rec-1", almacen_id: ALM_PRIN, total_lineas: 1, lineas: [] });
    }
    if (url.pathname === "/rest/v1/rpc/recibir_compra_proveedor") {
      const body = await req.json();
      rpcCalls.push({ rpc: "recibir_compra_proveedor", body });
      return jsonRes({ ya_recibida: false, compra_id: body.p_compra_id, almacen_id: ALM_PRIN, folio: "OC-1", partidas: 1, movimientos: [] });
    }
    if (url.pathname === "/rest/v1/compras_proveedor") {
      const compraMock = {
        id: "c1000001-0000-4000-8000-000000000001",
        organizacion_id: ORG_A,
        folio: "OC-1",
        estado: "Pendiente",
        cotizacion_id: null,
      };
      return jsonRes(wantSingle ? compraMock : [compraMock]);
    }
    if (url.pathname === "/rest/v1/rpc/mover_inventario") {
      const body = await req.json();
      rpcCalls.push(body);
      if (opts.fallarRpc) {
        return jsonRes({ code: "XX000", message: "relation pg_catalog.secret_table failed" }, 500);
      }
      const mov = body?.p_movimientos?.[0];
      if (mov?.almacen_id === ALM_OTRA) {
        return jsonRes({ code: "P0001", message: "almacen_no_encontrado: El almacén no existe o pertenece a otra organización" }, 400);
      }
      if (mov?.almacen_id === ALM_INAC) {
        return jsonRes({ code: "P0001", message: 'almacen_inactivo: El almacén "Bodega Vieja" está inactivo' }, 400);
      }
      if (mov?.producto_id === "prod-ajeno") {
        return jsonRes({ code: "P0001", message: 'producto_no_encontrado: El producto "prod-ajeno" no existe o pertenece a otra organización' }, 400);
      }
      if (mov?.tipo === "Salida" && Number(mov?.cantidad) > 15) {
        return jsonRes({ code: "P0001", message: 'existencia_insuficiente: Existencia insuficiente de "Placa" en almacén "Principal" (disponible: 15, pedido: 50)' }, 400);
      }
      return jsonRes({ ok: true, movimiento_ids: ["10000000-0000-4000-8000-000000000001"] });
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
    await fn({ rpcCalls, productoWrites });
  } finally {
    if (prevUrl !== undefined) Deno.env.set("SUPABASE_URL", prevUrl); else Deno.env.delete("SUPABASE_URL");
    if (prevKey !== undefined) Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevKey); else Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    if (prevAnon !== undefined) Deno.env.set("SUPABASE_ANON_KEY", prevAnon); else Deno.env.delete("SUPABASE_ANON_KEY");
    await server.shutdown();
  }
}

Deno.test("K1 POST /inventario/movimientos: almacén ajeno (404), producto ajeno (404), cantidad 0 (400), salida sin existencia (409) e inactivo (409)", async () => {
  await conMockK1({}, async ({ rpcCalls }) => {
    // Cantidad 0 -> 400 cantidad_invalida (sin llegar a RPC)
    const r0 = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", tipo_movimiento: "Entrada", cantidad: 0 }),
    });
    assertEquals(r0.status, 400);
    assertEquals((await r0.json()).codigo, "cantidad_invalida");
    assertEquals(rpcCalls.length, 0);

    // Almacén ajeno -> 404 almacen_no_encontrado
    const rAlm = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", almacen_id: ALM_OTRA, tipo_movimiento: "Entrada", cantidad: 5 }),
    });
    assertEquals(rAlm.status, 404);
    assertEquals((await rAlm.json()).codigo, "almacen_no_encontrado");

    // Producto ajeno -> 404 producto_no_encontrado
    const rProd = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-ajeno", almacen_id: ALM_PRIN, tipo_movimiento: "Entrada", cantidad: 5 }),
    });
    assertEquals(rProd.status, 404);
    assertEquals((await rProd.json()).codigo, "producto_no_encontrado");

    // Salida sin existencia -> 409 existencia_insuficiente
    const rSal = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", almacen_id: ALM_PRIN, tipo_movimiento: "Salida", cantidad: 50 }),
    });
    assertEquals(rSal.status, 409);
    assertEquals((await rSal.json()).codigo, "existencia_insuficiente");

    // Almacén inactivo -> 409 almacen_inactivo
    const rInac = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", almacen_id: ALM_INAC, tipo_movimiento: "Entrada", cantidad: 2 }),
    });
    assertEquals(rInac.status, 409);
    assertEquals((await rInac.json()).codigo, "almacen_inactivo");

    // Movimiento válido con Ajuste negativo -> 200 y pasa sentido '-' a la RPC
    const rOk = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", almacen_id: ALM_PROD, tipo_movimiento: "Ajuste", sentido: "-", cantidad: 3, referencia: "Merma" }),
    });
    assertEquals(rOk.status, 200);
    const lastCall = rpcCalls[rpcCalls.length - 1];
    assertEquals(lastCall.p_movimientos[0].almacen_id, ALM_PROD);
    assertEquals(lastCall.p_movimientos[0].sentido, "-");
  });
});

Deno.test("K1 errores 500: POST /inventario/movimientos y GET /inventario/existencias no exponen texto interno", async () => {
  await conMockK1({ fallarRpc: true, fallarExistencias: true }, async () => {
    const rMov = await app.request("/inventario/movimientos", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ producto_id: "prod-1", almacen_id: ALM_PRIN, tipo_movimiento: "Entrada", cantidad: 2 }),
    });
    assertEquals(rMov.status, 500);
    const bMov = await rMov.json();
    assertEquals(bMov.codigo, "error_interno");
    assertFalse(String(bMov.error || "").includes("secret_table"));
    assertEquals(bMov.details, undefined);

    const rEx = await app.request("/inventario/existencias", { headers: HEADERS });
    assertEquals(rEx.status, 500);
    const bEx = await rEx.json();
    assertEquals(bEx.codigo, "error_interno");
    assertFalse(String(bEx.error || "").includes("secret_crash"));
  });
});

Deno.test("K1 GET /inventario/existencias separa libre y apartado y no regresa almacenes de otra organización", async () => {
  await conMockK1({}, async () => {
    const r = await app.request("/inventario/existencias?producto_id=prod-1", { headers: HEADERS });
    assertEquals(r.status, 200);
    const body = await r.json();

    assertFalse(body.almacenes.some((a: any) => a.id === ALM_OTRA), "No debe regresar almacenes de otra org");
    assertFalse(body.existencias.some((e: any) => e.almacen_id === ALM_OTRA), "No debe regresar existencias de otra org");

    const resumen = body.por_producto["prod-1"];
    assertExists(resumen);
    assertEquals(resumen.libre, 15);
    assertEquals(resumen.apartado, 5);
    assertEquals(resumen.total, 20);

    const prodAlm = resumen.por_almacen.find((a: any) => a.almacen_id === ALM_PROD);
    assertExists(prodAlm);
    assertEquals(prodAlm.apartado, 5);
    assertEquals(prodAlm.apartados[0].equipo_etiqueta, "Plataforma Norte #1");

    // Filtrar por almacén de otra org regresa lista vacía
    const rOtra = await app.request(`/inventario/existencias?almacen_id=${ALM_OTRA}`, { headers: HEADERS });
    assertEquals(rOtra.status, 200);
    const bOtra = await rOtra.json();
    assertEquals(bOtra.existencias.length, 0);
  });
});

Deno.test("K1 POST/PUT /productos ignoran stock_actual y stock_reservado", async () => {
  await conMockK1({}, async ({ productoWrites }) => {
    const rPut = await app.request("/productos/prod-1", {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ nombre: "Placa Editada", stock_actual: 9999, stock_reservado: 888 }),
    });
    assertEquals(rPut.status, 200);
    assertEquals(productoWrites.length, 1);
    assertEquals("stock_actual" in productoWrites[0].body, false);
    assertEquals("stock_reservado" in productoWrites[0].body, false);
    assertEquals(productoWrites[0].body.nombre, "Placa Editada");
  });
});

Deno.test("K1 R2: recepción de factura y compra ignoran almacen_id en el payload y no mandan p_almacen_id a la RPC", async () => {
  await conMockK1({}, async ({ rpcCalls }) => {
    const rFac = await app.request("/almacen/facturas/f1000001-0000-4000-8000-000000000001/recibir", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        almacen_id: ALM_PROD,
        lineas: [{ partida_id: "d1000001-0000-4000-8000-000000000001", producto_id: "prod-1", cantidad_recibida: 2 }],
      }),
    });
    assertEquals(rFac.status, 201);
    const callFac = rpcCalls.find((c) => c.rpc === "recibir_factura_almacen");
    assertExists(callFac);
    assertEquals("p_almacen_id" in callFac.body, false, "recibir_factura_almacen no debe recibir p_almacen_id");

    const rComp = await app.request("/compras-proveedor/c1000001-0000-4000-8000-000000000001", {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "Recibida", almacen_id: ALM_PROD }),
    });
    assertEquals(rComp.status, 200);
    const callComp = rpcCalls.find((c) => c.rpc === "recibir_compra_proveedor");
    assertExists(callComp);
    assertEquals("p_almacen_id" in callComp.body, false, "recibir_compra_proveedor no debe recibir p_almacen_id");
  });
});

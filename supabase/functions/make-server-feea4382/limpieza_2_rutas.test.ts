import { assertEquals, assertNotMatch } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import { obtenerConciliacionGeneralMotor } from "./motor/conciliacion_cxp.ts";
import { listarReparaciones } from "./motor/reparaciones.ts";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "33333333-3333-4333-8333-333333333333";

function jsonRes(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function conMockHttp(
  handler: (url: URL, req: Request) => Promise<Response> | Response,
  fn: () => Promise<void>,
) {
  const server = Deno.serve({ port: 0, onListen() {} }, async (req) => {
    const url = new URL(req.url);
    const accept = req.headers.get("accept") || "";
    const wantSingle = accept.includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") {
      return jsonRes({
        id: USER_ID,
        email: "admin@demo.local",
        user_metadata: { organizacion_id: ORG_ID, nombre: "Admin Demo" },
      });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { usuario_id: USER_ID, organizacion_id: ORG_ID, rol: "admin", area_operativa: "Dirección" };
      return jsonRes(wantSingle ? row : [row]);
    }
    return await handler(url, req);
  });

  const addr = server.addr as Deno.NetAddr;
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevSrv = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${addr.port}`);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    await fn();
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

// ============================================================================
// L3: 5xx simulado en GET /produccion/matriz devuelve "No se pudo cargar el tablero."
// ============================================================================
Deno.test("L3: GET /produccion/matriz ante 5xx responde 'No se pudo cargar el tablero.' y no 'al actualizar la fase'", async () => {
  await conMockHttp(
    (url) => {
      if (url.pathname === "/rest/v1/lineas_producto") {
        return jsonRes({ id: "lin-1", clave: "plataforma", nombre: "Plataforma" });
      }
      if (url.pathname === "/rest/v1/fases_produccion") {
        return jsonRes({ message: "connection terminated unexpectedly" }, 500);
      }
      return jsonRes([]);
    },
    async () => {
      const res = await app.request("/produccion/matriz?linea=plataforma", {
        headers: { Authorization: "Bearer tok" },
      });
      assertEquals(res.status, 500);
      const body = await res.json();
      assertEquals(body.error, "No se pudo cargar el tablero.");
      assertNotMatch(body.error, /actualizar la fase/i);
    },
  );
});

// ============================================================================
// L6: POST /cotizaciones y POST /cotizaciones/:id/duplicar llaman a la RPC siguiente_folio_cotizacion
// ============================================================================
Deno.test("L6: POST /cotizaciones y duplicar usan RPC siguiente_folio_cotizacion y conservan formato", async () => {
  const rpcCalls: Array<{ rpc: string; body: any }> = [];
  let seq = 1205;
  const anio = new Date().getFullYear();
  let ultimaCreada: any = null;

  await conMockHttp(
    async (url, req) => {
      const accept = req.headers.get("accept") || "";
      const wantSingle = accept.includes("vnd.pgrst.object+json");

      if (url.pathname === "/rest/v1/rpc/siguiente_folio_cotizacion") {
        const body = await req.json();
        rpcCalls.push({ rpc: "siguiente_folio_cotizacion", body });
        seq += 1;
        return jsonRes(seq);
      }
      if (url.pathname === "/rest/v1/ajustes") {
        const row = { id: ORG_ID, data: { prefijo_folio: "LEOLCA" } };
        return jsonRes(wantSingle ? row : [row]);
      }
      if (url.pathname === "/rest/v1/cotizaciones") {
        if (req.method === "POST") {
          const body = await req.json();
          ultimaCreada = { id: `cot-creada-${seq}`, ...body };
          return jsonRes(wantSingle ? ultimaCreada : [ultimaCreada], 201);
        }
        const idEq = url.searchParams.get("id");
        if (idEq && ultimaCreada && idEq === `eq.${ultimaCreada.id}`) {
          return jsonRes(wantSingle ? ultimaCreada : [ultimaCreada]);
        }
        // GET para duplicar o padre
        const row = {
          id: "cot-orig-1",
          folio: `LEOLCA-${anio}-01206`,
          organizacion_id: ORG_ID,
          cliente_id: "cli-1",
          estado: "Enviada",
          items: [],
        };
        return jsonRes(wantSingle ? row : [row]);
      }
      return jsonRes([]);
    },
    async () => {
      const headers = { Authorization: "Bearer tok", "Content-Type": "application/json" };

      // 1. POST /cotizaciones normal -> llama RPC -> 1206
      const r1 = await app.request("/cotizaciones", {
        method: "POST",
        headers,
        body: JSON.stringify({ cliente_id: "cli-1", items: [] }),
      });
      assertEquals(r1.status, 200);
      const j1 = await r1.json();
      assertEquals(j1.folio, `LEOLCA-${anio}-01206`);
      assertEquals(rpcCalls.length, 1);
      assertEquals(rpcCalls[0], { rpc: "siguiente_folio_cotizacion", body: { p_org: ORG_ID } });

      // 2. POST /cotizaciones con cotizacion_padre_id -> versión -V2, NO consume RPC
      const rVer = await app.request("/cotizaciones", {
        method: "POST",
        headers,
        body: JSON.stringify({ cliente_id: "cli-1", cotizacion_padre_id: "cot-orig-1", version: 2, items: [] }),
      });
      assertEquals(rVer.status, 200);
      const jVer = await rVer.json();
      assertEquals(jVer.folio, `LEOLCA-${anio}-01206-V2`);
      assertEquals(rpcCalls.length, 1);

      // 3. POST /cotizaciones/:id/duplicate -> llama RPC -> 1207
      const rDup = await app.request("/cotizaciones/cot-orig-1/duplicate", {
        method: "POST",
        headers,
      });
      assertEquals(rDup.status, 200);
      const jDup = await rDup.json();
      assertEquals(jDup.folio, `LEOLCA-${anio}-01207`);
      assertEquals(rpcCalls.length, 2);
    },
  );
});

// ============================================================================
// L7: Serie mensual de conciliación filtrada con la búsqueda activa
// ============================================================================
Deno.test("L7: obtenerConciliacionGeneralMotor filtra por_mes igual que la tabla cuando hay búsqueda", async () => {
  const proveedores = [
    { id: "p-acero", organizacion_id: ORG_ID, nombre: "Aceros del Norte", razon_social: "Aceros del Norte SA", rfc: "ADN010101AAA", activo: true },
    { id: "p-llantas", organizacion_id: ORG_ID, nombre: "Llantas Bajío", razon_social: "Llantas Bajío SA", rfc: "LBA020202BBB", activo: true },
  ];
  const facturas = [
    {
      id: "f-1",
      organizacion_id: ORG_ID,
      proveedor_id: "p-acero",
      folio: "A-100",
      fecha_emision: "2026-11-10",
      fecha_vencimiento: "2026-12-10",
      importe: 1000,
      moneda: "MXN",
      estado: "abierta",
      tipo_documento: "factura",
      uuid_fiscal: null,
      metodo_pago_sat: "PUE",
      forma_pago_sat: null,
    },
    {
      id: "f-2",
      organizacion_id: ORG_ID,
      proveedor_id: "p-llantas",
      folio: "L-200",
      fecha_emision: "2026-11-15",
      fecha_vencimiento: "2026-12-15",
      importe: 2500,
      moneda: "MXN",
      estado: "abierta",
      tipo_documento: "factura",
      uuid_fiscal: null,
      metodo_pago_sat: "PUE",
      forma_pago_sat: null,
    },
  ];

  // Mock minimal de Supabase para obtenerConciliacionGeneralMotor
  const mkQuery = (rows: any[]) => {
    const q: any = {
      _rows: [...rows],
      select() { return q; },
      eq(col: string, val: any) {
        q._rows = q._rows.filter((r: any) => r[col] === val);
        return q;
      },
      neq(col: string, val: any) {
        q._rows = q._rows.filter((r: any) => r[col] !== val);
        return q;
      },
      is(col: string, val: any) {
        q._rows = q._rows.filter((r: any) => (r[col] ?? null) === val);
        return q;
      },
      in(col: string, vals: any[]) {
        q._rows = q._rows.filter((r: any) => vals.includes(r[col]));
        return q;
      },
      gte(col: string, val: string) {
        q._rows = q._rows.filter((r: any) => !r[col] || String(r[col]) >= val);
        return q;
      },
      lte(col: string, val: string) {
        q._rows = q._rows.filter((r: any) => !r[col] || String(r[col]) <= val);
        return q;
      },
      lt(col: string, val: string) {
        q._rows = q._rows.filter((r: any) => r[col] && String(r[col]) < val);
        return q;
      },
      order() { return q; },
      range(from: number, to: number) {
        return Promise.resolve({ data: q._rows.slice(from, to + 1), error: null });
      },
      then(resolve: any) {
        return Promise.resolve({ data: q._rows, error: null }).then(resolve);
      },
    };
    return q;
  };

  const fakeSupa = {
    from(table: string) {
      if (table === "proveedores") return mkQuery(proveedores);
      if (table === "facturas_proveedor" || table === "v_facturas_proveedor_saldo") return mkQuery(facturas);
      return mkQuery([]);
    },
  };

  const sinFiltro = await obtenerConciliacionGeneralMotor(fakeSupa, ORG_ID, {
    desde: "2026-11-01",
    hasta: "2026-11-30",
    moneda: "MXN",
  });
  const conBusqueda = await obtenerConciliacionGeneralMotor(fakeSupa, ORG_ID, {
    desde: "2026-11-01",
    hasta: "2026-11-30",
    moneda: "MXN",
    busqueda: "Aceros",
  });

  // Sin filtro: 1000 + 2500 = 3500 en 2026-11
  assertEquals(sinFiltro.por_mes.length, 1);
  assertEquals(sinFiltro.por_mes[0].facturado, 3500);

  // Con búsqueda "Aceros": solo 1000 en 2026-11 (coincide con totales_generales.MXN.total_facturado)
  assertEquals(conBusqueda.proveedores.length, 1);
  assertEquals(conBusqueda.por_mes.length, 1);
  assertEquals(conBusqueda.por_mes[0].facturado, 1000);
  assertEquals(conBusqueda.por_mes[0].facturado, conBusqueda.totales_generales.MXN.total_facturado);
});

// ============================================================================
// L8: Lista de reparaciones muestra versión vigente (no borrador) o borrador si no hay vigente
// ============================================================================
Deno.test("L8: listarReparaciones muestra total de versión vigente y marca borrador solo si no hay vigente", async () => {
  const reps = [
    { id: "rep-1", organizacion_id: ORG_ID, folio: "REP-2026-001", cliente_id: "cli-1", estatus: "aprobada", fecha_entrada: "2026-12-01", sin_cobro: false },
    { id: "rep-2", organizacion_id: ORG_ID, folio: "REP-2026-002", cliente_id: "cli-1", estatus: "cotizada", fecha_entrada: "2026-12-02", sin_cobro: false },
  ];
  const cots = [
    // Ordenadas por numero DESC (como devuelve la consulta real)
    { id: "cot-1-v2", reparacion_id: "rep-1", numero: 2, estado: "borrador", total: 14500 },
    { id: "cot-1-v1", reparacion_id: "rep-1", numero: 1, estado: "aprobada", total: 10000 },
    { id: "cot-2-v1", reparacion_id: "rep-2", numero: 1, estado: "borrador", total: 7200 },
  ];
  const clientes = [{ id: "cli-1", nombre_razon_social: "Transportes Demo" }];

  const mkQ = (rows: any[]) => {
    const q: any = {
      select() { return q; },
      eq() { return q; },
      in() { return q; },
      order() { return q; },
      range(from: number, to: number) {
        return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
      },
      then(resolve: any) {
        return Promise.resolve({ data: rows, error: null }).then(resolve);
      },
    };
    return q;
  };

  const fakeSupa = {
    from(table: string) {
      if (table === "reparaciones") return mkQ(reps);
      if (table === "reparacion_cotizaciones") return mkQ(cots);
      if (table === "clientes") return mkQ(clientes);
      return mkQ([]);
    },
  };

  const res = await listarReparaciones(fakeSupa, ORG_ID, {});
  const lista = Array.isArray(res) ? res : (res as any).reparaciones;
  const r1 = lista.find((r: any) => r.id === "rep-1");
  const r2 = lista.find((r: any) => r.id === "rep-2");

  // rep-1 tiene v1 aprobada ($10,000) y v2 borrador ($14,500) -> muestra v1 vigente ($10,000)
  assertEquals(r1.total_vigente, 10000);
  assertEquals(r1.cotizacion_vigente.estado, "aprobada");
  assertEquals(r1.cotizacion_vigente.numero, 1);

  // rep-2 solo tiene v1 borrador ($7,200) -> muestra $7,200 con estado 'borrador'
  assertEquals(r2.total_vigente, 7200);
  assertEquals(r2.cotizacion_vigente.estado, "borrador");
});

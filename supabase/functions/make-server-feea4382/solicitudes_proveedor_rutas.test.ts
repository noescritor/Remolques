import { assertEquals, assertFalse, assertNotMatch } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import {
  calcularComparativoSolicitud,
  sugerirProveedoresMotor,
} from "./motor/solicitudes_proveedor.ts";
import {
  normalizarTelefonoWhatsAppMx,
  construirDatosPdfSolicitud,
  construirUrlWhatsAppSolicitud,
} from "../../../src/app/utils/solicitudesProveedorUtils.ts";

const ORG_1 = "11111111-1111-4111-8111-111111111111";
const ORG_2 = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const SOL_1 = "a1000001-0000-4000-8000-000000000001";
const PART_COMPRADA = "b1000001-0000-4000-8000-000000000001";
const PART_LIBRE = "b2000001-0000-4000-8000-000000000002";
const PART_OTRA_SOL = "b9000001-0000-4000-8000-000000000009";
const INV_1 = "c1000001-0000-4000-8000-000000000001";
const PROV_1 = "d1000001-0000-4000-8000-000000000001";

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
        email: "compras@demo.local",
        user_metadata: { organizacion_id: ORG_1, nombre: "Compras Demo" },
      });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { usuario_id: USER_ID, organizacion_id: ORG_1, rol: "admin", area_operativa: "Almacén" };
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

Deno.test("API: PUT partida comprada da 409, invitado duplicado da 409, respuesta con partida ajena da 400", async () => {
  await conMockHttp(
    (url) => {
      const accept = "application/json";
      void accept;
      if (url.pathname === "/rest/v1/solicitudes_proveedor") {
        return jsonRes({ id: SOL_1, organizacion_id: ORG_1, folio: "SC-00001", estado: "Enviada" });
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_partidas") {
        return jsonRes([
          { id: PART_COMPRADA, solicitud_id: SOL_1, organizacion_id: ORG_1, producto_id: "prod-1", descripcion: "Placa acero", cantidad: 10, unidad: "kg", compra_id: "comp-999" },
          { id: PART_LIBRE, solicitud_id: SOL_1, organizacion_id: ORG_1, producto_id: "prod-2", descripcion: "Eje 30k", cantidad: 2, unidad: "pza", compra_id: null },
        ]);
      }
      if (url.pathname === "/rest/v1/productos") {
        return jsonRes([
          { id: "prod-1", organizacion_id: ORG_1, nombre: "Placa acero" },
          { id: "prod-2", organizacion_id: ORG_1, nombre: "Eje 30k" },
        ]);
      }
      if (url.pathname === "/rest/v1/proveedores") {
        return jsonRes([{ id: PROV_1, organizacion_id: ORG_1, nombre: "Aceros del Bajío" }]);
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_invitados") {
        if (url.searchParams.get("id") === `eq.${INV_1}`) {
          return jsonRes({ id: INV_1, solicitud_id: SOL_1, organizacion_id: ORG_1, proveedor_id: PROV_1, estado: "Enviada" });
        }
        return jsonRes([{ id: INV_1, proveedor_id: PROV_1, estado: "Enviada" }]);
      }
      return jsonRes([]);
    },
    async () => {
      const headers = { Authorization: "Bearer tok", "Content-Type": "application/json" };

      // 1. Editar partida ya comprada -> 409 partida_ya_comprada
      const rEdit = await app.request(`/solicitudes-proveedor/${SOL_1}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          partidas: [
            { id: PART_COMPRADA, producto_id: "prod-1", descripcion: "Placa modificada", cantidad: 99, unidad: "kg" },
            { id: PART_LIBRE, producto_id: "prod-2", descripcion: "Eje 30k", cantidad: 2, unidad: "pza" },
          ],
        }),
      });
      assertEquals(rEdit.status, 409);
      assertEquals((await rEdit.json()).codigo, "partida_ya_comprada");

      // 2. Invitar proveedor duplicado -> 409 invitado_duplicado
      const rDup = await app.request(`/solicitudes-proveedor/${SOL_1}/invitados`, {
        method: "POST",
        headers,
        body: JSON.stringify({ proveedor_ids: [PROV_1] }),
      });
      assertEquals(rDup.status, 409);
      assertEquals((await rDup.json()).codigo, "invitado_duplicado");

      // 3. Respuesta con partida_id de otra solicitud -> 400 partida_de_otra_solicitud
      const rResp = await app.request(`/solicitudes-proveedor/${SOL_1}/invitados/${INV_1}/respuesta`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          moneda: "MXN",
          dias_entrega: 3,
          precios: [{ partida_id: PART_OTRA_SOL, precio_unitario: 120, no_lo_maneja: false }],
        }),
      });
      assertEquals(rResp.status, 400);
      assertEquals((await rResp.json()).codigo, "partida_de_otra_solicitud");
    },
  );
});

Deno.test("Comparativo: ignora monedas distintas al marcar el más bajo", () => {
  const comp = calcularComparativoSolicitud(
    [
      { id: "p1", producto_id: "prod-1", descripcion: "Eje 30k", cantidad: 2, unidad: "pza", nota: null, orden: 1, ganador_invitado_id: null, compra_id: null },
    ],
    [
      { id: "inv-mxn-1", proveedor_id: "pr1", estado: "Respondió", moneda: "MXN", dias_entrega: 3, vigencia_hasta: null, condiciones_pago: null, proveedor: { id: "pr1", nombre: "Aceros del Bajío" } },
      { id: "inv-mxn-2", proveedor_id: "pr2", estado: "Respondió", moneda: "MXN", dias_entrega: 4, vigencia_hasta: null, condiciones_pago: null, proveedor: { id: "pr2", nombre: "Ejes y Suspensiones MX" } },
      { id: "inv-usd-1", proveedor_id: "pr3", estado: "Respondió", moneda: "USD", dias_entrega: 7, vigencia_hasta: null, condiciones_pago: null, proveedor: { id: "pr3", nombre: "Texas Axles Corp" } },
    ],
    [
      { invitado_id: "inv-mxn-1", partida_id: "p1", precio_unitario: 8500, no_lo_maneja: false, clave_proveedor: null },
      { invitado_id: "inv-mxn-2", partida_id: "p1", precio_unitario: 9100, no_lo_maneja: false, clave_proveedor: null },
      // 420 USD es numéricamente menor que 8500 MXN, pero NO debe quitarle es_mas_bajo al mejor de MXN
      { invitado_id: "inv-usd-1", partida_id: "p1", precio_unitario: 420, no_lo_maneja: false, clave_proveedor: null },
    ],
    new Map([["prod-1", { precio: 8900, fecha: "2026-11-15", origen: "compra" }]]),
  );

  const fila = comp.partidas[0];
  assertEquals(fila.precios["inv-mxn-1"].es_mas_bajo, true);
  assertEquals(fila.precios["inv-mxn-2"].es_mas_bajo, false);
  assertEquals(fila.precios["inv-usd-1"].es_mas_bajo, true);
});

Deno.test("Sugerencias: invoca RPC sugerir_proveedores_historial con orgId y palabras normalizadas", async () => {
  let rpcArgs: Record<string, unknown> | null = null;
  const fakeSupa: any = {
    from(table: string) {
      if (table === "productos") {
        return {
          select() { return this; },
          eq() { return this; },
          maybeSingle() {
            return Promise.resolve({
              data: { id: "prod-1", organizacion_id: ORG_1, nombre: "Suspensión neumática 30k" },
              error: null,
            });
          },
        };
      }
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() { return Promise.resolve({ data: null, error: null }); },
      };
    },
    rpc(fn: string, args: Record<string, unknown>) {
      assertEquals(fn, "sugerir_proveedores_historial");
      rpcArgs = args;
      return Promise.resolve({
        data: [
          {
            proveedor_id: "prov-exacto",
            proveedor_nombre: "Ejes y Suspensiones MX",
            contacto: null,
            telefono: null,
            tipo: "exacto",
            origen: "compra",
            precio: 8400,
            moneda: "MXN",
            fecha: "2026-12-01",
            descripcion_encontrada: null,
            coincidencias: null,
          },
          {
            proveedor_id: "prov-parecido",
            proveedor_nombre: "Refacciones del Centro",
            contacto: null,
            telefono: null,
            tipo: "parecido",
            origen: "factura_cxp",
            precio: 8650,
            moneda: "MXN",
            fecha: "2026-11-20",
            descripcion_encontrada: "KIT SUSPENSION NEUMATICA 30K REFORZADA",
            coincidencias: 3,
          },
        ],
        error: null,
      });
    },
  };

  const sugs = await sugerirProveedoresMotor(fakeSupa, ORG_1, { producto_id: "prod-1" });
  assertEquals(rpcArgs?.p_org, ORG_1);
  assertEquals(rpcArgs?.p_producto, "prod-1");
  assertEquals(rpcArgs?.p_palabras, ["suspension", "neumatica", "30k"]);
  assertEquals(rpcArgs?.p_min, 2);
  assertEquals(sugs.length, 2);
  assertEquals(sugs[0].proveedor_id, "prov-exacto");
  assertEquals(sugs[0].tipo, "exacto");
  assertEquals(sugs[1].proveedor_id, "prov-parecido");
  assertEquals(sugs[1].tipo, "parecido");
  assertEquals(sugs[1].descripcion_encontrada, "KIT SUSPENSION NEUMATICA 30K REFORZADA");
});

Deno.test("WhatsApp: normaliza teléfonos mexicanos y rechaza 7 dígitos", () => {
  assertEquals(normalizarTelefonoWhatsAppMx("+52 (442) 123-4567"), "524421234567");
  assertEquals(normalizarTelefonoWhatsAppMx("4421234567"), "524421234567");
  assertEquals(normalizarTelefonoWhatsAppMx("1234567"), null);
  assertEquals(normalizarTelefonoWhatsAppMx(""), null);

  const url = construirUrlWhatsAppSolicitud("+52 (442) 123-4567", {
    folio: "SC-00007",
    fecha_limite: "2026-12-15",
    proveedor_nombre: "Aceros del Bajío",
    partidas: [{ descripcion: "Placa acero 3/16", cantidad: 12, unidad: "kg" }],
  });
  assertEquals(url?.startsWith("https://wa.me/524421234567?text="), true);
  assertEquals(construirUrlWhatsAppSolicitud("1234567", { folio: "SC-00007", partidas: [] }), null);
});

Deno.test("PDF Solicitud de cotización: jamás expone costos de Leolca, precios de venta, otros proveedores ni clientes/proyectos", () => {
  const datos = construirDatosPdfSolicitud(
    {
      folio: "SC-00009",
      fecha: "2026-12-11",
      fecha_limite: "2026-12-14",
      cliente_nombre: "CLIENTE_CONFIDENCIAL_SA",
      proyecto_nombre: "PROYECTO_SECRETO_99",
      proyecto_id: "pry-999",
      cotizacion_id: "cot-888",
      partidas: [
        {
          orden: 1,
          descripcion: "Placa acero A36 3/16",
          cantidad: 15,
          unidad: "kg",
          nota: "Corte limpio",
          costo: 9876.54,
          precio_venta: 19999.99,
          ultimo_precio: 8765.43,
          producto: {
            clave_contpaqi: "AC-316",
            costo: 9876.54,
            precio_unitario: 19999.99,
          },
        },
      ],
    },
    { proveedor: { nombre: "Aceros del Bajío", contacto: "Ing. Morales" } },
  );

  const serializado = JSON.stringify(datos);
  assertNotMatch(serializado, /9876\.54/);
  assertNotMatch(serializado, /19999\.99/);
  assertNotMatch(serializado, /8765\.43/);
  assertNotMatch(serializado, /CLIENTE_CONFIDENCIAL_SA/);
  assertNotMatch(serializado, /PROYECTO_SECRETO_99/);
  assertNotMatch(serializado, /pry-999/);
  assertNotMatch(serializado, /cot-888/);
  assertEquals(datos.partidas[0].clave, "AC-316");
  assertEquals(datos.proveedor_nombre, "Aceros del Bajío");
});

Deno.test("B2 API: POST y PUT con producto ajeno o proyecto ajeno responden 400", async () => {
  const PROY_AJENO = "e9000001-0000-4000-8000-000000000009";
  await conMockHttp(
    (url) => {
      if (url.pathname === "/rest/v1/solicitudes_proveedor") {
        return jsonRes({ id: SOL_1, organizacion_id: ORG_1, folio: "SC-00001", estado: "Borrador" });
      }
      if (url.pathname === "/rest/v1/productos") {
        // Solo existe prod-propio en ORG_1; prod-org-2 no pertenece a ORG_1
        const inParam = url.searchParams.get("id") || "";
        const rows = inParam.includes("prod-propio")
          ? [{ id: "prod-propio", organizacion_id: ORG_1 }]
          : [];
        return jsonRes(rows);
      }
      if (url.pathname === "/rest/v1/proyectos_pedido") {
        // PROY_AJENO no pertenece a ORG_1 -> maybeSingle devuelve null (406/null o [] -> null)
        return jsonRes(null);
      }
      return jsonRes([]);
    },
    async () => {
      const headers = { Authorization: "Bearer tok", "Content-Type": "application/json" };

      // 1. POST con producto ajeno -> 400 producto_no_encontrado
      const rPostProd = await app.request("/solicitudes-proveedor", {
        method: "POST",
        headers,
        body: JSON.stringify({
          partidas: [{ producto_id: "prod-org-2", descripcion: "Pieza ajena", cantidad: 5 }],
        }),
      });
      assertEquals(rPostProd.status, 400);
      assertEquals((await rPostProd.json()).codigo, "producto_no_encontrado");

      // 2. PUT con producto ajeno -> 400 producto_no_encontrado
      const rPutProd = await app.request(`/solicitudes-proveedor/${SOL_1}`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          partidas: [{ producto_id: "prod-org-2", descripcion: "Pieza ajena", cantidad: 5 }],
        }),
      });
      assertEquals(rPutProd.status, 400);
      assertEquals((await rPutProd.json()).codigo, "producto_no_encontrado");

      // 3. POST con proyecto_id ajeno -> 400 proyecto_no_encontrado
      const rPostProy = await app.request("/solicitudes-proveedor", {
        method: "POST",
        headers,
        body: JSON.stringify({
          proyecto_id: PROY_AJENO,
          partidas: [{ producto_id: "prod-propio", descripcion: "Placa A36", cantidad: 2 }],
        }),
      });
      assertEquals(rPostProy.status, 400);
      assertEquals((await rPostProy.json()).codigo, "proyecto_no_encontrado");
    },
  );
});

Deno.test("B3 API: error en sugerencias y en comparativo responden 500 (nunca lista vacía)", async () => {
  await conMockHttp(
    (url) => {
      if (url.pathname === "/rest/v1/rpc/sugerir_proveedores_historial") {
        return jsonRes({ message: "db connection failed", code: "08006" }, 500);
      }
      if (url.pathname === "/rest/v1/solicitudes_proveedor") {
        return jsonRes({ id: SOL_1, organizacion_id: ORG_1, folio: "SC-00001", estado: "Enviada" });
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_partidas") {
        return jsonRes([
          { id: PART_LIBRE, solicitud_id: SOL_1, organizacion_id: ORG_1, producto_id: "prod-1", descripcion: "Placa", cantidad: 10, unidad: "kg", compra_id: null },
        ]);
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_invitados") {
        return jsonRes([
          { id: INV_1, solicitud_id: SOL_1, organizacion_id: ORG_1, proveedor_id: PROV_1, estado: "Respondió", moneda: "MXN" },
        ]);
      }
      if (url.pathname === "/rest/v1/productos") {
        return jsonRes([{ id: "prod-1", organizacion_id: ORG_1, nombre: "Placa" }]);
      }
      if (url.pathname === "/rest/v1/proveedores") {
        return jsonRes([{ id: PROV_1, organizacion_id: ORG_1, nombre: "Aceros del Bajío" }]);
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_precios") {
        return jsonRes([{ id: "pr-1", invitado_id: INV_1, partida_id: PART_LIBRE, precio_unitario: 42, no_lo_maneja: false, clave_proveedor: null }]);
      }
      if (url.pathname === "/rest/v1/compra_items") {
        return jsonRes({ message: "timeout on compra_items", code: "57014" }, 500);
      }
      return jsonRes([]);
    },
    async () => {
      const headers = { Authorization: "Bearer tok" };

      const rSug = await app.request("/solicitudes-proveedor/sugerencias?texto=winche+deslizable", {
        method: "GET",
        headers,
      });
      assertEquals(rSug.status, 500);
      const bodySug = await rSug.json();
      assertEquals(bodySug.codigo, "error_interno");
      assertFalse(String(bodySug.error || "").includes("db connection failed"));

      const rComp = await app.request(`/solicitudes-proveedor/${SOL_1}/comparativo`, {
        method: "GET",
        headers,
      });
      assertEquals(rComp.status, 500);
      const bodyComp = await rComp.json();
      assertEquals(bodyComp.codigo, "error_interno");
      assertFalse(String(bodyComp.error || "").includes("timeout on compra_items"));
    },
  );
});

Deno.test("n2 y n3 API: rollback compensatorio al fallar partidas, 409 en Cerrada/Cancelada y 409 al cambiar precio de partida comprada", async () => {
  let estadoSol = "Cerrada";
  let deleteSolicitudLlamado = false;

  await conMockHttp(
    (url, req) => {
      if (url.pathname === "/rest/v1/rpc/siguiente_folio_solicitud_proveedor") {
        return jsonRes("SC-00077");
      }
      if (url.pathname === "/rest/v1/solicitudes_proveedor") {
        if (req.method === "POST") {
          return jsonRes({ id: SOL_1 });
        }
        if (req.method === "DELETE") {
          deleteSolicitudLlamado = true;
          return jsonRes([]);
        }
        return jsonRes({ id: SOL_1, organizacion_id: ORG_1, folio: "SC-00001", estado: estadoSol });
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_partidas") {
        if (req.method === "POST") {
          return jsonRes({ message: "insert partidas failed", code: "23514" }, 400);
        }
        return jsonRes([
          { id: PART_COMPRADA, solicitud_id: SOL_1, organizacion_id: ORG_1, descripcion: "Placa acero", compra_id: "comp-999" },
          { id: PART_LIBRE, solicitud_id: SOL_1, organizacion_id: ORG_1, descripcion: "Eje 30k", compra_id: null },
        ]);
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_invitados") {
        return jsonRes({ id: INV_1, solicitud_id: SOL_1, organizacion_id: ORG_1, proveedor_id: PROV_1, estado: "Enviada" });
      }
      if (url.pathname === "/rest/v1/solicitud_proveedor_precios") {
        return jsonRes([{ partida_id: PART_COMPRADA, precio_unitario: 42, no_lo_maneja: false }]);
      }
      return jsonRes([]);
    },
    async () => {
      const headers = { Authorization: "Bearer tok", "Content-Type": "application/json" };

      // n2: falla insert de partidas -> borra la solicitud recién creada
      const rFail = await app.request("/solicitudes-proveedor", {
        method: "POST",
        headers,
        body: JSON.stringify({
          partidas: [{ descripcion: "Pieza libre", cantidad: 1 }],
        }),
      });
      assertEquals(rFail.status, 500);
      assertEquals(deleteSolicitudLlamado, true);

      // n3a: Cerrada -> 409 en respuesta, ganadores y no-cotizo
      estadoSol = "Cerrada";
      const rRespCerr = await app.request(`/solicitudes-proveedor/${SOL_1}/invitados/${INV_1}/respuesta`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ moneda: "MXN", precios: [{ partida_id: PART_LIBRE, precio_unitario: 50 }] }),
      });
      assertEquals(rRespCerr.status, 409);
      assertEquals((await rRespCerr.json()).codigo, "solicitud_no_editable");

      const rGanCerr = await app.request(`/solicitudes-proveedor/${SOL_1}/ganadores`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ ganadores: [{ partida_id: PART_LIBRE, invitado_id: INV_1 }] }),
      });
      assertEquals(rGanCerr.status, 409);
      assertEquals((await rGanCerr.json()).codigo, "solicitud_no_editable");

      const rNoCotCerr = await app.request(`/solicitudes-proveedor/${SOL_1}/invitados/${INV_1}/no-cotizo`, {
        method: "POST",
        headers,
      });
      assertEquals(rNoCotCerr.status, 409);
      assertEquals((await rNoCotCerr.json()).codigo, "solicitud_no_editable");

      // n3b: Enviada pero intentando cambiar precio de partida que ya tiene compra_id -> 409 partida_ya_comprada
      estadoSol = "Enviada";
      const rPrecioComp = await app.request(`/solicitudes-proveedor/${SOL_1}/invitados/${INV_1}/respuesta`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ moneda: "MXN", precios: [{ partida_id: PART_COMPRADA, precio_unitario: 999 }] }),
      });
      assertEquals(rPrecioComp.status, 409);
      assertEquals((await rPrecioComp.json()).codigo, "partida_ya_comprada");
    },
  );
});

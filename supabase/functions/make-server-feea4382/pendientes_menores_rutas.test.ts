import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

// Pruebas de punta a punta por las RUTAS reales (app.request(...)) para los 4 pendientes menores:
// 1. GET /cxp/facturas y GET /cxp/pagos regresan recibido_por (validando select real de pagos_factura)
// 2. POST /proyectos/:id/compras con desasociar:true rechaza 409 compra_por_cotizacion y permite sin cotizacion
// 3. GET /proyectos/:id/bitacora muestra folio de cotizacion en vez de UUID
// 4. POST /cxp/pagos-proveedor/importar/previsualizar e /importar con efectivo + recibido_por hasta la RPC

const ORG_A = "00000000-0000-0000-0000-000000000001";
const PROY_1 = "10000000-0000-0000-0000-000000000001";
const COMP_CON_COT = "40000000-0000-0000-0000-000000000001";
const COMP_SIN_COT = "40000000-0000-0000-0000-000000000002";
const PROV_1 = "70000000-0000-0000-0000-000000000001";
const FAC_1 = "80000000-0000-0000-0000-000000000001";
const COT_UUID = "1075c909-aaaa-bbbb-cccc-000000000001";

const COLS_PAGOS_FACTURA = new Set([
  "id",
  "organizacion_id",
  "factura_id",
  "fecha_pago",
  "monto",
  "tipo_cambio",
  "metodo_pago",
  "referencia",
  "recibido_por",
  "complemento_pago",
  "notas",
  "anulado",
  "anulado_motivo",
  "anulado_at",
  "created_at",
]);

function validarSelectPagosFactura(selectParam: string) {
  // Extraer columnas de primer nivel ignorando embeds (...)
  let depth = 0;
  let cur = "";
  const parts: string[] = [];
  for (const ch of selectParam) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  for (const raw of parts) {
    if (!raw || raw === "*" || raw.includes("(")) continue;
    const col = raw.split(":").pop()!.trim();
    if (!COLS_PAGOS_FACTURA.has(col)) {
      throw new Error(`Columna inexistente en pagos_factura: ${col}`);
    }
  }
}

interface MockContext {
  rpcs: Array<{ name: string; body: any }>;
  patches: Array<{ table: string; body: any }>;
  selectsPagos: string[];
}

async function conServidorMock(fn: (ctx: MockContext) => Promise<void>) {
  const ctx: MockContext = { rpcs: [], patches: [], selectsPagos: [] };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const accept = req.headers.get("accept") || "";
    const wantsSingle = accept.includes("vnd.pgrst.object+json");
    const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { "content-type": "application/json", ...extraHeaders },
      });

    if (url.pathname === "/auth/v1/user") return json({ id: "u-a", email: "u-a@test.local" });

    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: "u-a", rol: "admin" };
      return json(wantsSingle ? row : [row]);
    }

    if (url.pathname.startsWith("/rest/v1/rpc/")) {
      const name = url.pathname.slice("/rest/v1/rpc/".length);
      const txt = await req.text();
      const body = txt ? JSON.parse(txt) : null;
      ctx.rpcs.push({ name, body });
      if (name === "registrar_pago_proveedor") {
        return json({ exito: true, pago_id: "pago-prov-1", saldo_a_favor: 0, aplicaciones: [] });
      }
      return json({ exito: true });
    }

    if (url.pathname === "/rest/v1/v_facturas_proveedor_saldo") {
      const rows = [
        {
          id: FAC_1,
          factura_id: FAC_1,
          organizacion_id: ORG_A,
          proveedor_id: PROV_1,
          folio: "F-100",
          moneda: "MXN",
          importe: 1000,
          pagado: 500,
          saldo: 500,
          fecha_emision: "2026-12-01",
          fecha_vencimiento: "2026-12-31",
          estado: "parcial",
          tipo_documento: "factura",
          proveedor: { id: PROV_1, nombre: "Aceros Norte", razon_social: "Aceros Norte SA" },
        },
      ];
      return json(rows, 200, { "content-range": "0-0/1" });
    }

    if (url.pathname === "/rest/v1/pagos_factura") {
      const selectParam = url.searchParams.get("select") || "";
      ctx.selectsPagos.push(selectParam);
      try {
        validarSelectPagosFactura(selectParam);
      } catch (e: any) {
        return json({ code: "42703", message: e.message }, 400);
      }
      const includeRecibidoPor = selectParam.includes("recibido_por");
      const baseRow: Record<string, any> = {
        id: "pago-ef-1",
        factura_id: FAC_1,
        fecha_pago: "2026-12-03",
        monto: 500,
        tipo_cambio: null,
        metodo_pago: "Efectivo",
        referencia: "REC-001",
        complemento_pago: null,
        notas: null,
        anulado: false,
        anulado_motivo: null,
        anulado_at: null,
        created_at: "2026-12-03T12:00:00Z",
        asignaciones: [],
        factura: {
          id: FAC_1,
          folio: "F-100",
          sucursal: null,
          moneda: "MXN",
          importe: 1000,
          proveedor: { id: PROV_1, nombre: "Aceros Norte", razon_social: "Aceros Norte SA" },
        },
      };
      if (includeRecibidoPor) {
        baseRow.recibido_por = "Angel";
      }
      return json([baseRow], 200, { "content-range": "0-0/1" });
    }

    if (url.pathname === "/rest/v1/proyectos_pedido") {
      const row = {
        id: PROY_1,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0001",
        nombre: "Pedido Prueba",
        cliente_id: null,
        fecha_pedido: "2026-12-01",
        estado: "activo",
        fusionado_en: null,
        origen: "manual",
        notas: null,
        creado_por: "u-a",
        created_at: "2026-12-01T10:00:00Z",
        updated_at: "2026-12-01T10:00:00Z",
      };
      return json(wantsSingle ? row : [row]);
    }

    if (url.pathname === "/rest/v1/compras_proveedor") {
      if (req.method === "PATCH") {
        const body = await req.json();
        ctx.patches.push({ table: "compras_proveedor", body });
        return json([{ id: COMP_SIN_COT, ...body }]);
      }
      const idFilter = url.searchParams.get("id") || "";
      if (idFilter.includes(COMP_CON_COT)) {
        const row = {
          id: COMP_CON_COT,
          folio: "OC-00001",
          proyecto_id: PROY_1,
          orden_trabajo_id: null,
          cotizacion_id: COT_UUID,
        };
        return json(wantsSingle ? row : [row]);
      }
      if (idFilter.includes(COMP_SIN_COT)) {
        const row = {
          id: COMP_SIN_COT,
          folio: "OC-00002",
          proyecto_id: PROY_1,
          orden_trabajo_id: null,
          cotizacion_id: null,
        };
        return json(wantsSingle ? row : [row]);
      }
      return json([]);
    }

    if (url.pathname === "/rest/v1/cotizaciones") {
      return json([{ id: COT_UUID, folio: "COT-2026-009" }]);
    }

    if (url.pathname === "/rest/v1/cotizacion_eventos") {
      return json([
        {
          id: "ce-1",
          cotizacion_id: COT_UUID,
          evento: "Aprobada por cliente",
          created_at: "2026-12-02T15:00:00Z",
        },
      ]);
    }

    if (url.pathname === "/rest/v1/proveedores") {
      const rows = [
        { id: PROV_1, nombre: "Aceros Norte", razon_social: "Aceros Norte SA", rfc: "ANO900101AAA" },
      ];
      return json(wantsSingle ? rows[0] : rows);
    }

    if (url.pathname === "/rest/v1/cxp_pagos_proveedor") {
      if (req.method === "GET") {
        // Para verificar pago recién creado en registrarPagoProveedorMotor
        if (url.searchParams.get("id")?.includes("pago-prov-1")) {
          const row = {
            id: "pago-prov-1",
            organizacion_id: ORG_A,
            proveedor_id: PROV_1,
            fecha_pago: "2026-12-03",
            monto: 1500,
            moneda: "MXN",
            forma_pago: "efectivo",
            referencia: "REC-01",
            recibido_por: "Luis",
          };
          return json(wantsSingle ? row : [row]);
        }
        return json([]);
      }
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      return json(wantsSingle ? { id: "new-id", ...body } : [{ id: "new-id", ...body }], 201);
    }

    return json(wantsSingle ? null : []);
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
    await fn(ctx);
  } finally {
    await server.shutdown();
    for (const [k, v] of [
      ["SUPABASE_URL", prev.url],
      ["SUPABASE_ANON_KEY", prev.anon],
      ["SUPABASE_SERVICE_ROLE_KEY", prev.service],
    ] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

Deno.test("1. Rutas GET /cxp/facturas y GET /cxp/pagos solicitan y regresan recibido_por", async () => {
  await conServidorMock(async (ctx) => {
    const resFac = await app.request("/cxp/facturas", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(resFac.status, 200, await resFac.clone().text());
    const dataFac = await resFac.json();
    assertEquals(dataFac.facturas?.[0]?.pagos?.[0]?.recibido_por, "Angel");

    const resPag = await app.request("/cxp/pagos", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(resPag.status, 200, await resPag.clone().text());
    const dataPag = await resPag.json();
    assertEquals(dataPag.pagos?.[0]?.recibido_por, "Angel");

    // Confirmar que ambos SELECT reales pidieron recibido_por
    assertEquals(ctx.selectsPagos.length >= 2, true);
    for (const sel of ctx.selectsPagos) {
      assertStringIncludes(sel, "recibido_por");
    }
  });
});

Deno.test("2. Ruta POST /proyectos/:id/compras: desasociar compra con cotización responde 409 y no modifica; sin cotización desasocia bien", async () => {
  await conServidorMock(async (ctx) => {
    const res409 = await app.request(`/proyectos/${PROY_1}/compras`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify({ compra_id: COMP_CON_COT, desasociar: true }),
    });
    assertEquals(res409.status, 409);
    const body409 = await res409.json();
    assertEquals(body409.codigo, "compra_por_cotizacion");
    assertStringIncludes(body409.error, "Esta compra viene de una cotización del proyecto");
    assertEquals(ctx.patches.length, 0);

    const resOk = await app.request(`/proyectos/${PROY_1}/compras`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify({ compra_id: COMP_SIN_COT, desasociar: true }),
    });
    assertEquals(resOk.status, 200, await resOk.clone().text());
    const bodyOk = await resOk.json();
    assertEquals(bodyOk.asociada, false);
    assertEquals(ctx.patches.length, 1);
    assertEquals(ctx.patches[0].body.proyecto_id, null);
  });
});

Deno.test("3. Ruta GET /proyectos/:id/bitacora muestra folio de cotización en lugar del UUID", async () => {
  await conServidorMock(async () => {
    const res = await app.request(`/proyectos/${PROY_1}/bitacora`, {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(res.status, 200, await res.clone().text());
    const data = await res.json();
    const evCot = (data.items || []).find((i: any) => i.tipo === "cotizacion");
    assertEquals(Boolean(evCot), true);
    assertEquals(evCot.descripcion, "Cotización COT-2026-009");
  });
});

Deno.test("4. Rutas POST /cxp/pagos-proveedor/importar/previsualizar e /importar: efectivo exige Recibió en preview y lo pasa a la RPC", async () => {
  await conServidorMock(async (ctx) => {
    const filas = [
      {
        fila: 2,
        rfc: "ANO900101AAA",
        fecha: "2026-12-03",
        monto: 1500,
        moneda: "MXN",
        forma_pago: "efectivo",
        referencia: "REC-01",
        recibido_por: "Luis",
      },
      {
        fila: 3,
        rfc: "ANO900101AAA",
        fecha: "2026-12-03",
        monto: 800,
        moneda: "MXN",
        forma_pago: "efectivo",
        referencia: "REC-02",
        recibido_por: "",
      },
      {
        fila: 4,
        rfc: "ANO900101AAA",
        fecha: "2026-12-03",
        monto: 2000,
        moneda: "MXN",
        forma_pago: "transferencia",
        referencia: "SPEI-99",
      },
    ];

    const resPrev = await app.request("/cxp/pagos-proveedor/importar/previsualizar", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify({ filas }),
    });
    assertEquals(resPrev.status, 200, await resPrev.clone().text());
    const prev = await resPrev.json();
    assertEquals(prev.validos, 2);
    assertEquals(prev.errores, 1);
    const filaOk = prev.filas.find((f: any) => f.fila === 2);
    const filaErr = prev.filas.find((f: any) => f.fila === 3);
    assertEquals(filaOk.estado, "valido");
    assertEquals(filaOk.recibido_por, "Luis");
    assertEquals(filaErr.estado, "error");
    assertStringIncludes(filaErr.errores.join(" "), "quién recibió el dinero");

    const resImp = await app.request("/cxp/pagos-proveedor/importar", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer tok-org-a" },
      body: JSON.stringify({ filas }),
    });
    assertEquals(resImp.status, 200, await resImp.clone().text());
    const imp = await resImp.json();
    assertEquals(imp.importados, 2);
    assertEquals(imp.errores, 1);

    const rpcEfectivo = ctx.rpcs.find(
      (r) => r.name === "registrar_pago_proveedor" && r.body?.p_forma_pago === "efectivo",
    );
    assertEquals(Boolean(rpcEfectivo), true);
    assertEquals(rpcEfectivo?.body?.p_recibido_por, "Luis");
    assertEquals(rpcEfectivo?.body?.p_referencia, "REC-01");
  });
});

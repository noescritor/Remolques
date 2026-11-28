import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const ORG_B = "00000000-0000-0000-0000-000000000002";

function iniciarMockPostgREST(estado: {
  proveedores?: any[];
  facturas?: any[];
  estadosCuenta?: any[];
  compras?: any[];
  pagosProveedor?: any[];
  pagosFactura?: any[];
}) {
  const db = {
    proveedores: [...(estado.proveedores || [])],
    facturas: [...(estado.facturas || [])],
    estadosCuenta: [...(estado.estadosCuenta || [])],
    compras: [...(estado.compras || [])],
    pagosProveedor: [...(estado.pagosProveedor || [])],
    pagosFactura: [...(estado.pagosFactura || [])],
  };
  const inserts: Array<{ table: string; body: any }> = [];
  const queries: Array<{ table: string; search: string }> = [];

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const accept = req.headers.get("accept") || "";
    const isSingle = accept.includes("application/vnd.pgrst.object+json");
    const auth = req.headers.get("authorization") || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();

    if (pathname === "/auth/v1/user") {
      const uid = token === "tok-org-b" ? "u-b" : "u-a";
      return new Response(JSON.stringify({ id: uid, email: `${uid}@test.local` }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/rest/v1/perfiles_organizacion") {
      const uidParam = (url.searchParams.get("usuario_id") || "").replace(/^eq\./, "");
      const orgId = uidParam === "u-b" ? ORG_B : ORG_A;
      const row = { organizacion_id: orgId, usuario_id: uidParam || "u-a", rol: "admin" };
      return new Response(JSON.stringify(isSingle ? row : [row]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (!pathname.startsWith("/rest/v1/")) {
      return new Response("Not Found", { status: 404 });
    }

    const table = pathname.slice("/rest/v1/".length);
    queries.push({ table, search: url.search });

    let body: any = null;
    if (!["GET", "HEAD", "DELETE"].includes(req.method)) {
      const txt = await req.text();
      try {
        body = txt ? JSON.parse(txt) : null;
      } catch {
        body = txt;
      }
      inserts.push({ table, body });
    }

    const getRange = () => {
      const offsetParam = url.searchParams.get("offset");
      const limitParam = url.searchParams.get("limit");
      if (offsetParam !== null || limitParam !== null) {
        const from = Number(offsetParam) || 0;
        const limit = Number(limitParam) || 1000;
        return { from, to: from + limit - 1 };
      }
      const rh = req.headers.get("range");
      if (rh) {
        const [a, b] = rh.replace(/^items=/i, "").split("-");
        return { from: Number(a) || 0, to: Number(b) || 999 };
      }
      return { from: 0, to: 999 };
    };

    const respondRows = (rows: any[], totalCount?: number) => {
      const total = totalCount ?? rows.length;
      const headers = new Headers({
        "content-type": "application/json",
        "content-range": total > 0 ? `0-${Math.max(0, rows.length - 1)}/${total}` : `*/0`,
      });
      if (req.method === "HEAD") {
        return new Response(null, { status: 200, headers });
      }
      if (isSingle) {
        if (rows.length === 0) {
          return new Response(JSON.stringify({ code: "PGRST116", message: "0 rows" }), {
            status: 406,
            headers,
          });
        }
        return new Response(JSON.stringify(rows[0]), { status: 200, headers });
      }
      return new Response(JSON.stringify(rows), { status: 200, headers });
    };

    const applyCommonFilters = (rows: any[]) => {
      let out = [...rows];
      for (const [k, v] of url.searchParams.entries()) {
        if (["select", "order", "limit", "offset", "or"].includes(k)) continue;
        if (v.startsWith("eq.")) {
          const val = v.slice(3);
          out = out.filter((r) => String(r[k]) === val);
        } else if (v.startsWith("neq.")) {
          const val = v.slice(4);
          out = out.filter((r) => String(r[k]) !== val);
        } else if (v.startsWith("gt.")) {
          const val = Number(v.slice(3));
          out = out.filter((r) => Number(r[k]) > val);
        } else if (v.startsWith("lte.")) {
          const val = v.slice(4);
          out = out.filter((r) => (isNaN(Number(val)) ? String(r[k]) <= val : Number(r[k]) <= Number(val)));
        } else if (v.startsWith("gte.")) {
          const val = v.slice(4);
          out = out.filter((r) => (isNaN(Number(val)) ? String(r[k]) >= val : Number(r[k]) >= Number(val)));
        } else if (v.startsWith("lt.")) {
          const val = v.slice(3);
          out = out.filter((r) => String(r[k]) < val);
        } else if (v.startsWith("in.(") && v.endsWith(")")) {
          const vals = v.slice(4, -1).split(",");
          out = out.filter((r) => vals.includes(String(r[k])));
        } else if (v === "is.null") {
          out = out.filter((r) => r[k] === null || r[k] === undefined);
        }
      }
      const orParam = url.searchParams.get("or");
      if (orParam) {
        const inner = orParam.replace(/^\(|\)$/g, "");
        const clauses = inner.split(/,(?=[a-z_]+\.)/i);
        out = out.filter((r) =>
          clauses.some((cl) => {
            const ilikeM = /^([a-z_]+)\.ilike\.%(.*)%$/i.exec(cl);
            if (ilikeM) {
              return String(r[ilikeM[1]] || "").toLowerCase().includes(ilikeM[2].toLowerCase());
            }
            const inM = /^([a-z_]+)\.in\.\((.*)\)$/i.exec(cl);
            if (inM) {
              const vals = inM[2].split(",");
              return vals.includes(String(r[inM[1]]));
            }
            return false;
          })
        );
      }
      const orderParam = url.searchParams.get("order");
      if (orderParam) {
        const first = orderParam.split(",")[0];
        const [col, dir] = first.split(".");
        const asc = dir !== "desc";
        out.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      return out;
    };

    // PROVEEDORES
    if (table === "proveedores") {
      if (req.method === "GET") {
        const f = applyCommonFilters(db.proveedores);
        const { from, to } = getRange();
        return respondRows(f.slice(from, to + 1), f.length);
      }
      if (req.method === "PATCH") {
        const id = (url.searchParams.get("id") || "").replace(/^eq\./, "");
        const org = (url.searchParams.get("organizacion_id") || "").replace(/^eq\./, "");
        const idx = db.proveedores.findIndex((p) => p.id === id && (!org || p.organizacion_id === org));
        if (idx < 0) return respondRows([]);
        db.proveedores[idx] = { ...db.proveedores[idx], ...(body || {}) };
        return respondRows([db.proveedores[idx]]);
      }
      if (req.method === "DELETE") {
        const id = (url.searchParams.get("id") || "").replace(/^eq\./, "");
        const org = (url.searchParams.get("organizacion_id") || "").replace(/^eq\./, "");
        const idx = db.proveedores.findIndex((p) => p.id === id && (!org || p.organizacion_id === org));
        if (idx < 0) return respondRows([]);
        const removed = db.proveedores.splice(idx, 1);
        return respondRows(removed);
      }
    }

    // FACTURAS / VISTA SALDO
    if (table === "v_facturas_proveedor_saldo" || table === "facturas_proveedor") {
      if (req.method === "GET" || req.method === "HEAD") {
        const f = applyCommonFilters(db.facturas);
        const { from, to } = getRange();
        return respondRows(f.slice(from, to + 1), f.length);
      }
      if (req.method === "POST") {
        const row = { id: `fac-nueva-${db.facturas.length + 1}`, created_at: "2026-11-27T23:59:59Z", pagado: 0, saldo: body.importe, ...body };
        db.facturas.push(row);
        return respondRows([row]);
      }
    }

    if (table === "estados_cuenta_proveedor") {
      const f = applyCommonFilters(db.estadosCuenta);
      return respondRows(f, f.length);
    }

    if (table === "compras_proveedor") {
      const f = applyCommonFilters(db.compras);
      return respondRows(f, f.length);
    }

    if (table === "pagos_proveedor") {
      if (req.method === "GET") {
        const f = applyCommonFilters(db.pagosProveedor);
        const { from, to } = getRange();
        return respondRows(f.slice(from, to + 1), f.length);
      }
      if (req.method === "POST") {
        // Simular política RLS real de pagos_proveedor: rechaza si no viene organizacion_id
        if (!body?.organizacion_id) {
          return new Response(
            JSON.stringify({ code: "42501", message: "new row violates row-level security policy for table pagos_proveedor" }),
            { status: 403, headers: { "content-type": "application/json" } }
          );
        }
        const row = { id: `pp-${db.pagosProveedor.length + 1}`, ...body };
        db.pagosProveedor.push(row);
        return respondRows([row]);
      }
    }

    if (table === "pagos_factura") {
      const f = applyCommonFilters(db.pagosFactura);
      const { from, to } = getRange();
      return respondRows(f.slice(from, to + 1), f.length);
    }

    return respondRows([]);
  });

  const addr = server.addr as Deno.NetAddr;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}`, db, inserts, queries };
}

async function conMock(
  estado: Parameters<typeof iniciarMockPostgREST>[0],
  fn: (ctx: { db: any; inserts: any[]; queries: any[] }) => Promise<void>
) {
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const { server, baseUrl, db, inserts, queries } = iniciarMockPostgREST(estado);
  Deno.env.set("SUPABASE_URL", baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  try {
    await fn({ db, inserts, queries });
  } finally {
    await server.shutdown();
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevService === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevService);
  }
}

Deno.test("Ruta GET /cxp/facturas: busca #981 en BD antes de paginar y ordena recientes primero", async () => {
  const facturas = Array.from({ length: 1050 }, (_, i) => ({
    id: `f-${i + 1}`,
    organizacion_id: ORG_A,
    proveedor_id: "prov-1",
    folio: `FAC-${String(i + 1).padStart(4, "0")}`,
    fecha_emision: "2026-11-01",
    fecha_vencimiento: i === 1049 ? "2027-06-01" : "2026-11-15",
    moneda: "MXN",
    importe: 100,
    pagado: 0,
    saldo: 100,
    concepto: i === 980 ? "ACERO ESPECIAL 981" : "Material general",
    estado: "abierta",
    created_at: `2026-11-27T${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00Z`,
    proveedor: { id: "prov-1", nombre: "Aceros Leolca" },
  }));

  await conMock({ facturas, proveedores: [{ id: "prov-1", organizacion_id: ORG_A, nombre: "Aceros Leolca", activo: true }] }, async () => {
    // 1. Por defecto orden = recientes: la #1050 (capturada más reciente, aunque venza en 2027) sale primero
    const resRec = await app.request("/cxp/facturas?page=1&page_size=50", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(resRec.status, 200);
    const bodyRec = await resRec.json();
    assertEquals(bodyRec.total, 1050);
    assertEquals(bodyRec.facturas.length, 50);
    assertEquals(bodyRec.facturas[0].folio, "FAC-1050");

    // 2. Búsqueda encuentra la #981 por concepto en la base de datos
    const res981 = await app.request("/cxp/facturas?busqueda=ESPECIAL%20981", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(res981.status, 200);
    const body981 = await res981.json();
    assertEquals(body981.total, 1);
    assertEquals(body981.facturas[0].folio, "FAC-0981");
  });
});

Deno.test("Ruta POST /cxp/facturas: avisa 409 posible_factura_duplicada y guarda con confirmo_duplicado: true", async () => {
  await conMock(
    {
      proveedores: [{ id: "prov-1", organizacion_id: ORG_A, nombre: "Aceros", activo: true }],
      facturas: [
        {
          id: "f-orig",
          organizacion_id: ORG_A,
          proveedor_id: "prov-1",
          folio: "A-100",
          fecha_emision: "2026-11-27",
          fecha_vencimiento: "2026-12-27",
          moneda: "MXN",
          importe: 1500,
          estado: "abierta",
        },
      ],
    },
    async () => {
      // Mismo proveedor, importe, moneda y fecha cercana, distinto folio -> 409
      const res409 = await app.request("/cxp/facturas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({
          proveedor_id: "prov-1",
          folio: "A-101",
          fecha_emision: "2026-11-27",
          moneda: "MXN",
          importe: 1500,
        }),
      });
      assertEquals(res409.status, 409);
      const b409 = await res409.json();
      assertEquals(b409.codigo, "posible_factura_duplicada");
      assertEquals(b409.coincidencias.length, 1);

      // Con confirmo_duplicado: true -> 201
      const res201 = await app.request("/cxp/facturas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({
          proveedor_id: "prov-1",
          folio: "A-101",
          fecha_emision: "2026-11-27",
          moneda: "MXN",
          importe: 1500,
          confirmo_duplicado: true,
        }),
      });
      assertEquals(res201.status, 201);
    }
  );
});

Deno.test("Ruta GET /cxp/reportes/facturacion: suma sobre >1000 facturas y exportar=1 devuelve todo", async () => {
  const facturas = Array.from({ length: 1050 }, (_, i) => ({
    id: `f-${i + 1}`,
    organizacion_id: ORG_A,
    proveedor_id: "prov-1",
    folio: `R-${i + 1}`,
    fecha_emision: "2026-11-10",
    fecha_vencimiento: "2026-12-10",
    moneda: "MXN",
    importe: 10,
    pagado: 2,
    saldo: 8,
    estado: "abierta",
    proveedor: { id: "prov-1", nombre: "Prov 1", rfc: "AAA010101AAA" },
  }));

  await conMock({ facturas }, async () => {
    const resPag = await app.request("/cxp/reportes/facturacion?page=1&page_size=50", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(resPag.status, 200);
    const bodyPag = await resPag.json();
    assertEquals(bodyPag.total, 1050);
    assertEquals(bodyPag.items.length, 50);
    assertEquals(bodyPag.totales_mxn.total, 10500);
    assertEquals(bodyPag.totales_mxn.saldo, 8400);

    const resExp = await app.request("/cxp/reportes/facturacion?exportar=1", {
      headers: { Authorization: "Bearer tok-org-a" },
    });
    assertEquals(resExp.status, 200);
    const bodyExp = await resExp.json();
    assertEquals(bodyExp.items.length, 1050);
  });
});

Deno.test("Rutas /proveedores/:id: 404 otra org, 409 con conteo al borrar con facturas y desactivar/reactivar", async () => {
  await conMock(
    {
      proveedores: [
        { id: "p-a", organizacion_id: ORG_A, nombre: "Proveedor A", activo: true },
        { id: "p-b", organizacion_id: ORG_B, nombre: "Proveedor B", activo: true },
      ],
      facturas: [{ id: "f1", organizacion_id: ORG_A, proveedor_id: "p-a" }],
      estadosCuenta: [{ id: "e1", organizacion_id: ORG_A, proveedor_id: "p-a" }],
    },
    async () => {
      // PUT sobre proveedor de otra org -> 404
      const resPut404 = await app.request("/proveedores/p-b", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({ nombre: "Hack" }),
      });
      assertEquals(resPut404.status, 404);

      // DELETE con facturas y estado de cuenta -> 409 con conteo
      const resDel409 = await app.request("/proveedores/p-a", {
        method: "DELETE",
        headers: { Authorization: "Bearer tok-org-a" },
      });
      assertEquals(resDel409.status, 409);
      const b409 = await resDel409.json();
      assertStringIncludes(b409.error, "1 factura");
      assertStringIncludes(b409.error, "1 estado de cuenta");

      // Desactivar (activo: false) -> 200
      const resDesact = await app.request("/proveedores/p-a", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({ activo: false }),
      });
      assertEquals(resDesact.status, 200);
      const bDes = await resDesact.json();
      assertEquals(bDes.activo, false);
    }
  );
});

Deno.test("Rutas /pagos-proveedor: GET filtra en BD por org y POST inyecta organizacion_id y usuario_id", async () => {
  await conMock(
    {
      compras: [
        { id: "comp-a", organizacion_id: ORG_A, estado: "Pendiente" },
        { id: "comp-b", organizacion_id: ORG_B, estado: "Pendiente" },
      ],
      pagosProveedor: [
        { id: "pp-a", organizacion_id: ORG_A, compra_id: "comp-a", monto: 500 },
        { id: "pp-b", organizacion_id: ORG_B, compra_id: "comp-b", monto: 900 },
      ],
    },
    async ({ inserts, queries }) => {
      // GET solo consulta org A
      const resGet = await app.request("/pagos-proveedor", {
        headers: { Authorization: "Bearer tok-org-a" },
      });
      assertEquals(resGet.status, 200);
      const lista = await resGet.json();
      assertEquals(lista.length, 1);
      assertEquals(lista[0].id, "pp-a");
      const qPagos = queries.find((q) => q.table === "pagos_proveedor");
      assertStringIncludes(qPagos.search, `organizacion_id=eq.${ORG_A}`);

      // POST sin organizacion_id en el body (como el front) -> servidor inyecta org y usuario
      const resPost = await app.request("/pagos-proveedor", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({ compra_id: "comp-a", monto: 250, metodo_pago: "Transferencia" }),
      });
      assertEquals(resPost.status, 200);
      const ins = inserts.find((i) => i.table === "pagos_proveedor");
      assertEquals(ins.body.organizacion_id, ORG_A);
      assertEquals(ins.body.usuario_id, "u-a");

      // POST con monto <= 0 -> 400
      const resBadMonto = await app.request("/pagos-proveedor", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({ compra_id: "comp-a", monto: 0, metodo_pago: "Transferencia" }),
      });
      assertEquals(resBadMonto.status, 400);

      // POST a compra de otra organización -> 404
      const resOtraOrg = await app.request("/pagos-proveedor", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({ compra_id: "comp-b", monto: 100, metodo_pago: "Transferencia" }),
      });
      assertEquals(resOtraOrg.status, 404);
    }
  );
});

Deno.test("R2 D4: POST /cxp/facturas detecta repetida incluso con >20 facturas del mismo proveedor en ±7 días", async () => {
  const otras25 = Array.from({ length: 25 }, (_, i) => ({
    id: `f-otra-${i + 1}`,
    organizacion_id: ORG_A,
    proveedor_id: "prov-vol",
    folio: `V-${i + 1}`,
    fecha_emision: "2026-11-20",
    fecha_vencimiento: "2026-12-20",
    moneda: "MXN",
    importe: 100 + i,
    estado: "abierta",
  }));
  const repetida = {
    id: "f-rep-26",
    organizacion_id: ORG_A,
    proveedor_id: "prov-vol",
    folio: "170926",
    fecha_emision: "2026-11-20",
    fecha_vencimiento: "2026-12-20",
    moneda: "MXN",
    importe: 74914.2,
    estado: "abierta",
  };

  await conMock(
    {
      proveedores: [{ id: "prov-vol", organizacion_id: ORG_A, nombre: "Proveedor Volumen", activo: true }],
      facturas: [...otras25, repetida],
    },
    async () => {
      const res409 = await app.request("/cxp/facturas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok-org-a" },
        body: JSON.stringify({
          proveedor_id: "prov-vol",
          folio: "170927",
          fecha_emision: "2026-11-21",
          moneda: "MXN",
          importe: 74914.2,
        }),
      });
      assertEquals(res409.status, 409);
      const body = await res409.json();
      assertEquals(body.codigo, "posible_factura_duplicada");
      assertEquals(body.coincidencias[0].folio, "170926");
    }
  );
});

Deno.test("R2 D3 y D9: búsqueda por RFC/razón social en facturas y >200 facturas coincidentes en Abonos", async () => {
  const facturas220 = Array.from({ length: 220 }, (_, i) => ({
    id: `fac-ab-${i + 1}`,
    organizacion_id: ORG_A,
    proveedor_id: "prov-rfc",
    folio: `LOTE-${i + 1}`,
    fecha_emision: "2026-11-01",
    fecha_vencimiento: "2026-12-01",
    moneda: "MXN",
    importe: 500,
    pagado: 0,
    saldo: 500,
    estado: "abierta",
    created_at: "2026-11-27T10:00:00Z",
    proveedor: { id: "prov-rfc", nombre: "Aceros Corto", razon_social: "ACERO INDUSTRIAL DEL NORTE SA DE CV", rfc: "AIN990101XX1" },
  }));

  await conMock(
    {
      proveedores: [
        {
          id: "prov-rfc",
          organizacion_id: ORG_A,
          nombre: "Aceros Corto",
          razon_social: "ACERO INDUSTRIAL DEL NORTE SA DE CV",
          rfc: "AIN990101XX1",
          activo: true,
        },
      ],
      facturas: facturas220,
      pagosFactura: [
        {
          id: "pago-220",
          organizacion_id: ORG_A,
          factura_id: "fac-ab-220",
          fecha_pago: "2026-11-25",
          monto: 500,
          anulado: false,
          referencia: "REF-ULTIMA",
          factura: { id: "fac-ab-220", folio: "LOTE-220", moneda: "MXN", proveedor: { id: "prov-rfc", nombre: "Aceros Corto" } },
        },
      ],
    },
    async () => {
      // D3: búsqueda por RFC
      const resRfc = await app.request("/cxp/facturas?busqueda=AIN990101XX1", {
        headers: { Authorization: "Bearer tok-org-a" },
      });
      assertEquals(resRfc.status, 200);
      const bRfc = await resRfc.json();
      assertEquals(bRfc.total, 220);

      // D9: búsqueda de Abonos cuando coinciden >200 facturas (220) encuentra el pago en la #220
      const resAb = await app.request("/cxp/pagos?busqueda=INDUSTRIAL%20DEL%20NORTE", {
        headers: { Authorization: "Bearer tok-org-a" },
      });
      assertEquals(resAb.status, 200);
      const bAb = await resAb.json();
      assertEquals(bAb.total, 1);
      assertEquals(bAb.pagos[0].id, "pago-220");
    }
  );
});

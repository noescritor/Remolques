import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG = "00000000-0000-0000-0000-000000000001";

function crearServidorMockReporte() {
  const proveedores: any[] = [];
  const facturasSaldo: any[] = [];
  for (let i = 1; i <= 55; i++) {
    proveedores.push({
      id: `prov-${i}`,
      organizacion_id: ORG,
      nombre: `Proveedor ${String(i).padStart(2, "0")}`,
      razon_social: `Proveedor ${i} SA`,
      rfc: `PRV0000${String(i).padStart(2, "0")}AAA`,
      dias_credito: 30,
    });
    facturasSaldo.push({
      id: `fac-${i}`,
      organizacion_id: ORG,
      proveedor_id: `prov-${i}`,
      folio: `F-${i}`,
      fecha_emision: "2026-11-20",
      fecha_vencimiento: "2026-12-20",
      moneda: "MXN",
      importe: 1000,
      pagado: i === 1 ? 1000 : 0,
      notas_credito: 0,
      saldo: i === 1 ? 0 : 1000,
      estado: "abierta",
      tipo_documento: "factura",
    });
  }

  const pagosProv = [
    {
      id: "pp-1",
      organizacion_id: ORG,
      proveedor_id: "prov-1",
      fecha_pago: "2026-11-21",
      monto: 1000,
      moneda: "MXN",
      forma_pago: "efectivo",
      referencia: "REC-100",
      recibido_por: "María López",
      es_anticipo: false,
      anulado: false,
    },
  ];
  const compras = [
    {
      id: "oc-1",
      organizacion_id: ORG,
      folio: "OC-101",
      proveedor_id: "prov-1",
      estado: "Recibida",
      fecha: "2026-11-18T12:00:00Z",
    },
  ];
  const compraItems = [
    {
      id: "ci-1",
      compra_id: "oc-1",
      material_id: "m-1",
      cantidad: 5,
      costo_unitario: 200,
      material: { id: "m-1", nombre: "Ángulo 2x2", unidad: "pza" },
    },
  ];

  const tablas: Record<string, any[]> = {
    proveedores,
    v_facturas_proveedor_saldo: facturasSaldo,
    facturas_proveedor: [
      { id: "fac-1", organizacion_id: ORG, proveedor_id: "prov-1", compra_id: "oc-1", folio: "F-1", fecha_emision: "2026-11-20", moneda: "MXN", importe: 1000, estado: "abierta", tipo_documento: "factura" },
      { id: "fac-canc", organizacion_id: ORG, proveedor_id: "prov-1", compra_id: null, folio: "F-CANC", fecha_emision: "2026-11-22", moneda: "MXN", importe: 500, estado: "cancelada", tipo_documento: "factura" },
    ],
    facturas_proveedor_cfdi: [],
    cxp_pagos_proveedor: pagosProv,
    pagos_factura: [
      { id: "pf-1", organizacion_id: ORG, factura_id: "fac-1", pago_proveedor_id: "pp-1", fecha_pago: "2026-11-21", monto: 1000, metodo_pago: "efectivo", referencia: "REC-100", recibido_por: "María López", anulado: false, factura: { id: "fac-1", folio: "F-1", proveedor_id: "prov-1", moneda: "MXN", estado: "abierta" } },
    ],
    cxp_complementos_pago: [],
    cxp_complementos_pago_pagos: [],
    cxp_complementos_pago_doctos: [],
    cxp_notas_credito: [],
    cxp_devoluciones_proveedor: [],
    compras_proveedor: compras,
    compra_items: compraItems,
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const accept = req.headers.get("accept") || "";
    const isSingle = accept.includes("application/vnd.pgrst.object+json");

    if (pathname === "/auth/v1/user") {
      return new Response(JSON.stringify({ id: "u-rep-1", email: "contadora@leolca.mx" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG, usuario_id: "u-rep-1", rol: "admin" };
      return new Response(JSON.stringify(isSingle ? row : [row]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (pathname.startsWith("/rest/v1/")) {
      const table = pathname.slice("/rest/v1/".length);
      let rows = [...(tablas[table] || [])];

      for (const [k, v] of url.searchParams.entries()) {
        if (k === "select" || k === "order" || k === "offset" || k === "limit" || k === "or") continue;
        if (v.startsWith("eq.")) {
          const raw = v.slice(3);
          const expected = raw === "false" ? false : raw === "true" ? true : raw;
          rows = rows.filter((r) => r[k] === expected);
        } else if (v.startsWith("neq.")) {
          const expected = v.slice(4);
          rows = rows.filter((r) => r[k] !== expected);
        } else if (v.startsWith("gte.")) {
          const val = v.slice(4).slice(0, 10);
          rows = rows.filter((r) => String(r[k] || "").slice(0, 10) >= val);
        } else if (v.startsWith("lte.")) {
          const val = v.slice(4).slice(0, 10);
          rows = rows.filter((r) => String(r[k] || "").slice(0, 10) <= val);
        } else if (v.startsWith("lt.")) {
          const val = v.slice(3).slice(0, 10);
          rows = rows.filter((r) => String(r[k] || "").slice(0, 10) < val);
        } else if (v.startsWith("in.(") && v.endsWith(")")) {
          const vals = new Set(v.slice(4, -1).split(","));
          rows = rows.filter((r) => vals.has(String(r[k])));
        }
      }

      if (isSingle) {
        return new Response(JSON.stringify(rows[0] ?? null), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      const offset = Number(url.searchParams.get("offset") || 0);
      const limit = Number(url.searchParams.get("limit") || 1000);
      const slice = rows.slice(offset, offset + limit);
      return new Response(JSON.stringify(slice), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const addr = server.addr as Deno.NetAddr;
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function conMockReporte(fn: () => Promise<void>) {
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const { server, baseUrl } = crearServidorMockReporte();
  Deno.env.set("SUPABASE_URL", baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    await fn();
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

Deno.test("Rutas reales: GET /cxp/conciliacion con periodo=1m y exportar=1 devuelve 55 proveedores y columnas nuevas", async () => {
  await conMockReporte(async () => {
    const res = await app.request("/cxp/conciliacion?periodo=1m&exportar=1", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.rango.periodo, "1m");
    assertEquals(body.exportar, true);
    assertEquals(body.proveedores.length, 55);
    const p1 = body.proveedores.find((p: any) => p.proveedor_id === "prov-1");
    assertEquals(p1.facturas_pagadas, 1);
    assertEquals(p1.facturas_canceladas, 1);
    assertEquals(p1.num_pagos, 1);
    assertEquals(p1.num_pedidos, 1);
    assertEquals(p1.debe_al_corte, 0);
  });
});

Deno.test("Rutas reales: GET /cxp/conciliacion/proveedores/:id con periodo=1m y exportar=1 devuelve pedidos, movimientos y recibido_por", async () => {
  await conMockReporte(async () => {
    const res = await app.request("/cxp/conciliacion/proveedores/prov-1?periodo=1m&exportar=1", {
      method: "GET",
      headers: { Authorization: "Bearer tok-ok" },
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.rango.periodo, "1m");
    assertEquals(body.exportar, true);
    assertEquals(body.pedidos.length, 1);
    assertEquals(body.pedidos[0].folio, "OC-101");
    assertEquals(body.pedidos[0].partidas.length, 1);
    assertEquals(body.pedidos[0].facturas_ligadas.length, 1);
    assertEquals(body.pagos[0].recibido_por, "María López");
    assertEquals(body.movimientos.MXN[body.movimientos.MXN.length - 1].saldo_acumulado, body.resumen.MXN.saldo_final);
  });
});

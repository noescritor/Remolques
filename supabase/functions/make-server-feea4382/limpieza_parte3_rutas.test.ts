import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const COMPRA_1 = "66660001-0000-4000-8000-000000000001";
const REP_1 = "77770001-0000-4000-8000-000000000001";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-limpieza-3" };

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function conMockHttp(
  handler: (req: Request, url: URL, wantSingle: boolean) => Promise<Response> | Response,
  fn: () => Promise<void>,
) {
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");
    return await handler(req, url, wantSingle);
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
    await fn();
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

// ── L11: Compras — guardia !recepcion.ya_recibida impide invocar crear_aviso_area ──
Deno.test("L11: PUT /compras-proveedor/:id con recepcion.ya_recibida=true NO invoca crear_aviso_area", async () => {
  let llamadasCrearAviso = 0;
  let llamadasResolverOrden = 0;

  await conMockHttp((req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "compras@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Almacén" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/compras_proveedor") {
      const row = {
        id: COMPRA_1,
        organizacion_id: ORG_A,
        folio: "OC-0100",
        estado: req.method === "PATCH" ? "Recibida" : "Recibida",
        orden_trabajo_id: "88880001-0000-4000-8000-000000000001",
        cotizacion_id: null,
        proyecto_id: null,
        notas: null,
      };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/recibir_compra_proveedor") {
      return jsonRes({ ya_recibida: true, items_procesados: 0 });
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      llamadasResolverOrden++;
      const row = { id: "88880001-0000-4000-8000-000000000001", nomenclatura_id: "01-LEO-1", etiqueta: "Eq 1", proyecto_id: null };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/crear_aviso_area") {
      llamadasCrearAviso++;
      return jsonRes({ insertado: true, duplicado: false });
    }
    return jsonRes([]);
  }, async () => {
    const r = await app.request(`/compras-proveedor/${COMPRA_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "Recibida" }),
    });
    assertEquals(r.status, 200, await r.clone().text());
    assertEquals(llamadasCrearAviso, 0, "Con ya_recibida=true NO debe intentar emitir aviso");
    assertEquals(llamadasResolverOrden, 0, "Con ya_recibida=true NO debe resolver equipos para avisar");
  });
});

// ── L12: Avisos — GET /avisos?limite=500 aplica tope de 100 ─────────────────
Deno.test("L12: GET /avisos?limite=500 limita la consulta a máximo 100", async () => {
  let limitSolicitado: string | null = null;

  await conMockHttp((_req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "admin@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Dirección" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/avisos_area") {
      limitSolicitado = url.searchParams.get("limit");
      const n = Number(limitSolicitado || "0");
      const rows = Array.from({ length: n }, (_, i) => ({
        id: `av-${i}`,
        organizacion_id: ORG_A,
        autor_id: U_A,
        autor_nombre: "Admin",
        tipo: "manual",
        evento_codigo: null,
        area_destino: "Todos",
        orden_trabajo_id: null,
        proyecto_id: null,
        titulo: `T-${i}`,
        mensaje: `M-${i}`,
        created_at: "2026-12-09T12:00:00Z",
      }));
      return jsonRes(rows);
    }
    if (url.pathname === "/rest/v1/avisos_lecturas") return jsonRes([]);
    return jsonRes([]);
  }, async () => {
    const r = await app.request("/avisos?limite=500", { headers: HEADERS });
    assertEquals(r.status, 200);
    assertEquals(limitSolicitado, "100");
    const j = await r.json();
    assertEquals(j.avisos.length, 100);
  });
});

// ── L13: Cartera E2 — GET /cartera/resumen filtra por organización ──────────
Deno.test("L13: GET /cartera/resumen filtra por organizacion_id y no incluye datos de otra organización", async () => {
  const filasCartera = [
    { organizacion_id: ORG_A, cotizacion_id: "c1", cliente_id: "cli-a", vencido: 1000, saldo: 2500 },
    { organizacion_id: ORG_B, cotizacion_id: "c2", cliente_id: "cli-b", vencido: 90000, saldo: 90000 },
  ];
  const cotizacionesSinCli = [
    { organizacion_id: ORG_A, id: "s1", cliente_id: null, estado: "Aprobada" },
    { organizacion_id: ORG_B, id: "s2", cliente_id: null, estado: "Aprobada" },
    { organizacion_id: ORG_B, id: "s3", cliente_id: null, estado: "Aprobada" },
  ];

  await conMockHttp((_req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "cob@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Cobranza" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/v_cartera_cotizacion") {
      const orgFilter = url.searchParams.get("organizacion_id");
      const out = orgFilter?.startsWith("eq.")
        ? filasCartera.filter((f) => f.organizacion_id === orgFilter.slice(3))
        : filasCartera;
      return jsonRes(out);
    }
    if (url.pathname === "/rest/v1/cotizaciones") {
      const orgFilter = url.searchParams.get("organizacion_id");
      const out = orgFilter?.startsWith("eq.")
        ? cotizacionesSinCli.filter((f) => f.organizacion_id === orgFilter.slice(3))
        : cotizacionesSinCli;
      return jsonRes(out);
    }
    return jsonRes([]);
  }, async () => {
    const r = await app.request("/cartera/resumen", { headers: HEADERS });
    assertEquals(r.status, 200);
    const j = await r.json();
    assertEquals(j.clientes_con_vencido, 1);
    assertEquals(j.total_vencido, 1000);
    assertEquals(j.total_saldo, 2500);
    assertEquals(j.cotizaciones_sin_cliente, 1);
  });
});

// ── L14: Reparaciones D1 — reparacion_cerrada -> 409 e importe MO en RPC ────
Deno.test("L14: POST /reparaciones/:id/cotizaciones mapea reparacion_cerrada a 409 y envía importe MO calculado a RPC", async () => {
  let simularCerrada = true;
  let manoObraEnviada: Array<Record<string, unknown>> = [];

  await conMockHttp(async (req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "taller@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/guardar_cotizacion_reparacion") {
      const body = await req.json();
      manoObraEnviada = body.p_mano_obra || [];
      if (simularCerrada) {
        return jsonRes({ message: "reparacion_cerrada: No se puede cotizar una reparación entregada o cancelada." }, 400);
      }
      return jsonRes({ id: "88880001-0000-4000-8000-000000000001", numero: 1 });
    }
    return jsonRes([]);
  }, async () => {
    // 1. reparacion_cerrada -> 409
    const r409 = await app.request(`/reparaciones/${REP_1}/cotizaciones`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        utilidad_pct: 30,
        iva_pct: 16,
        mano_obra: [{ trabajador: "Luis", horas: 3.5, tarifa_hora: 240, importe: 99999 }],
        conceptos: [],
      }),
    });
    assertEquals(r409.status, 409);
    const j409 = await r409.json();
    assertEquals(j409.codigo, "reparacion_cerrada");

    // 2. importe de cada renglón de mano de obra llega a la RPC exactamente como se calculó (3.5 * 240 = 840)
    simularCerrada = false;
    const r201 = await app.request(`/reparaciones/${REP_1}/cotizaciones`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        utilidad_pct: 30,
        iva_pct: 16,
        mano_obra: [
          { trabajador: "Luis", horas: 3.5, tarifa_hora: 240, importe: 99999 },
          { trabajador: "Mario", horas: 1.25, tarifa_hora: 200, importe: 1 },
        ],
        conceptos: [],
      }),
    });
    assertEquals(r201.status, 201, await r201.clone().text());
    assertEquals(manoObraEnviada.length, 2);
    assertEquals(manoObraEnviada[0].importe, 840);
    assertEquals(manoObraEnviada[1].importe, 250);
  });
});

// ── L15: Importar pagos — efectivo sin folio en previsualización no se cae ──
Deno.test("L15: POST /cxp/pagos-proveedor/importar/previsualizar marca efectivo sin folio como error de fila sin caerse", async () => {
  await conMockHttp((_req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "cxp@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Cuentas por pagar" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/proveedores") {
      return jsonRes([{ id: "prov-1", nombre: "Aceros Demo", razon_social: "Aceros Demo SA", rfc: "ADE010101AAA" }]);
    }
    if (url.pathname === "/rest/v1/cxp_pagos_proveedor") {
      return jsonRes([]);
    }
    return jsonRes([]);
  }, async () => {
    const r = await app.request("/cxp/pagos-proveedor/importar/previsualizar", {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({
        filas: [
          {
            fila: 2,
            proveedor: "Aceros Demo",
            rfc: "ADE010101AAA",
            fecha: "2026-12-08",
            monto: 4500,
            moneda: "MXN",
            forma_pago: "efectivo",
            referencia: "",
            recibido_por: "Juan Pérez",
          },
        ],
      }),
    });
    assertEquals(r.status, 200, await r.clone().text());
    const j = await r.json();
    assertEquals(j.total, 1);
    assertEquals(j.validos, 0);
    assertEquals(j.errores, 1);
    assertEquals(j.filas[0].estado, "error");
    assertStringIncludes(j.filas[0].errores.join(" | "), "folio del recibo es obligatorio");
  });
});

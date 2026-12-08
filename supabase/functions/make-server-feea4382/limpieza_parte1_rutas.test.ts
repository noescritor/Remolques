import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import { listarAvisosMotor, nombreAutor } from "./motor/avisos.ts";
import {
  crearCotizacionReparacionMotor,
  crearReparacionMotor,
  ReparacionError,
} from "./motor/reparaciones.ts";
import {
  importarPagosEnLotes,
  mapearFilasExcelPagos,
} from "../../../src/app/utils/conciliacionLotes.ts";
import { construirFilasFacturasGeneralExcel } from "../../../src/app/utils/conciliacionExcel.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const ID_1 = "33330001-0000-4000-8000-000000000001";
const ID_2 = "33330002-0000-4000-8000-000000000002";
const ID_OTRA = "99990001-0000-4000-8000-000000000099";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-limpieza-1" };

// ── L1: Avisos solo_no_leidos filtra ANTES del límite ────────────────────────
Deno.test("L1: listarAvisosMotor con 60 avisos (55 más recientes leídos) devuelve los 5 no leídos con limite=50", async () => {
  const avisos = Array.from({ length: 60 }, (_, idx) => {
    const num = 60 - idx; // descendente: 60 más reciente, 1 más viejo
    return {
      id: `av-${String(num).padStart(3, "0")}`,
      organizacion_id: ORG_A,
      autor_id: U_A,
      autor_nombre: "Sistema",
      tipo: "automatico",
      evento_codigo: "material_recibido",
      area_destino: "Almacén",
      orden_trabajo_id: null,
      proyecto_id: null,
      titulo: `Aviso ${num}`,
      mensaje: `Mensaje ${num}`,
      created_at: `2026-12-09T00:${String(num).padStart(2, "0")}:00Z`,
    };
  });
  // Los 55 más recientes (av-060 .. av-006) están leídos; av-005 .. av-001 NO están leídos
  const leidos = avisos.slice(0, 55).map((a) => ({
    aviso_id: a.id,
    organizacion_id: ORG_A,
    usuario_id: U_A,
    leido_at: "2026-12-09T01:00:00Z",
  }));

  const mockClient: any = {
    from(table: string) {
      if (table === "perfiles_organizacion") {
        const q: any = {
          select: () => q,
          eq: () => q,
          maybeSingle: () => Promise.resolve({ data: { rol: "usuario", area_operativa: "Almacén" }, error: null }),
        };
        return q;
      }
      if (table === "avisos_lecturas") {
        let rangeFrom = 0;
        let rangeTo = 999;
        const q: any = {
          select: () => q,
          eq: () => q,
          in: () => q,
          order: () => q,
          range: (f: number, t: number) => {
            rangeFrom = f;
            rangeTo = t;
            return Promise.resolve({ data: leidos.slice(rangeFrom, rangeTo + 1), error: null });
          },
        };
        return q;
      }
      if (table === "avisos_area") {
        let excludedIds = new Set<string>();
        let lim = 1000;
        const q: any = {
          select: () => q,
          eq: () => q,
          in: () => q,
          not: (_col: string, op: string, val: string) => {
            if (op === "in") {
              const inner = val.replace(/^\(|\)$/g, "");
              for (const id of inner.split(",").filter(Boolean)) excludedIds.add(id.trim());
            }
            return q;
          },
          order: () => q,
          limit: (n: number) => {
            lim = n;
            const filtrados = avisos.filter((a) => !excludedIds.has(a.id)).slice(0, lim);
            return Promise.resolve({ data: filtrados, error: null });
          },
        };
        return q;
      }
      throw new Error(`Tabla inesperada: ${table}`);
    },
  };

  const res = await listarAvisosMotor(mockClient, {
    orgId: ORG_A,
    usuarioId: U_A,
    limite: 50,
    soloNoLeidos: true,
  });

  assertEquals(res.avisos.length, 5);
  assertEquals(res.avisos.map((a: any) => a.id), ["av-005", "av-004", "av-003", "av-002", "av-001"]);
  assertEquals(res.no_leidos, 5);
});

// Revisión Claude: camino con más de 200 lecturas (paginado sin "not in").
Deno.test("L1 (>200 leídos): pagina avisos_area y solo devuelve no leídos, en orden", async () => {
  const total = 300;
  const avisos = Array.from({ length: total }, (_, idx) => {
    const num = total - idx;
    return {
      id: `av-${String(num).padStart(3, "0")}`, organizacion_id: ORG_A, autor_id: U_A, autor_nombre: "Sistema",
      tipo: "automatico", evento_codigo: "material_recibido", area_destino: "Almacén",
      orden_trabajo_id: null, proyecto_id: null, titulo: `Aviso ${num}`, mensaje: `Mensaje ${num}`,
      created_at: new Date(Date.UTC(2026, 11, 9, 0, 0, num)).toISOString(),
    };
  });
  // Los 250 más recientes leídos (av-300..av-051); av-050..av-001 sin leer
  const leidos = avisos.slice(0, 250).map((a) => ({ aviso_id: a.id }));
  let usoNotIn = false;
  const mockClient: any = {
    from(table: string) {
      if (table === "perfiles_organizacion") {
        const q: any = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data: { rol: "usuario", area_operativa: "Almacén" }, error: null }) };
        return q;
      }
      if (table === "avisos_lecturas") {
        const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q,
          range: (f: number, t: number) => Promise.resolve({ data: leidos.slice(f, t + 1), error: null }) };
        return q;
      }
      if (table === "avisos_area") {
        const q: any = { select: () => q, eq: () => q, in: () => q, order: () => q,
          not: () => { usoNotIn = true; return q; },
          limit: (n: number) => Promise.resolve({ data: avisos.slice(0, n), error: null }),
          range: (f: number, t: number) => Promise.resolve({ data: avisos.slice(f, t + 1), error: null }) };
        return q;
      }
      throw new Error(`Tabla inesperada: ${table}`);
    },
  };
  const res = await listarAvisosMotor(mockClient, { orgId: ORG_A, usuarioId: U_A, limite: 50, soloNoLeidos: true });
  assertEquals(usoNotIn, false);
  assertEquals(res.avisos.length, 50);
  assertEquals(res.avisos[0].id, "av-050");
  assertEquals(res.avisos[49].id, "av-001");
  assertEquals(res.avisos.every((a: any) => !a.leido), true);
});

// ── L2: nombreAutor usa user_metadata.nombre y cae a email / respaldo ────────
Deno.test("L2: nombreAutor prioriza user_metadata.nombre, luego email y finalmente respaldo", () => {
  assertEquals(nombreAutor({ email: "a@leolca.mx", user_metadata: { nombre: "Ana Pérez" } }, "Sistema"), "Ana Pérez");
  assertEquals(nombreAutor({ email: "a@leolca.mx", user_metadata: { nombre: "   " } }, "Sistema"), "a@leolca.mx");
  assertEquals(nombreAutor({ email: "a@leolca.mx" }, "Sistema"), "a@leolca.mx");
  assertEquals(nombreAutor(null, "Producción"), "Producción");
});

// ── Helper servidor mock HTTP para pruebas de rutas (L2, L3, L4, L5, L6) ─────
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

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

Deno.test("L2 ruta: aviso automático guarda user_metadata.nombre si existe y email si no", async () => {
  let metaNombre: string | null = "Carlos Taller";
  const autoresGuardados: Array<string | null> = [];

  await conMockHttp(async (req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") {
      return jsonRes({ id: U_A, email: "carlos@leolca.mx", user_metadata: metaNombre ? { nombre: metaNombre } : {} });
    }
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/cambiar_etapa_orden") {
      return jsonRes({
        ok: true,
        sin_cambios: false,
        orden: { id: ID_1, nomenclatura_id: "01-LEO-1", etiqueta: "EQ-1", etapa: "en_produccion", ingresada_el: "2026-12-09T10:00:00Z" },
      });
    }
    if (url.pathname === "/rest/v1/rpc/crear_aviso_area") {
      const body = await req.json();
      autoresGuardados.push(body.p_autor_nombre);
      return jsonRes({ insertado: true, duplicado: false });
    }
    return jsonRes([]);
  }, async () => {
    const r1 = await app.request(`/produccion/ordenes/${ID_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(r1.status, 200);
    assertEquals(autoresGuardados[0], "Carlos Taller");

    autoresGuardados.length = 0;
    metaNombre = null;
    const r2 = await app.request(`/produccion/ordenes/${ID_1}/etapa`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ etapa: "en_produccion" }),
    });
    assertEquals(r2.status, 200);
    assertEquals(autoresGuardados[0], "carlos@leolca.mx");
  });
});

// ── L3: marcar leído aviso de otra área → 403 aviso_otra_area ───────────────
Deno.test("L3: POST /avisos/:id/leer devuelve 403 con codigo aviso_otra_area", async () => {
  await conMockHttp((_req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "alm@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "usuario", area_operativa: "Almacén" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/marcar_aviso_leido") {
      return jsonRes({ message: "aviso_otra_area: El aviso no corresponde a tu área." }, 400);
    }
    return jsonRes([]);
  }, async () => {
    const r = await app.request(`/avisos/${ID_1}/leer`, { method: "POST", headers: HEADERS });
    assertEquals(r.status, 403);
    const body = await r.json();
    assertEquals(body.codigo, "aviso_otra_area");
  });
});

// ── L4: recalcular-precios-venta no expone error crudo en 500 ────────────────
Deno.test("L4: POST /catalogo-costos/recalcular-precios-venta responde 500 sanitizado con codigo recalculo_fallido", async () => {
  let rol = "propietario";
  await conMockHttp((_req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "admin@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol, area_operativa: "Dirección" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/rpc/recalcular_precios_venta") {
      return jsonRes({ message: "FATAL: relation secret_internal_table does not exist at line 42" }, 500);
    }
    return jsonRes([]);
  }, async () => {
    const r500 = await app.request("/catalogo-costos/recalcular-precios-venta", {
      method: "POST",
      headers: HEADERS,
    });
    assertEquals(r500.status, 500);
    const j500 = await r500.json();
    assertEquals(j500.codigo, "recalculo_fallido");
    assertEquals(j500.error, "No se pudieron recalcular los precios.");
    assertEquals(String(j500.error).includes("secret_internal_table"), false);

    rol = "usuario";
    const r403 = await app.request("/catalogo-costos/recalcular-precios-venta", {
      method: "POST",
      headers: HEADERS,
    });
    assertEquals(r403.status, 403);
  });
});

// ── L5: PUT /equipos-cliente/:id y PUT /reparacion-tipos/:id → 404 ───────────
Deno.test("L5: PUT /equipos-cliente/:id y PUT /reparacion-tipos/:id inexistente o de otra org devuelven 404 con codigo", async () => {
  let simularPgrst116 = false;
  await conMockHttp((req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "taller@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/equipos_cliente" || url.pathname === "/rest/v1/reparacion_tipos") {
      if (req.method === "PATCH") {
        if (simularPgrst116) {
          return jsonRes({ code: "PGRST116", message: "The result contains 0 rows", details: "Results contain 0 rows" }, 406);
        }
        return jsonRes(wantSingle ? null : []);
      }
      return jsonRes([]);
    }
    return jsonRes([]);
  }, async () => {
    // Id inexistente (0 filas)
    const rEq1 = await app.request(`/equipos-cliente/${ID_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ placas: "ABC-123" }),
    });
    assertEquals(rEq1.status, 404);
    assertEquals((await rEq1.json()).codigo, "equipo_no_encontrado");

    const rTipo1 = await app.request(`/reparacion-tipos/${ID_1}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ nombre: "Frenos" }),
    });
    assertEquals(rTipo1.status, 404);
    assertEquals((await rTipo1.json()).codigo, "tipo_no_encontrado");

    // Id de otra org con PostgREST 406 PGRST116
    simularPgrst116 = true;
    const rEq2 = await app.request(`/equipos-cliente/${ID_OTRA}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ placas: "XYZ-999" }),
    });
    assertEquals(rEq2.status, 404);
    assertEquals((await rEq2.json()).codigo, "equipo_no_encontrado");

    const rTipo2 = await app.request(`/reparacion-tipos/${ID_OTRA}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ nombre: "Suspensión" }),
    });
    assertEquals(rTipo2.status, 404);
    assertEquals((await rTipo2.json()).codigo, "tipo_no_encontrado");
  });
});

// ── L6: aprobar cotización de reparación revisa error al actualizar estatus ──
Deno.test("L6: POST /reparaciones/:id/cotizaciones/:cotId/estado devuelve error (no 200) si falla update a aprobada", async () => {
  await conMockHttp((req, url, wantSingle) => {
    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "taller@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "admin", area_operativa: "Producción" };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/reparacion_cotizaciones") {
      const row = {
        id: ID_2,
        organizacion_id: ORG_A,
        reparacion_id: ID_1,
        numero: 1,
        estado: req.method === "PATCH" ? "aprobada" : "borrador",
        total: 1160,
      };
      return jsonRes(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/reparaciones") {
      if (req.method === "PATCH") {
        return jsonRes({ message: "Fallo simulado al actualizar estatus de reparacion" }, 500);
      }
      const row = { id: ID_1, estatus: "cotizada" };
      return jsonRes(wantSingle ? row : [row]);
    }
    return jsonRes([]);
  }, async () => {
    const r = await app.request(`/reparaciones/${ID_1}/cotizaciones/${ID_2}/estado`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ estado: "aprobada" }),
    });
    assertEquals(r.status !== 200, true, `Esperaba error distinto de 200, recibió ${r.status}`);
    assertEquals(r.status, 500);
  });
});

// ── L7: importar pagos Excel prioriza encabezado exacto sobre subcadena ──────
Deno.test("L7: mapearFilasExcelPagos toma 'Fecha' exacta antes que 'Fecha de factura'", () => {
  const filas = mapearFilasExcelPagos([
    {
      "Proveedor": "Aceros del Norte",
      "Fecha de factura": "2026-01-05",
      "  Fécha  ": "2026-03-18",
      "Monto de factura": 99999,
      "Monto": 12500,
      "Moneda": "MXN",
      "Forma de pago": "transferencia",
      "Referencia": "REF-100",
    },
  ]);

  assertEquals(filas.length, 1);
  assertEquals(filas[0].fecha, "2026-03-18");
  assertEquals(filas[0].monto, 12500);
  assertEquals(filas[0].forma_pago, "transferencia");
});

// ── L8: conciliación Excel ordena por fecha y folio antes de partir en lotes ─
Deno.test("L8: importarPagosEnLotes ordena por fecha y folio antes de partir en lotes; facturas Excel ordenadas", async () => {
  const recibidos: Array<{ fecha: string; folio: string }> = [];
  const filasDesordenadas = [
    { fila: 2, fecha: "2026-03-15", folio: "B-20", monto: 300 },
    { fila: 3, fecha: "2026-01-10", folio: "A-02", monto: 100 },
    { fila: 4, fecha: "2026-01-10", folio: "A-01", monto: 150 },
    { fila: 5, fecha: "2026-02-05", folio: "C-05", monto: 200 },
  ];

  await importarPagosEnLotes(
    filasDesordenadas,
    async (lote) => {
      for (const it of lote) recibidos.push({ fecha: it.fecha, folio: it.folio });
      return { importados: lote.length, repetidos: 0, errores: 0 };
    },
    { tamanoLote: 2 },
  );

  assertEquals(recibidos, [
    { fecha: "2026-01-10", folio: "A-01" },
    { fecha: "2026-01-10", folio: "A-02" },
    { fecha: "2026-02-05", folio: "C-05" },
    { fecha: "2026-03-15", folio: "B-20" },
  ]);

  const facExcel = construirFilasFacturasGeneralExcel([
    { folio: "F-02", fecha_emision: "2026-03-01", importe: 200, pagado: 0, saldo: 200 },
    { folio: "F-03", fecha_emision: "2026-01-15", importe: 100, pagado: 0, saldo: 100 },
    { folio: "F-01", fecha_emision: "2026-01-15", importe: 150, pagado: 0, saldo: 150 },
  ]);
  assertEquals(facExcel.map((f) => `${f.Fecha}:${f["No. de factura"]}`), [
    "2026-01-15:F-01",
    "2026-01-15:F-03",
    "2026-03-01:F-02",
  ]);
});

// ── L10: tipo_id y operario_id validan pertenencia a la organización ─────────
Deno.test("L10: crearReparacionMotor rechaza tipo_id de otra org (400 tipo_otra_org) y acepta el de la misma org", async () => {
  const TIPO_PROPIO = "55550001-0000-4000-8000-000000000001";
  const TIPO_OTRA = "55550002-0000-4000-8000-000000000002";
  let rpcLlamada = false;

  const mockService: any = {
    from(table: string) {
      if (table === "reparacion_tipos") {
        let ids: string[] = [];
        const q: any = {
          select: () => q,
          eq: () => q,
          in: (_col: string, arr: string[]) => {
            ids = arr;
            return Promise.resolve({
              data: ids.includes(TIPO_PROPIO) ? [{ id: TIPO_PROPIO }] : [],
              error: null,
            });
          },
        };
        return q;
      }
      throw new Error(`Tabla inesperada: ${table}`);
    },
    rpc: () => {
      rpcLlamada = true;
      return Promise.resolve({ data: { id: ID_1, folio: "REP-001" }, error: null });
    },
  };

  // Tipo de otra organización → 400 tipo_otra_org
  const err = await assertRejects(
    () =>
      crearReparacionMotor(mockService, ORG_A, U_A, {
        cliente_id: ID_1,
        fecha_entrada: "2026-12-09",
        equipos: [{ nuevo_equipo: { tipo: "Dolly" }, trabajos: [{ trabajo: "Soldadura", tipo_id: TIPO_OTRA }] }],
      }),
    ReparacionError,
  );
  assertEquals(err.status, 400);
  assertEquals(err.codigo, "tipo_otra_org");
  assertEquals(rpcLlamada, false);

  // Tipo de la misma organización → pasa y llama RPC
  const ok = await crearReparacionMotor(mockService, ORG_A, U_A, {
    cliente_id: ID_1,
    fecha_entrada: "2026-12-09",
    equipos: [{ nuevo_equipo: { tipo: "Dolly" }, trabajos: [{ trabajo: "Soldadura", tipo_id: TIPO_PROPIO }] }],
  });
  assertEquals(rpcLlamada, true);
  assertEquals((ok as any).folio, "REP-001");
});

Deno.test("L10: crearCotizacionReparacionMotor rechaza operario_id de otra org (400 operario_otra_org) y acepta el de la misma org", async () => {
  const OP_PROPIO = "66660001-0000-4000-8000-000000000001";
  const OP_OTRA = "66660002-0000-4000-8000-000000000002";
  let rpcLlamada = false;

  const mockService: any = {
    from(table: string) {
      if (table === "operarios") {
        const q: any = {
          select: () => q,
          eq: () => q,
          in: (_col: string, arr: string[]) =>
            Promise.resolve({
              data: arr.includes(OP_PROPIO) ? [{ id: OP_PROPIO }] : [],
              error: null,
            }),
        };
        return q;
      }
      // listarCotizacionesReparacion
      const emptyQ: any = {
        select: () => emptyQ,
        eq: () => emptyQ,
        in: () => emptyQ,
        order: () => emptyQ,
        range: () => Promise.resolve({ data: [], error: null }),
      };
      return emptyQ;
    },
    rpc: () => {
      rpcLlamada = true;
      return Promise.resolve({ data: { id: ID_2, numero: 1 }, error: null });
    },
  };

  const err = await assertRejects(
    () =>
      crearCotizacionReparacionMotor(mockService, mockService, ORG_A, ID_1, {
        mano_obra: [{ trabajador: "Juan", operario_id: OP_OTRA, horas: 2, tarifa_hora: 250 }],
      }),
    ReparacionError,
  );
  assertEquals(err.status, 400);
  assertEquals(err.codigo, "operario_otra_org");
  assertEquals(rpcLlamada, false);

  const ok = await crearCotizacionReparacionMotor(mockService, mockService, ORG_A, ID_1, {
    mano_obra: [{ trabajador: "Juan", operario_id: OP_PROPIO, horas: 2, tarifa_hora: 250 }],
  });
  assertEquals(rpcLlamada, true);
  assertStringIncludes(String((ok as any).id), ID_2);
});

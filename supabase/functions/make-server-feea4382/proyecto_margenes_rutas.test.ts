import { assert, assertEquals, assertExists, assertFalse } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { createClient } from "npm:@supabase/supabase-js";
import { app } from "./index.ts";
import { conMockPostgrest, type Tablas } from "./proyecto_costos_harness.ts";
import {
  cargarEntradaCostos,
  cargarEntradasCostosLote,
  ProyectoCostosError,
} from "./motor/proyecto_costos.ts";

const ORG = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_ADMIN = "aaaa0001-0000-4000-8000-000000000001";
const U_PROP = "aaaa0002-0000-4000-8000-000000000002";
const U_USER = "aaaa0003-0000-4000-8000-000000000003";

const P1 = "bbbb0001-0000-4000-8000-000000000001";
const P2 = "bbbb0002-0000-4000-8000-000000000002";
const P3 = "bbbb0003-0000-4000-8000-000000000003";
const P_OTRA = "bbbb0099-0000-4000-8000-000000000099";

const E1 = "eeee0001-0000-4000-8000-000000000001";
const E2 = "eeee0002-0000-4000-8000-000000000002";
const E3 = "eeee0003-0000-4000-8000-000000000003";

const OP_A = "cccc0001-0000-4000-8000-000000000001";

const USUARIOS = {
  "tok-admin": { id: U_ADMIN, rol: "admin" as const, org: ORG },
  "tok-prop": { id: U_PROP, rol: "propietario" as const, org: ORG },
  "tok-user": { id: U_USER, rol: "usuario" as const, org: ORG },
};

const H = (tok: string) => ({ "content-type": "application/json", Authorization: `Bearer ${tok}` });

function perfiles() {
  return [
    { organizacion_id: ORG, usuario_id: U_ADMIN, rol: "admin" },
    { organizacion_id: ORG, usuario_id: U_PROP, rol: "propietario" },
    { organizacion_id: ORG, usuario_id: U_USER, rol: "usuario" },
  ];
}

function tablasTresProyectos(): Tablas {
  return {
    perfiles_organizacion: perfiles(),
    clientes: [{ id: "cli-1", organizacion_id: ORG, nombre_razon_social: "Cliente Demo", nombre_contacto: "Juan" }],
    proyectos_pedido: [
      { id: P1, organizacion_id: ORG, folio: "PRY-001", nombre: "Con despiece y entregas", cliente_id: "cli-1", fecha_pedido: "2026-10-01", estado: "activo", origen: "cotizacion", fusionado_en: null, notas: null, created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z" },
      { id: P2, organizacion_id: ORG, folio: "PRY-002", nombre: "Con horas y gastos", cliente_id: "cli-1", fecha_pedido: "2026-10-02", estado: "activo", origen: "cotizacion", fusionado_en: null, notas: null, created_at: "2026-10-02T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" },
      { id: P3, organizacion_id: ORG, folio: "PRY-003", nombre: "Sin precio", cliente_id: "cli-1", fecha_pedido: "2026-10-03", estado: "activo", origen: "manual", fusionado_en: null, notas: null, created_at: "2026-10-03T00:00:00Z", updated_at: "2026-10-03T00:00:00Z" },
      { id: P_OTRA, organizacion_id: ORG_B, folio: "PRY-999", nombre: "Otra org", cliente_id: null, fecha_pedido: "2026-10-04", estado: "activo", origen: "manual", fusionado_en: null, notas: null, created_at: "2026-10-04T00:00:00Z", updated_at: "2026-10-04T00:00:00Z" },
    ],
    ordenes_trabajo: [
      { id: E1, organizacion_id: ORG, proyecto_id: P1, etiqueta: "Eq 1", nomenclatura_id: "N-1", modelo: "Plat", tipo_equipo: "Plataforma", linea_producto_id: null, etapa: "en_produccion", fecha_compromiso: "2026-12-20", estado: "Terminado", cotizacion_id: "cot-1", cancelada_el: null, created_at: "2026-10-01T00:00:00Z" },
      { id: E2, organizacion_id: ORG, proyecto_id: P2, etiqueta: "Eq 2", nomenclatura_id: "N-2", modelo: "Dolly", tipo_equipo: "Dolly", linea_producto_id: null, etapa: "en_produccion", fecha_compromiso: "2026-12-25", estado: "En Producción", cotizacion_id: "cot-2", cancelada_el: null, created_at: "2026-10-02T00:00:00Z" },
      { id: E3, organizacion_id: ORG, proyecto_id: P3, etiqueta: "Eq 3", nomenclatura_id: "N-3", modelo: "Jaula", tipo_equipo: "Jaula", linea_producto_id: null, etapa: "por_entrar", fecha_compromiso: null, estado: "Pendiente", cotizacion_id: null, cancelada_el: null, created_at: "2026-10-03T00:00:00Z" },
    ],
    cotizaciones: [
      { id: "cot-1", organizacion_id: ORG, proyecto_id: P1, folio: "COT-1", version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 100000, total: 116000, fecha_entrega: "2026-12-20", created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-01T00:00:00Z" },
      { id: "cot-2", organizacion_id: ORG, proyecto_id: P2, folio: "COT-2", version: 1, cotizacion_padre_id: null, estado: "Pagada", subtotal: 50000, total: 58000, fecha_entrega: "2026-12-25", created_at: "2026-10-02T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" },
      { id: "cot-3", organizacion_id: ORG, proyecto_id: P3, folio: "COT-3", version: 1, cotizacion_padre_id: null, estado: "Borrador", subtotal: 80000, total: 92800, fecha_entrega: null, created_at: "2026-10-03T00:00:00Z", updated_at: "2026-10-03T00:00:00Z" },
    ],
    presupuestos: [
      {
        id: "pre-1",
        organizacion_id: ORG,
        folio: "PRE-COT-1",
        nomenclatura_id: null,
        datos: {
          acero: { items: [], total: 40000 },
          manoobra: { items: [], total: 10000 },
          indirectos: { items: [], total: 5000 },
        },
      },
      {
        id: "pre-2",
        organizacion_id: ORG,
        folio: "PRE-COT-2",
        nomenclatura_id: null,
        datos: {
          acero: { items: [], total: 10000 },
          manoobra: { items: [], total: 10000 },
          indirectos: { items: [], total: 2000 },
        },
      },
    ],
    productos: [
      { id: "prod-1", organizacion_id: ORG, nombre: "Placa", unidad: "kg", costo: 20, ultimo_costo_compra: 18 },
    ],
    orden_despiece_lineas: [
      { id: "lin-1", organizacion_id: ORG, orden_trabajo_id: E1, material_id: "prod-1", unidad: "kg", sin_costo: false, descripcion: "Placa" },
    ],
    orden_despiece_entregas: [
      { id: "ent-1", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "lin-1", tipo: "entrega", cantidad: 1000, anulada: false, costo_unitario: 25 },
      { id: "ent-2", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "lin-1", tipo: "reposicion", cantidad: 100, anulada: false, costo_unitario: 25 },
      { id: "ent-3", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "lin-1", tipo: "entrega", cantidad: 500, anulada: true, costo_unitario: 25 },
    ],
    operarios: [{ id: OP_A, organizacion_id: ORG, nombre: "Ana" }],
    operario_costos_hora: [
      { id: "ch-1", organizacion_id: ORG, operario_id: OP_A, costo_hora: 150, vigente_desde: "2026-10-01" },
      { id: "ch-2", organizacion_id: ORG, operario_id: OP_A, costo_hora: 200, vigente_desde: "2026-11-01" },
    ],
    plan_tareas: [
      { id: "t-1", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-10-15", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "Soldadura" },
      { id: "t-2", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-11-10", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "Armado" },
    ],
    plan_tarea_operarios: [
      { organizacion_id: ORG, tarea_id: "t-1", operario_id: OP_A, horas: 20 },
      { organizacion_id: ORG, tarea_id: "t-2", operario_id: OP_A, horas: 10 },
    ],
    proyecto_gastos: [
      { id: "g-1", organizacion_id: ORG, proyecto_id: P2, orden_trabajo_id: E2, categoria: "flete", concepto: "Flete", monto: 4000, fecha: "2026-10-20", anulado: false },
      { id: "g-2", organizacion_id: ORG, proyecto_id: P2, orden_trabajo_id: null, categoria: "otro", concepto: "Anulado", monto: 9000, fecha: "2026-10-21", anulado: true },
    ],
    ajustes: [{ id: ORG, data: { jornada_horas: 9 } }],
    compras_proveedor: [],
    facturas_proveedor: [],
    proyecto_facturas_cliente: [],
    v_orden_despiece_avance: [],
    fases_produccion: [],
    orden_fases: [],
    v_cobranza_cotizacion: [],
    v_plan_parcialidades_estado: [],
    proyecto_tareas: [],
  };
}

function recolectarLlaves(obj: unknown, out = new Set<string>()): Set<string> {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const el of obj) recolectarLlaves(el, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out.add(k);
    recolectarLlaves(v, out);
  }
  return out;
}

Deno.test("Paridad: GET /proyectos/margenes coincide exactamente con GET /proyectos/:id/costos en 3 proyectos distintos", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    const resLote = await app.request(
      `/proyectos/margenes?ids=${P1},${P2},${P3}`,
      { headers: H("tok-admin") },
    );
    assertEquals(resLote.status, 200);
    const bodyLote = await resLote.json();
    assertExists(bodyLote.margenes);
    assertFalse("proyecto" in bodyLote, "GET /proyectos/margenes no debe caer en GET /proyectos/:id");

    for (const pid of [P1, P2, P3]) {
      const resDet = await app.request(`/proyectos/${pid}/costos`, { headers: H("tok-admin") });
      assertEquals(resDet.status, 200);
      const det = await resDet.json();

      const m = bodyLote.margenes[pid];
      assertExists(m, `Falta margen para ${pid}`);
      assertEquals(m.precio_venta, det.precio_venta);
      assertEquals(m.utilidad_real, det.utilidad.real);
      assertEquals(m.margen_real_pct, det.margen_pct.real);
      assertEquals(m.parcial, det.avance.parcial);
      assertEquals(m.avisos, det.banderas.length);
    }

    // P3 no tiene cotización aprobada → sin precio → margen_real_pct null
    assertEquals(bodyLote.margenes[P3].precio_venta, 0);
    assertEquals(bodyLote.margenes[P3].margen_real_pct, null);
  });
});

Deno.test("Aislamiento y deduplicación: otra org e id inválido no salen; repetidos salen una vez; sin ids devuelve {}", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    // Repetidos + otra org + inválido
    const res = await app.request(
      `/proyectos/margenes?ids=${P1},${P1},${P_OTRA},no-es-uuid,${P2}`,
      { headers: H("tok-prop") },
    );
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(Object.keys(body.margenes).sort(), [P1, P2].sort());
    assertEquals(body.margenes[P_OTRA], undefined);

    // 60 repetidos del mismo id cuentan como 1 único → 200
    const repetidos = Array.from({ length: 60 }, () => P1).join(",");
    const resRep = await app.request(`/proyectos/margenes?ids=${repetidos}`, { headers: H("tok-admin") });
    assertEquals(resRep.status, 200);
    const bodyRep = await resRep.json();
    assertEquals(Object.keys(bodyRep.margenes), [P1]);

    // Sin ids → { margenes: {} }
    const resVacio = await app.request(`/proyectos/margenes`, { headers: H("tok-admin") });
    assertEquals(resVacio.status, 200);
    assertEquals(await resVacio.json(), { margenes: {} });
  });
});

Deno.test("Validaciones y permisos: 51 ids → 400 demasiados_ids; rol usuario → 403", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    const ids51 = Array.from({ length: 51 }, (_, i) =>
      `bbbb0000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`
    ).join(",");

    const res51 = await app.request(`/proyectos/margenes?ids=${ids51}`, { headers: H("tok-admin") });
    assertEquals(res51.status, 400);
    const body51 = await res51.json();
    assertEquals(body51.codigo, "demasiados_ids");

    const resUser = await app.request(`/proyectos/margenes?ids=${P1}`, { headers: H("tok-user") });
    assertEquals(resUser.status, 403);
    const bodyUser = await resUser.json();
    assertExists(bodyUser.codigo);
    assert(typeof bodyUser.error === "string" && bodyUser.error.length > 0);
  });
});

Deno.test("cargarEntradaCostos de proyecto inexistente, de otra org o inválido sigue dando 404 proyecto_no_encontrado", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, "test-service");
    for (const idPrueba of ["00000000-0000-4000-8000-000000000999", P_OTRA, "invalido"]) {
      let capturado: unknown = null;
      try {
        await cargarEntradaCostos(sb, ORG, idPrueba);
      } catch (e) {
        capturado = e;
      }
      assert(capturado instanceof ProyectoCostosError, `Esperado ProyectoCostosError para ${idPrueba}`);
      assertEquals((capturado as ProyectoCostosError).status, 404);
      assertEquals((capturado as ProyectoCostosError).codigo, "proyecto_no_encontrado");
    }
  });
});

Deno.test("GET /proyectos incluye permisos.puede_ver_costos (true admin, false usuario) y sigue sin llaves de costo", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    const resAdmin = await app.request("/proyectos?limite=10", { headers: H("tok-admin") });
    assertEquals(resAdmin.status, 200);
    const bodyAdmin = await resAdmin.json();
    assertEquals(bodyAdmin.permisos?.puede_ver_costos, true);

    const resUser = await app.request("/proyectos?limite=10", { headers: H("tok-user") });
    assertEquals(resUser.status, 200);
    const bodyUser = await resUser.json();
    assertEquals(bodyUser.permisos?.puede_ver_costos, false);

    const prohibidas = [
      "costo",
      "costo_unitario",
      "costo_total",
      "total_costo",
      "presupuesto",
      "presupuestos",
      "margen",
      "margen_pct",
      "utilidad",
      "utilidad_pct",
      "indirectos",
      "costos_indirectos",
      "comisiones_pago",
    ];
    for (const body of [bodyAdmin, bodyUser]) {
      const llaves = recolectarLlaves(body);
      for (const p of prohibidas) {
        assertFalse(llaves.has(p), `Llave de costo prohibida encontrada en GET /proyectos: ${p}`);
      }
    }
  });
});

Deno.test("Error 500 en GET /proyectos/margenes no expone texto interno de la base", async () => {
  await conMockPostgrest(
    {
      usuarios: USUARIOS,
      tablas: tablasTresProyectos(),
      fallar: (_metodo, tabla) => tabla === "ordenes_trabajo",
    },
    async () => {
      const res = await app.request(`/proyectos/margenes?ids=${P1}`, { headers: H("tok-admin") });
      assertEquals(res.status, 500);
      const body = await res.json();
      assertEquals(body.codigo, "error_interno");
      assertFalse(String(body.error || "").toLowerCase().includes("fallo forzado"));
      assertFalse(String(body.error || "").toLowerCase().includes("ordenes_trabajo"));
    },
  );
});

Deno.test("Número de consultas: 20 proyectos hacen a lo mucho 2 consultas más que 1 proyecto (sin N+1)", async () => {
  const proyectos: any[] = [];
  const ordenes: any[] = [];
  const cotizaciones: any[] = [];
  const presupuestos: any[] = [];
  const lineas: any[] = [];
  const entregas: any[] = [];
  const tareas: any[] = [];
  const asignaciones: any[] = [];
  const gastos: any[] = [];

  for (let i = 1; i <= 20; i++) {
    const pid = `bbbb1000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const eid = `eeee1000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const cid = `cot-${i}`;
    const lid = `lin-${i}`;
    const tid = `tar-${i}`;
    proyectos.push({ id: pid, organizacion_id: ORG, folio: `PRY-${i}`, nombre: `Proy ${i}`, estado: "activo" });
    ordenes.push({ id: eid, organizacion_id: ORG, proyecto_id: pid, etiqueta: `Eq ${i}`, nomenclatura_id: `N-${i}`, modelo: "M", estado: "En Producción", cotizacion_id: cid, cancelada_el: null, created_at: "2026-10-01T00:00:00Z" });
    cotizaciones.push({ id: cid, organizacion_id: ORG, proyecto_id: pid, folio: `COT-${i}`, version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 100000, created_at: "2026-10-01T00:00:00Z" });
    presupuestos.push({ id: `pre-${i}`, organizacion_id: ORG, folio: `PRE-COT-${i}`, nomenclatura_id: null, datos: { acero: { total: 30000 }, manoobra: { total: 10000 }, indirectos: { total: 4000 } } });
    lineas.push({ id: lid, organizacion_id: ORG, orden_trabajo_id: eid, material_id: "prod-1", unidad: "kg", sin_costo: false, descripcion: "Placa" });
    entregas.push({ id: `ent-${i}`, organizacion_id: ORG, orden_trabajo_id: eid, linea_id: lid, tipo: "entrega", cantidad: 100, anulada: false, costo_unitario: 20 });
    tareas.push({ id: tid, organizacion_id: ORG, orden_trabajo_id: eid, fecha: "2026-10-15", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "T" });
    asignaciones.push({ organizacion_id: ORG, tarea_id: tid, operario_id: OP_A, horas: 5 });
    gastos.push({ id: `g-${i}`, organizacion_id: ORG, proyecto_id: pid, orden_trabajo_id: eid, categoria: "flete", concepto: "Flete", monto: 1000, fecha: "2026-10-20", anulado: false });
  }

  const tablas: Tablas = {
    perfiles_organizacion: perfiles(),
    proyectos_pedido: proyectos,
    ordenes_trabajo: ordenes,
    cotizaciones,
    presupuestos,
    productos: [{ id: "prod-1", organizacion_id: ORG, nombre: "Placa", unidad: "kg", costo: 20, ultimo_costo_compra: 18 }],
    orden_despiece_lineas: lineas,
    orden_despiece_entregas: entregas,
    operarios: [{ id: OP_A, organizacion_id: ORG, nombre: "Ana" }],
    operario_costos_hora: [{ id: "ch-1", organizacion_id: ORG, operario_id: OP_A, costo_hora: 150, vigente_desde: "2026-10-01" }],
    plan_tareas: tareas,
    plan_tarea_operarios: asignaciones,
    proyecto_gastos: gastos,
    ajustes: [{ id: ORG, data: { jornada_horas: 9 } }],
  };

  await conMockPostgrest({ usuarios: USUARIOS, tablas }, async ({ peticiones }) => {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, "test-service");

    const inicio1 = peticiones.length;
    const mapa1 = await cargarEntradasCostosLote(sb, ORG, [proyectos[0].id]);
    const consultas1 = peticiones.length - inicio1;
    assertEquals(mapa1.size, 1);

    const inicio20 = peticiones.length;
    const mapa20 = await cargarEntradasCostosLote(sb, ORG, proyectos.map((p) => p.id));
    const consultas20 = peticiones.length - inicio20;
    assertEquals(mapa20.size, 20);

    assert(
      consultas20 <= consultas1 + 2,
      `Posible N+1: 1 proyecto hizo ${consultas1} consultas, pero 20 proyectos hicieron ${consultas20}.`,
    );
  });
});

// ── Pruebas de revisión (Claude) ──

Deno.test("Margen real (Claude): exactamente 50 ids se aceptan (el tope es inclusivo)", async () => {
  await conMockPostgrest({ usuarios: USUARIOS, tablas: tablasTresProyectos() }, async () => {
    const otros = Array.from({ length: 48 }, (_, i) =>
      `bbbb0000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`
    );
    const ids50 = [P1, P2, ...otros];
    assertEquals(ids50.length, 50);
    const res = await app.request(`/proyectos/margenes?ids=${ids50.join(",")}`, { headers: H("tok-admin") });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(Object.keys(body.margenes).sort(), [P1, P2].sort());
  });
});

Deno.test("Margen real (Claude): filas de otra organización que apuntan a un proyecto propio no cuentan", async () => {
  const limpias = tablasTresProyectos();
  let esperado: any;
  await conMockPostgrest({ usuarios: USUARIOS, tablas: limpias }, async () => {
    const res = await app.request(`/proyectos/margenes?ids=${P1},${P2}`, { headers: H("tok-admin") });
    assertEquals(res.status, 200);
    esperado = (await res.json()).margenes;
  });

  const sucias = tablasTresProyectos();
  const E_OTRA = "eeee0099-0000-4000-8000-000000000099";
  (sucias.ordenes_trabajo as any[]).push({
    id: E_OTRA, organizacion_id: ORG_B, proyecto_id: P1, etiqueta: "Ajeno", nomenclatura_id: "N-X", modelo: "Plat",
    tipo_equipo: "Plataforma", linea_producto_id: null, etapa: "en_produccion", fecha_compromiso: null,
    estado: "Pendiente", cotizacion_id: null, cancelada_el: null, created_at: "2026-10-05T00:00:00Z",
  });
  (sucias.cotizaciones as any[]).push({
    id: "cot-otra", organizacion_id: ORG_B, proyecto_id: P1, folio: "COT-X", version: 1, cotizacion_padre_id: null,
    estado: "Aprobada", subtotal: 999999, total: 999999, fecha_entrega: null,
    created_at: "2026-10-05T00:00:00Z", updated_at: "2026-10-05T00:00:00Z",
  });
  (sucias.proyecto_gastos as any[]).push({
    id: "g-otra", organizacion_id: ORG_B, proyecto_id: P2, orden_trabajo_id: null, categoria: "otro",
    concepto: "Ajeno", monto: 77777, fecha: "2026-10-22", anulado: false,
  });
  await conMockPostgrest({ usuarios: USUARIOS, tablas: sucias }, async () => {
    const res = await app.request(`/proyectos/margenes?ids=${P1},${P2}`, { headers: H("tok-admin") });
    assertEquals(res.status, 200);
    assertEquals((await res.json()).margenes, esperado);
  });
});

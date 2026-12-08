import { assert, assertEquals, assertExists, assertFalse } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { createClient } from "npm:@supabase/supabase-js";
import { app } from "./index.ts";
import { conMockPostgrest, type Tablas } from "./proyecto_costos_harness.ts";
import {
  calcularCostosProyecto,
  cargarEntradaCostos,
  costoHoraVigente,
  cotizacionesContadas,
  obtenerCostosProyectoMotor,
  crearGastoMotor,
  anularGastoMotor,
  listarGastosMotor,
  crearCostoHoraMotor,
  capturarHorasTareaMotor,
  type EntradaCostos,
} from "./motor/proyecto_costos.ts";

// Pruebas B2 con formas reales: el arnés habla PostgREST (supabase-js real), así que las
// consultas, columnas, filtros y paginación son las que usa producción.

const ORG = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_ADMIN = "aaaa0001-0000-4000-8000-000000000001";
const U_PROP = "aaaa0002-0000-4000-8000-000000000002";
const U_USER = "aaaa0003-0000-4000-8000-000000000003";
const PROY = "bbbb0001-0000-4000-8000-000000000001";
const PROY_B = "bbbb0002-0000-4000-8000-000000000002";
const PROY_CANC = "bbbb0003-0000-4000-8000-000000000003";
const E1 = "eeee0001-0000-4000-8000-000000000001";
const E2 = "eeee0002-0000-4000-8000-000000000002";
const E_OTRO = "eeee0003-0000-4000-8000-000000000003";
const OP_A = "cccc0001-0000-4000-8000-000000000001";
const OP_B = "cccc0002-0000-4000-8000-000000000002";
const OP_ORG_B = "cccc0003-0000-4000-8000-000000000003";
const FAC = "ffff0001-0000-4000-8000-000000000001";
const PART_LIBRE = "dddd0001-0000-4000-8000-000000000001";
const PART_ALMACEN = "dddd0002-0000-4000-8000-000000000002";
const PART_OTRA_FAC = "dddd0003-0000-4000-8000-000000000003";
const FAC_2 = "ffff0002-0000-4000-8000-000000000002";
const TAREA_1 = "7a7a0001-0000-4000-8000-000000000001";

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

/** Caso armado a mano (ver comentarios con las cuentas). */
function tablasComparativo(): Tablas {
  return {
    perfiles_organizacion: perfiles(),
    proyectos_pedido: [
      { id: PROY, organizacion_id: ORG, folio: "PRY-1", nombre: "Pedido ejemplo", estado: "activo" },
      { id: PROY_B, organizacion_id: ORG_B, folio: "PRY-B", nombre: "De otra org", estado: "activo" },
      { id: PROY_CANC, organizacion_id: ORG, folio: "PRY-C", nombre: "Cancelado", estado: "cancelado" },
    ],
    ordenes_trabajo: [
      { id: E1, organizacion_id: ORG, proyecto_id: PROY, etiqueta: "Equipo 1", nomenclatura_id: "N-1", modelo: "M", estado: "Terminado", cotizacion_id: "cot-1", cancelada_el: null, created_at: "2026-10-01T00:00:00Z" },
      { id: E2, organizacion_id: ORG, proyecto_id: PROY, etiqueta: "Equipo 2", nomenclatura_id: "N-2", modelo: "M", estado: "En Producción", cotizacion_id: "cot-1", cancelada_el: null, created_at: "2026-10-02T00:00:00Z" },
      { id: E_OTRO, organizacion_id: ORG, proyecto_id: PROY_B, etiqueta: "Equipo ajeno", nomenclatura_id: "N-9", modelo: "M", estado: "Pendiente", cotizacion_id: null, cancelada_el: null, created_at: "2026-10-03T00:00:00Z" },
    ],
    cotizaciones: [
      { id: "cot-1", organizacion_id: ORG, proyecto_id: PROY, folio: "COT-1", version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 100000, created_at: "2026-09-01T00:00:00Z" },
      { id: "cot-borrador", organizacion_id: ORG, proyecto_id: PROY, folio: "COT-2", version: 1, cotizacion_padre_id: null, estado: "Borrador", subtotal: 999, created_at: "2026-09-02T00:00:00Z" },
    ],
    presupuestos: [
      {
        id: "pre-1", organizacion_id: ORG, folio: "PRE-COT-1", nomenclatura_id: null,
        datos: {
          acero: { items: [], total: 20000 }, otros: { items: [], total: 5000 }, piso: { items: [], total: 3000 },
          manoobra: { items: [], total: 12000 }, indirectos: { items: [], total: 4000 },
        },
      },
    ],
    productos: [
      { id: "P1", organizacion_id: ORG, nombre: "Placa", unidad: "kg", costo: 10, ultimo_costo_compra: 9 },
      { id: "P2", organizacion_id: ORG, nombre: "Pieza", unidad: "pz", costo: 50, ultimo_costo_compra: 40 },
    ],
    orden_despiece_lineas: [
      { id: "l1", organizacion_id: ORG, orden_trabajo_id: E1, material_id: "P1", unidad: "KG ", sin_costo: false, descripcion: "Placa" },
      { id: "l2", organizacion_id: ORG, orden_trabajo_id: E2, material_id: "P2", unidad: "pz", sin_costo: false, descripcion: "Pieza" },
    ],
    orden_despiece_entregas: [
      { id: "en1", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 100, anulada: false, costo_unitario: 12 },
      { id: "en2", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "l1", tipo: "reposicion", cantidad: 10, anulada: false, costo_unitario: 12 },
      { id: "en3", organizacion_id: ORG, orden_trabajo_id: E2, linea_id: "l2", tipo: "entrega", cantidad: 20, anulada: false, costo_unitario: null },
      { id: "en4", organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 1000, anulada: true, costo_unitario: 12 },
    ],
    operarios: [
      { id: OP_A, organizacion_id: ORG, nombre: "Ana" },
      { id: OP_B, organizacion_id: ORG, nombre: "Beto" },
      { id: OP_ORG_B, organizacion_id: ORG_B, nombre: "Ajeno" },
    ],
    operario_costos_hora: [
      { id: "ch1", organizacion_id: ORG, operario_id: OP_A, costo_hora: 100, vigente_desde: "2026-10-01" },
      { id: "ch2", organizacion_id: ORG, operario_id: OP_A, costo_hora: 120, vigente_desde: "2026-11-01" },
    ],
    plan_tareas: [
      { id: "t1", organizacion_id: ORG, orden_trabajo_id: E1, fecha: "2026-10-15", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "t1" },
      { id: "t2", organizacion_id: ORG, orden_trabajo_id: E1, fecha: "2026-11-15", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "t2" },
      { id: "t3", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-11-16", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "t3" },
      { id: "t4", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-11-16", estado: "terminada", inicio_real: "2026-11-16T08:00:00Z", fin_real: "2026-11-16T20:00:00Z", descripcion: "t4" },
      { id: "t5", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-11-17", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "t5" },
      { id: "t6", organizacion_id: ORG, orden_trabajo_id: E2, fecha: "2026-11-18", estado: "cancelada", inicio_real: null, fin_real: null, descripcion: "t6" },
    ],
    plan_tarea_operarios: [
      { organizacion_id: ORG, tarea_id: "t1", operario_id: OP_A, horas: 8 },
      { organizacion_id: ORG, tarea_id: "t2", operario_id: OP_A, horas: 5 },
      { organizacion_id: ORG, tarea_id: "t3", operario_id: OP_B, horas: 4 },
      { organizacion_id: ORG, tarea_id: "t4", operario_id: OP_A, horas: null },
      { organizacion_id: ORG, tarea_id: "t5", operario_id: OP_A, horas: null },
      { organizacion_id: ORG, tarea_id: "t6", operario_id: OP_A, horas: 3 },
    ],
    proyecto_gastos: [
      { id: "g1", organizacion_id: ORG, proyecto_id: PROY, orden_trabajo_id: E1, categoria: "flete", concepto: "Flete", monto: 3000, fecha: "2026-10-20", anulado: false },
      { id: "g2", organizacion_id: ORG, proyecto_id: PROY, orden_trabajo_id: null, categoria: "servicio_externo", concepto: "Maquila", monto: 5000, fecha: "2026-10-21", anulado: false },
      { id: "g3", organizacion_id: ORG, proyecto_id: PROY, orden_trabajo_id: null, categoria: "otro", concepto: "Anulado", monto: 7000, fecha: "2026-10-22", anulado: true },
    ],
    ajustes: [{ id: ORG, data: { jornada_horas: 9 } }],
    factura_proveedor_partidas: [
      { id: PART_LIBRE, organizacion_id: ORG, factura_id: FAC },
      { id: PART_ALMACEN, organizacion_id: ORG, factura_id: FAC },
      { id: PART_OTRA_FAC, organizacion_id: ORG, factura_id: FAC_2 },
      { id: "dddd0008-0000-4000-8000-000000000008", organizacion_id: ORG_B, factura_id: "ffff0008-0000-4000-8000-000000000008" },
    ],
    facturas_proveedor: [
      { id: FAC, organizacion_id: ORG },
      { id: FAC_2, organizacion_id: ORG },
      { id: "ffff0008-0000-4000-8000-000000000008", organizacion_id: ORG_B },
    ],
    almacen_recepcion_lineas: [
      { id: "rl1", organizacion_id: ORG, partida_id: PART_ALMACEN, activa: true },
    ],
    plan_tareas_historial: [],
  };
}

function cliente() {
  return createClient(Deno.env.get("SUPABASE_URL")!, "test-service");
}
const OPTS = (tablas: Tablas, extra: Record<string, unknown> = {}) => ({ usuarios: USUARIOS, tablas, ...extra });

// ───────────────────────── Comparativo armado a mano ─────────────────────────

Deno.test("B2 comparativo: caso a mano con resultado esperado (cotizado, real, indirectos, utilidad, margen)", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async () => {
    const r = await obtenerCostosProyectoMotor(cliente(), { orgId: ORG, usuarioId: U_ADMIN, proyectoId: PROY });
    const f = Object.fromEntries(r.filas.map((x) => [x.clave, x]));

    // Cotizado: material 20000+5000+3000 = 28000, MO 12000, indirectos 4000 (10% de 40000), total 44000.
    assertEquals(f.material.cotizado, 28000);
    assertEquals(f.mano_obra.cotizado, 12000);
    assertEquals(f.indirectos.cotizado, 4000);
    assertEquals(f.costo_total.cotizado, 44000);
    assertEquals(f.otros_gastos.cotizado, null);
    assertEquals(r.indirectos_tasa_pct, 10);

    // Real. Material: 100*12 + 10*12 (reposición) + 20*50 (entrega vieja, costo actual) = 2320; la anulada no cuenta.
    assertEquals(f.material.real, 2320);
    assertEquals(f.reposiciones.real, 120);
    // MO: t1 8h*100 + t2 5h*120 + t4 min(12,9)=9h*120 = 800+600+1080 = 2480 (t3 sin costo/hora, t5 sin horas, t6 cancelada).
    assertEquals(f.mano_obra.real, 2480);
    // Otros gastos: 3000 + 5000 (el anulado de 7000 no cuenta).
    assertEquals(f.otros_gastos.real, 8000);
    // Indirectos reales = 10% de (2320 + 2480 + 8000) = 1280. Costo real = 12800 + 1280 = 14080.
    assertEquals(f.indirectos.real, 1280);
    assertEquals(f.costo_total.real, 14080);

    assertEquals(f.material.diferencia, -25680);
    assertEquals(f.material.porcentaje, -91.7);
    assertEquals(f.costo_total.diferencia, -29920);
    assertEquals(f.costo_total.porcentaje, -68);
    assertFalse(f.costo_total.sobre_presupuesto);

    // Precio de venta = subtotal de la cotización aprobada (el borrador no cuenta). Utilidad y margen.
    assertEquals(r.precio_venta, 100000);
    assertEquals(r.utilidad.cotizada, 56000);
    assertEquals(r.utilidad.real, 85920);
    assertEquals(r.margen_pct.cotizado, 56);
    assertEquals(r.margen_pct.real, 85.9);

    // Desglose por equipo.
    const e1 = r.por_equipo.find((e) => e.orden_trabajo_id === E1)!;
    const e2 = r.por_equipo.find((e) => e.orden_trabajo_id === E2)!;
    assertEquals([e1.material, e1.mano_obra, e1.gastos, e1.total], [1320, 1400, 3000, 5720]);
    assertEquals([e2.material, e2.mano_obra, e2.gastos, e2.total], [1000, 1080, 0, 2080]);
    assertEquals(r.del_proyecto.gastos, 5000);
    assertEquals(r.por_equipo.length, 2, "el equipo de otro proyecto no entra");

    // Avance parcial.
    assertEquals(r.avance, { equipos: 2, equipos_terminados: 1, parcial: true, nota: "Costo real parcial: 1 de 2 equipos terminados." });

    // Banderas.
    assertEquals(r.banderas.map((b) => b.codigo).sort(), ["entregas_estimadas", "horas_estimadas", "horas_sin_costo", "tareas_sin_horas"]);
    const sinCosto = r.banderas.find((b) => b.codigo === "horas_sin_costo")!;
    assertEquals(sinCosto.detalle.map((d: any) => d.operario), ["Beto"]);
    const sinHoras = r.banderas.find((b) => b.codigo === "tareas_sin_horas")!;
    assertEquals(sinHoras.detalle.map((d: any) => d.tarea_id), ["t5"]);
  });
});

Deno.test("B2 comparativo: sin despiece, sin presupuesto y sin cotización marcan sus banderas", async () => {
  const t = tablasComparativo();
  t.orden_despiece_lineas = [];
  t.orden_despiece_entregas = [];
  t.presupuestos = [];
  t.cotizaciones = [];
  await conMockPostgrest(OPTS(t), async () => {
    const r = await obtenerCostosProyectoMotor(cliente(), { orgId: ORG, usuarioId: U_PROP, proyectoId: PROY });
    const codigos = r.banderas.map((b) => b.codigo);
    assert(codigos.includes("sin_despiece"));
    assert(codigos.includes("sin_presupuesto"));
    assert(codigos.includes("sin_cotizacion_aprobada"));
    const f = Object.fromEntries(r.filas.map((x) => [x.clave, x]));
    assertEquals(f.material.real, 0);
    assertEquals(f.indirectos.real, 0, "sin presupuesto no hay tasa de indirectos");
    assertEquals(r.precio_venta, 0);
    assertEquals(r.margen_pct.real, null);
    assertEquals(r.banderas.find((b) => b.codigo === "sin_despiece")!.detalle.length, 2);
  });
});

Deno.test("B2 comparativo: >1000 entregas se paginan y no se pierden", async () => {
  const t = tablasComparativo();
  t.orden_despiece_entregas = [];
  for (let i = 0; i < 1500; i++) {
    t.orden_despiece_entregas.push({ id: `e${String(i).padStart(5, "0")}`, organizacion_id: ORG, orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 1, anulada: false, costo_unitario: 2 });
  }
  await conMockPostgrest(OPTS(t), async () => {
    const entrada = await cargarEntradaCostos(cliente(), ORG, PROY);
    assertEquals(entrada.entregas.length, 1500);
    assertEquals(calcularCostosProyecto(entrada).filas.find((x) => x.clave === "material")!.real, 3000);
  });
});

Deno.test("B2 comparativo: un error de base de datos se propaga, no se vuelve 0", async () => {
  await conMockPostgrest(OPTS(tablasComparativo(), { fallar: (m: string, tabla: string) => m === "GET" && tabla === "orden_despiece_entregas" }), async () => {
    let fallo = false;
    try {
      await obtenerCostosProyectoMotor(cliente(), { orgId: ORG, usuarioId: U_ADMIN, proyectoId: PROY });
    } catch (e: any) {
      fallo = true;
      assert(String(e?.message).includes("fallo inyectado"));
    }
    assert(fallo, "debe lanzar el error");
    const res = await app.request(`/proyectos/${PROY}/costos`, { headers: H("tok-admin") });
    assertEquals(res.status, 500);
    const body = await res.json();
    assertEquals(body.codigo, "error_interno");
    assert(!String(body.error).includes("fallo inyectado"), "el 500 no debe exponer el texto interno");
    assertExists(body.error);
  });
});

// ───────────────────────── Material ─────────────────────────

function entradaBase(): EntradaCostos {
  return {
    proyecto: { id: PROY, estado: "activo" },
    equipos: [{ id: E1, etiqueta: "E1", estado: "Terminado" }],
    cotizaciones: [],
    presupuestos: [],
    lineas: [{ id: "l1", orden_trabajo_id: E1, material_id: "P1", unidad: "kg", sin_costo: false, descripcion: "Placa" }],
    entregas: [],
    productos: [{ id: "P1", unidad: "kg", costo: 10, ultimo_costo_compra: 8 }],
    tareas: [],
    asignaciones: [],
    operarios: [{ id: OP_A, nombre: "Ana" }],
    costos_hora: [],
    gastos: [],
    jornada_horas: 9,
  };
}
const mat = (e: EntradaCostos) => calcularCostosProyecto(e);
const filaDe = (r: ReturnType<typeof calcularCostosProyecto>, k: string) => r.filas.find((f) => f.clave === k)!;
const codigos = (r: ReturnType<typeof calcularCostosProyecto>) => r.banderas.map((b) => b.codigo);

Deno.test("B2 material: la entrega con costo_unitario usa ese costo (no el actual)", () => {
  const e = entradaBase();
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 3, anulada: false, costo_unitario: 4 }];
  const r = mat(e);
  assertEquals(filaDe(r, "material").real, 12);
  assertFalse(codigos(r).includes("entregas_estimadas"));
});

Deno.test("B2 material: entrega vieja sin costo usa el costo actual y se marca estimado; sin costo actual cae a ultimo_costo_compra", () => {
  const e = entradaBase();
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 3, anulada: false, costo_unitario: null }];
  let r = mat(e);
  assertEquals(filaDe(r, "material").real, 30);
  assert(codigos(r).includes("entregas_estimadas"));
  e.productos = [{ id: "P1", unidad: "kg", costo: null, ultimo_costo_compra: 8 }];
  r = mat(e);
  assertEquals(filaDe(r, "material").real, 24);
  e.productos = [{ id: "P1", unidad: "kg", costo: null, ultimo_costo_compra: null }];
  r = mat(e);
  assertEquals(filaDe(r, "material").real, 0);
  assert(codigos(r).includes("entregas_sin_costo"));
});

Deno.test("B2 material: entrega anulada no cuenta", () => {
  const e = entradaBase();
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 3, anulada: true, costo_unitario: 4 }];
  assertEquals(filaDe(mat(e), "material").real, 0);
});

Deno.test("B2 material: la reposición cuenta y sale aparte", () => {
  const e = entradaBase();
  e.entregas = [
    { id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 2, anulada: false, costo_unitario: 5 },
    { id: "y", orden_trabajo_id: E1, linea_id: "l1", tipo: "reposicion", cantidad: 1, anulada: false, costo_unitario: 5 },
  ];
  const r = mat(e);
  assertEquals(filaDe(r, "material").real, 15);
  assertEquals(filaDe(r, "reposiciones").real, 5);
});

Deno.test("B2 material: línea sin_costo da 0", () => {
  const e = entradaBase();
  e.lineas = [{ ...e.lineas[0], sin_costo: true }];
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 2, anulada: false, costo_unitario: 5 }];
  assertEquals(filaDe(mat(e), "material").real, 0);
});

Deno.test("B2 material: unidad distinta entre línea y producto → bandera con detalle y cuenta 0", () => {
  const e = entradaBase();
  e.lineas = [{ ...e.lineas[0], unidad: "pz" }];
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 2, anulada: false, costo_unitario: 5 }];
  const r = mat(e);
  assertEquals(filaDe(r, "material").real, 0);
  const b = r.banderas.find((x) => x.codigo === "unidades_no_coinciden")!;
  assertEquals(b.detalle[0].unidad_linea, "pz");
  assertEquals(b.detalle[0].unidad_producto, "kg");
});

Deno.test("B2 material: la unidad se compara sin mayúsculas ni espacios", () => {
  const e = entradaBase();
  e.lineas = [{ ...e.lineas[0], unidad: " KG " }];
  e.entregas = [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 2, anulada: false, costo_unitario: 5 }];
  const r = mat(e);
  assertEquals(filaDe(r, "material").real, 10);
  assertFalse(codigos(r).includes("unidades_no_coinciden"));
});

// ───────────────────────── Costo por hora y horas ─────────────────────────

Deno.test("B2 costo por hora: 100 desde 1-oct y 120 desde 1-nov; sin vigencia → 0 y 'horas sin costo'", () => {
  const costos = [
    { operario_id: OP_A, costo_hora: 120, vigente_desde: "2026-11-01" },
    { operario_id: OP_A, costo_hora: 100, vigente_desde: "2026-10-01" },
  ];
  assertEquals(costoHoraVigente(costos, OP_A, "2026-10-15"), 100);
  assertEquals(costoHoraVigente(costos, OP_A, "2026-11-15"), 120);
  assertEquals(costoHoraVigente(costos, OP_A, "2026-11-01"), 120);
  assertEquals(costoHoraVigente(costos, OP_A, "2026-09-30"), null);
  assertEquals(costoHoraVigente(costos, OP_B, "2026-11-15"), null);

  const e = entradaBase();
  e.costos_hora = costos;
  e.tareas = [
    { id: "a", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1 },
    { id: "b", fecha: "2026-11-15", estado: "terminada", orden_trabajo_id: E1 },
    { id: "c", fecha: "2026-09-15", estado: "terminada", orden_trabajo_id: E1 },
  ];
  e.asignaciones = [
    { tarea_id: "a", operario_id: OP_A, horas: 1 },
    { tarea_id: "b", operario_id: OP_A, horas: 1 },
    { tarea_id: "c", operario_id: OP_A, horas: 1 },
  ];
  const r = mat(e);
  assertEquals(filaDe(r, "mano_obra").real, 220);
  const b = r.banderas.find((x) => x.codigo === "horas_sin_costo")!;
  assertEquals(b.detalle.map((d: any) => d.tarea_id), ["c"]);
});

Deno.test("B2 horas: las capturadas se usan; sin capturar → fin-inicio topadas a la jornada y 'estimado'; sin tiempos → 'tareas sin horas'", () => {
  const e = entradaBase();
  e.costos_hora = [{ operario_id: OP_A, costo_hora: 100, vigente_desde: "2026-01-01" }];
  e.tareas = [
    { id: "cap", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1, inicio_real: "2026-10-15T08:00:00Z", fin_real: "2026-10-15T12:00:00Z" },
    { id: "est", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1, inicio_real: "2026-10-15T08:00:00Z", fin_real: "2026-10-15T14:30:00Z" },
    { id: "tope", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1, inicio_real: "2026-10-15T06:00:00Z", fin_real: "2026-10-16T06:00:00Z" },
    { id: "nada", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1 },
  ];
  e.asignaciones = [
    { tarea_id: "cap", operario_id: OP_A, horas: 7 }, // gana lo capturado aunque los tiempos digan 4h
    { tarea_id: "est", operario_id: OP_A, horas: null },
    { tarea_id: "tope", operario_id: OP_A, horas: null },
    { tarea_id: "nada", operario_id: OP_A, horas: null },
  ];
  const r = mat(e);
  // 7 + 6.5 + 9 (topada) = 22.5 h * 100
  assertEquals(filaDe(r, "mano_obra").real, 2250);
  const est = r.banderas.find((x) => x.codigo === "horas_estimadas")!;
  assertEquals(est.detalle.map((d: any) => [d.tarea_id, d.horas]), [["est", 6.5], ["tope", 9]]);
  const sin = r.banderas.find((x) => x.codigo === "tareas_sin_horas")!;
  assertEquals(sin.detalle.map((d: any) => d.tarea_id), ["nada"]);
});

Deno.test("B2 horas: la jornada sale de Ajustes (jornada_horas) y por defecto es 9", () => {
  const e = entradaBase();
  e.costos_hora = [{ operario_id: OP_A, costo_hora: 100, vigente_desde: "2026-01-01" }];
  e.tareas = [{ id: "t", fecha: "2026-10-15", estado: "terminada", orden_trabajo_id: E1, inicio_real: "2026-10-15T00:00:00Z", fin_real: "2026-10-15T23:00:00Z" }];
  e.asignaciones = [{ tarea_id: "t", operario_id: OP_A, horas: null }];
  assertEquals(filaDe(mat({ ...e, jornada_horas: 8 }), "mano_obra").real, 800);
  assertEquals(filaDe(mat({ ...e, jornada_horas: null }), "mano_obra").real, 900);
});

// ───────────────────────── Precio de venta ─────────────────────────

Deno.test("B2 precio: dos versiones aprobadas de una raíz cuentan una vez (la más reciente) y marcan bandera", () => {
  const e = entradaBase();
  e.cotizaciones = [
    { id: "c1", folio: "COT-1", version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 100, created_at: "2026-09-01" },
    { id: "c2", folio: "COT-1-v2", version: 2, cotizacion_padre_id: "c1", estado: "Pagada", subtotal: 150, created_at: "2026-09-02" },
    { id: "c3", folio: "COT-1-v3", version: 3, cotizacion_padre_id: "c2", estado: "Cancelada", subtotal: 999, created_at: "2026-09-03" },
    { id: "d1", folio: "COT-9", version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 40, created_at: "2026-09-04" },
  ];
  const r = mat(e);
  assertEquals(r.precio_venta, 190);
  const b = r.banderas.find((x) => x.codigo === "versiones_aprobadas_duplicadas")!;
  assertEquals(b.detalle.length, 1);
  assertEquals(b.detalle[0].folios, ["COT-1-v2", "COT-1"]);
  assertEquals(cotizacionesContadas(e.cotizaciones).contadas.map((c) => c.id).sort(), ["c2", "d1"]);
});

Deno.test("B2 precio: sin duplicados no hay bandera", () => {
  const e = entradaBase();
  e.cotizaciones = [{ id: "c1", folio: "COT-1", version: 1, cotizacion_padre_id: null, estado: "Aprobada", subtotal: 100 }];
  const r = mat(e);
  assertEquals(r.precio_venta, 100);
  assertFalse(codigos(r).includes("versiones_aprobadas_duplicadas"));
});

// ───────────────────────── Umbral de 5% ─────────────────────────

Deno.test("B2 umbral: más de 5% sobre presupuesto se marca; exactamente 5% no", () => {
  const e = entradaBase();
  e.presupuestos = [{ id: "p", datos: { acero: { total: 1000 }, manoobra: { total: 0 }, indirectos: { total: 0 } } }];
  const conReal = (importe: number) => {
    const x = { ...e, entregas: [{ id: "x", orden_trabajo_id: E1, linea_id: "l1", tipo: "entrega", cantidad: 1, anulada: false, costo_unitario: importe }] };
    return filaDe(calcularCostosProyecto(x), "material");
  };
  const f7 = conReal(1070);
  assertEquals([f7.diferencia, f7.porcentaje, f7.sobre_presupuesto], [70, 7, true]);
  assertFalse(conReal(1050).sobre_presupuesto);
  assert(conReal(1051).sobre_presupuesto);
  assertFalse(conReal(900).sobre_presupuesto);
});

// ───────────────────────── Permisos (rutas reales) ─────────────────────────

Deno.test("B2 permisos: un 'usuario' recibe 403 en costos, costos por hora y gastos (y no se consulta ningún dato sensible)", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ peticiones }) => {
    const llamadas: Array<[string, string, unknown?]> = [
      ["GET", `/proyectos/${PROY}/costos`],
      ["GET", `/operarios/costos-hora`],
      ["POST", `/operarios/${OP_A}/costos-hora`, { costo_hora: 90, vigente_desde: "2026-12-01" }],
      ["DELETE", `/operario-costos-hora/ch1`],
      ["GET", `/proyectos/${PROY}/gastos`],
      ["POST", `/proyectos/${PROY}/gastos`, { categoria: "flete", concepto: "x", monto: 10, fecha: "2026-12-01" }],
      ["PUT", `/proyecto-gastos/g1/anular`, { motivo: "x" }],
    ];
    for (const [metodo, ruta, cuerpo] of llamadas) {
      const res = await app.request(ruta, { method: metodo, headers: H("tok-user"), body: cuerpo ? JSON.stringify(cuerpo) : undefined });
      const body = await res.json();
      assertEquals(res.status, 403, `${metodo} ${ruta}`);
      assertEquals(body.codigo, "sin_permiso");
      assertEquals(Object.keys(body).sort(), ["codigo", "error"]);
    }
    const sensibles = ["proyecto_gastos", "operario_costos_hora", "orden_despiece_entregas", "presupuestos", "cotizaciones"];
    const tocadas = peticiones.filter((p) => sensibles.includes(p.tabla));
    assertEquals(tocadas, [], "un usuario no debe provocar ni una lectura/escritura de tablas de costos");
    // y nada cambió
    assertEquals(peticiones.filter((p) => p.metodo !== "GET").length, 0);
  });
});

Deno.test("B2 permisos: admin y propietario sí ven costos por la ruta", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async () => {
    for (const tok of ["tok-admin", "tok-prop"]) {
      const res = await app.request(`/proyectos/${PROY}/costos`, { headers: H(tok) });
      assertEquals(res.status, 200, tok);
      const body = await res.json();
      assertEquals(body.moneda, "MXN");
      assertEquals(body.precio_venta, 100000);
      assert(Array.isArray(body.filas) && Array.isArray(body.banderas) && Array.isArray(body.por_equipo));
    }
  });
});

Deno.test("B2 permisos: sin token 401; proyecto de otra org o inexistente 404", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async () => {
    const sin = await app.request(`/proyectos/${PROY}/costos`);
    assertEquals(sin.status, 401);
    const otra = await app.request(`/proyectos/${PROY_B}/costos`, { headers: H("tok-admin") });
    assertEquals(otra.status, 404);
    assertEquals((await otra.json()).codigo, "proyecto_no_encontrado");
    const noExiste = await app.request(`/proyectos/no-es-uuid/costos`, { headers: H("tok-admin") });
    assertEquals(noExiste.status, 404);
  });
});

Deno.test("B2 permisos: GET /produccion/operarios no trae costo_hora para ningún rol", async () => {
  const t = tablasComparativo();
  // Simula una base donde el costo estuviera en la fila: la ruta no debe pedir ni entregar esa columna.
  t.operarios = t.operarios.map((o) => ({ ...o, costo_hora: 999, puesto: "Soldador", telefono: null, activo: true, notas: null, created_at: "x", updated_at: "x" }));
  await conMockPostgrest(OPTS(t), async ({ peticiones }) => {
    for (const tok of ["tok-user", "tok-admin", "tok-prop"]) {
      const res = await app.request(`/produccion/operarios`, { headers: H(tok) });
      assertEquals(res.status, 200, tok);
      const body = await res.json();
      assert(body.operarios.length >= 2);
      for (const o of body.operarios) assertFalse("costo_hora" in o, `${tok} recibió costo_hora`);
      assertFalse(JSON.stringify(body).includes("999"));
    }
    const pidioCosto = peticiones.some((p) => p.tabla === "operarios" && decodeURIComponent(p.query).includes("costo"));
    assertFalse(pidioCosto, "la consulta de operarios no debe pedir columnas de costo");
  });
});

// ───────────────────────── Costos por hora (rutas) ─────────────────────────

Deno.test("B2 costos por hora: alta, listado, duplicado, operario de otra org y baja", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    const alta = await app.request(`/operarios/${OP_B}/costos-hora`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ costo_hora: 95.5, vigente_desde: "2026-12-01" }) });
    assertEquals(alta.status, 201);
    const creado = await alta.json();
    assertEquals(creado.costo_hora, 95.5);
    assertEquals(tablas.operario_costos_hora.filter((c) => c.operario_id === OP_B).length, 1);

    const dup = await app.request(`/operarios/${OP_B}/costos-hora`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ costo_hora: 99, vigente_desde: "2026-12-01" }) });
    assertEquals(dup.status, 409);
    assertEquals((await dup.json()).codigo, "costo_hora_duplicado");

    const otraOrg = await app.request(`/operarios/${OP_ORG_B}/costos-hora`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ costo_hora: 99, vigente_desde: "2026-12-01" }) });
    assertEquals(otraOrg.status, 400);
    assertEquals((await otraOrg.json()).codigo, "operario_otra_org");
    assertEquals(tablas.operario_costos_hora.filter((c) => c.operario_id === OP_ORG_B).length, 0);

    for (const mal of [{ costo_hora: 0, vigente_desde: "2026-12-01" }, { costo_hora: -5, vigente_desde: "2026-12-01" }, { costo_hora: 10, vigente_desde: "2026-02-31" }, { costo_hora: 10.123, vigente_desde: "2026-12-01" }]) {
      const r = await app.request(`/operarios/${OP_A}/costos-hora`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify(mal) });
      assertEquals(r.status, 400, JSON.stringify(mal));
    }

    const lista = await app.request(`/operarios/costos-hora`, { headers: H("tok-prop") });
    assertEquals(lista.status, 200);
    const l = await lista.json();
    assertEquals(l.costos.length, 3);
    assertEquals(l.costos[0].vigente_desde, "2026-12-01");

    const baja = await app.request(`/operario-costos-hora/${creado.id}`, { method: "DELETE", headers: H("tok-admin") });
    assertEquals(baja.status, 200);
    assertEquals(tablas.operario_costos_hora.length, 2);
    const baja2 = await app.request(`/operario-costos-hora/${creado.id}`, { method: "DELETE", headers: H("tok-admin") });
    assertEquals(baja2.status, 404);
  });
});

// ───────────────────────── Gastos ─────────────────────────

const GASTO = { categoria: "flete", concepto: "  Flete a planta  ", monto: 1500.5, fecha: "2026-12-01" };

Deno.test("B2 gastos: alta correcta, listado y la anulación deja de contar", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    const res = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, orden_trabajo_id: E2, partida_id: PART_LIBRE }) });
    assertEquals(res.status, 201);
    const g = await res.json();
    assertEquals(g.concepto, "Flete a planta");
    assertEquals(g.monto, 1500.5);
    assertEquals(g.factura_proveedor_id, FAC, "toma la factura de la partida");
    assertEquals(tablas.proyecto_gastos.length, 4);

    const lista = await (await app.request(`/proyectos/${PROY}/gastos`, { headers: H("tok-admin") })).json();
    assertEquals(lista.gastos.length, 4);

    const antes = await obtenerCostosProyectoMotor(cliente(), { orgId: ORG, usuarioId: U_ADMIN, proyectoId: PROY });
    assertEquals(antes.filas.find((f) => f.clave === "otros_gastos")!.real, 9500.5);

    const sinMotivo = await app.request(`/proyecto-gastos/${g.id}/anular`, { method: "PUT", headers: H("tok-admin"), body: JSON.stringify({ motivo: "   " }) });
    assertEquals(sinMotivo.status, 400);
    assertEquals((await sinMotivo.json()).codigo, "motivo_obligatorio");

    const anul = await app.request(`/proyecto-gastos/${g.id}/anular`, { method: "PUT", headers: H("tok-prop"), body: JSON.stringify({ motivo: "Capturado dos veces" }) });
    assertEquals(anul.status, 200);
    const a = await anul.json();
    assertEquals([a.anulado, a.motivo_anulacion], [true, "Capturado dos veces"]);
    const de = await app.request(`/proyecto-gastos/${g.id}/anular`, { method: "PUT", headers: H("tok-prop"), body: JSON.stringify({ motivo: "otra vez" }) });
    assertEquals(de.status, 409);

    const despues = await obtenerCostosProyectoMotor(cliente(), { orgId: ORG, usuarioId: U_ADMIN, proyectoId: PROY });
    assertEquals(despues.filas.find((f) => f.clave === "otros_gastos")!.real, 8000);
    // y la partida queda libre otra vez
    const otra = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_LIBRE }) });
    assertEquals(otra.status, 201);
  });
});

Deno.test("B2 gastos: partida que ya entró a almacén → 400 partida_en_almacen", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    const res = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_ALMACEN }) });
    assertEquals(res.status, 400);
    const b = await res.json();
    assertEquals(b.codigo, "partida_en_almacen");
    assertEquals(b.error, "Esta partida ya entró a almacén; su costo llega por las entregas");
    assertEquals(tablas.proyecto_gastos.length, 3);
  });
});

Deno.test("B2 gastos: una recepción anulada (activa=false) no bloquea la partida", async () => {
  const t = tablasComparativo();
  t.almacen_recepcion_lineas = [{ id: "rl1", organizacion_id: ORG, partida_id: PART_ALMACEN, activa: false }];
  await conMockPostgrest(OPTS(t), async () => {
    const res = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_ALMACEN }) });
    assertEquals(res.status, 201);
  });
});

Deno.test("B2 gastos: la misma partida en dos gastos activos → 400 partida_duplicada (validación previa)", async () => {
  await conMockPostgrest(OPTS(tablasComparativo(), { sinUnicos: true }), async ({ tablas }) => {
    const r1 = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_LIBRE }) });
    assertEquals(r1.status, 201);
    const r2 = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_LIBRE }) });
    assertEquals(r2.status, 400);
    assertEquals((await r2.json()).codigo, "partida_duplicada");
    assertEquals(tablas.proyecto_gastos.length, 4);
  });
});

Deno.test("B2 gastos: si la carrera llega al índice único, también responde 400 partida_duplicada", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    // El gasto ya existe pero el SELECT previo no lo ve (carrera): se simula insertándolo justo antes del INSERT.
    tablas.proyecto_gastos.push({ id: "gx", organizacion_id: ORG, proyecto_id: PROY, orden_trabajo_id: null, categoria: "flete", concepto: "x", monto: 1, fecha: "2026-12-01", partida_id: PART_LIBRE, anulado: false });
    const hallado = tablas.proyecto_gastos.find((g) => g.id === "gx")!;
    // Hacemos invisible al SELECT previo marcándolo anulado=true en lectura: lo restauramos tras la consulta.
    hallado.anulado = true;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (input: any, init?: any) => {
      const u = String(typeof input === "string" ? input : input?.url ?? input);
      if (init?.method === "POST" && u.includes("/rest/v1/proyecto_gastos")) hallado.anulado = false;
      return originalFetch(input, init);
    };
    try {
      const r = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, partida_id: PART_LIBRE }) });
      assertEquals(r.status, 400);
      assertEquals((await r.json()).codigo, "partida_duplicada");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

Deno.test("B2 gastos: equipo de otro proyecto → 400 equipo_otro_proyecto", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    const res = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify({ ...GASTO, orden_trabajo_id: E_OTRO }) });
    assertEquals(res.status, 400);
    assertEquals((await res.json()).codigo, "equipo_otro_proyecto");
    assertEquals(tablas.proyecto_gastos.length, 3);
  });
});

Deno.test("B2 gastos: partida de otra factura, factura inexistente, categoría/monto/concepto/fecha inválidos", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async ({ tablas }) => {
    const casos: Array<[Record<string, unknown>, number, string]> = [
      [{ ...GASTO, factura_proveedor_id: FAC, partida_id: PART_OTRA_FAC }, 400, "partida_otra_factura"],
      [{ ...GASTO, factura_proveedor_id: "ffff0009-0000-4000-8000-000000000009" }, 400, "factura_no_encontrada"],
      [{ ...GASTO, partida_id: "dddd0009-0000-4000-8000-000000000009" }, 400, "partida_no_encontrada"],
      // Claude: factura y partida que existen pero son de otra organización
      [{ ...GASTO, factura_proveedor_id: "ffff0008-0000-4000-8000-000000000008" }, 400, "factura_no_encontrada"],
      [{ ...GASTO, partida_id: "dddd0008-0000-4000-8000-000000000008" }, 400, "partida_no_encontrada"],
      [{ ...GASTO, categoria: "sueldos" }, 400, "categoria_invalida"],
      [{ ...GASTO, monto: 0 }, 400, "monto_invalido"],
      [{ ...GASTO, monto: -3 }, 400, "monto_invalido"],
      [{ ...GASTO, monto: 10.123 }, 400, "monto_invalido"],
      [{ ...GASTO, monto: "abc" }, 400, "monto_invalido"],
      [{ ...GASTO, concepto: "   " }, 400, "concepto_invalido"],
      [{ ...GASTO, concepto: "x".repeat(201) }, 400, "concepto_invalido"],
      [{ ...GASTO, fecha: "2026-13-01" }, 400, "fecha_invalida"],
    ];
    for (const [cuerpo, status, codigo] of casos) {
      const res = await app.request(`/proyectos/${PROY}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify(cuerpo) });
      assertEquals(res.status, status, codigo);
      assertEquals((await res.json()).codigo, codigo);
    }
    assertEquals(tablas.proyecto_gastos.length, 3);
  });
});

Deno.test("B2 gastos: proyecto de otra organización → 404; cancelado o fusionado → 409", async () => {
  const t = tablasComparativo();
  t.proyectos_pedido.push({ id: "bbbb0004-0000-4000-8000-000000000004", organizacion_id: ORG, folio: "PRY-F", nombre: "Fusionado", estado: "fusionado" });
  await conMockPostgrest(OPTS(t), async () => {
    const post = (id: string) => app.request(`/proyectos/${id}/gastos`, { method: "POST", headers: H("tok-admin"), body: JSON.stringify(GASTO) });
    const otra = await post(PROY_B);
    assertEquals(otra.status, 404);
    assertEquals((await otra.json()).codigo, "proyecto_no_encontrado");
    const canc = await post(PROY_CANC);
    assertEquals(canc.status, 409);
    assertEquals((await canc.json()).codigo, "proyecto_no_admite_gastos");
    const fus = await post("bbbb0004-0000-4000-8000-000000000004");
    assertEquals(fus.status, 409);
    const lista = await app.request(`/proyectos/${PROY_B}/gastos`, { headers: H("tok-admin") });
    assertEquals(lista.status, 404);
  });
});

Deno.test("B2 gastos: anular un gasto de otra organización → 404", async () => {
  const t = tablasComparativo();
  t.proyecto_gastos.push({ id: "aaaa9999-0000-4000-8000-000000000009", organizacion_id: ORG_B, proyecto_id: PROY_B, orden_trabajo_id: null, categoria: "otro", concepto: "ajeno", monto: 10, fecha: "2026-12-01", anulado: false });
  await conMockPostgrest(OPTS(t), async ({ tablas }) => {
    const res = await app.request(`/proyecto-gastos/aaaa9999-0000-4000-8000-000000000009/anular`, { method: "PUT", headers: H("tok-admin"), body: JSON.stringify({ motivo: "x" }) });
    assertEquals(res.status, 404);
    assertEquals(tablas.proyecto_gastos.find((g) => g.id === "aaaa9999-0000-4000-8000-000000000009")!.anulado, false);
  });
});

// ───────────────────────── Captura de horas ─────────────────────────

function tablasHoras(): Tablas {
  const t = tablasComparativo();
  t.plan_tareas.push({ id: TAREA_1, organizacion_id: ORG, orden_trabajo_id: E1, fecha: "2026-12-02", estado: "terminada", inicio_real: null, fin_real: null, descripcion: "Soldar" });
  t.plan_tareas.push({ id: "7a7a0002-0000-4000-8000-000000000002", organizacion_id: ORG, orden_trabajo_id: E1, fecha: "2026-12-02", estado: "planeada", inicio_real: null, fin_real: null, descripcion: "Futura" });
  t.plan_tarea_operarios.push({ organizacion_id: ORG, tarea_id: TAREA_1, operario_id: OP_A, horas: null });
  t.plan_tarea_operarios.push({ organizacion_id: ORG, tarea_id: TAREA_1, operario_id: OP_B, horas: 2 });
  return t;
}

Deno.test("B2 horas por operario: cualquier usuario las captura, queda en el historial y la anterior se conserva ahí", async () => {
  await conMockPostgrest(OPTS(tablasHoras()), async ({ tablas }) => {
    const res = await app.request(`/produccion/tareas/${TAREA_1}/horas`, { method: "PUT", headers: H("tok-user"), body: JSON.stringify({ horas: [{ operario_id: OP_A, horas: 7.5 }, { operario_id: OP_B, horas: 3 }] }) });
    assertEquals(res.status, 200);
    const filas = tablas.plan_tarea_operarios.filter((r) => r.tarea_id === TAREA_1);
    assertEquals(filas.map((r) => [r.operario_id, r.horas]), [[OP_A, 7.5], [OP_B, 3]]);
    assertEquals(tablas.plan_tareas_historial.length, 1);
    const h = tablas.plan_tareas_historial[0];
    assertEquals([h.evento, h.usuario_id, h.tarea_id], ["horas_capturadas", U_USER, TAREA_1]);
    assertEquals(h.detalle.horas, [{ operario_id: OP_A, horas: 7.5, anterior: null }, { operario_id: OP_B, horas: 3, anterior: 2 }]);
  });
});

Deno.test("B2 horas por operario: validaciones (rango, duplicado, operario no asignado, tarea planeada/cancelada, otra org)", async () => {
  await conMockPostgrest(OPTS(tablasHoras()), async ({ tablas }) => {
    const put = (id: string, horas: unknown) => app.request(`/produccion/tareas/${id}/horas`, { method: "PUT", headers: H("tok-user"), body: JSON.stringify({ horas }) });
    const mal: Array<[unknown, number, string]> = [
      [[{ operario_id: OP_A, horas: 0 }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: 24.5 }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: 25 }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: -1 }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: 1.234 }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: "ocho" }], 400, "horas_invalidas"],
      [[{ operario_id: OP_A, horas: 1 }, { operario_id: OP_A, horas: 2 }], 400, "horas_invalidas"],
      [[], 400, "horas_invalidas"],
      [[{ operario_id: OP_ORG_B, horas: 1 }], 400, "operario_no_asignado"],
    ];
    for (const [cuerpo, status, codigo] of mal) {
      const res = await put(TAREA_1, cuerpo);
      assertEquals(res.status, status, JSON.stringify(cuerpo));
      assertEquals((await res.json()).codigo, codigo);
    }
    const limite = await put(TAREA_1, [{ operario_id: OP_A, horas: 24 }]);
    assertEquals(limite.status, 200);
    const planeada = await put("7a7a0002-0000-4000-8000-000000000002", [{ operario_id: OP_A, horas: 1 }]);
    assertEquals(planeada.status, 409);
    assertEquals((await planeada.json()).codigo, "tarea_sin_iniciar");
    const noExiste = await put("7a7a0009-0000-4000-8000-000000000009", [{ operario_id: OP_A, horas: 1 }]);
    assertEquals(noExiste.status, 404);
    assertEquals(tablas.plan_tareas_historial.length, 1, "solo la captura válida deja historial");
  });
});

Deno.test("B2 horas por operario: horas null borra la captura", async () => {
  await conMockPostgrest(OPTS(tablasHoras()), async ({ tablas }) => {
    const res = await app.request(`/produccion/tareas/${TAREA_1}/horas`, { method: "PUT", headers: H("tok-user"), body: JSON.stringify({ horas: [{ operario_id: OP_B, horas: null }] }) });
    assertEquals(res.status, 200);
    assertEquals(tablas.plan_tarea_operarios.find((r) => r.tarea_id === TAREA_1 && r.operario_id === OP_B)!.horas, null);
  });
});

Deno.test("B2 motor: crearGastoMotor y demás exigen admin o propietario aun llamados sin pasar por la ruta", async () => {
  await conMockPostgrest(OPTS(tablasComparativo()), async () => {
    const c = cliente();
    for (const fn of [
      () => obtenerCostosProyectoMotor(c, { orgId: ORG, usuarioId: U_USER, proyectoId: PROY }),
      () => listarGastosMotor(c, { orgId: ORG, usuarioId: U_USER, proyectoId: PROY }),
      () => crearGastoMotor(c, { orgId: ORG, usuarioId: U_USER, proyectoId: PROY, body: GASTO }),
      () => anularGastoMotor(c, { orgId: ORG, usuarioId: U_USER, gastoId: "g1", body: { motivo: "x" } }),
      () => crearCostoHoraMotor(c, { orgId: ORG, usuarioId: U_USER, operarioId: OP_A, body: { costo_hora: 1, vigente_desde: "2026-12-01" } }),
      () => obtenerCostosProyectoMotor(c, { orgId: ORG, usuarioId: null, proyectoId: PROY }),
    ]) {
      let status = 0;
      try { await fn(); } catch (e: any) { status = e.status; }
      assertEquals(status, 403);
    }
    // La captura de horas NO exige rol (queda fuera de la lista anterior a propósito).
    assertEquals(typeof capturarHorasTareaMotor, "function");
  });
});

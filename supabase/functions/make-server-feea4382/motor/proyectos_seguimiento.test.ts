import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  calcularCobranzaProyecto,
  calcularSeguimientoProyecto,
  hoyMexicoIso,
} from "./proyectos_seguimiento.ts";
import { listarProyectosMotor } from "./proyectos.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";

// ── 1. Situación (4 valores) + atrasado con hoy en America/Mexico_City ──────
Deno.test("Situación: los 4 valores y atrasado con hoy en America/Mexico_City", () => {
  // 2026-12-10T03:00:00Z = 2026-12-09 21:00 en America/Mexico_City
  const hoyMx = hoyMexicoIso(new Date("2026-12-10T03:00:00Z"));
  assertEquals(hoyMx, "2026-12-09");

  // sin_equipos (solo cancelados o vacío)
  const s0 = calcularSeguimientoProyecto({
    equipos: [{ id: "e0", estado: "Pendiente", cancelada_el: "2026-12-01T10:00:00Z" }],
    hoyIso: hoyMx,
  });
  assertEquals(s0.situacion, "sin_equipos");
  assertEquals(s0.atrasado, false);

  // por_iniciar (todos en etapa por_entrar) con compromiso HOY -> NO atrasado
  const s1 = calcularSeguimientoProyecto({
    equipos: [
      { id: "e1", estado: "Pendiente", etapa: "por_entrar", fecha_compromiso: "2026-12-09" },
      { id: "e2", estado: "Pendiente", etapa: "por_entrar", fecha_compromiso: "2026-12-09" },
    ],
    hoyIso: hoyMx,
  });
  assertEquals(s1.situacion, "por_iniciar");
  assertEquals(s1.equipos_por_entrar, 2);
  assertEquals(s1.dias_para_compromiso, 0);
  assertEquals(s1.atrasado, false);

  // en_produccion con compromiso AYER -> atrasado = true, dias = -1
  const s2 = calcularSeguimientoProyecto({
    equipos: [
      { id: "e1", estado: "En Producción", etapa: "en_produccion", fecha_compromiso: "2026-12-08" },
    ],
    hoyIso: hoyMx,
  });
  assertEquals(s2.situacion, "en_produccion");
  assertEquals(s2.dias_para_compromiso, -1);
  assertEquals(s2.atrasado, true);

  // terminado (Terminado + Liberado) con compromiso pasado -> atrasado = false
  const s3 = calcularSeguimientoProyecto({
    equipos: [
      { id: "e1", estado: "Terminado", etapa: "en_produccion", fecha_compromiso: "2026-12-01" },
      { id: "e2", estado: "Liberado", etapa: "en_produccion", fecha_compromiso: "2026-12-02" },
    ],
    hoyIso: hoyMx,
  });
  assertEquals(s3.situacion, "terminado");
  assertEquals(s3.atrasado, false);
});

// ── 2. Avance de fases principales, sin fases, no principales y cancelados ──
Deno.test("Avance: 2 equipos x 5 fases principales con 3 terminadas = 30%; sin fases = null; no principales y cancelados no cuentan", () => {
  const fasesPorLinea = new Map([
    [
      "lin-1",
      [
        { id: "f1", orden: 1, nombre: "F1", grupo: "principal" },
        { id: "f2", orden: 2, nombre: "F2", grupo: "principal" },
        { id: "f3", orden: 3, nombre: "F3", grupo: "principal" },
        { id: "f4", orden: 4, nombre: "F4", grupo: "principal" },
        { id: "f5", orden: 5, nombre: "F5", grupo: "principal" },
      ],
    ],
  ]);

  const ordenFases = new Map([
    [
      "e1",
      [
        { fase_id: "f1", estado: "terminada", fase: { grupo: "principal" } },
        { fase_id: "f2", estado: "terminada", fase: { grupo: "principal" } },
        { fase_id: "ft1", estado: "terminada", fase: { grupo: "tina" } }, // no principal -> no cuenta
      ],
    ],
    [
      "e2",
      [
        { fase_id: "f1", estado: "terminada", fase: { grupo: "principal" } },
        { fase_id: "f2", estado: "en_proceso", fase: { grupo: "principal" } },
      ],
    ],
    [
      "e-canc",
      [
        { fase_id: "f1", estado: "terminada", fase: { grupo: "principal" } },
        { fase_id: "f2", estado: "terminada", fase: { grupo: "principal" } },
      ],
    ],
  ]);

  const seg = calcularSeguimientoProyecto({
    equipos: [
      { id: "e1", estado: "En Producción", etapa: "en_produccion", linea_producto_id: "lin-1" },
      { id: "e2", estado: "En Producción", etapa: "en_produccion", linea_producto_id: "lin-1" },
      { id: "e-canc", estado: "En Producción", etapa: "en_produccion", linea_producto_id: "lin-1", cancelada_el: "2026-12-01T00:00:00Z" },
    ],
    fasesPrincipalesPorLinea: fasesPorLinea,
    ordenFasesPorOrden: ordenFases,
    hoyIso: "2026-12-09",
  });

  assertEquals(seg.avance_produccion, {
    fases_terminadas: 3,
    fases_totales: 10,
    porcentaje: 30,
  });

  // Equipo sin fases -> porcentaje null (sin dividir entre 0)
  const sinFases = calcularSeguimientoProyecto({
    equipos: [{ id: "e-sin", estado: "Pendiente", etapa: "en_produccion", linea_producto_id: null }],
    fasesPrincipalesPorLinea: fasesPorLinea,
    ordenFasesPorOrden: new Map(),
    hoyIso: "2026-12-09",
  });
  assertEquals(sinFases.avance_produccion, {
    fases_terminadas: 0,
    fases_totales: 0,
    porcentaje: null,
  });
});

// ── 3. Fecha compromiso: mayor de equipos -> cotización aprobada -> null ────
Deno.test("Fecha compromiso: mayor de equipos, luego cotización aprobada más reciente, luego null", () => {
  const deEquipos = calcularSeguimientoProyecto({
    equipos: [
      { id: "e1", estado: "En Producción", etapa: "en_produccion", fecha_compromiso: "2026-12-15" },
      { id: "e2", estado: "En Producción", etapa: "en_produccion", fecha_compromiso: "2026-12-28" },
    ],
    cotizaciones: [{ id: "c1", estado: "Aprobada", version: 1, fecha_entrega: "2027-01-10" }],
    hoyIso: "2026-12-09",
  });
  assertEquals(deEquipos.fecha_compromiso, "2026-12-28");

  const deCot = calcularSeguimientoProyecto({
    equipos: [{ id: "e1", estado: "Pendiente", etapa: "por_entrar", fecha_compromiso: null }],
    cotizaciones: [
      { id: "c1", estado: "Aprobada", version: 1, fecha_entrega: "2026-12-20" },
      { id: "c2", estado: "Aprobada", version: 2, fecha_entrega: "2026-12-30" },
    ],
    hoyIso: "2026-12-09",
  });
  assertEquals(deCot.fecha_compromiso, "2026-12-30");

  const ninguna = calcularSeguimientoProyecto({
    equipos: [{ id: "e1", estado: "Pendiente", etapa: "por_entrar", fecha_compromiso: null }],
    cotizaciones: [{ id: "c1", estado: "Borrador", version: 1, fecha_entrega: "2026-12-30" }],
    hoyIso: "2026-12-09",
  });
  assertEquals(ninguna.fecha_compromiso, null);
  assertEquals(ninguna.dias_para_compromiso, null);
  assertEquals(ninguna.atrasado, false);
});

// ── 4. Cobranza: versiones duplicadas misma raíz + monedas distintas MXN/USD ─
Deno.test("Cobranza: dos versiones aprobadas de misma raíz suman una sola con alerta; MXN y USD no se mezclan", () => {
  const cobMap = new Map([
    ["c1-v1", { cotizacion_id: "c1-v1", folio: "COT-1", estado: "Aprobada", total: 100000, cobrado: 20000, saldo: 80000, saldo_a_favor: 0 }],
    ["c1-v2", { cotizacion_id: "c1-v2", folio: "COT-1", estado: "Aprobada", total: 120000, cobrado: 50000, saldo: 70000, saldo_a_favor: 0 }],
  ]);

  const resDup = calcularCobranzaProyecto({
    cotizaciones: [
      { id: "c1-v1", cotizacion_padre_id: null, folio: "COT-1", version: 1, estado: "Aprobada", moneda: "MXN" },
      { id: "c1-v2", cotizacion_padre_id: "c1-v1", folio: "COT-1", version: 2, estado: "Aprobada", moneda: "MXN" },
    ],
    cobranzaPorCotId: cobMap,
    hoyIso: "2026-12-09",
  });
  assertEquals((resDup.cobranza as any).total, 120000);
  assertEquals((resDup.cobranza as any).cobrado, 50000);
  assertEquals((resDup.cobranza as any).saldo, 70000);
  assertEquals(resDup.alertas, ["versiones_aprobadas_duplicadas"]);
  assertEquals((resDup.cobranza as any).alertas, ["versiones_aprobadas_duplicadas"]);

  // Monedas distintas MXN y USD -> separadas por moneda
  const cobMulti = new Map([
    ["c-mxn", { cotizacion_id: "c-mxn", folio: "COT-M", estado: "Aprobada", total: 200000, cobrado: 50000, saldo: 150000, saldo_a_favor: 0 }],
    ["c-usd", { cotizacion_id: "c-usd", folio: "COT-U", estado: "Aprobada", total: 10000, cobrado: 4000, saldo: 6000, saldo_a_favor: 0 }],
  ]);
  const resMulti = calcularCobranzaProyecto({
    cotizaciones: [
      { id: "c-mxn", folio: "COT-M", version: 1, estado: "Aprobada", moneda: "MXN" },
      { id: "c-usd", folio: "COT-U", version: 1, estado: "Aprobada", moneda: "USD" },
    ],
    cobranzaPorCotId: cobMulti,
    hoyIso: "2026-12-09",
  });
  assertEquals((resMulti.cobranza as any).MXN.total, 200000);
  assertEquals((resMulti.cobranza as any).MXN.saldo, 150000);
  assertEquals((resMulti.cobranza as any).USD.total, 10000);
  assertEquals((resMulti.cobranza as any).USD.saldo, 6000);
});

// ── 5. Lista: filtros antes de paginar + CERO llaves de costo en todo el JSON ─
function recolectarLlaves(obj: unknown, out = new Set<string>()): Set<string> {
  if (!obj || typeof obj !== "object") return out;
  if (Array.isArray(obj)) {
    for (const el of obj) recolectarLlaves(el, out);
    return out;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out.add(k.toLowerCase());
    recolectarLlaves(v, out);
  }
  return out;
}

Deno.test("Lista: filtros situacion, atrasado y con_saldo se aplican ANTES de paginar y no exponen llaves de costo", async () => {
  const db: Record<string, any[]> = {
    proyectos_pedido: [
      { id: "p1", organizacion_id: ORG_A, folio: "PRY-0001", nombre: "Uno", cliente_id: "cli-1", estado: "activo", origen: "manual", created_at: "2026-12-01" },
      { id: "p2", organizacion_id: ORG_A, folio: "PRY-0002", nombre: "Dos Atrasado", cliente_id: "cli-1", estado: "activo", origen: "manual", created_at: "2026-12-02" },
      { id: "p3", organizacion_id: ORG_A, folio: "PRY-0003", nombre: "Tres Atrasado Con Saldo", cliente_id: "cli-1", estado: "activo", origen: "manual", created_at: "2026-12-03" },
    ],
    clientes: [{ id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Cliente Uno" }],
    ordenes_trabajo: [
      { id: "o1", organizacion_id: ORG_A, proyecto_id: "p1", estado: "Terminado", etapa: "en_produccion", fecha_compromiso: "2026-12-01" },
      { id: "o2", organizacion_id: ORG_A, proyecto_id: "p2", estado: "En Producción", etapa: "en_produccion", fecha_compromiso: "2026-12-05" },
      { id: "o3", organizacion_id: ORG_A, proyecto_id: "p3", estado: "En Producción", etapa: "en_produccion", fecha_compromiso: "2026-12-06" },
    ],
    cotizaciones: [
      { id: "c3", organizacion_id: ORG_A, proyecto_id: "p3", folio: "COT-3", version: 1, estado: "Aprobada", total: 50000 },
    ],
    compras_proveedor: [],
    facturas_proveedor: [],
    proyecto_facturas_cliente: [],
    v_orden_despiece_avance: [],
    fases_produccion: [],
    orden_fases: [],
    v_cobranza_cotizacion: [
      { cotizacion_id: "c3", organizacion_id: ORG_A, folio: "COT-3", estado: "Aprobada", total: 50000, cobrado: 10000, saldo: 40000, saldo_a_favor: 0 },
    ],
    v_plan_parcialidades_estado: [],
  };

  const mockClient: any = {
    from(table: string) {
      let rows = [...(db[table] || [])];
      let sliceRange: [number, number] | null = null;
      const q: any = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] === val);
          return q;
        },
        neq: (col: string, val: unknown) => {
          rows = rows.filter((r) => r[col] !== val);
          return q;
        },
        order: () => q,
        range: (from: number, to: number) => {
          sliceRange = [from, to];
          return q;
        },
        then: (resolve: any, reject: any) => {
          const out = sliceRange ? rows.slice(sliceRange[0], sliceRange[1] + 1) : rows;
          return Promise.resolve({ data: out, error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  };

  // atrasado=true + pagina=1 + limite=1 -> total debe ser 2 (p2 y p3), devolviendo 1 por página
  const rAtras = await listarProyectosMotor(mockClient, ORG_A, {
    atrasado: true,
    pagina: 1,
    limite: 1,
    hoy_iso: "2026-12-09",
  });
  assertEquals(rAtras.total, 2);
  assertEquals(rAtras.total_paginas, 2);
  assertEquals(rAtras.items.length, 1);

  // situacion=en_produccion + con_saldo=true -> solo p3
  const rSaldo = await listarProyectosMotor(mockClient, ORG_A, {
    situacion: "en_produccion",
    con_saldo: true,
    pagina: 1,
    limite: 10,
    hoy_iso: "2026-12-09",
  });
  assertEquals(rSaldo.total, 1);
  assertEquals(rSaldo.items[0].folio, "PRY-0003");

  // Verificar que NO existe ninguna llave de costo en todo el JSON
  const llaves = recolectarLlaves(rSaldo);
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
  for (const p of prohibidas) {
    assertEquals(llaves.has(p), false, `Llave de costo prohibida encontrada en GET /proyectos: ${p}`);
  }
});

// ── Claude (revisión): la cadena de versiones se sigue hasta la raíz ──────
Deno.test("Cobranza: v2 y v3 aprobadas en cadena v1→v2→v3 cuentan una sola vez y alertan", () => {
  const res = calcularCobranzaProyecto({
    cotizaciones: [
      { id: "k-v1", cotizacion_padre_id: null, folio: "COT-9", version: 1, estado: "Cancelada", total: 100 },
      { id: "k-v2", cotizacion_padre_id: "k-v1", folio: "COT-9", version: 2, estado: "Aprobada", total: 200 },
      { id: "k-v3", cotizacion_padre_id: "k-v2", folio: "COT-9", version: 3, estado: "Aprobada", total: 300 },
    ],
    cobranzaPorCotId: new Map(),
    hoyIso: "2026-12-09",
  });
  assertEquals(res.detalle.length, 1);
  assertEquals(res.detalle[0].cotizacion_id, "k-v3");
  assertEquals((res.cobranza as any).total, 300);
  assertEquals(res.alertas, ["versiones_aprobadas_duplicadas"]);
});

Deno.test("Cobranza: padre fuera de la lista cuenta como raíz común", () => {
  const res = calcularCobranzaProyecto({
    cotizaciones: [
      { id: "m-v2", cotizacion_padre_id: "m-v1", folio: "COT-8", version: 2, estado: "Aprobada", total: 200 },
      { id: "m-v3", cotizacion_padre_id: "m-v2", folio: "COT-8", version: 3, estado: "Pagada", total: 300 },
    ],
    cobranzaPorCotId: new Map(),
    hoyIso: "2026-12-09",
  });
  assertEquals(res.detalle.length, 1);
  assertEquals((res.cobranza as any).total, 300);
});

// ── Claude (revisión): huecos que dejaban mutantes vivos ──────────────────
Deno.test("Situación: un equipo por entrar y otro en producción → en_produccion (no por_iniciar)", () => {
  const s = calcularSeguimientoProyecto({
    equipos: [
      { id: "x1", estado: "Pendiente", etapa: "por_entrar" },
      { id: "x2", estado: "En Producción", etapa: "en_produccion" },
    ],
    hoyIso: "2026-12-09",
  });
  assertEquals(s.equipos_por_entrar, 1);
  assertEquals(s.situacion, "en_produccion");
});

Deno.test("Cobranza: estatus 'vencida' cuenta aunque la fecha sea futura; la próxima es la más cercana", () => {
  const res = calcularCobranzaProyecto({
    cotizaciones: [{ id: "q1", folio: "COT-Q", version: 1, estado: "Aprobada", total: 1000 }],
    cobranzaPorCotId: new Map([["q1", { cotizacion_id: "q1", total: 1000, cobrado: 0, saldo: 1000, saldo_a_favor: 0 }]]),
    parcialidadesPorCotId: new Map([["q1", [
      { parcialidad_id: "pa", numero: 1, fecha_vencimiento: "2026-12-20", monto: 300, monto_cubierto: 0, monto_pendiente: 300, estatus: "vencida" },
      { parcialidad_id: "pb", numero: 3, fecha_vencimiento: "2026-12-30", monto: 400, monto_cubierto: 0, monto_pendiente: 400, estatus: "pendiente" },
      { parcialidad_id: "pc", numero: 2, fecha_vencimiento: "2026-12-15", monto: 300, monto_cubierto: 0, monto_pendiente: 300, estatus: "pendiente" },
    ]]]),
    hoyIso: "2026-12-09",
  });
  assertEquals((res.cobranza as any).parcialidades_vencidas, 1);
  assertEquals((res.cobranza as any).proxima_parcialidad, { fecha: "2026-12-15", monto: 300 });
});

function clienteMockLista(db: Record<string, any[]>): any {
  return {
    from(table: string) {
      let rows = [...(db[table] || [])];
      let sliceRange: [number, number] | null = null;
      const q: any = {
        select: () => q,
        eq: (col: string, val: unknown) => { rows = rows.filter((r) => r[col] === val); return q; },
        neq: (col: string, val: unknown) => { rows = rows.filter((r) => r[col] !== val); return q; },
        order: () => q,
        range: (from: number, to: number) => { sliceRange = [from, to]; return q; },
        then: (resolve: any, reject: any) => {
          const out = sliceRange ? rows.slice(sliceRange[0], sliceRange[1] + 1) : rows;
          return Promise.resolve({ data: out, error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  };
}

Deno.test("Lista: filtro situacion=terminado solo y conteo de tareas abiertas/vencidas", async () => {
  const db: Record<string, any[]> = {
    proyectos_pedido: [
      { id: "p1", organizacion_id: ORG_A, folio: "PRY-0001", nombre: "Uno", estado: "activo", origen: "manual", created_at: "2026-12-01" },
      { id: "p2", organizacion_id: ORG_A, folio: "PRY-0002", nombre: "Dos", estado: "activo", origen: "manual", created_at: "2026-12-02" },
    ],
    ordenes_trabajo: [
      { id: "o1", organizacion_id: ORG_A, proyecto_id: "p1", estado: "Terminado", etapa: "en_produccion" },
      { id: "o2", organizacion_id: ORG_A, proyecto_id: "p2", estado: "En Producción", etapa: "en_produccion" },
    ],
    proyecto_tareas: [
      { id: "t1", organizacion_id: ORG_A, proyecto_id: "p1", estado: "pendiente", fecha_limite: "2026-12-01" },
      { id: "t2", organizacion_id: ORG_A, proyecto_id: "p1", estado: "en_proceso", fecha_limite: "2026-12-20" },
      { id: "t3", organizacion_id: ORG_A, proyecto_id: "p1", estado: "hecha", fecha_limite: "2026-12-01" },
    ],
  };
  const r = await listarProyectosMotor(clienteMockLista(db), ORG_A, { situacion: "terminado", pagina: 1, limite: 10, hoy_iso: "2026-12-09" });
  assertEquals(r.total, 1);
  assertEquals(r.items[0].folio, "PRY-0001");
  assertEquals((r.items[0] as any).tareas_resumen, { abiertas: 2, vencidas: 1 });
});

/**
 * Proyectos B2 — costo real contra cotizado.
 *
 * Solo `propietario` y `admin` ven costos, sueldos y margen: toda ruta de este motor
 * (menos la captura de horas, que no es dato sensible) llama a `exigirAdminOPropietario`
 * en el servidor. El front no decide la seguridad.
 *
 * Estructura:
 *  - calcularCostosProyecto(): función PURA (sin base de datos) con todas las reglas de cálculo.
 *  - cargarEntradaCostos(): arma la entrada leyendo las tablas reales (paginando >1000 filas).
 *  - costos por hora, gastos del proyecto y captura de horas por operario.
 *
 * Los errores usan { error, codigo } con su status. Nada de convertir un error de base en "0".
 */
import { CuentasPermisosError, exigirAdminOPropietario } from "./cuentas_permisos.ts";
import { resolverPresupuestosDeProyecto } from "../../../../src/app/utils/presupuestoProyecto.ts";

export class ProyectoCostosError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "ProyectoCostosError";
    this.status = status;
    this.codigo = codigo;
  }
}

export function mapearErrorCostos(err: unknown): { status: number; codigo: string; message: string } {
  if (err instanceof ProyectoCostosError || err instanceof CuentasPermisosError) {
    return { status: err.status, codigo: err.codigo, message: err.message };
  }
  // El detalle queda en el log; al cliente no se le manda el texto interno de la base.
  console.error("[proyecto_costos] Error inesperado:", err);
  return {
    status: 500,
    codigo: "error_interno",
    message: "Error interno en costos del proyecto. Intenta de nuevo o avisa a soporte.",
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const CATEGORIAS_GASTO = ["servicio_externo", "flete", "tramite", "viaticos", "otro"] as const;
export const JORNADA_HORAS_DEFECTO = 9;
/** Umbral (en %) a partir del cual una diferencia contra el presupuesto se marca como excedida. */
export const UMBRAL_SOBRE_PRESUPUESTO_PCT = 5;

const SECCIONES_MATERIAL = [
  "acero", "piramide", "truckzone", "otros", "piso", "extras", "rines",
  "tornilleria", "luz", "aire", "pintura", "adicionales",
] as const;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}
function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function normalizarUnidad(u: unknown): string {
  return String(u ?? "").replace(/\s+/g, "").toLowerCase();
}

function fechaValida(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = FECHA_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// ───────────────────────────── Tipos de entrada ─────────────────────────────

export interface EquipoRow {
  id: string;
  etiqueta?: string | null;
  nomenclatura_id?: string | null;
  modelo?: string | null;
  estado?: string | null;
  cancelada_el?: string | null;
}
export interface CotizacionRow {
  id: string;
  folio?: string | null;
  version?: number | null;
  cotizacion_padre_id?: string | null;
  estado?: string | null;
  subtotal?: number | string | null;
  created_at?: string | null;
}
export interface PresupuestoRow {
  id: string;
  folio?: string | null;
  datos?: Record<string, any> | null;
}
export interface LineaRow {
  id: string;
  orden_trabajo_id: string;
  material_id?: string | null;
  unidad?: string | null;
  sin_costo?: boolean | null;
  descripcion?: string | null;
}
export interface EntregaRow {
  id: string;
  orden_trabajo_id: string;
  linea_id: string;
  tipo: string;
  cantidad: number | string;
  anulada?: boolean | null;
  costo_unitario?: number | string | null;
}
export interface ProductoRow {
  id: string;
  nombre?: string | null;
  unidad?: string | null;
  costo?: number | string | null;
  ultimo_costo_compra?: number | string | null;
}
export interface TareaRow {
  id: string;
  fecha: string;
  estado: string;
  inicio_real?: string | null;
  fin_real?: string | null;
  orden_trabajo_id: string;
  descripcion?: string | null;
}
export interface AsignacionRow {
  tarea_id: string;
  operario_id: string;
  horas?: number | string | null;
}
export interface OperarioRow {
  id: string;
  nombre?: string | null;
}
export interface CostoHoraRow {
  operario_id: string;
  costo_hora: number | string;
  vigente_desde: string;
}
export interface GastoRow {
  id: string;
  orden_trabajo_id?: string | null;
  categoria: string;
  monto: number | string;
  anulado?: boolean | null;
}

export interface EntradaCostos {
  proyecto: { id: string; folio?: string | null; nombre?: string | null; estado?: string | null };
  equipos: EquipoRow[];
  cotizaciones: CotizacionRow[];
  /** Presupuestos ya resueltos para el proyecto (ver resolverPresupuestosDeProyecto). */
  presupuestos: PresupuestoRow[];
  lineas: LineaRow[];
  entregas: EntregaRow[];
  productos: ProductoRow[];
  tareas: TareaRow[];
  asignaciones: AsignacionRow[];
  operarios: OperarioRow[];
  costos_hora: CostoHoraRow[];
  gastos: GastoRow[];
  jornada_horas?: number | null;
}

// ───────────────────────────── Piezas puras ─────────────────────────────

/** Costo por hora vigente: el de la `vigente_desde` más reciente que sea <= fecha. null si no hay. */
export function costoHoraVigente(costos: CostoHoraRow[], operarioId: string, fecha: string): number | null {
  let mejor: CostoHoraRow | null = null;
  for (const c of costos) {
    if (c.operario_id !== operarioId) continue;
    if (!(c.vigente_desde <= fecha)) continue;
    if (!mejor || c.vigente_desde > mejor.vigente_desde) mejor = c;
  }
  return mejor ? num(mejor.costo_hora) : null;
}

export interface CotizacionContada {
  id: string;
  folio: string | null;
  raiz_id: string;
  subtotal: number;
}

/**
 * Por cada cotización raíz toma solo la versión Aprobada/Pagada más reciente.
 * Si hay más de una aprobada/pagada de la misma raíz cuenta una y reporta la raíz como duplicada.
 */
export function cotizacionesContadas(cotizaciones: CotizacionRow[]): {
  contadas: CotizacionContada[];
  duplicadas: { raiz_folio: string | null; folios: (string | null)[] }[];
} {
  const porId = new Map<string, CotizacionRow>();
  for (const c of cotizaciones) porId.set(c.id, c);

  const raizDe = (c: CotizacionRow): string => {
    let actual = c;
    const visto = new Set<string>([c.id]);
    while (actual.cotizacion_padre_id && porId.has(actual.cotizacion_padre_id)) {
      const padre = porId.get(actual.cotizacion_padre_id)!;
      if (visto.has(padre.id)) break;
      visto.add(padre.id);
      actual = padre;
    }
    return actual.cotizacion_padre_id && !porId.has(actual.cotizacion_padre_id)
      ? actual.cotizacion_padre_id
      : actual.id;
  };

  const grupos = new Map<string, CotizacionRow[]>();
  for (const c of cotizaciones) {
    if (c.estado !== "Aprobada" && c.estado !== "Pagada") continue;
    const raiz = raizDe(c);
    if (!grupos.has(raiz)) grupos.set(raiz, []);
    grupos.get(raiz)!.push(c);
  }

  const contadas: CotizacionContada[] = [];
  const duplicadas: { raiz_folio: string | null; folios: (string | null)[] }[] = [];
  for (const [raiz, lista] of grupos) {
    const ordenadas = [...lista].sort((a, b) => {
      const dv = num(b.version ?? 1) - num(a.version ?? 1);
      if (dv !== 0) return dv;
      return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
    });
    const elegida = ordenadas[0];
    contadas.push({ id: elegida.id, folio: elegida.folio ?? null, raiz_id: raiz, subtotal: num(elegida.subtotal) });
    if (lista.length > 1) {
      const raizRow = porId.get(raiz);
      duplicadas.push({ raiz_folio: raizRow?.folio ?? elegida.folio ?? null, folios: ordenadas.map((c) => c.folio ?? null) });
    }
  }
  return { contadas, duplicadas };
}

function sumaSecciones(presupuestos: PresupuestoRow[], claves: readonly string[]): number {
  let total = 0;
  for (const p of presupuestos) {
    for (const k of claves) total += num(p.datos?.[k]?.total);
  }
  return total;
}

export interface FilaComparativo {
  clave: string;
  concepto: string;
  cotizado: number | null;
  real: number;
  diferencia: number | null;
  porcentaje: number | null;
  sobre_presupuesto: boolean;
}

function fila(clave: string, concepto: string, cotizado: number | null, real: number): FilaComparativo {
  if (cotizado === null) {
    return { clave, concepto, cotizado: null, real, diferencia: null, porcentaje: null, sobre_presupuesto: false };
  }
  const diferencia = round2(real - cotizado);
  const porcentaje = cotizado > 0 ? round1((diferencia / cotizado) * 100) : null;
  return {
    clave,
    concepto,
    cotizado,
    real,
    diferencia,
    porcentaje,
    sobre_presupuesto: porcentaje !== null && porcentaje > UMBRAL_SOBRE_PRESUPUESTO_PCT,
  };
}

export interface Bandera {
  codigo: string;
  mensaje: string;
  detalle: any[];
}

export interface EquipoDesglose {
  orden_trabajo_id: string;
  etiqueta: string | null;
  nomenclatura_id: string | null;
  estado: string | null;
  cancelado: boolean;
  material: number;
  mano_obra: number;
  gastos: number;
  total: number;
}

export interface ResultadoCostos {
  proyecto: { id: string; folio: string | null; nombre: string | null; estado: string | null };
  moneda: "MXN";
  avance: { equipos: number; equipos_terminados: number; parcial: boolean; nota: string | null };
  filas: FilaComparativo[];
  precio_venta: number;
  utilidad: { cotizada: number; real: number };
  margen_pct: { cotizado: number | null; real: number | null };
  indirectos_tasa_pct: number | null;
  otros_gastos_por_categoria: Record<string, number>;
  por_equipo: EquipoDesglose[];
  del_proyecto: { gastos: number };
  banderas: Bandera[];
}

/** Cálculo completo del comparativo. Pura: no toca base de datos. */
export function calcularCostosProyecto(entrada: EntradaCostos): ResultadoCostos {
  const jornada = (() => {
    const j = num(entrada.jornada_horas);
    return j > 0 && j <= 24 ? j : JORNADA_HORAS_DEFECTO;
  })();

  const equiposPorId = new Map<string, EquipoRow>();
  for (const e of entrada.equipos) equiposPorId.set(e.id, e);
  const desglose = new Map<string, { material: number; mano_obra: number; gastos: number }>();
  for (const e of entrada.equipos) desglose.set(e.id, { material: 0, mano_obra: 0, gastos: 0 });
  const nombreEquipo = (id: string) => equiposPorId.get(id)?.etiqueta || equiposPorId.get(id)?.nomenclatura_id || id;

  // ── Cotizado ──
  const { contadas, duplicadas } = cotizacionesContadas(entrada.cotizaciones);
  const precioVenta = round2(contadas.reduce((s, c) => s + c.subtotal, 0));

  const matCot = round2(sumaSecciones(entrada.presupuestos, SECCIONES_MATERIAL));
  const moCot = round2(sumaSecciones(entrada.presupuestos, ["manoobra"]));
  const indCot = round2(sumaSecciones(entrada.presupuestos, ["indirectos"]));
  const directoCot = matCot + moCot;
  const tasaIndirectos = entrada.presupuestos.length > 0 && directoCot > 0 ? indCot / directoCot : null;

  // ── Material real (entregas) ──
  const lineasPorId = new Map<string, LineaRow>();
  for (const l of entrada.lineas) lineasPorId.set(l.id, l);
  const productosPorId = new Map<string, ProductoRow>();
  for (const p of entrada.productos) productosPorId.set(p.id, p);

  let materialReal = 0;
  let reposicionesReal = 0;
  const entregasEstimadas: any[] = [];
  const entregasSinCosto: any[] = [];
  const unidadesNoCoinciden: any[] = [];

  for (const ent of entrada.entregas) {
    if (ent.anulada) continue;
    if (ent.tipo !== "entrega" && ent.tipo !== "reposicion") continue;
    const linea = lineasPorId.get(ent.linea_id);
    if (!linea) {
      entregasSinCosto.push({ entrega_id: ent.id, motivo: "linea_no_encontrada" });
      continue;
    }
    if (linea.sin_costo) continue;
    const descripcion = linea.descripcion ?? null;
    const producto = linea.material_id ? productosPorId.get(linea.material_id) : undefined;
    if (!linea.material_id || !producto) {
      entregasSinCosto.push({
        entrega_id: ent.id,
        orden_trabajo_id: ent.orden_trabajo_id,
        descripcion,
        motivo: !linea.material_id ? "linea_sin_material" : "producto_no_encontrado",
      });
      continue;
    }
    if (normalizarUnidad(linea.unidad) !== normalizarUnidad(producto.unidad)) {
      unidadesNoCoinciden.push({
        entrega_id: ent.id,
        orden_trabajo_id: ent.orden_trabajo_id,
        descripcion,
        unidad_linea: linea.unidad ?? null,
        unidad_producto: producto.unidad ?? null,
      });
      continue;
    }
    let costoUnit: number | null = null;
    let estimado = false;
    if (ent.costo_unitario !== null && ent.costo_unitario !== undefined) {
      costoUnit = num(ent.costo_unitario);
    } else {
      const actual = producto.costo ?? producto.ultimo_costo_compra ?? null;
      if (actual !== null && actual !== undefined) {
        costoUnit = num(actual);
        estimado = true;
      }
    }
    if (costoUnit === null) {
      entregasSinCosto.push({ entrega_id: ent.id, orden_trabajo_id: ent.orden_trabajo_id, descripcion, motivo: "producto_sin_costo" });
      continue;
    }
    const importe = num(ent.cantidad) * costoUnit;
    materialReal += importe;
    if (ent.tipo === "reposicion") reposicionesReal += importe;
    const d = desglose.get(ent.orden_trabajo_id);
    if (d) d.material += importe;
    if (estimado) {
      entregasEstimadas.push({ entrega_id: ent.id, orden_trabajo_id: ent.orden_trabajo_id, descripcion, costo_actual: costoUnit });
    }
  }

  // ── Mano de obra real (horas por operario × costo por hora vigente) ──
  const operariosPorId = new Map<string, OperarioRow>();
  for (const o of entrada.operarios) operariosPorId.set(o.id, o);
  const asignPorTarea = new Map<string, AsignacionRow[]>();
  for (const a of entrada.asignaciones) {
    if (!asignPorTarea.has(a.tarea_id)) asignPorTarea.set(a.tarea_id, []);
    asignPorTarea.get(a.tarea_id)!.push(a);
  }

  let manoObraReal = 0;
  const horasEstimadas: any[] = [];
  const horasSinCosto: any[] = [];
  const tareasSinHoras: any[] = [];

  for (const t of entrada.tareas) {
    if (t.estado === "cancelada") continue;
    const asign = asignPorTarea.get(t.id) || [];
    if (asign.length === 0) {
      if (t.estado === "terminada") {
        tareasSinHoras.push({ tarea_id: t.id, fecha: t.fecha, descripcion: t.descripcion ?? null, orden_trabajo_id: t.orden_trabajo_id, motivo: "sin_operarios", operarios: [] });
      }
      continue;
    }
    let horasTiempos: number | null = null;
    if (t.inicio_real && t.fin_real) {
      const ms = new Date(t.fin_real).getTime() - new Date(t.inicio_real).getTime();
      if (Number.isFinite(ms) && ms > 0) horasTiempos = Math.min(ms / 3_600_000, jornada);
    }
    const sinHoras: string[] = [];
    for (const a of asign) {
      const nombre = operariosPorId.get(a.operario_id)?.nombre ?? a.operario_id;
      let horas = 0;
      let estimada = false;
      if (a.horas !== null && a.horas !== undefined) {
        horas = num(a.horas);
      } else if (horasTiempos !== null) {
        horas = round2(horasTiempos);
        estimada = true;
      }
      if (horas <= 0) {
        sinHoras.push(nombre);
        continue;
      }
      if (estimada) {
        horasEstimadas.push({ tarea_id: t.id, fecha: t.fecha, operario_id: a.operario_id, operario: nombre, horas });
      }
      const tarifa = costoHoraVigente(entrada.costos_hora, a.operario_id, t.fecha);
      if (tarifa === null) {
        horasSinCosto.push({ tarea_id: t.id, fecha: t.fecha, operario_id: a.operario_id, operario: nombre, horas });
        continue;
      }
      const importe = horas * tarifa;
      manoObraReal += importe;
      const d = desglose.get(t.orden_trabajo_id);
      if (d) d.mano_obra += importe;
    }
    if (sinHoras.length > 0 && t.estado === "terminada") {
      tareasSinHoras.push({ tarea_id: t.id, fecha: t.fecha, descripcion: t.descripcion ?? null, orden_trabajo_id: t.orden_trabajo_id, motivo: "sin_horas_ni_tiempos", operarios: sinHoras });
    }
  }

  // ── Otros gastos ──
  let otrosReal = 0;
  let gastosDelProyecto = 0;
  const porCategoria: Record<string, number> = {};
  for (const c of CATEGORIAS_GASTO) porCategoria[c] = 0;
  for (const g of entrada.gastos) {
    if (g.anulado) continue;
    const monto = num(g.monto);
    otrosReal += monto;
    porCategoria[g.categoria] = (porCategoria[g.categoria] ?? 0) + monto;
    const d = g.orden_trabajo_id ? desglose.get(g.orden_trabajo_id) : undefined;
    if (d) d.gastos += monto;
    else gastosDelProyecto += monto;
  }

  // ── Totales ──
  const matReal = round2(materialReal);
  const repReal = round2(reposicionesReal);
  const moReal = round2(manoObraReal);
  const otReal = round2(otrosReal);
  const directoReal = round2(matReal + moReal + otReal);
  const indReal = tasaIndirectos === null ? 0 : round2(directoReal * tasaIndirectos);
  const costoRealTotal = round2(directoReal + indReal);
  const costoCotizadoTotal = round2(matCot + moCot + indCot);

  const utilidadReal = round2(precioVenta - costoRealTotal);
  const utilidadCot = round2(precioVenta - costoCotizadoTotal);

  const filas: FilaComparativo[] = [
    fila("material", "Material (entregas)", matCot, matReal),
    fila("reposiciones", "De ello, reposiciones", null, repReal),
    fila("mano_obra", "Mano de obra", moCot, moReal),
    fila("otros_gastos", "Otros gastos", null, otReal),
    { ...fila("indirectos", "Indirectos", indCot, indReal) },
    fila("costo_total", "Costo total", costoCotizadoTotal, costoRealTotal),
  ];

  // ── Avance ──
  const vivos = entrada.equipos.filter((e) => !e.cancelada_el);
  const terminados = vivos.filter((e) => e.estado === "Terminado" || e.estado === "Liberado").length;
  const parcial = vivos.length > 0 && terminados < vivos.length;
  const avance = {
    equipos: vivos.length,
    equipos_terminados: terminados,
    parcial,
    nota: parcial ? `Costo real parcial: ${terminados} de ${vivos.length} equipos terminados.` : null,
  };

  // ── Banderas ──
  const banderas: Bandera[] = [];
  if (entrada.presupuestos.length === 0 || directoCot <= 0) {
    banderas.push({
      codigo: "sin_presupuesto",
      mensaje: "El proyecto no tiene presupuesto con costos: no hay cotizado contra qué comparar y los indirectos reales quedan en 0. Genera el presupuesto de la cotización aprobada.",
      detalle: [],
    });
  }
  if (contadas.length === 0) {
    banderas.push({
      codigo: "sin_cotizacion_aprobada",
      mensaje: "El proyecto no tiene cotización Aprobada o Pagada: el precio de venta es 0 y no hay margen.",
      detalle: [],
    });
  }
  const lineasPorEquipo = new Map<string, number>();
  for (const l of entrada.lineas) lineasPorEquipo.set(l.orden_trabajo_id, (lineasPorEquipo.get(l.orden_trabajo_id) ?? 0) + 1);
  const sinDespiece = vivos.filter((e) => (lineasPorEquipo.get(e.id) ?? 0) === 0);
  if (sinDespiece.length > 0) {
    banderas.push({
      codigo: "sin_despiece",
      mensaje: "Equipos sin despiece: sin lista de material no hay entregas y el material real sale en 0. Genera el despiece de cada equipo y registra las entregas de almacén.",
      detalle: sinDespiece.map((e) => ({ orden_trabajo_id: e.id, equipo: nombreEquipo(e.id) })),
    });
  }
  if (entregasEstimadas.length > 0) {
    banderas.push({
      codigo: "entregas_estimadas",
      mensaje: "Entregas hechas antes de guardar el costo al momento de entregar: se valuaron con el costo actual del producto (estimado).",
      detalle: entregasEstimadas,
    });
  }
  if (entregasSinCosto.length > 0) {
    banderas.push({
      codigo: "entregas_sin_costo",
      mensaje: "Hay entregas sin costo: el producto no tiene costo ni último costo de compra, o la línea no tiene material. Captura el costo del producto. Cuentan 0.",
      detalle: entregasSinCosto,
    });
  }
  if (unidadesNoCoinciden.length > 0) {
    banderas.push({
      codigo: "unidades_no_coinciden",
      mensaje: "La unidad de la línea de despiece no coincide con la unidad del producto: no se multiplicó (cuentan 0). Corrige la unidad de la línea o del producto.",
      detalle: unidadesNoCoinciden,
    });
  }
  if (horasEstimadas.length > 0) {
    banderas.push({
      codigo: "horas_estimadas",
      mensaje: "Horas no capturadas: se estimaron con inicio y fin reales de la tarea (topadas a la jornada). Captura las horas de cada operario al terminar la tarea.",
      detalle: horasEstimadas,
    });
  }
  if (horasSinCosto.length > 0) {
    banderas.push({
      codigo: "horas_sin_costo",
      mensaje: "Horas trabajadas por operarios sin costo por hora vigente a esa fecha: cuentan 0. Captura el costo por hora en Plan semanal, Operarios.",
      detalle: horasSinCosto,
    });
  }
  if (tareasSinHoras.length > 0) {
    banderas.push({
      codigo: "tareas_sin_horas",
      mensaje: "Tareas terminadas sin horas capturadas ni tiempos de inicio y fin (o sin operarios asignados): cuentan 0 horas. Captura las horas en la tarea.",
      detalle: tareasSinHoras,
    });
  }
  if (duplicadas.length > 0) {
    banderas.push({
      codigo: "versiones_aprobadas_duplicadas",
      mensaje: "Una misma cotización tiene más de una versión Aprobada o Pagada: se cuenta solo la más reciente. Cancela las versiones anteriores.",
      detalle: duplicadas,
    });
  }

  const porEquipo: EquipoDesglose[] = entrada.equipos.map((e) => {
    const d = desglose.get(e.id)!;
    const material = round2(d.material);
    const manoObra = round2(d.mano_obra);
    const gastos = round2(d.gastos);
    return {
      orden_trabajo_id: e.id,
      etiqueta: e.etiqueta ?? null,
      nomenclatura_id: e.nomenclatura_id ?? null,
      estado: e.estado ?? null,
      cancelado: Boolean(e.cancelada_el),
      material,
      mano_obra: manoObra,
      gastos,
      total: round2(material + manoObra + gastos),
    };
  });

  const categorias: Record<string, number> = {};
  for (const [k, v] of Object.entries(porCategoria)) categorias[k] = round2(v);

  return {
    proyecto: {
      id: entrada.proyecto.id,
      folio: entrada.proyecto.folio ?? null,
      nombre: entrada.proyecto.nombre ?? null,
      estado: entrada.proyecto.estado ?? null,
    },
    moneda: "MXN",
    avance,
    filas,
    precio_venta: precioVenta,
    utilidad: { cotizada: utilidadCot, real: utilidadReal },
    margen_pct: {
      cotizado: precioVenta > 0 ? round1((utilidadCot / precioVenta) * 100) : null,
      real: precioVenta > 0 ? round1((utilidadReal / precioVenta) * 100) : null,
    },
    indirectos_tasa_pct: tasaIndirectos === null ? null : round2(tasaIndirectos * 100),
    otros_gastos_por_categoria: categorias,
    por_equipo: porEquipo,
    del_proyecto: { gastos: round2(gastosDelProyecto) },
    banderas,
  };
}

// ───────────────────────────── Lectura de datos ─────────────────────────────

const TAM_PAGINA = 1000;
const TAM_LOTE_IN = 150;

async function traerTodo<T>(
  armar: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: any }>,
): Promise<T[]> {
  const todo: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await armar(desde, desde + TAM_PAGINA - 1);
    if (error) throw error;
    const filas = data || [];
    todo.push(...filas);
    if (filas.length < TAM_PAGINA) break;
  }
  return todo;
}

function lotes<T>(items: T[], tam = TAM_LOTE_IN): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += tam) out.push(items.slice(i, i + tam));
  return out;
}

async function obtenerProyecto(serviceClient: any, orgId: string, proyectoId: string) {
  if (!UUID_RE.test(String(proyectoId || ""))) {
    throw new ProyectoCostosError(404, "proyecto_no_encontrado", "Proyecto no encontrado.");
  }
  const { data, error } = await serviceClient
    .from("proyectos_pedido")
    .select("id, folio, nombre, estado")
    .eq("id", proyectoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new ProyectoCostosError(404, "proyecto_no_encontrado", "Proyecto no encontrado.");
  return data as { id: string; folio: string; nombre: string; estado: string };
}

export async function leerJornadaHoras(serviceClient: any, orgId: string): Promise<number> {
  const { data, error } = await serviceClient.from("ajustes").select("data").eq("id", orgId).maybeSingle();
  if (error) throw error;
  const j = num(data?.data?.jornada_horas);
  return j > 0 && j <= 24 ? j : JORNADA_HORAS_DEFECTO;
}

export interface MargenProyectoResumen {
  precio_venta: number;
  utilidad_real: number;
  margen_real_pct: number | null;
  parcial: boolean;
  avisos: number;
}

export const MAX_IDS_MARGENES = 50;

export async function cargarEntradasCostosLote(
  serviceClient: any,
  orgId: string,
  proyectoIds: string[],
): Promise<Map<string, EntradaCostos>> {
  const idsValidos = Array.from(
    new Set(
      (proyectoIds || [])
        .map((id) => String(id || "").trim())
        .filter((id) => UUID_RE.test(id)),
    ),
  );
  const resultado = new Map<string, EntradaCostos>();
  if (idsValidos.length === 0) return resultado;

  const proyectos: Array<{ id: string; folio: string; nombre: string; estado: string }> = [];
  for (const lote of lotes(idsValidos)) {
    const { data, error } = await serviceClient
      .from("proyectos_pedido")
      .select("id, folio, nombre, estado")
      .eq("organizacion_id", orgId)
      .in("id", lote);
    if (error) throw error;
    proyectos.push(...(data || []));
  }
  if (proyectos.length === 0) return resultado;

  const validIds = proyectos.map((p) => p.id);

  // Leer equipos, cotizaciones, gastos y jornada en paralelo usando lotes() y traerTodo().
  const [equiposTodos, cotizacionesTodas, gastosTodos, jornada] = await Promise.all([
    (async () => {
      const acc: (EquipoRow & { proyecto_id: string; cotizacion_id?: string | null })[] = [];
      for (const lote of lotes(validIds)) {
        acc.push(...await traerTodo<EquipoRow & { proyecto_id: string; cotizacion_id?: string | null }>((d, h) =>
          serviceClient
            .from("ordenes_trabajo")
            .select("id, proyecto_id, etiqueta, nomenclatura_id, modelo, estado, cotizacion_id, cancelada_el")
            .eq("organizacion_id", orgId)
            .in("proyecto_id", lote)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(d, h)
        ));
      }
      return acc;
    })(),
    (async () => {
      const acc: (CotizacionRow & { proyecto_id: string })[] = [];
      for (const lote of lotes(validIds)) {
        acc.push(...await traerTodo<CotizacionRow & { proyecto_id: string }>((d, h) =>
          serviceClient
            .from("cotizaciones")
            .select("id, proyecto_id, folio, version, cotizacion_padre_id, estado, subtotal, created_at")
            .eq("organizacion_id", orgId)
            .in("proyecto_id", lote)
            .order("id", { ascending: true })
            .range(d, h)
        ));
      }
      return acc;
    })(),
    (async () => {
      const acc: (GastoRow & { proyecto_id: string })[] = [];
      for (const lote of lotes(validIds)) {
        acc.push(...await traerTodo<GastoRow & { proyecto_id: string }>((d, h) =>
          serviceClient
            .from("proyecto_gastos")
            .select("id, proyecto_id, orden_trabajo_id, categoria, monto, anulado")
            .eq("organizacion_id", orgId)
            .in("proyecto_id", lote)
            .order("id", { ascending: true })
            .range(d, h)
        ));
      }
      return acc;
    })(),
    leerJornadaHoras(serviceClient, orgId),
  ]);

  const equiposPorProy = new Map<string, (EquipoRow & { cotizacion_id?: string | null })[]>();
  const ordenAProyecto = new Map<string, string>();
  for (const e of equiposTodos) {
    const pid = String(e.proyecto_id);
    if (!equiposPorProy.has(pid)) equiposPorProy.set(pid, []);
    equiposPorProy.get(pid)!.push(e);
    ordenAProyecto.set(e.id, pid);
  }

  const cotsPorProy = new Map<string, CotizacionRow[]>();
  for (const c of cotizacionesTodas) {
    const pid = String(c.proyecto_id);
    if (!cotsPorProy.has(pid)) cotsPorProy.set(pid, []);
    cotsPorProy.get(pid)!.push(c);
  }

  const gastosPorProy = new Map<string, GastoRow[]>();
  for (const g of gastosTodos) {
    const pid = String(g.proyecto_id);
    if (!gastosPorProy.has(pid)) gastosPorProy.set(pid, []);
    gastosPorProy.get(pid)!.push(g);
  }

  // Presupuestos: recolectar folios PRE-<folio> de cotizaciones contadas y nomenclaturas de equipos.
  const cotContadasPorProy = new Map<string, CotizacionRow[]>();
  const foliosSet = new Set<string>();
  const nomenclaturasSet = new Set<string>();
  for (const p of proyectos) {
    const cotsP = cotsPorProy.get(p.id) || [];
    const { contadas } = cotizacionesContadas(cotsP);
    const contadasIds = new Set(contadas.map((c) => c.id));
    const cotContadas = cotsP.filter((c) => contadasIds.has(c.id));
    cotContadasPorProy.set(p.id, cotContadas);
    for (const c of cotContadas) {
      if (c.folio !== null && c.folio !== undefined) {
        const f = `PRE-${c.folio}`;
        if (f !== "PRE-null") foliosSet.add(f);
      }
    }
    for (const e of equiposPorProy.get(p.id) || []) {
      if (e.nomenclatura_id) nomenclaturasSet.add(e.nomenclatura_id);
    }
  }

  const presMap = new Map<string, any>();
  const consultasPre: Array<{ col: string; valores: string[] }> = [
    { col: "folio", valores: Array.from(foliosSet) },
    { col: "nomenclatura_id", valores: Array.from(nomenclaturasSet) },
  ];
  for (const { col, valores } of consultasPre) {
    for (const lote of lotes(valores)) {
      const { data, error } = await serviceClient
        .from("presupuestos")
        .select("id, folio, nomenclatura_id, datos")
        .eq("organizacion_id", orgId)
        .in(col, lote);
      if (error) throw error;
      for (const pr of data || []) presMap.set(String(pr.id), pr);
    }
  }
  const todosPresupuestos = Array.from(presMap.values());

  const ordenIds = equiposTodos.map((e) => e.id);
  const lineasTodas: LineaRow[] = [];
  const entregasTodas: EntregaRow[] = [];
  const productosTodos: ProductoRow[] = [];
  const tareasTodas: TareaRow[] = [];
  const asignacionesTodas: AsignacionRow[] = [];
  const operariosTodos: OperarioRow[] = [];
  const costosHoraTodos: CostoHoraRow[] = [];

  if (ordenIds.length > 0) {
    for (const lote of lotes(ordenIds)) {
      lineasTodas.push(...await traerTodo<LineaRow>((d, h) =>
        serviceClient
          .from("orden_despiece_lineas")
          .select("id, orden_trabajo_id, material_id, unidad, sin_costo, descripcion")
          .eq("organizacion_id", orgId)
          .in("orden_trabajo_id", lote)
          .order("id", { ascending: true })
          .range(d, h)
      ));
      entregasTodas.push(...await traerTodo<EntregaRow>((d, h) =>
        serviceClient
          .from("orden_despiece_entregas")
          .select("id, orden_trabajo_id, linea_id, tipo, cantidad, anulada, costo_unitario")
          .eq("organizacion_id", orgId)
          .in("orden_trabajo_id", lote)
          .order("id", { ascending: true })
          .range(d, h)
      ));
      tareasTodas.push(...await traerTodo<TareaRow>((d, h) =>
        serviceClient
          .from("plan_tareas")
          .select("id, fecha, estado, inicio_real, fin_real, orden_trabajo_id, descripcion")
          .eq("organizacion_id", orgId)
          .in("orden_trabajo_id", lote)
          .order("id", { ascending: true })
          .range(d, h)
      ));
    }

    const lineaIdsConEntrega = new Set(entregasTodas.map((e) => e.linea_id));
    const materialIds = Array.from(new Set(
      lineasTodas.filter((l) => lineaIdsConEntrega.has(l.id) && l.material_id).map((l) => String(l.material_id)),
    ));
    for (const lote of lotes(materialIds)) {
      const { data, error } = await serviceClient
        .from("productos")
        .select("id, nombre, unidad, costo, ultimo_costo_compra")
        .eq("organizacion_id", orgId)
        .in("id", lote);
      if (error) throw error;
      productosTodos.push(...(data || []));
    }

    for (const lote of lotes(tareasTodas.map((t) => t.id))) {
      asignacionesTodas.push(...await traerTodo<AsignacionRow>((d, h) =>
        serviceClient
          .from("plan_tarea_operarios")
          .select("tarea_id, operario_id, horas")
          .eq("organizacion_id", orgId)
          .in("tarea_id", lote)
          .order("tarea_id", { ascending: true })
          .order("operario_id", { ascending: true })
          .range(d, h)
      ));
    }
  }

  const operarioIds = Array.from(new Set(asignacionesTodas.map((a) => a.operario_id)));
  for (const lote of lotes(operarioIds)) {
    const { data: ops, error: errOps } = await serviceClient
      .from("operarios")
      .select("id, nombre")
      .eq("organizacion_id", orgId)
      .in("id", lote);
    if (errOps) throw errOps;
    operariosTodos.push(...(ops || []));
    const { data: cs, error: errCs } = await serviceClient
      .from("operario_costos_hora")
      .select("operario_id, costo_hora, vigente_desde")
      .eq("organizacion_id", orgId)
      .in("operario_id", lote);
    if (errCs) throw errCs;
    costosHoraTodos.push(...(cs || []));
  }

  // Repartir renglones a cada proyecto
  const lineasPorProy = new Map<string, LineaRow[]>();
  for (const l of lineasTodas) {
    const pid = ordenAProyecto.get(l.orden_trabajo_id);
    if (!pid) continue;
    if (!lineasPorProy.has(pid)) lineasPorProy.set(pid, []);
    lineasPorProy.get(pid)!.push(l);
  }

  const entregasPorProy = new Map<string, EntregaRow[]>();
  for (const e of entregasTodas) {
    const pid = ordenAProyecto.get(e.orden_trabajo_id);
    if (!pid) continue;
    if (!entregasPorProy.has(pid)) entregasPorProy.set(pid, []);
    entregasPorProy.get(pid)!.push(e);
  }

  const tareasPorProy = new Map<string, TareaRow[]>();
  const tareaAProyecto = new Map<string, string>();
  for (const t of tareasTodas) {
    const pid = ordenAProyecto.get(t.orden_trabajo_id);
    if (!pid) continue;
    if (!tareasPorProy.has(pid)) tareasPorProy.set(pid, []);
    tareasPorProy.get(pid)!.push(t);
    tareaAProyecto.set(t.id, pid);
  }

  const asignPorProy = new Map<string, AsignacionRow[]>();
  for (const a of asignacionesTodas) {
    const pid = tareaAProyecto.get(a.tarea_id);
    if (!pid) continue;
    if (!asignPorProy.has(pid)) asignPorProy.set(pid, []);
    asignPorProy.get(pid)!.push(a);
  }

  const productosPorId = new Map<string, ProductoRow>();
  for (const pr of productosTodos) productosPorId.set(String(pr.id), pr);
  const operariosPorId = new Map<string, OperarioRow>();
  for (const op of operariosTodos) operariosPorId.set(String(op.id), op);
  const costosPorOperario = new Map<string, CostoHoraRow[]>();
  for (const ch of costosHoraTodos) {
    const oid = String(ch.operario_id);
    if (!costosPorOperario.has(oid)) costosPorOperario.set(oid, []);
    costosPorOperario.get(oid)!.push(ch);
  }

  for (const p of proyectos) {
    const equiposP = equiposPorProy.get(p.id) || [];
    const cotContadasP = cotContadasPorProy.get(p.id) || [];
    const presupuestosP = resolverPresupuestosDeProyecto(
      cotContadasP.map((c) => ({ id: c.id, folio: c.folio })),
      equiposP.map((e) => ({ cotizacion_id: e.cotizacion_id ?? null, nomenclatura_id: e.nomenclatura_id ?? null })),
      todosPresupuestos,
    ) as PresupuestoRow[];

    const lineasP = lineasPorProy.get(p.id) || [];
    const entregasP = entregasPorProy.get(p.id) || [];
    const lineaIdsConEntregaP = new Set(entregasP.map((e) => e.linea_id));
    const matIdsP = new Set(
      lineasP.filter((l) => lineaIdsConEntregaP.has(l.id) && l.material_id).map((l) => String(l.material_id)),
    );
    const productosP: ProductoRow[] = [];
    for (const mid of matIdsP) {
      const prod = productosPorId.get(mid);
      if (prod) productosP.push(prod);
    }

    const asignP = asignPorProy.get(p.id) || [];
    const opIdsP = new Set(asignP.map((a) => String(a.operario_id)));
    const operariosP: OperarioRow[] = [];
    const costosHoraP: CostoHoraRow[] = [];
    for (const oid of opIdsP) {
      const op = operariosPorId.get(oid);
      if (op) operariosP.push(op);
      const chs = costosPorOperario.get(oid);
      if (chs) costosHoraP.push(...chs);
    }

    resultado.set(p.id, {
      proyecto: p,
      equipos: equiposP,
      cotizaciones: cotsPorProy.get(p.id) || [],
      presupuestos: presupuestosP,
      lineas: lineasP,
      entregas: entregasP,
      productos: productosP,
      tareas: tareasPorProy.get(p.id) || [],
      asignaciones: asignP,
      operarios: operariosP,
      costos_hora: costosHoraP,
      gastos: gastosPorProy.get(p.id) || [],
      jornada_horas: jornada,
    });
  }

  return resultado;
}

export async function cargarEntradaCostos(serviceClient: any, orgId: string, proyectoId: string): Promise<EntradaCostos> {
  const id = String(proyectoId || "").trim();
  const mapa = await cargarEntradasCostosLote(serviceClient, orgId, [id]);
  const entrada = mapa.get(id);
  if (!entrada) {
    throw new ProyectoCostosError(404, "proyecto_no_encontrado", "Proyecto no encontrado.");
  }
  return entrada;
}

/** GET /proyectos/margenes?ids=a,b,c — solo admin y propietario. */
export async function obtenerMargenesProyectosMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; idsRaw?: string | null },
): Promise<{ margenes: Record<string, MargenProyectoResumen> }> {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);

  const idsUnicos = Array.from(
    new Set(
      String(params.idsRaw ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );

  if (idsUnicos.length === 0) {
    return { margenes: {} };
  }
  if (idsUnicos.length > MAX_IDS_MARGENES) {
    throw new ProyectoCostosError(
      400,
      "demasiados_ids",
      `Se permiten máximo ${MAX_IDS_MARGENES} proyectos por consulta.`,
    );
  }

  const entradas = await cargarEntradasCostosLote(serviceClient, params.orgId, idsUnicos);
  const margenes: Record<string, MargenProyectoResumen> = {};
  for (const [pid, entrada] of entradas) {
    const res = calcularCostosProyecto(entrada);
    margenes[pid] = {
      precio_venta: res.precio_venta,
      utilidad_real: res.utilidad.real,
      margen_real_pct: res.margen_pct.real,
      parcial: res.avance.parcial,
      avisos: res.banderas.length,
    };
  }
  return { margenes };
}

/** GET /proyectos/:id/costos — solo admin y propietario. */
export async function obtenerCostosProyectoMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; proyectoId: string },
): Promise<ResultadoCostos> {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  const entrada = await cargarEntradaCostos(serviceClient, params.orgId, params.proyectoId);
  return calcularCostosProyecto(entrada);
}

// ───────────────────────────── Costo por hora de operarios ─────────────────────────────

export async function listarCostosHoraMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  const costos = await traerTodo<any>((d, h) =>
    serviceClient
      .from("operario_costos_hora")
      .select("id, operario_id, costo_hora, vigente_desde, created_at")
      .eq("organizacion_id", params.orgId)
      .order("vigente_desde", { ascending: false })
      .order("id", { ascending: true })
      .range(d, h)
  );
  return { costos: costos.map((c) => ({ ...c, costo_hora: num(c.costo_hora) })) };
}

export async function crearCostoHoraMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; operarioId: string; body: any },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  const { orgId, operarioId } = params;
  const costo = Number(params.body?.costo_hora);
  if (!Number.isFinite(costo) || costo <= 0 || costo > 99_999_999) {
    throw new ProyectoCostosError(400, "costo_hora_invalido", "El costo por hora debe ser un número mayor a 0.");
  }
  if (Math.abs(costo * 100 - Math.round(costo * 100)) > 1e-6) {
    throw new ProyectoCostosError(400, "costo_hora_invalido", "El costo por hora admite máximo 2 decimales.");
  }
  const vigente = params.body?.vigente_desde;
  if (!fechaValida(vigente)) {
    throw new ProyectoCostosError(400, "fecha_invalida", "La fecha 'vigente desde' debe tener formato AAAA-MM-DD y ser real.");
  }
  if (!UUID_RE.test(String(operarioId || ""))) {
    throw new ProyectoCostosError(400, "operario_otra_org", "El operario no existe o es de otra organización.");
  }
  const { data: op, error: errOp } = await serviceClient
    .from("operarios")
    .select("id")
    .eq("id", operarioId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errOp) throw errOp;
  if (!op) throw new ProyectoCostosError(400, "operario_otra_org", "El operario no existe o es de otra organización.");

  const { data, error } = await serviceClient
    .from("operario_costos_hora")
    .insert({
      organizacion_id: orgId,
      operario_id: operarioId,
      costo_hora: round2(costo),
      vigente_desde: vigente,
      creado_por: params.usuarioId ?? null,
    })
    .select("id, operario_id, costo_hora, vigente_desde, created_at")
    .single();
  if (error) {
    if ((error as any).code === "23505") {
      throw new ProyectoCostosError(409, "costo_hora_duplicado", "Ese operario ya tiene un costo por hora con esa fecha de vigencia.");
    }
    throw error;
  }
  return { ...data, costo_hora: num(data.costo_hora) };
}

export async function eliminarCostoHoraMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; id: string },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  if (!UUID_RE.test(String(params.id || ""))) {
    throw new ProyectoCostosError(404, "costo_hora_no_encontrado", "Costo por hora no encontrado.");
  }
  const { data, error } = await serviceClient
    .from("operario_costos_hora")
    .delete()
    .eq("id", params.id)
    .eq("organizacion_id", params.orgId)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new ProyectoCostosError(404, "costo_hora_no_encontrado", "Costo por hora no encontrado.");
  }
  return { ok: true, id: params.id };
}

// ───────────────────────────── Otros gastos del proyecto ─────────────────────────────

const COLUMNAS_GASTO =
  "id, proyecto_id, orden_trabajo_id, categoria, concepto, monto, fecha, factura_proveedor_id, partida_id, anulado, motivo_anulacion, anulado_en, created_at";

export async function listarGastosMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; proyectoId: string },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  await obtenerProyecto(serviceClient, params.orgId, params.proyectoId);
  const gastos = await traerTodo<any>((d, h) =>
    serviceClient
      .from("proyecto_gastos")
      .select(COLUMNAS_GASTO)
      .eq("organizacion_id", params.orgId)
      .eq("proyecto_id", params.proyectoId)
      .order("fecha", { ascending: false })
      .order("id", { ascending: true })
      .range(d, h)
  );
  return { gastos: gastos.map((g) => ({ ...g, monto: num(g.monto) })) };
}

export async function crearGastoMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; proyectoId: string; body: any },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  const { orgId, proyectoId } = params;
  const body = params.body || {};
  const proyecto = await obtenerProyecto(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "cancelado" || proyecto.estado === "fusionado") {
    throw new ProyectoCostosError(409, "proyecto_no_admite_gastos", `No se pueden registrar gastos en un proyecto ${proyecto.estado}.`);
  }

  if (!(CATEGORIAS_GASTO as readonly string[]).includes(body.categoria)) {
    throw new ProyectoCostosError(400, "categoria_invalida", "La categoría debe ser servicio_externo, flete, tramite, viaticos u otro.");
  }
  const concepto = typeof body.concepto === "string" ? body.concepto.trim() : "";
  if (concepto.length < 1 || concepto.length > 200) {
    throw new ProyectoCostosError(400, "concepto_invalido", "El concepto es obligatorio y admite hasta 200 caracteres.");
  }
  const monto = Number(body.monto);
  if (!Number.isFinite(monto) || monto <= 0 || monto > 999_999_999_999.99 || Math.abs(monto * 100 - Math.round(monto * 100)) > 1e-6) {
    throw new ProyectoCostosError(400, "monto_invalido", "El monto (MXN, sin IVA) debe ser mayor a 0 y con máximo 2 decimales.");
  }
  if (!fechaValida(body.fecha)) {
    throw new ProyectoCostosError(400, "fecha_invalida", "La fecha debe tener formato AAAA-MM-DD y ser real.");
  }

  let ordenTrabajoId: string | null = null;
  if (body.orden_trabajo_id) {
    ordenTrabajoId = String(body.orden_trabajo_id);
    let pertenece = false;
    if (UUID_RE.test(ordenTrabajoId)) {
      const { data: eq, error: errEq } = await serviceClient
        .from("ordenes_trabajo")
        .select("id, proyecto_id")
        .eq("id", ordenTrabajoId)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (errEq) throw errEq;
      pertenece = Boolean(eq && eq.proyecto_id === proyectoId);
    }
    if (!pertenece) {
      throw new ProyectoCostosError(400, "equipo_otro_proyecto", "El equipo no pertenece a este proyecto.");
    }
  }

  let facturaId: string | null = null;
  if (body.factura_proveedor_id) {
    facturaId = String(body.factura_proveedor_id);
    let existe = false;
    if (UUID_RE.test(facturaId)) {
      const { data: fa, error: errFa } = await serviceClient
        .from("facturas_proveedor")
        .select("id")
        .eq("id", facturaId)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (errFa) throw errFa;
      existe = Boolean(fa);
    }
    if (!existe) throw new ProyectoCostosError(400, "factura_no_encontrada", "La factura de proveedor no existe en esta organización.");
  }

  let partidaId: string | null = null;
  if (body.partida_id) {
    partidaId = String(body.partida_id);
    let partida: any = null;
    if (UUID_RE.test(partidaId)) {
      const { data: pa, error: errPa } = await serviceClient
        .from("factura_proveedor_partidas")
        .select("id, factura_id")
        .eq("id", partidaId)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (errPa) throw errPa;
      partida = pa;
    }
    if (!partida) throw new ProyectoCostosError(400, "partida_no_encontrada", "La partida de factura no existe en esta organización.");
    if (facturaId && partida.factura_id !== facturaId) {
      throw new ProyectoCostosError(400, "partida_otra_factura", "La partida no pertenece a la factura seleccionada.");
    }
    facturaId = partida.factura_id;

    const { data: recepciones, error: errRec } = await serviceClient
      .from("almacen_recepcion_lineas")
      .select("id")
      .eq("organizacion_id", orgId)
      .eq("partida_id", partidaId)
      .eq("activa", true);
    if (errRec) throw errRec;
    if ((recepciones || []).length > 0) {
      throw new ProyectoCostosError(400, "partida_en_almacen", "Esta partida ya entró a almacén; su costo llega por las entregas");
    }

    const { data: previos, error: errPrev } = await serviceClient
      .from("proyecto_gastos")
      .select("id")
      .eq("organizacion_id", orgId)
      .eq("partida_id", partidaId)
      .eq("anulado", false);
    if (errPrev) throw errPrev;
    if ((previos || []).length > 0) {
      throw new ProyectoCostosError(400, "partida_duplicada", "Esa partida ya está registrada en otro gasto activo.");
    }
  }

  const { data, error } = await serviceClient
    .from("proyecto_gastos")
    .insert({
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      orden_trabajo_id: ordenTrabajoId,
      categoria: body.categoria,
      concepto,
      monto: round2(monto),
      fecha: body.fecha,
      factura_proveedor_id: facturaId,
      partida_id: partidaId,
      creado_por: params.usuarioId ?? null,
    })
    .select(COLUMNAS_GASTO)
    .single();
  if (error) {
    if ((error as any).code === "23505") {
      throw new ProyectoCostosError(400, "partida_duplicada", "Esa partida ya está registrada en otro gasto activo.");
    }
    throw error;
  }
  return { ...data, monto: num(data.monto) };
}

export async function anularGastoMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; gastoId: string; body: any },
) {
  await exigirAdminOPropietario(serviceClient, params.orgId, params.usuarioId);
  const motivo = typeof params.body?.motivo === "string" ? params.body.motivo.trim() : "";
  if (motivo.length < 1 || motivo.length > 300) {
    throw new ProyectoCostosError(400, "motivo_obligatorio", "El motivo de anulación es obligatorio (hasta 300 caracteres).");
  }
  if (!UUID_RE.test(String(params.gastoId || ""))) {
    throw new ProyectoCostosError(404, "gasto_no_encontrado", "Gasto no encontrado.");
  }
  const { data: gasto, error: errG } = await serviceClient
    .from("proyecto_gastos")
    .select("id, anulado")
    .eq("id", params.gastoId)
    .eq("organizacion_id", params.orgId)
    .maybeSingle();
  if (errG) throw errG;
  if (!gasto) throw new ProyectoCostosError(404, "gasto_no_encontrado", "Gasto no encontrado.");
  if (gasto.anulado) throw new ProyectoCostosError(409, "gasto_ya_anulado", "El gasto ya está anulado.");

  const { data, error } = await serviceClient
    .from("proyecto_gastos")
    .update({
      anulado: true,
      motivo_anulacion: motivo,
      anulado_por: params.usuarioId ?? null,
      anulado_en: new Date().toISOString(),
    })
    .eq("id", params.gastoId)
    .eq("organizacion_id", params.orgId)
    .eq("anulado", false)
    .select(COLUMNAS_GASTO);
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new ProyectoCostosError(409, "gasto_ya_anulado", "El gasto ya está anulado.");
  }
  return { ...data[0], monto: num(data[0].monto) };
}

// ───────────────────────────── Captura de horas por operario ─────────────────────────────

/**
 * PUT /produccion/tareas/:id/horas — cualquier usuario puede capturar horas (no son dato sensible).
 * Solo tareas iniciadas (en_proceso, pausada o terminada) y solo operarios asignados a la tarea.
 * `horas: null` borra la captura de ese operario.
 */
export async function capturarHorasTareaMotor(
  serviceClient: any,
  params: { orgId: string; usuarioId?: string | null; tareaId: string; body: any },
) {
  const { orgId, tareaId } = params;
  const lista = params.body?.horas;
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > 50) {
    throw new ProyectoCostosError(400, "horas_invalidas", "Envía la lista de horas por operario (de 1 a 50 renglones).");
  }
  const vistos = new Set<string>();
  const normalizadas: { operario_id: string; horas: number | null }[] = [];
  for (const r of lista) {
    const opId = String(r?.operario_id ?? "");
    if (!UUID_RE.test(opId)) {
      throw new ProyectoCostosError(400, "horas_invalidas", "Cada renglón necesita un operario_id válido.");
    }
    if (vistos.has(opId)) {
      throw new ProyectoCostosError(400, "horas_invalidas", "Un operario aparece más de una vez.");
    }
    vistos.add(opId);
    if (r.horas === null) {
      normalizadas.push({ operario_id: opId, horas: null });
      continue;
    }
    const h = Number(r.horas);
    if (typeof r.horas === "boolean" || r.horas === "" || !Number.isFinite(h) || h <= 0 || h > 24 || Math.abs(h * 100 - Math.round(h * 100)) > 1e-6) {
      throw new ProyectoCostosError(400, "horas_invalidas", "Las horas deben ser mayores a 0 y de máximo 24 (hasta 2 decimales).");
    }
    normalizadas.push({ operario_id: opId, horas: round2(h) });
  }

  if (!UUID_RE.test(String(tareaId || ""))) {
    throw new ProyectoCostosError(404, "tarea_no_encontrada", "Tarea no encontrada.");
  }
  const { data: tarea, error: errT } = await serviceClient
    .from("plan_tareas")
    .select("id, estado, fecha, descripcion, orden_trabajo_id")
    .eq("id", tareaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errT) throw errT;
  if (!tarea) throw new ProyectoCostosError(404, "tarea_no_encontrada", "Tarea no encontrada.");
  if (tarea.estado === "planeada" || tarea.estado === "cancelada") {
    throw new ProyectoCostosError(409, "tarea_sin_iniciar", "Solo se capturan horas de tareas iniciadas (en proceso, pausadas o terminadas).");
  }

  const { data: asignadas, error: errA } = await serviceClient
    .from("plan_tarea_operarios")
    .select("operario_id, horas")
    .eq("organizacion_id", orgId)
    .eq("tarea_id", tareaId);
  if (errA) throw errA;
  const previas = new Map<string, number | null>();
  for (const a of asignadas || []) previas.set(a.operario_id, a.horas === null || a.horas === undefined ? null : num(a.horas));
  for (const n of normalizadas) {
    if (!previas.has(n.operario_id)) {
      throw new ProyectoCostosError(400, "operario_no_asignado", "Uno de los operarios no está asignado a esta tarea.");
    }
  }

  for (const n of normalizadas) {
    const { error } = await serviceClient
      .from("plan_tarea_operarios")
      .update({ horas: n.horas })
      .eq("tarea_id", tareaId)
      .eq("operario_id", n.operario_id)
      .eq("organizacion_id", orgId);
    if (error) throw error;
  }

  const { error: errH } = await serviceClient.from("plan_tareas_historial").insert({
    organizacion_id: orgId,
    tarea_id: tareaId,
    descripcion_tarea: tarea.descripcion ?? null,
    fecha_tarea: tarea.fecha,
    evento: "horas_capturadas",
    detalle: {
      orden_trabajo_id: tarea.orden_trabajo_id ?? null,
      horas: normalizadas.map((n) => ({ operario_id: n.operario_id, horas: n.horas, anterior: previas.get(n.operario_id) ?? null })),
    },
    usuario_id: params.usuarioId ?? null,
  });
  if (errH) throw errH;

  return { ok: true, tarea_id: tareaId, horas: normalizadas };
}

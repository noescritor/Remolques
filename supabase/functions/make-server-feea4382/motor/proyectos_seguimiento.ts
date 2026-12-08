/**
 * Funciones puras de seguimiento de producción y cobranza para Proyectos B1.
 * Sin campos de costo (solo avance operativo, fechas de compromiso y montos de venta/cobro).
 */

export type SituacionProyecto = "sin_equipos" | "por_iniciar" | "en_produccion" | "terminado";

export interface SeguimientoProyecto {
  equipos_por_estado: {
    pendiente: number;
    en_produccion: number;
    terminado: number;
    liberado: number;
  };
  equipos_por_entrar: number;
  avance_produccion: {
    fases_terminadas: number;
    fases_totales: number;
    porcentaje: number | null;
  };
  fecha_compromiso: string | null;
  dias_para_compromiso: number | null;
  atrasado: boolean;
  situacion: SituacionProyecto;
}

export interface ProximaParcialidadResumen {
  fecha: string;
  monto: number;
}

export interface CobranzaMonedaResumen {
  total: number;
  cobrado: number;
  saldo: number;
  saldo_a_favor: number;
  parcialidades_vencidas: number;
  proxima_parcialidad: ProximaParcialidadResumen | null;
  moneda: string;
  alertas?: string[];
}

export type CobranzaProyectoResumen =
  | CobranzaMonedaResumen
  | (Record<string, CobranzaMonedaResumen | string[]> & { alertas?: string[] });

export interface CotizacionCobranzaDetalle {
  cotizacion_id: string;
  folio: string;
  version: number;
  estado: string;
  moneda: string;
  total: number;
  cobrado: number;
  saldo: number;
  saldo_a_favor: number;
  num_cobros: number;
  ultimo_cobro_fecha: string | null;
  parcialidades: Array<{
    parcialidad_id: string;
    numero: number;
    fecha_vencimiento: string;
    monto: number;
    monto_cubierto: number;
    monto_pendiente: number;
    estatus: string;
    nota: string | null;
  }>;
}

function r2(n: unknown): number {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/** Fecha actual (YYYY-MM-DD) en zona horaria America/Mexico_City. */
export function hoyMexicoIso(ahora: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

/** Extrae YYYY-MM-DD válida de una cadena o devuelve null. */
export function extraerFechaIso(val: unknown): string | null {
  if (!val) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(val).trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mes = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mes - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Días enteros desde `hoyIso` hasta `objetivoIso` (negativo = ya pasó). */
export function diasEntreIso(hoyIso: string, objetivoIso: string): number {
  const mh = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hoyIso);
  const mo = /^(\d{4})-(\d{2})-(\d{2})$/.exec(objetivoIso);
  if (!mh || !mo) return 0;
  const msHoy = Date.UTC(Number(mh[1]), Number(mh[2]) - 1, Number(mh[3]));
  const msObj = Date.UTC(Number(mo[1]), Number(mo[2]) - 1, Number(mo[3]));
  return Math.round((msObj - msHoy) / 86400000);
}

export function esEquipoCancelado(eq: any): boolean {
  if (!eq) return true;
  if (eq.cancelada_el) return true;
  const est = String(eq.estado || "").trim().toLowerCase();
  return est === "cancelado" || est === "cancelada";
}

function normalizarEstadoOrden(estado: unknown): "pendiente" | "en_produccion" | "terminado" | "liberado" {
  const s = String(estado || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (s === "liberado") return "liberado";
  if (s === "terminado") return "terminado";
  if (s === "en produccion" || s === "en proceso" || s === "en_produccion" || s === "en_proceso") {
    return "en_produccion";
  }
  return "pendiente";
}

function esCotizacionAprobadaOPagada(estado: unknown): boolean {
  const s = String(estado || "").trim().toLowerCase();
  return s === "aprobada" || s === "pagada";
}

export function calcularSeguimientoProyecto(input: {
  equipos: any[];
  cotizaciones?: any[];
  fasesPrincipalesPorLinea?: Map<string, Array<{ id: string; nombre?: string; orden?: number; grupo?: string }>>;
  ordenFasesPorOrden?: Map<string, Array<{ fase_id: string; estado: string; grupo?: string | null; fase?: { id?: string; grupo?: string | null } | null }>>;
  hoyIso?: string;
}): SeguimientoProyecto {
  const hoyIso = input.hoyIso || hoyMexicoIso();
  const activos = (input.equipos || []).filter((e) => !esEquipoCancelado(e));

  const equipos_por_estado = {
    pendiente: 0,
    en_produccion: 0,
    terminado: 0,
    liberado: 0,
  };
  let equipos_por_entrar = 0;
  let fases_totales = 0;
  let fases_terminadas = 0;
  let maxFechaCompromiso: string | null = null;

  for (const eq of activos) {
    const est = normalizarEstadoOrden(eq.estado);
    equipos_por_estado[est] += 1;

    if (String(eq.etapa || "").trim().toLowerCase() === "por_entrar") {
      equipos_por_entrar += 1;
    }

    const fc = extraerFechaIso(eq.fecha_compromiso);
    if (fc && (!maxFechaCompromiso || fc > maxFechaCompromiso)) {
      maxFechaCompromiso = fc;
    }

    // Avance de fases principales (mismo criterio que el tablero: grupo = 'principal')
    const lineaId = eq.linea_producto_id ? String(eq.linea_producto_id) : null;
    const fasesLinea = lineaId && input.fasesPrincipalesPorLinea ? input.fasesPrincipalesPorLinea.get(lineaId) || [] : [];
    const ofRows = input.ordenFasesPorOrden ? input.ordenFasesPorOrden.get(String(eq.id)) || [] : [];

    if (fasesLinea.length > 0) {
      const estadoPorFase = new Map<string, string>();
      for (const ofr of ofRows) {
        estadoPorFase.set(String(ofr.fase_id), String(ofr.estado || "pendiente"));
      }
      fases_totales += fasesLinea.length;
      for (const fl of fasesLinea) {
        if (estadoPorFase.get(String(fl.id)) === "terminada") {
          fases_terminadas += 1;
        }
      }
    } else if (ofRows.length > 0) {
      const principales = ofRows.filter((ofr) => {
        const g = String(ofr.fase?.grupo ?? ofr.grupo ?? "principal").trim().toLowerCase();
        return g === "principal" || g === "";
      });
      fases_totales += principales.length;
      fases_terminadas += principales.filter((ofr) => ofr.estado === "terminada").length;
    }
  }

  // Fallback fecha compromiso: fecha_entrega de la cotización aprobada/pagada más reciente
  let fecha_compromiso = maxFechaCompromiso;
  if (!fecha_compromiso && Array.isArray(input.cotizaciones) && input.cotizaciones.length > 0) {
    const aprobadas = input.cotizaciones
      .filter((c) => esCotizacionAprobadaOPagada(c.estado) && extraerFechaIso(c.fecha_entrega))
      .sort((a, b) => {
        const va = Number(a.version || 0);
        const vb = Number(b.version || 0);
        if (vb !== va) return vb - va;
        const fa = String(a.updated_at || a.created_at || "");
        const fb = String(b.updated_at || b.created_at || "");
        return fb.localeCompare(fa);
      });
    if (aprobadas.length > 0) {
      fecha_compromiso = extraerFechaIso(aprobadas[0].fecha_entrega);
    }
  }

  // Situación
  let situacion: SituacionProyecto;
  if (activos.length === 0) {
    situacion = "sin_equipos";
  } else if (equipos_por_entrar === activos.length) {
    situacion = "por_iniciar";
  } else if (equipos_por_estado.terminado + equipos_por_estado.liberado === activos.length) {
    situacion = "terminado";
  } else {
    situacion = "en_produccion";
  }

  const dias_para_compromiso = fecha_compromiso ? diasEntreIso(hoyIso, fecha_compromiso) : null;
  const atrasado = Boolean(
    fecha_compromiso && dias_para_compromiso !== null && dias_para_compromiso < 0 && situacion !== "terminado",
  );

  return {
    equipos_por_estado,
    equipos_por_entrar,
    avance_produccion: {
      fases_terminadas,
      fases_totales,
      porcentaje: fases_totales > 0 ? Math.round((fases_terminadas / fases_totales) * 100) : null,
    },
    fecha_compromiso,
    dias_para_compromiso,
    atrasado,
    situacion,
  };
}

/**
 * Selecciona una sola versión aprobada/pagada por cada cotización raíz (la más reciente).
 * Si hay 2+ versiones aprobadas/pagadas de la misma raíz, emite alerta `versiones_aprobadas_duplicadas`.
 */
export function seleccionarCotizacionesVigentesPorRaiz(cotizaciones: any[]): {
  elegidas: any[];
  alertas: string[];
} {
  // cotizacion_padre_id apunta a la versión ANTERIOR (CotizacionEditor), no a la original:
  // hay que subir por la cadena hasta la raíz. Si el padre no está en la lista, ese padre es la raíz.
  const porId = new Map<string, any>();
  for (const c of cotizaciones || []) porId.set(String(c.id), c);
  const raizDe = (c: any): string => {
    let actual = c;
    const visto = new Set<string>([String(c.id)]);
    while (actual.cotizacion_padre_id) {
      const padreId = String(actual.cotizacion_padre_id);
      const padre = porId.get(padreId);
      if (!padre) return padreId;
      if (visto.has(padreId)) break;
      visto.add(padreId);
      actual = padre;
    }
    return String(actual.id);
  };

  const porRaiz = new Map<string, any[]>();
  for (const c of cotizaciones || []) {
    if (!esCotizacionAprobadaOPagada(c.estado)) continue;
    const raiz = raizDe(c);
    if (!porRaiz.has(raiz)) porRaiz.set(raiz, []);
    porRaiz.get(raiz)!.push(c);
  }

  const elegidas: any[] = [];
  const alertasSet = new Set<string>();

  for (const grupo of porRaiz.values()) {
    if (grupo.length > 1) {
      alertasSet.add("versiones_aprobadas_duplicadas");
    }
    const ordenado = [...grupo].sort((a, b) => {
      const va = Number(a.version || 0);
      const vb = Number(b.version || 0);
      if (vb !== va) return vb - va;
      const fa = String(a.updated_at || a.created_at || "");
      const fb = String(b.updated_at || b.created_at || "");
      if (fb !== fa) return fb.localeCompare(fa);
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
    elegidas.push(ordenado[0]);
  }

  return { elegidas, alertas: Array.from(alertasSet) };
}

export function calcularCobranzaProyecto(input: {
  cotizaciones: any[];
  cobranzaPorCotId: Map<string, any>;
  parcialidadesPorCotId?: Map<string, any[]>;
  hoyIso?: string;
}): {
  cobranza: CobranzaProyectoResumen;
  detalle: CotizacionCobranzaDetalle[];
  alertas: string[];
  tieneSaldo: boolean;
} {
  const hoyIso = input.hoyIso || hoyMexicoIso();
  const { elegidas, alertas } = seleccionarCotizacionesVigentesPorRaiz(input.cotizaciones || []);

  const detalle: CotizacionCobranzaDetalle[] = [];
  const porMoneda = new Map<
    string,
    {
      total: number;
      cobrado: number;
      saldo: number;
      saldo_a_favor: number;
      parcialidades_vencidas: number;
      proxima_parcialidad: ProximaParcialidadResumen | null;
    }
  >();

  for (const cot of elegidas) {
    const cid = String(cot.id);
    const cob = input.cobranzaPorCotId.get(cid);
    const moneda = String(cot.moneda || cob?.moneda || "MXN").trim().toUpperCase() || "MXN";
    const total = r2(cob ? cob.total : cot.total);
    const cobrado = r2(cob ? cob.cobrado : 0);
    const saldo = r2(cob ? cob.saldo : total);
    const saldo_a_favor = r2(cob ? cob.saldo_a_favor : 0);
    const parcsRaw = (input.parcialidadesPorCotId?.get(cid) || []).map((p: any) => ({
      parcialidad_id: String(p.parcialidad_id || p.id || ""),
      numero: Number(p.numero || 0),
      fecha_vencimiento: extraerFechaIso(p.fecha_vencimiento) || String(p.fecha_vencimiento || ""),
      monto: r2(p.monto),
      monto_cubierto: r2(p.monto_cubierto),
      monto_pendiente: r2(p.monto_pendiente),
      estatus: String(p.estatus || "pendiente"),
      nota: p.nota ? String(p.nota) : null,
    }));

    detalle.push({
      cotizacion_id: cid,
      folio: String(cot.folio || cob?.folio || "Sin folio"),
      version: Number(cot.version || 1),
      estado: String(cot.estado || cob?.estado || "Aprobada"),
      moneda,
      total,
      cobrado,
      saldo,
      saldo_a_favor,
      num_cobros: Number(cob?.num_cobros || 0),
      ultimo_cobro_fecha: cob?.ultimo_cobro_fecha ? extraerFechaIso(cob.ultimo_cobro_fecha) : null,
      parcialidades: parcsRaw,
    });

    if (!porMoneda.has(moneda)) {
      porMoneda.set(moneda, {
        total: 0,
        cobrado: 0,
        saldo: 0,
        saldo_a_favor: 0,
        parcialidades_vencidas: 0,
        proxima_parcialidad: null,
      });
    }
    const acc = porMoneda.get(moneda)!;
    acc.total = r2(acc.total + total);
    acc.cobrado = r2(acc.cobrado + cobrado);
    acc.saldo = r2(acc.saldo + saldo);
    acc.saldo_a_favor = r2(acc.saldo_a_favor + saldo_a_favor);

    for (const p of parcsRaw) {
      if (p.monto_pendiente <= 0.005) continue;
      const esVencida = p.estatus === "vencida" || (p.fecha_vencimiento && p.fecha_vencimiento < hoyIso);
      if (esVencida) {
        acc.parcialidades_vencidas += 1;
      } else if (p.fecha_vencimiento) {
        if (!acc.proxima_parcialidad || p.fecha_vencimiento < acc.proxima_parcialidad.fecha) {
          acc.proxima_parcialidad = { fecha: p.fecha_vencimiento, monto: p.monto_pendiente };
        }
      }
    }
  }

  const monedas = Array.from(porMoneda.keys());
  let tieneSaldo = false;
  for (const acc of porMoneda.values()) {
    if (acc.saldo > 0.005) tieneSaldo = true;
  }

  if (monedas.length <= 1) {
    const mon = monedas[0] || "MXN";
    const acc = porMoneda.get(mon) || {
      total: 0,
      cobrado: 0,
      saldo: 0,
      saldo_a_favor: 0,
      parcialidades_vencidas: 0,
      proxima_parcialidad: null,
    };
    const cobranza: CobranzaMonedaResumen = {
      ...acc,
      moneda: mon,
      ...(alertas.length > 0 ? { alertas } : {}),
    };
    return { cobranza, detalle, alertas, tieneSaldo };
  }

  // Múltiples monedas: no mezclarlas en una sola suma; regresar objeto indexado por moneda
  const multi: Record<string, any> = {};
  for (const mon of monedas.sort()) {
    multi[mon] = { ...porMoneda.get(mon)!, moneda: mon };
  }
  if (alertas.length > 0) multi.alertas = alertas;
  return { cobranza: multi, detalle, alertas, tieneSaldo };
}

/** Construye la línea de tiempo de fases principales para un equipo individual en Resumen. */
export function construirFasesPrincipalesEquipo(
  fasesLinea: Array<{ id: string; nombre: string; orden: number; grupo?: string }>,
  ordenFases: Array<{ fase_id: string; estado: string; fecha_fin?: string | null; fase?: { id?: string; nombre?: string; orden?: number; grupo?: string } | null }>,
): Array<{ id: string; nombre: string; orden: number; estado: string; fecha_fin: string | null }> {
  if (fasesLinea.length > 0) {
    const mapa = new Map<string, { estado: string; fecha_fin: string | null }>();
    for (const ofr of ordenFases || []) {
      mapa.set(String(ofr.fase_id), {
        estado: String(ofr.estado || "pendiente"),
        fecha_fin: ofr.fecha_fin ? extraerFechaIso(ofr.fecha_fin) : null,
      });
    }
    return [...fasesLinea]
      .sort((a, b) => Number(a.orden || 0) - Number(b.orden || 0))
      .map((f) => {
        const est = mapa.get(String(f.id));
        return {
          id: String(f.id),
          nombre: String(f.nombre || ""),
          orden: Number(f.orden || 0),
          estado: est?.estado || "pendiente",
          fecha_fin: est?.fecha_fin || null,
        };
      });
  }

  return (ordenFases || [])
    .filter((ofr) => {
      const g = String(ofr.fase?.grupo ?? "principal").trim().toLowerCase();
      return g === "principal" || g === "";
    })
    .sort((a, b) => Number(a.fase?.orden ?? 999) - Number(b.fase?.orden ?? 999))
    .map((ofr) => ({
      id: String(ofr.fase_id),
      nombre: String(ofr.fase?.nombre || ""),
      orden: Number(ofr.fase?.orden ?? 0),
      estado: String(ofr.estado || "pendiente"),
      fecha_fin: ofr.fecha_fin ? extraerFechaIso(ofr.fecha_fin) : null,
    }));
}

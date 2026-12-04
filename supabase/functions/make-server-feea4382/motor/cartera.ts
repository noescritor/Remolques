import type { SupabaseClient } from "npm:@supabase/supabase-js";
import { hoyMexicoIso } from "./cobros.ts";

export type BucketAntiguedad = "por_vencer" | "1_30" | "31_60" | "61_90" | "91_mas";
export type MedioSeguimiento = "llamada" | "whatsapp" | "correo" | "visita" | "otro";
export type ResultadoSeguimiento =
  | "sin_respuesta"
  | "contactado"
  | "promesa_pago"
  | "solicita_prorroga"
  | "rechaza_pago"
  | "pagado"
  | "otro";
export type EstadoPromesa = "vigente" | "cumplida" | "incumplida";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i;

export function esFechaCalendarioValida(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function esFechaContactoValida(raw: string): boolean {
  const s = raw.trim();
  if (DATE_RE.test(s)) return esFechaCalendarioValida(s);
  if (!ISO_DATETIME_RE.test(s)) return false;
  if (!esFechaCalendarioValida(s.slice(0, 10))) return false;
  const d = new Date(s);
  return !Number.isNaN(d.getTime());
}

export class CarteraError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

function redondear2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

export function fechaIsoMexico(raw: string): string {
  if (DATE_RE.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(d);
}

export function diferenciaDiasIso(fechaMayorIso: string, fechaMenorIso: string): number {
  const [y1, m1, d1] = fechaMayorIso.slice(0, 10).split("-").map(Number);
  const [y2, m2, d2] = fechaMenorIso.slice(0, 10).split("-").map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t1 - t2) / 86400000);
}

export function estadoPromesa(
  promesa: { fecha_contacto: string; promesa_fecha: string; promesa_monto: number },
  cobrosVigentesCliente: ReadonlyArray<{ monto: number; fecha: string; estado?: string | null }>,
  hoy: string,
): EstadoPromesa {
  const inicioIso = fechaIsoMexico(promesa.fecha_contacto);
  const finIso = promesa.promesa_fecha.slice(0, 10);
  const meta = redondear2(Number(promesa.promesa_monto) || 0);

  let pagado = 0;
  for (const c of cobrosVigentesCliente) {
    if (c.estado === "anulado") continue;
    const f = String(c.fecha).slice(0, 10);
    if (f >= inicioIso && f <= finIso) {
      const m = Number(c.monto);
      if (Number.isFinite(m) && m > 0) pagado = redondear2(pagado + m);
    }
  }
  if (pagado >= meta - 0.005) return "cumplida";
  if (finIso >= hoy) return "vigente";
  return "incumplida";
}

export function diasSinContacto(ultimoContactoFecha: string | null, hoy: string): number | null {
  if (!ultimoContactoFecha) return null;
  return Math.max(0, diferenciaDiasIso(hoy, fechaIsoMexico(ultimoContactoFecha)));
}

export function mapearErrorRpcCobranza(err: unknown): CarteraError {
  const code = (err as { code?: string })?.code;
  const msg = String((err as { message?: string })?.message || err || "Error inesperado en cobranza");

  if (msg.includes("cliente_no_encontrado")) {
    return new CarteraError(404, "cliente_no_encontrado", msg);
  }
  if (msg.includes("seguimiento_no_encontrado")) {
    return new CarteraError(404, "seguimiento_no_encontrado", msg);
  }
  if (
    msg.includes("cliente_requerido") ||
    msg.includes("medio_invalido") ||
    msg.includes("resultado_invalido") ||
    msg.includes("promesa_incompleta") ||
    msg.includes("fecha_contacto_futura") ||
    msg.includes("cotizacion_no_pertenece_cliente") ||
    msg.includes("orden_no_pertenece_cliente") ||
    msg.includes("motivo_requerido") ||
    msg.includes("org_requerida") ||
    msg.includes("uuid_invalido") ||
    msg.includes("monto_invalido") ||
    msg.includes("fecha_invalida")
  ) {
    const codigo = msg.split(":")[0]?.trim() || "validacion_cobranza";
    return new CarteraError(400, codigo, msg);
  }
  if (code === "22007" || code === "22008") {
    return new CarteraError(400, "fecha_invalida", "Una de las fechas enviadas no es válida.");
  }
  if (code === "22P02") {
    return new CarteraError(400, "parametro_invalido", "Uno de los parámetros enviados tiene un formato inválido.");
  }
  return new CarteraError(500, "error_interno", msg);
}

async function paginarTabla<T>(
  buildQuery: (from: number, to: number) => Promise<{ data: unknown[] | null; error: unknown }>,
): Promise<T[]> {
  const pageSize = 1000;
  let offset = 0;
  const out: T[] = [];
  while (true) {
    const { data, error } = await buildQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    const chunk = (data || []) as T[];
    out.push(...chunk);
    if (chunk.length < pageSize) break;
    offset += pageSize;
  }
  return out;
}

export async function listarCarteraCotizacionesPaginado(
  supabase: SupabaseClient,
  orgId: string,
  clienteId?: string,
) {
  return await paginarTabla<Record<string, unknown>>(async (from, to) => {
    let q = supabase
      .from("v_cartera_cotizacion")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("cotizacion_id", { ascending: true })
      .range(from, to);
    if (clienteId) q = q.eq("cliente_id", clienteId);
    return await q;
  });
}

export async function listarCarteraParcialidadesPaginado(
  supabase: SupabaseClient,
  orgId: string,
  clienteId?: string,
) {
  return await paginarTabla<Record<string, unknown>>(async (from, to) => {
    let q = supabase
      .from("v_cartera_parcialidades")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("fecha_vencimiento", { ascending: true })
      .order("numero", { ascending: true })
      .order("parcialidad_id", { ascending: true })
      .range(from, to);
    if (clienteId) q = q.eq("cliente_id", clienteId);
    return await q;
  });
}

export async function listarSeguimientosPaginado(
  supabase: SupabaseClient,
  orgId: string,
  clienteId?: string,
) {
  return await paginarTabla<Record<string, unknown>>(async (from, to) => {
    let q = supabase
      .from("cobranza_seguimientos")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("fecha_contacto", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (clienteId) q = q.eq("cliente_id", clienteId);
    return await q;
  });
}

async function listarClientesBasicoPaginado(supabase: SupabaseClient, orgId: string, clienteId?: string) {
  return await paginarTabla<{
    id: string;
    nombre_razon_social?: string | null;
    nombre_contacto?: string | null;
    telefono?: string | null;
    correo?: string | null;
  }>(async (from, to) => {
    let q = supabase
      .from("clientes")
      .select("id, nombre_razon_social, nombre_contacto, telefono, correo")
      .eq("organizacion_id", orgId)
      .order("id", { ascending: true })
      .range(from, to);
    if (clienteId) q = q.eq("id", clienteId);
    return await q;
  });
}

async function listarCotizacionesDeClientesPaginado(
  supabase: SupabaseClient,
  orgId: string,
  clienteIds: string[],
) {
  const out: Array<{ id: string; cliente_id: string }> = [];
  const unique = Array.from(new Set(clienteIds.filter(Boolean)));
  const chunkSize = 200;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const slice = unique.slice(i, i + chunkSize);
    const rows = await paginarTabla<{ id: string; cliente_id: string | null }>(async (from, to) => {
      let q = supabase
        .from("cotizaciones")
        .select("id, cliente_id")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to);
      if (slice.length === 1) {
        q = q.eq("cliente_id", slice[0]);
      } else {
        q = q.in("cliente_id", slice);
      }
      return await q;
    });
    for (const r of rows) {
      if (r.id && r.cliente_id) {
        out.push({ id: String(r.id), cliente_id: String(r.cliente_id) });
      }
    }
  }
  return out;
}

async function listarPagosVigentesPorCotizacionesPaginado(
  supabase: SupabaseClient,
  orgId: string,
  cotizacionIds: string[],
) {
  const out: Array<{ id: string; cotizacion_id: string; monto: number; fecha: string; estado?: string }> = [];
  const unique = Array.from(new Set(cotizacionIds.filter(Boolean)));
  const chunkSize = 200;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const slice = unique.slice(i, i + chunkSize);
    const rows = await paginarTabla<{ id: string; cotizacion_id: string; monto: number; fecha: string; estado?: string }>(
      async (from, to) => {
        return await supabase
          .from("pagos")
          .select("id, cotizacion_id, monto, fecha, estado, created_at")
          .eq("organizacion_id", orgId)
          .neq("estado", "anulado")
          .in("cotizacion_id", slice)
          .order("fecha", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to);
      },
    );
    out.push(...rows);
  }
  return out;
}

async function contarCotizacionesSinCliente(supabase: SupabaseClient, orgId: string): Promise<number> {
  const rows = await paginarTabla<{ id: string; cliente_id?: string | null }>(async (from, to) => {
    let q = supabase
      .from("cotizaciones")
      .select("id, cliente_id")
      .eq("organizacion_id", orgId)
      .eq("estado", "Aprobada")
      .order("id", { ascending: true })
      .range(from, to);
    if (typeof (q as unknown as { is?: unknown }).is === "function") {
      q = (q as unknown as { is: (col: string, val: null) => typeof q }).is("cliente_id", null);
    }
    return await q;
  });
  return rows.filter((r) => r.cliente_id === null || r.cliente_id === undefined || r.cliente_id === "").length;
}

export async function obtenerResumenCartera(supabase: SupabaseClient, orgId: string) {
  const [filas, cotizacionesSinCliente] = await Promise.all([
    paginarTabla<{ cotizacion_id: string; cliente_id: string | null; vencido: number; saldo: number }>(
      async (from, to) => {
        return await supabase
          .from("v_cartera_cotizacion")
          .select("cotizacion_id, cliente_id, vencido, saldo")
          .eq("organizacion_id", orgId)
          .order("cotizacion_id", { ascending: true })
          .range(from, to);
      },
    ),
    contarCotizacionesSinCliente(supabase, orgId),
  ]);

  const vencidoPorCliente = new Map<string, number>();
  let totalSaldo = 0;
  let totalVencido = 0;
  for (const row of filas) {
    const saldo = redondear2(Number(row.saldo) || 0);
    if (saldo <= 0.005 || !row.cliente_id) continue;
    const cliId = String(row.cliente_id);
    const v = redondear2(Number(row.vencido) || 0);
    totalSaldo = redondear2(totalSaldo + saldo);
    totalVencido = redondear2(totalVencido + v);
    vencidoPorCliente.set(cliId, redondear2((vencidoPorCliente.get(cliId) || 0) + v));
  }

  let clientesConVencido = 0;
  for (const v of vencidoPorCliente.values()) {
    if (v > 0.005) clientesConVencido += 1;
  }

  return {
    clientes_con_vencido: clientesConVencido,
    total_vencido: totalVencido,
    total_saldo: totalSaldo,
    cotizaciones_sin_cliente: cotizacionesSinCliente,
  };
}

export async function obtenerCartera(
  supabase: SupabaseClient,
  orgId: string,
  filters: { soloVencidos?: boolean; q?: string; bucket?: string } = {},
  hoyOverride?: string,
) {
  const hoy = hoyOverride || hoyMexicoIso();
  const [filasCot, clientesRows, seguimientosRows, cotizacionesSinCliente] = await Promise.all([
    listarCarteraCotizacionesPaginado(supabase, orgId),
    listarClientesBasicoPaginado(supabase, orgId),
    listarSeguimientosPaginado(supabase, orgId),
    contarCotizacionesSinCliente(supabase, orgId),
  ]);

  const clientesInfo = new Map(clientesRows.map((c) => [c.id, c]));

  const porCliente = new Map<string, Record<string, unknown>>();
  for (const row of filasCot) {
    const saldo = redondear2(Number(row.saldo) || 0);
    if (saldo <= 0.005) continue;
    if (!row.cliente_id) continue;
    const cliId = String(row.cliente_id);
    let acc = porCliente.get(cliId);
    if (!acc) {
      const info = clientesInfo.get(cliId);
      acc = {
        cliente_id: cliId,
        cliente_nombre: info?.nombre_razon_social || "Cliente sin nombre",
        nombre_contacto: info?.nombre_contacto ?? null,
        telefono: info?.telefono ?? null,
        correo: info?.correo ?? null,
        saldo_total: 0,
        vencido: 0,
        por_vencer: 0,
        sin_fecha: 0,
        bucket_1_30: 0,
        bucket_31_60: 0,
        bucket_61_90: 0,
        bucket_91_mas: 0,
        cotizaciones_count: 0,
        tiene_anomalia_plan: false,
        parcialidad_mas_vieja: null as string | null,
        ultimo_contacto_fecha: null as string | null,
        ultimo_contacto_resultado: null as string | null,
        dias_sin_contacto: null as number | null,
        promesa_activa: null as Record<string, unknown> | null,
        tiene_promesa_incumplida: false,
        proxima_accion: null as string | null,
        proxima_accion_fecha: null as string | null,
      };
      porCliente.set(cliId, acc);
    }
    acc.saldo_total = redondear2(Number(acc.saldo_total) + saldo);
    acc.vencido = redondear2(Number(acc.vencido) + (Number(row.vencido) || 0));
    acc.por_vencer = redondear2(Number(acc.por_vencer) + (Number(row.por_vencer) || 0));
    acc.sin_fecha = redondear2(Number(acc.sin_fecha) + (Number(row.sin_fecha) || 0));
    acc.bucket_1_30 = redondear2(Number(acc.bucket_1_30) + (Number(row.bucket_1_30) || 0));
    acc.bucket_31_60 = redondear2(Number(acc.bucket_31_60) + (Number(row.bucket_31_60) || 0));
    acc.bucket_61_90 = redondear2(Number(acc.bucket_61_90) + (Number(row.bucket_61_90) || 0));
    acc.bucket_91_mas = redondear2(Number(acc.bucket_91_mas) + (Number(row.bucket_91_mas) || 0));
    acc.cotizaciones_count = Number(acc.cotizaciones_count) + 1;
    if (row.anomalia_plan_excede_saldo) acc.tiene_anomalia_plan = true;
    if (row.parcialidad_mas_vieja) {
      const pmv = String(row.parcialidad_mas_vieja).slice(0, 10);
      if (!acc.parcialidad_mas_vieja || pmv < String(acc.parcialidad_mas_vieja)) {
        acc.parcialidad_mas_vieja = pmv;
      }
    }
  }

  const segsPorCliente = new Map<string, Array<Record<string, unknown>>>();
  for (const s of seguimientosRows) {
    if (s.estado === "anulado") continue;
    const cliId = String(s.cliente_id);
    const arr = segsPorCliente.get(cliId) || [];
    arr.push(s);
    segsPorCliente.set(cliId, arr);
  }

  // Solo consultamos cotizaciones (incluyendo ya liquidadas) y pagos para clientes con promesa activa
  const clientesConPromesa: string[] = [];
  for (const cliId of porCliente.keys()) {
    const segs = segsPorCliente.get(cliId) || [];
    const tienePromesa = segs.some(
      (s) => s.resultado === "promesa_pago" && s.promesa_fecha && Number(s.promesa_monto) > 0,
    );
    if (tienePromesa) clientesConPromesa.push(cliId);
  }

  const cobrosPorCliente = new Map<string, Array<{ monto: number; fecha: string; estado?: string }>>();
  if (clientesConPromesa.length > 0) {
    const clientesConPromesaSet = new Set(clientesConPromesa);
    const cotToCliente = new Map<string, string>();
    for (const row of filasCot) {
      if (row.cotizacion_id && row.cliente_id && clientesConPromesaSet.has(String(row.cliente_id))) {
        cotToCliente.set(String(row.cotizacion_id), String(row.cliente_id));
      }
    }
    const todasCotsPromesa = await listarCotizacionesDeClientesPaginado(supabase, orgId, clientesConPromesa);
    for (const c of todasCotsPromesa) {
      cotToCliente.set(c.id, c.cliente_id);
    }

    const cotIdsPromesa = Array.from(cotToCliente.keys());
    if (cotIdsPromesa.length > 0) {
      const pagosVigentes = await listarPagosVigentesPorCotizacionesPaginado(supabase, orgId, cotIdsPromesa);
      for (const p of pagosVigentes) {
        const cliId = cotToCliente.get(p.cotizacion_id);
        if (!cliId) continue;
        const arr = cobrosPorCliente.get(cliId) || [];
        arr.push(p);
        cobrosPorCliente.set(cliId, arr);
      }
    }
  }

  let promesasVigentes = 0;
  let promesasIncumplidas = 0;

  for (const [cliId, cli] of porCliente.entries()) {
    const segs = segsPorCliente.get(cliId) || [];
    const ultimo = segs[0];
    if (ultimo) {
      cli.ultimo_contacto_fecha = String(ultimo.fecha_contacto);
      cli.ultimo_contacto_resultado = String(ultimo.resultado);
      cli.dias_sin_contacto = diasSinContacto(String(ultimo.fecha_contacto), hoy);
      cli.proxima_accion = ultimo.proxima_accion ?? null;
      cli.proxima_accion_fecha = ultimo.proxima_accion_fecha ? String(ultimo.proxima_accion_fecha).slice(0, 10) : null;
    }

    const segPromesa = segs.find(
      (s) => s.resultado === "promesa_pago" && s.promesa_fecha && Number(s.promesa_monto) > 0,
    );
    if (segPromesa) {
      const est = estadoPromesa(
        {
          fecha_contacto: String(segPromesa.fecha_contacto),
          promesa_fecha: String(segPromesa.promesa_fecha),
          promesa_monto: Number(segPromesa.promesa_monto),
        },
        cobrosPorCliente.get(cliId) || [],
        hoy,
      );
      cli.promesa_activa = {
        seguimiento_id: String(segPromesa.id),
        fecha_contacto: String(segPromesa.fecha_contacto),
        promesa_fecha: String(segPromesa.promesa_fecha).slice(0, 10),
        promesa_monto: redondear2(Number(segPromesa.promesa_monto)),
        estatus: est,
      };
      if (est === "vigente") promesasVigentes += 1;
      if (est === "incumplida") {
        promesasIncumplidas += 1;
        cli.tiene_promesa_incumplida = true;
      }
    }
  }

  const todosClientes = Array.from(porCliente.values()).sort((a, b) => {
    const dv = Number(b.vencido) - Number(a.vencido);
    if (dv !== 0) return dv;
    const ds = Number(b.saldo_total) - Number(a.saldo_total);
    if (ds !== 0) return ds;
    const dn = String(a.cliente_nombre).localeCompare(String(b.cliente_nombre), "es");
    if (dn !== 0) return dn;
    return String(a.cliente_id).localeCompare(String(b.cliente_id));
  });

  const resumen = {
    total_saldo: redondear2(todosClientes.reduce((s, c) => s + Number(c.saldo_total), 0)),
    total_vencido: redondear2(todosClientes.reduce((s, c) => s + Number(c.vencido), 0)),
    bucket_1_30: redondear2(todosClientes.reduce((s, c) => s + Number(c.bucket_1_30), 0)),
    bucket_31_60: redondear2(todosClientes.reduce((s, c) => s + Number(c.bucket_31_60), 0)),
    bucket_61_90: redondear2(todosClientes.reduce((s, c) => s + Number(c.bucket_61_90), 0)),
    bucket_91_mas: redondear2(todosClientes.reduce((s, c) => s + Number(c.bucket_91_mas), 0)),
    por_vencer: redondear2(todosClientes.reduce((s, c) => s + Number(c.por_vencer), 0)),
    sin_fecha: redondear2(todosClientes.reduce((s, c) => s + Number(c.sin_fecha), 0)),
    clientes_con_vencido: todosClientes.filter((c) => Number(c.vencido) > 0.005).length,
    promesas_vigentes: promesasVigentes,
    promesas_incumplidas: promesasIncumplidas,
    cotizaciones_sin_cliente: cotizacionesSinCliente,
  };

  let filtrados = todosClientes;
  if (filters.soloVencidos) {
    filtrados = filtrados.filter((c) => Number(c.vencido) > 0.005);
  }
  if (filters.q && filters.q.trim()) {
    const needle = filters.q.trim().toLowerCase();
    filtrados = filtrados.filter((c) => String(c.cliente_nombre).toLowerCase().includes(needle));
  }
  if (filters.bucket) {
    const b = filters.bucket;
    if (b === "1_30") filtrados = filtrados.filter((c) => Number(c.bucket_1_30) > 0.005);
    else if (b === "31_60") filtrados = filtrados.filter((c) => Number(c.bucket_31_60) > 0.005);
    else if (b === "61_90") filtrados = filtrados.filter((c) => Number(c.bucket_61_90) > 0.005);
    else if (b === "91_mas") filtrados = filtrados.filter((c) => Number(c.bucket_91_mas) > 0.005);
    else if (b === "por_vencer") filtrados = filtrados.filter((c) => Number(c.por_vencer) > 0.005);
    else if (b === "sin_fecha") filtrados = filtrados.filter((c) => Number(c.sin_fecha) > 0.005);
  }

  return { fecha_corte: hoy, resumen, clientes: filtrados };
}

export async function obtenerCarteraCliente(
  supabase: SupabaseClient,
  orgId: string,
  clienteId: string,
  hoyOverride?: string,
) {
  const hoy = hoyOverride || hoyMexicoIso();
  const [clientesRows, filasCot, parcialidades, seguimientos] = await Promise.all([
    listarClientesBasicoPaginado(supabase, orgId, clienteId),
    listarCarteraCotizacionesPaginado(supabase, orgId, clienteId),
    listarCarteraParcialidadesPaginado(supabase, orgId, clienteId),
    listarSeguimientosPaginado(supabase, orgId, clienteId),
  ]);

  const cliente = clientesRows[0];
  if (!cliente) {
    throw new CarteraError(404, "cliente_no_encontrado", "Cliente no encontrado en tu organización.");
  }

  const cotIds = filasCot.map((c) => String(c.cotizacion_id));
  const tienePromesaVigente = seguimientos.some(
    (s) => s.estado !== "anulado" && s.resultado === "promesa_pago" && s.promesa_fecha && Number(s.promesa_monto) > 0,
  );

  let cobrosCli: Array<{ id: string; cotizacion_id: string; monto: number; fecha: string; estado?: string }> = [];
  if (tienePromesaVigente) {
    const todasCotsCli = await listarCotizacionesDeClientesPaginado(supabase, orgId, [clienteId]);
    const todasCotIds = Array.from(new Set([...cotIds, ...todasCotsCli.map((c) => c.id)]));
    if (todasCotIds.length > 0) {
      cobrosCli = await listarPagosVigentesPorCotizacionesPaginado(supabase, orgId, todasCotIds);
    }
  }

  let ordenesPorCot = new Map<string, Array<{ id: string; nomenclatura_id?: string | null; modelo?: string | null; tipo_equipo?: string | null }>>();
  if (cotIds.length > 0) {
    let ordQ = supabase
      .from("ordenes_trabajo")
      .select("id, cotizacion_id, nomenclatura_id, modelo, tipo_equipo")
      .eq("organizacion_id", orgId)
      .in("cotizacion_id", cotIds);
    if (typeof (ordQ as unknown as { is?: unknown }).is === "function") {
      ordQ = (ordQ as unknown as { is: (col: string, val: null) => typeof ordQ }).is("cancelada_el", null);
    }
    const { data: ordenes, error: ordErr } = await ordQ;
    if (ordErr) throw ordErr;
    for (const o of ordenes || []) {
      const k = String(o.cotizacion_id);
      const arr = ordenesPorCot.get(k) || [];
      arr.push(o);
      ordenesPorCot.set(k, arr);
    }
  }

  const parcsPorCot = new Map<string, Array<Record<string, unknown>>>();
  for (const p of parcialidades) {
    const k = String(p.cotizacion_id);
    const arr = parcsPorCot.get(k) || [];
    arr.push(p);
    parcsPorCot.set(k, arr);
  }

  const cotizaciones = filasCot.map((c) => ({
    ...c,
    total: redondear2(Number(c.total) || 0),
    cobrado: redondear2(Number(c.cobrado) || 0),
    saldo: redondear2(Number(c.saldo) || 0),
    vencido: redondear2(Number(c.vencido) || 0),
    por_vencer: redondear2(Number(c.por_vencer) || 0),
    sin_fecha: redondear2(Number(c.sin_fecha) || 0),
    bucket_1_30: redondear2(Number(c.bucket_1_30) || 0),
    bucket_31_60: redondear2(Number(c.bucket_31_60) || 0),
    bucket_61_90: redondear2(Number(c.bucket_61_90) || 0),
    bucket_91_mas: redondear2(Number(c.bucket_91_mas) || 0),
    parcialidades: (parcsPorCot.get(String(c.cotizacion_id)) || []).map((p) => ({
      ...p,
      monto: redondear2(Number(p.monto) || 0),
      monto_cubierto: redondear2(Number(p.monto_cubierto) || 0),
      monto_pendiente: redondear2(Number(p.monto_pendiente) || 0),
    })),
    equipos: ordenesPorCot.get(String(c.cotizacion_id)) || [],
  }));

  const seguimientosConEstado = seguimientos.map((s) => {
    let estatus_promesa: EstadoPromesa | null = null;
    if (s.estado !== "anulado" && s.resultado === "promesa_pago" && s.promesa_fecha && Number(s.promesa_monto) > 0) {
      estatus_promesa = estadoPromesa(
        {
          fecha_contacto: String(s.fecha_contacto),
          promesa_fecha: String(s.promesa_fecha),
          promesa_monto: Number(s.promesa_monto),
        },
        cobrosCli,
        hoy,
      );
    }
    return { ...s, estatus_promesa };
  });

  const resumen = {
    saldo_total: redondear2(cotizaciones.reduce((s, c) => s + c.saldo, 0)),
    vencido: redondear2(cotizaciones.reduce((s, c) => s + c.vencido, 0)),
    por_vencer: redondear2(cotizaciones.reduce((s, c) => s + c.por_vencer, 0)),
    sin_fecha: redondear2(cotizaciones.reduce((s, c) => s + c.sin_fecha, 0)),
    bucket_1_30: redondear2(cotizaciones.reduce((s, c) => s + c.bucket_1_30, 0)),
    bucket_31_60: redondear2(cotizaciones.reduce((s, c) => s + c.bucket_31_60, 0)),
    bucket_61_90: redondear2(Number(cotizaciones.reduce((s, c) => s + c.bucket_61_90, 0))),
    bucket_91_mas: redondear2(cotizaciones.reduce((s, c) => s + c.bucket_91_mas, 0)),
  };

  return {
    fecha_corte: hoy,
    cliente,
    resumen,
    cotizaciones,
    seguimientos: seguimientosConEstado,
  };
}

export async function registrarSeguimiento(
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string | null,
  payload: {
    cliente_id: string;
    fecha_contacto?: string;
    medio: string;
    contacto?: string | null;
    resultado: string;
    nota?: string | null;
    promesa_fecha?: string | null;
    promesa_monto?: number | string | null;
    proxima_accion?: string | null;
    proxima_accion_fecha?: string | null;
    cotizacion_id?: string | null;
    orden_trabajo_id?: string | null;
  },
) {
  if (payload.orden_trabajo_id && !UUID_RE.test(String(payload.orden_trabajo_id))) {
    throw new CarteraError(400, "uuid_invalido", "El identificador de orden de trabajo no es un UUID válido.");
  }

  let promesaMonto: number | null = null;
  if (payload.promesa_monto !== null && payload.promesa_monto !== undefined && payload.promesa_monto !== "") {
    const n = Number(payload.promesa_monto);
    if (!Number.isFinite(n) || n <= 0) {
      throw new CarteraError(400, "monto_invalido", "El monto de la promesa debe ser un número mayor a cero.");
    }
    promesaMonto = redondear2(n);
  }

  if (payload.fecha_contacto !== undefined && payload.fecha_contacto !== null && String(payload.fecha_contacto).trim() !== "") {
    if (!esFechaContactoValida(String(payload.fecha_contacto))) {
      throw new CarteraError(400, "fecha_invalida", "La fecha de contacto no es válida.");
    }
  }

  if (payload.promesa_fecha !== undefined && payload.promesa_fecha !== null && String(payload.promesa_fecha).trim() !== "") {
    const pf = String(payload.promesa_fecha).trim();
    if (!esFechaCalendarioValida(pf)) {
      throw new CarteraError(400, "fecha_invalida", "La fecha de promesa no es una fecha válida (formato YYYY-MM-DD).");
    }
  }
  if (payload.proxima_accion_fecha !== undefined && payload.proxima_accion_fecha !== null && String(payload.proxima_accion_fecha).trim() !== "") {
    const paf = String(payload.proxima_accion_fecha).trim();
    if (!esFechaCalendarioValida(paf)) {
      throw new CarteraError(400, "fecha_invalida", "La fecha de próxima acción no es una fecha válida (formato YYYY-MM-DD).");
    }
  }

  const { data, error } = await serviceClient.rpc("registrar_seguimiento_cobranza", {
    p_org_id: orgId,
    p_cliente_id: payload.cliente_id,
    p_fecha_contacto: payload.fecha_contacto && String(payload.fecha_contacto).trim() !== ""
      ? String(payload.fecha_contacto).trim()
      : new Date().toISOString(),
    p_medio: payload.medio,
    p_contacto: payload.contacto ?? null,
    p_resultado: payload.resultado,
    p_nota: payload.nota ?? null,
    p_promesa_fecha: payload.promesa_fecha && String(payload.promesa_fecha).trim() !== ""
      ? String(payload.promesa_fecha).trim()
      : null,
    p_promesa_monto: promesaMonto,
    p_proxima_accion: payload.proxima_accion ?? null,
    p_proxima_accion_fecha: payload.proxima_accion_fecha && String(payload.proxima_accion_fecha).trim() !== ""
      ? String(payload.proxima_accion_fecha).trim()
      : null,
    p_cotizacion_id: payload.cotizacion_id ?? null,
    p_orden_trabajo_id: payload.orden_trabajo_id ?? null,
    p_usuario_id: userId ?? null,
  });

  if (error) throw mapearErrorRpcCobranza(error);
  return data;
}

export async function anularSeguimiento(
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string | null,
  seguimientoId: string,
  motivo: string,
) {
  if (!UUID_RE.test(seguimientoId)) {
    throw new CarteraError(400, "uuid_invalido", "El identificador de seguimiento no es un UUID válido.");
  }
  const { data, error } = await serviceClient.rpc("anular_seguimiento_cobranza", {
    p_org_id: orgId,
    p_seguimiento_id: seguimientoId,
    p_motivo: motivo,
    p_usuario_id: userId ?? null,
  });
  if (error) throw mapearErrorRpcCobranza(error);
  return data;
}

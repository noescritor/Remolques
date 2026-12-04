import type { SupabaseClient } from "npm:@supabase/supabase-js";
import { hoyMexicoIso } from "./cobros.ts";
import {
  calcularCotizacionReparacion,
  esFechaCalendarioValida,
  esTransicionEstadoCotizacionRepValida,
  esTransicionEstatusReparacionValida,
  redondear2,
  validarFechasReparacion,
  type ConceptoReparacionInput,
  type EstadoCotizacionReparacion,
  type EstatusReparacion,
  type ManoObraInput,
} from "./reparaciones_calc.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ReparacionError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

export function mapearErrorReparacion(err: unknown): ReparacionError {
  if (err instanceof ReparacionError) return err;
  const code = (err as { code?: string })?.code;
  const msg = String((err as { message?: string })?.message || err || "Error inesperado en reparaciones");

  if (
    msg.includes("reparacion_no_encontrada") ||
    msg.includes("equipo_no_encontrado") ||
    msg.includes("cotizacion_no_encontrada") ||
    msg.includes("cliente_no_encontrado") ||
    msg.includes("tipo_no_encontrado")
  ) {
    const codigo = msg.split(":")[0]?.trim() || "no_encontrado";
    return new ReparacionError(404, codigo, msg);
  }

  if (
    msg.includes("cotizacion_aprobada_inmutable") ||
    msg.includes("niv_duplicado") ||
    msg.includes("tipo_duplicado") ||
    msg.includes("folio_duplicado")
  ) {
    const codigo = msg.split(":")[0]?.trim() || "conflicto_reparacion";
    return new ReparacionError(409, codigo, msg);
  }

  if (
    msg.includes("equipo_otro_cliente") ||
    msg.includes("reparacion_origen_otro_cliente") ||
    msg.includes("reparacion_origen_invalida") ||
    msg.includes("motivo_sin_cobro_requerido") ||
    msg.includes("motivo_requerido") ||
    msg.includes("fecha_salida_anterior") ||
    msg.includes("fecha_entrada_requerida") ||
    msg.includes("fecha_invalida") ||
    msg.includes("cliente_requerido") ||
    msg.includes("equipos_requeridos") ||
    msg.includes("trabajos_requeridos") ||
    msg.includes("trabajo_vacio") ||
    msg.includes("tipo_equipo_requerido") ||
    msg.includes("utilidad_invalida") ||
    msg.includes("iva_invalido") ||
    msg.includes("horas_invalidas") ||
    msg.includes("tarifa_invalida") ||
    msg.includes("cantidad_invalida") ||
    msg.includes("precio_invalido") ||
    msg.includes("transicion_invalida") ||
    msg.includes("uuid_invalido") ||
    msg.includes("org_requerida") ||
    msg.includes("nombre_requerido")
  ) {
    const codigo = msg.split(":")[0]?.trim() || "validacion_reparacion";
    return new ReparacionError(400, codigo, msg);
  }

  if (code === "23505") {
    if (msg.includes("uq_equipos_cliente_org_niv")) {
      return new ReparacionError(409, "niv_duplicado", "Ya existe una unidad registrada con ese NIV en tu organización.");
    }
    if (msg.includes("uq_reparacion_tipos_org_nombre")) {
      return new ReparacionError(409, "tipo_duplicado", "Ya existe un tipo de reparación con ese nombre.");
    }
    if (msg.includes("uq_reparaciones_org_folio")) {
      return new ReparacionError(409, "folio_duplicado", "El folio de reparación ya existe.");
    }
    return new ReparacionError(409, "registro_duplicado", "Ya existe un registro con los mismos datos únicos.");
  }
  if (code === "22007" || code === "22008") {
    return new ReparacionError(400, "fecha_invalida", "Una de las fechas enviadas no es válida (usa YYYY-MM-DD).");
  }
  if (code === "22P02") {
    return new ReparacionError(400, "parametro_invalido", "Uno de los parámetros enviados tiene un formato inválido.");
  }
  if (code === "23503") {
    return new ReparacionError(400, "referencia_invalida", "Alguna referencia enviada (cliente, equipo, tipo u operario) no existe.");
  }
  if (code === "23514") {
    return new ReparacionError(400, "validacion_reparacion", "Uno de los valores incumple las reglas de validación.");
  }

  return new ReparacionError(500, "error_interno", msg);
}

async function paginarTabla<T>(
  buildQuery: (from: number, to: number) => Promise<{ data: unknown[] | null; error: unknown }>,
): Promise<T[]> {
  const pageSize = 1000;
  let offset = 0;
  const out: T[] = [];
  while (true) {
    const { data, error } = await buildQuery(offset, offset + pageSize - 1);
    if (error) throw mapearErrorReparacion(error);
    const chunk = (data || []) as T[];
    out.push(...chunk);
    if (chunk.length < pageSize) break;
    offset += pageSize;
  }
  return out;
}

function assertUuid(val: string, etiqueta: string): void {
  if (!UUID_RE.test(String(val || ""))) {
    throw new ReparacionError(400, "uuid_invalido", `El identificador de ${etiqueta} no es un UUID válido.`);
  }
}

function normalizarTextoOpcional(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Equipos de cliente (unidades)
// ═══════════════════════════════════════════════════════════════════════════

export async function listarEquiposCliente(
  supabase: SupabaseClient,
  orgId: string,
  filters: { clienteId?: string; q?: string; incluirInactivos?: boolean } = {},
) {
  const rows = await paginarTabla<Record<string, unknown>>(async (from, to) => {
    let q = supabase
      .from("equipos_cliente")
      .select("id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo, created_at, updated_at")
      .eq("organizacion_id", orgId)
      .order("id", { ascending: true })
      .range(from, to);
    if (filters.clienteId) q = q.eq("cliente_id", filters.clienteId);
    if (!filters.incluirInactivos) q = q.eq("activo", true);
    return await q;
  });

  if (filters.q && filters.q.trim()) {
    const needle = filters.q.trim().toLowerCase();
    return rows.filter((r) => {
      const placas = String(r.placas || "").toLowerCase();
      const niv = String(r.niv || "").toLowerCase();
      const tipo = String(r.tipo || "").toLowerCase();
      const marca = String(r.marca || "").toLowerCase();
      const modelo = String(r.modelo || "").toLowerCase();
      return placas.includes(needle) || niv.includes(needle) || tipo.includes(needle) || marca.includes(needle) || modelo.includes(needle);
    });
  }
  return rows;
}

export async function crearEquipoCliente(
  serviceClient: SupabaseClient,
  orgId: string,
  payload: {
    cliente_id: string;
    tipo: string;
    placas?: string | null;
    niv?: string | null;
    marca?: string | null;
    modelo?: string | null;
    color?: string | null;
    notas?: string | null;
  },
) {
  const clienteId = normalizarTextoOpcional(payload.cliente_id);
  const tipo = normalizarTextoOpcional(payload.tipo);
  if (!clienteId) throw new ReparacionError(400, "cliente_requerido", "Debes seleccionar un cliente.");
  if (!tipo) throw new ReparacionError(400, "tipo_equipo_requerido", "Debes indicar el tipo de unidad.");

  const { data, error } = await serviceClient
    .from("equipos_cliente")
    .insert({
      organizacion_id: orgId,
      cliente_id: clienteId,
      tipo,
      placas: normalizarTextoOpcional(payload.placas),
      niv: normalizarTextoOpcional(payload.niv),
      marca: normalizarTextoOpcional(payload.marca),
      modelo: normalizarTextoOpcional(payload.modelo),
      color: normalizarTextoOpcional(payload.color),
      notas: normalizarTextoOpcional(payload.notas),
      activo: true,
    })
    .select("id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo, created_at, updated_at")
    .single();

  if (error) throw mapearErrorReparacion(error);
  return data;
}

export async function actualizarEquipoCliente(
  serviceClient: SupabaseClient,
  orgId: string,
  id: string,
  payload: {
    tipo?: string;
    placas?: string | null;
    niv?: string | null;
    marca?: string | null;
    modelo?: string | null;
    color?: string | null;
    notas?: string | null;
    activo?: boolean;
  },
) {
  assertUuid(id, "equipo");
  const patch: Record<string, unknown> = {};
  if (payload.tipo !== undefined) {
    const t = normalizarTextoOpcional(payload.tipo);
    if (!t) throw new ReparacionError(400, "tipo_equipo_requerido", "El tipo de unidad no puede quedar vacío.");
    patch.tipo = t;
  }
  if (payload.placas !== undefined) patch.placas = normalizarTextoOpcional(payload.placas);
  if (payload.niv !== undefined) patch.niv = normalizarTextoOpcional(payload.niv);
  if (payload.marca !== undefined) patch.marca = normalizarTextoOpcional(payload.marca);
  if (payload.modelo !== undefined) patch.modelo = normalizarTextoOpcional(payload.modelo);
  if (payload.color !== undefined) patch.color = normalizarTextoOpcional(payload.color);
  if (payload.notas !== undefined) patch.notas = normalizarTextoOpcional(payload.notas);
  if (payload.activo !== undefined) patch.activo = Boolean(payload.activo);

  const { data, error } = await serviceClient
    .from("equipos_cliente")
    .update(patch)
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .select("id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo, created_at, updated_at")
    .single();

  if (error) throw mapearErrorReparacion(error);
  if (!data) throw new ReparacionError(404, "equipo_no_encontrado", "Equipo del cliente no encontrado.");
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// 2. Catálogo de tipos de reparación
// ═══════════════════════════════════════════════════════════════════════════

export async function listarTiposReparacion(
  supabase: SupabaseClient,
  orgId: string,
  serviceClient?: SupabaseClient,
  incluirInactivos = false,
) {
  const fetchTipos = () =>
    paginarTabla<Record<string, unknown>>(async (from, to) => {
      let q = supabase
        .from("reparacion_tipos")
        .select("id, organizacion_id, nombre, descripcion, activo, orden, created_at, updated_at")
        .eq("organizacion_id", orgId)
        .order("orden", { ascending: true })
        .order("nombre", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to);
      if (!incluirInactivos) q = q.eq("activo", true);
      return await q;
    });

  let rows = await fetchTipos();
  if (rows.length === 0 && serviceClient && typeof serviceClient.rpc === "function") {
    const { error } = await serviceClient.rpc("sembrar_reparacion_tipos", { p_org_id: orgId });
    if (error) throw mapearErrorReparacion(error);
    rows = await fetchTipos();
  }
  return rows;
}

export async function crearTipoReparacion(
  serviceClient: SupabaseClient,
  orgId: string,
  payload: { nombre: string; descripcion?: string | null; orden?: number },
) {
  const nombre = normalizarTextoOpcional(payload.nombre);
  if (!nombre) throw new ReparacionError(400, "nombre_requerido", "El nombre del tipo de reparación es obligatorio.");

  const { data, error } = await serviceClient
    .from("reparacion_tipos")
    .insert({
      organizacion_id: orgId,
      nombre,
      descripcion: normalizarTextoOpcional(payload.descripcion),
      activo: true,
      orden: Number.isFinite(Number(payload.orden)) ? Number(payload.orden) : 100,
    })
    .select("id, organizacion_id, nombre, descripcion, activo, orden, created_at, updated_at")
    .single();

  if (error) throw mapearErrorReparacion(error);
  return data;
}

export async function actualizarTipoReparacion(
  serviceClient: SupabaseClient,
  orgId: string,
  id: string,
  payload: { nombre?: string; descripcion?: string | null; activo?: boolean; orden?: number },
) {
  assertUuid(id, "tipo de reparación");
  const patch: Record<string, unknown> = {};
  if (payload.nombre !== undefined) {
    const n = normalizarTextoOpcional(payload.nombre);
    if (!n) throw new ReparacionError(400, "nombre_requerido", "El nombre no puede quedar vacío.");
    patch.nombre = n;
  }
  if (payload.descripcion !== undefined) patch.descripcion = normalizarTextoOpcional(payload.descripcion);
  if (payload.activo !== undefined) patch.activo = Boolean(payload.activo);
  if (payload.orden !== undefined && Number.isFinite(Number(payload.orden))) patch.orden = Number(payload.orden);

  const { data, error } = await serviceClient
    .from("reparacion_tipos")
    .update(patch)
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .select("id, organizacion_id, nombre, descripcion, activo, orden, created_at, updated_at")
    .single();

  if (error) throw mapearErrorReparacion(error);
  if (!data) throw new ReparacionError(404, "tipo_no_encontrado", "Tipo de reparación no encontrado.");
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. Órdenes de reparación
// ═══════════════════════════════════════════════════════════════════════════

export async function listarReparaciones(
  supabase: SupabaseClient,
  orgId: string,
  filters: { estatus?: string; clienteId?: string; garantia?: boolean; q?: string } = {},
) {
  const [reps, clientes, repEquipos, equiposCli, cots] = await Promise.all([
    paginarTabla<Record<string, unknown>>(async (from, to) => {
      let q = supabase
        .from("reparaciones")
        .select(
          "id, organizacion_id, folio, cliente_id, fecha_entrada, fecha_salida, estatus, es_garantia, sin_cobro, motivo_sin_cobro, reparacion_origen_id, observacion, contacto, telefono, creado_por, cancelada_at, motivo_cancelacion, created_at, updated_at",
        )
        .eq("organizacion_id", orgId)
        .order("fecha_entrada", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (filters.estatus) q = q.eq("estatus", filters.estatus);
      if (filters.clienteId) q = q.eq("cliente_id", filters.clienteId);
      if (filters.garantia) q = q.eq("es_garantia", true);
      return await q;
    }),
    paginarTabla<{ id: string; nombre_razon_social?: string | null; nombre_contacto?: string | null; telefono?: string | null }>(
      async (from, to) =>
        await supabase
          .from("clientes")
          .select("id, nombre_razon_social, nombre_contacto, telefono")
          .eq("organizacion_id", orgId)
          .order("id", { ascending: true })
          .range(from, to),
    ),
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("reparacion_equipos")
        .select("id, organizacion_id, reparacion_id, equipo_cliente_id, tipo_id, trabajo, estatus, orden")
        .eq("organizacion_id", orgId)
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("equipos_cliente")
        .select("id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to),
    ),
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("reparacion_cotizaciones")
        .select("id, organizacion_id, reparacion_id, numero, estado, total, subtotal, iva, utilidad_pct, iva_pct")
        .eq("organizacion_id", orgId)
        .order("numero", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    ),
  ]);

  const cliMap = new Map(clientes.map((c) => [c.id, c]));
  const eqMap = new Map(equiposCli.map((e) => [String(e.id), e]));

  const trabajosPorRep = new Map<string, Array<Record<string, unknown>>>();
  for (const re of repEquipos) {
    const rid = String(re.reparacion_id);
    const arr = trabajosPorRep.get(rid) || [];
    arr.push({
      ...re,
      equipo: eqMap.get(String(re.equipo_cliente_id)) || null,
    });
    trabajosPorRep.set(rid, arr);
  }

  // Cotización vigente = última no cancelada por numero DESC
  const cotVigentePorRep = new Map<string, Record<string, unknown>>();
  for (const c of cots) {
    if (c.estado === "cancelada") continue;
    const rid = String(c.reparacion_id);
    if (!cotVigentePorRep.has(rid)) {
      cotVigentePorRep.set(rid, c);
    }
  }

  let resultado = reps.map((r) => {
    const rid = String(r.id);
    const cli = cliMap.get(String(r.cliente_id));
    const items = trabajosPorRep.get(rid) || [];
    const unidadesUnicas = new Map<string, Record<string, unknown>>();
    for (const it of items) {
      const eq = it.equipo as Record<string, unknown> | null;
      if (eq && !unidadesUnicas.has(String(eq.id))) {
        unidadesUnicas.set(String(eq.id), eq);
      }
    }
    const cotVig = cotVigentePorRep.get(rid) || null;
    return {
      ...r,
      cliente_nombre: cli?.nombre_razon_social || "Cliente sin nombre",
      unidades: Array.from(unidadesUnicas.values()),
      trabajos: items,
      cotizacion_vigente: cotVig
        ? {
            id: cotVig.id,
            numero: cotVig.numero,
            estado: cotVig.estado,
            total: redondear2(Number(cotVig.total) || 0),
          }
        : null,
      total_vigente: cotVig ? redondear2(Number(cotVig.total) || 0) : null,
    };
  });

  if (filters.q && filters.q.trim()) {
    const needle = filters.q.trim().toLowerCase();
    resultado = resultado.filter((r) => {
      if (String(r.folio || "").toLowerCase().includes(needle)) return true;
      if (String(r.cliente_nombre || "").toLowerCase().includes(needle)) return true;
      if (String(r.observacion || "").toLowerCase().includes(needle)) return true;
      for (const u of r.unidades) {
        if (String(u.placas || "").toLowerCase().includes(needle)) return true;
        if (String(u.niv || "").toLowerCase().includes(needle)) return true;
        if (String(u.tipo || "").toLowerCase().includes(needle)) return true;
      }
      for (const t of r.trabajos) {
        if (String(t.trabajo || "").toLowerCase().includes(needle)) return true;
      }
      return false;
    });
  }

  return resultado;
}

export async function obtenerReparacionDetalle(
  supabase: SupabaseClient,
  orgId: string,
  id: string,
) {
  assertUuid(id, "reparación");

  const { data: rep, error: repErr } = await supabase
    .from("reparaciones")
    .select(
      "id, organizacion_id, folio, cliente_id, fecha_entrada, fecha_salida, estatus, es_garantia, sin_cobro, motivo_sin_cobro, reparacion_origen_id, observacion, contacto, telefono, creado_por, cancelada_at, motivo_cancelacion, created_at, updated_at",
    )
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (repErr) throw mapearErrorReparacion(repErr);
  if (!rep) throw new ReparacionError(404, "reparacion_no_encontrada", "Reparación no encontrada en tu organización.");

  const [cliRes, repEquipos, cotizaciones, origRes] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, nombre_razon_social, nombre_contacto, telefono, correo")
      .eq("id", rep.cliente_id)
      .eq("organizacion_id", orgId)
      .maybeSingle(),
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("reparacion_equipos")
        .select("id, organizacion_id, reparacion_id, equipo_cliente_id, tipo_id, trabajo, estatus, orden")
        .eq("organizacion_id", orgId)
        .eq("reparacion_id", id)
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    listarCotizacionesReparacion(supabase, orgId, id),
    rep.reparacion_origen_id
      ? supabase
          .from("reparaciones")
          .select("id, folio, fecha_entrada, estatus")
          .eq("id", rep.reparacion_origen_id)
          .eq("organizacion_id", orgId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (cliRes.error) throw mapearErrorReparacion(cliRes.error);
  if (origRes.error) throw mapearErrorReparacion(origRes.error);

  const eqIds = Array.from(new Set(repEquipos.map((re) => String(re.equipo_cliente_id))));
  let eqMap = new Map<string, Record<string, unknown>>();
  if (eqIds.length > 0) {
    const { data: eqRows, error: eqErr } = await supabase
      .from("equipos_cliente")
      .select("id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo")
      .eq("organizacion_id", orgId)
      .in("id", eqIds);
    if (eqErr) throw mapearErrorReparacion(eqErr);
    eqMap = new Map((eqRows || []).map((e: Record<string, unknown>) => [String(e.id), e]));
  }

  const trabajosEnriquecidos = repEquipos.map((re) => ({
    ...re,
    equipo: eqMap.get(String(re.equipo_cliente_id)) || null,
  }));

  const cotizacionVigente = cotizaciones.find((c) => c.estado !== "cancelada") || null;

  return {
    reparacion: rep,
    cliente: cliRes.data || null,
    reparacion_origen: origRes.data || null,
    equipos: trabajosEnriquecidos,
    cotizaciones,
    cotizacion_vigente: cotizacionVigente,
  };
}

export async function crearReparacionMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string | null,
  payload: {
    cliente_id: string;
    fecha_entrada?: string;
    fecha_salida?: string | null;
    es_garantia?: boolean;
    sin_cobro?: boolean;
    motivo_sin_cobro?: string | null;
    reparacion_origen_id?: string | null;
    observacion?: string | null;
    contacto?: string | null;
    telefono?: string | null;
    equipos: Array<{
      equipo_cliente_id?: string | null;
      nuevo_equipo?: {
        tipo: string;
        placas?: string | null;
        niv?: string | null;
        marca?: string | null;
        modelo?: string | null;
        color?: string | null;
        notas?: string | null;
      } | null;
      trabajos: Array<{ tipo_id?: string | null; trabajo: string }>;
    }>;
  },
) {
  const clienteId = normalizarTextoOpcional(payload.cliente_id);
  if (!clienteId) throw new ReparacionError(400, "cliente_requerido", "Debes seleccionar un cliente.");

  const fechaEntrada = normalizarTextoOpcional(payload.fecha_entrada) || hoyMexicoIso();
  const fechaSalida = normalizarTextoOpcional(payload.fecha_salida);
  const errFechas = validarFechasReparacion(fechaEntrada, fechaSalida);
  if (errFechas) {
    throw new ReparacionError(400, errFechas.split(":")[0], errFechas);
  }

  if (payload.sin_cobro && !normalizarTextoOpcional(payload.motivo_sin_cobro)) {
    throw new ReparacionError(400, "motivo_sin_cobro_requerido", "Debes indicar el motivo cuando la reparación no se cobra.");
  }

  const origenId = normalizarTextoOpcional(payload.reparacion_origen_id);
  if (origenId) assertUuid(origenId, "reparación original");

  if (!Array.isArray(payload.equipos) || payload.equipos.length === 0) {
    throw new ReparacionError(400, "equipos_requeridos", "Debes agregar al menos un equipo y trabajo.");
  }

  for (const eq of payload.equipos) {
    if (eq.equipo_cliente_id) {
      assertUuid(eq.equipo_cliente_id, "equipo del cliente");
    } else if (!eq.nuevo_equipo || !normalizarTextoOpcional(eq.nuevo_equipo.tipo)) {
      throw new ReparacionError(400, "tipo_equipo_requerido", "Debes indicar el tipo de unidad para cada equipo nuevo.");
    }
    if (!Array.isArray(eq.trabajos) || eq.trabajos.length === 0) {
      throw new ReparacionError(400, "trabajos_requeridos", "Cada equipo debe tener al menos un trabajo.");
    }
    for (const tr of eq.trabajos) {
      if (!normalizarTextoOpcional(tr.trabajo)) {
        throw new ReparacionError(400, "trabajo_vacio", "La descripción del trabajo es obligatoria.");
      }
      if (tr.tipo_id) assertUuid(tr.tipo_id, "tipo de reparación");
    }
  }

  const { data, error } = await serviceClient.rpc("crear_reparacion", {
    p_org_id: orgId,
    p_cliente_id: clienteId,
    p_fecha_entrada: fechaEntrada,
    p_fecha_salida: fechaSalida,
    p_es_garantia: Boolean(payload.es_garantia),
    p_sin_cobro: Boolean(payload.sin_cobro),
    p_motivo_sin_cobro: normalizarTextoOpcional(payload.motivo_sin_cobro),
    p_reparacion_origen_id: origenId,
    p_observacion: normalizarTextoOpcional(payload.observacion),
    p_contacto: normalizarTextoOpcional(payload.contacto),
    p_telefono: normalizarTextoOpcional(payload.telefono),
    p_creado_por: userId ?? null,
    p_equipos: payload.equipos,
  });

  if (error) throw mapearErrorReparacion(error);
  return data;
}

export async function actualizarReparacionMotor(
  supabase: SupabaseClient,
  serviceClient: SupabaseClient,
  orgId: string,
  id: string,
  payload: {
    fecha_entrada?: string;
    fecha_salida?: string | null;
    estatus?: EstatusReparacion;
    es_garantia?: boolean;
    sin_cobro?: boolean;
    motivo_sin_cobro?: string | null;
    reparacion_origen_id?: string | null;
    observacion?: string | null;
    contacto?: string | null;
    telefono?: string | null;
  },
) {
  assertUuid(id, "reparación");

  const { data: actual, error: getErr } = await supabase
    .from("reparaciones")
    .select("id, organizacion_id, estatus, fecha_entrada, fecha_salida, sin_cobro, motivo_sin_cobro")
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (getErr) throw mapearErrorReparacion(getErr);
  if (!actual) throw new ReparacionError(404, "reparacion_no_encontrada", "Reparación no encontrada.");

  if (payload.estatus !== undefined) {
    if (payload.estatus === "cancelada") {
      throw new ReparacionError(400, "motivo_requerido", "Usa la acción de cancelar para capturar el motivo obligatorio.");
    }
    if (!esTransicionEstatusReparacionValida(actual.estatus as EstatusReparacion, payload.estatus)) {
      throw new ReparacionError(
        400,
        "transicion_invalida",
        `No se puede cambiar el estatus de '${actual.estatus}' a '${payload.estatus}'.`,
      );
    }
  }

  const fechaEnt = payload.fecha_entrada !== undefined ? String(payload.fecha_entrada) : String(actual.fecha_entrada);
  const fechaSal = payload.fecha_salida !== undefined ? payload.fecha_salida : (actual.fecha_salida as string | null);
  const errFechas = validarFechasReparacion(fechaEnt, fechaSal);
  if (errFechas) throw new ReparacionError(400, errFechas.split(":")[0], errFechas);

  const sinCobroFinal = payload.sin_cobro !== undefined ? Boolean(payload.sin_cobro) : Boolean(actual.sin_cobro);
  const motivoSinCobroFinal =
    payload.motivo_sin_cobro !== undefined
      ? normalizarTextoOpcional(payload.motivo_sin_cobro)
      : normalizarTextoOpcional(actual.motivo_sin_cobro);
  if (sinCobroFinal && !motivoSinCobroFinal) {
    throw new ReparacionError(400, "motivo_sin_cobro_requerido", "Debes indicar el motivo cuando la reparación no se cobra.");
  }

  const patch: Record<string, unknown> = {};
  if (payload.fecha_entrada !== undefined) patch.fecha_entrada = fechaEnt;
  if (payload.fecha_salida !== undefined) patch.fecha_salida = normalizarTextoOpcional(payload.fecha_salida);
  if (payload.estatus !== undefined) patch.estatus = payload.estatus;
  if (payload.es_garantia !== undefined) patch.es_garantia = Boolean(payload.es_garantia);
  if (payload.sin_cobro !== undefined) patch.sin_cobro = sinCobroFinal;
  if (payload.motivo_sin_cobro !== undefined) patch.motivo_sin_cobro = motivoSinCobroFinal;
  if (payload.reparacion_origen_id !== undefined) {
    const oid = normalizarTextoOpcional(payload.reparacion_origen_id);
    if (oid) assertUuid(oid, "reparación original");
    patch.reparacion_origen_id = oid;
  }
  if (payload.observacion !== undefined) patch.observacion = normalizarTextoOpcional(payload.observacion);
  if (payload.contacto !== undefined) patch.contacto = normalizarTextoOpcional(payload.contacto);
  if (payload.telefono !== undefined) patch.telefono = normalizarTextoOpcional(payload.telefono);

  const { data, error } = await serviceClient
    .from("reparaciones")
    .update(patch)
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .select(
      "id, organizacion_id, folio, cliente_id, fecha_entrada, fecha_salida, estatus, es_garantia, sin_cobro, motivo_sin_cobro, reparacion_origen_id, observacion, contacto, telefono, creado_por, cancelada_at, motivo_cancelacion, created_at, updated_at",
    )
    .single();

  if (error) throw mapearErrorReparacion(error);
  return data;
}

export async function cancelarReparacionMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  id: string,
  motivo: string,
) {
  assertUuid(id, "reparación");
  const m = normalizarTextoOpcional(motivo);
  if (!m) throw new ReparacionError(400, "motivo_requerido", "El motivo de cancelación es obligatorio.");

  const { data, error } = await serviceClient.rpc("cancelar_reparacion", {
    p_org_id: orgId,
    p_reparacion_id: id,
    p_motivo: m,
  });
  if (error) throw mapearErrorReparacion(error);
  return data;
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. Cotizaciones por reparación (el servidor recalcula siempre los totales)
// ═══════════════════════════════════════════════════════════════════════════

export async function listarCotizacionesReparacion(
  supabase: SupabaseClient,
  orgId: string,
  reparacionId: string,
) {
  assertUuid(reparacionId, "reparación");

  const cots = await paginarTabla<Record<string, unknown>>(async (from, to) =>
    await supabase
      .from("reparacion_cotizaciones")
      .select(
        "id, organizacion_id, reparacion_id, numero, estado, utilidad_pct, iva_pct, subtotal_mano_obra, subtotal_materiales, subtotal_servicios, utilidad, subtotal, iva, total, notas, valida_hasta, created_at, updated_at",
      )
      .eq("organizacion_id", orgId)
      .eq("reparacion_id", reparacionId)
      .order("numero", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
  );

  if (cots.length === 0) return [];
  const cotIds = cots.map((c) => String(c.id));

  const [moRows, concRows] = await Promise.all([
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("reparacion_cotizacion_mano_obra")
        .select("id, organizacion_id, cotizacion_id, trabajador, operario_id, descripcion, horas, tarifa_hora, importe, orden")
        .eq("organizacion_id", orgId)
        .in("cotizacion_id", cotIds)
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    paginarTabla<Record<string, unknown>>(async (from, to) =>
      await supabase
        .from("reparacion_cotizacion_conceptos")
        .select("id, organizacion_id, cotizacion_id, tipo, descripcion, cantidad, unidad, precio_unitario, importe, orden")
        .eq("organizacion_id", orgId)
        .in("cotizacion_id", cotIds)
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
  ]);

  const moPorCot = new Map<string, Array<Record<string, unknown>>>();
  for (const m of moRows) {
    const cid = String(m.cotizacion_id);
    const arr = moPorCot.get(cid) || [];
    arr.push({
      ...m,
      horas: Number(m.horas),
      tarifa_hora: redondear2(Number(m.tarifa_hora)),
      importe: redondear2(Number(m.importe)),
    });
    moPorCot.set(cid, arr);
  }

  const concPorCot = new Map<string, Array<Record<string, unknown>>>();
  for (const co of concRows) {
    const cid = String(co.cotizacion_id);
    const arr = concPorCot.get(cid) || [];
    arr.push({
      ...co,
      cantidad: Number(co.cantidad),
      precio_unitario: redondear2(Number(co.precio_unitario)),
      importe: redondear2(Number(co.importe)),
    });
    concPorCot.set(cid, arr);
  }

  return cots.map((c) => ({
    ...c,
    utilidad_pct: redondear2(Number(c.utilidad_pct)),
    iva_pct: redondear2(Number(c.iva_pct)),
    subtotal_mano_obra: redondear2(Number(c.subtotal_mano_obra)),
    subtotal_materiales: redondear2(Number(c.subtotal_materiales)),
    subtotal_servicios: redondear2(Number(c.subtotal_servicios)),
    utilidad: redondear2(Number(c.utilidad)),
    subtotal: redondear2(Number(c.subtotal)),
    iva: redondear2(Number(c.iva)),
    total: redondear2(Number(c.total)),
    mano_obra: moPorCot.get(String(c.id)) || [],
    conceptos: concPorCot.get(String(c.id)) || [],
  }));
}

interface CotizacionRepPayload {
  utilidad_pct?: number;
  iva_pct?: number;
  notas?: string | null;
  valida_hasta?: string | null;
  mano_obra?: ManoObraInput[];
  conceptos?: ConceptoReparacionInput[];
}

function prepararRenglonesYCalculo(payload: CotizacionRepPayload) {
  const utilidadPct = payload.utilidad_pct !== undefined && payload.utilidad_pct !== null ? Number(payload.utilidad_pct) : 30;
  const ivaPct = payload.iva_pct !== undefined && payload.iva_pct !== null ? Number(payload.iva_pct) : 16;
  const validaHasta = normalizarTextoOpcional(payload.valida_hasta);
  if (validaHasta && !esFechaCalendarioValida(validaHasta)) {
    throw new ReparacionError(400, "fecha_invalida", "La fecha de vigencia (valida_hasta) no es válida.");
  }

  const manoObra = Array.isArray(payload.mano_obra) ? payload.mano_obra : [];
  const conceptos = Array.isArray(payload.conceptos) ? payload.conceptos : [];

  for (const m of manoObra) {
    if (!normalizarTextoOpcional(m.trabajador)) {
      throw new ReparacionError(400, "validacion_reparacion", "Cada renglón de mano de obra requiere nombre de trabajador.");
    }
    if (m.operario_id) assertUuid(m.operario_id, "operario");
  }
  const tiposValidos = new Set(["pza", "serv", "litro", "metro", "otro"]);
  for (const c of conceptos) {
    if (!normalizarTextoOpcional(c.descripcion)) {
      throw new ReparacionError(400, "validacion_reparacion", "Cada concepto requiere una descripción.");
    }
    const t = String(c.tipo || "pza").trim().toLowerCase();
    if (!tiposValidos.has(t)) {
      throw new ReparacionError(400, "validacion_reparacion", `Tipo de concepto inválido: ${c.tipo}`);
    }
  }

  let totales;
  try {
    totales = calcularCotizacionReparacion(manoObra, conceptos, utilidadPct, ivaPct);
  } catch (e) {
    throw mapearErrorReparacion(e);
  }

  return { utilidadPct: redondear2(utilidadPct), ivaPct: redondear2(ivaPct), validaHasta, manoObra, conceptos, totales };
}

export async function crearCotizacionReparacionMotor(
  supabase: SupabaseClient,
  serviceClient: SupabaseClient,
  orgId: string,
  reparacionId: string,
  payload: CotizacionRepPayload,
) {
  assertUuid(reparacionId, "reparación");

  const { data: rep, error: repErr } = await supabase
    .from("reparaciones")
    .select("id, organizacion_id, estatus")
    .eq("id", reparacionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (repErr) throw mapearErrorReparacion(repErr);
  if (!rep) throw new ReparacionError(404, "reparacion_no_encontrada", "Reparación no encontrada.");

  const { utilidadPct, ivaPct, validaHasta, manoObra, conceptos, totales } = prepararRenglonesYCalculo(payload);

  const { data: prevCots, error: prevErr } = await supabase
    .from("reparacion_cotizaciones")
    .select("numero")
    .eq("organizacion_id", orgId)
    .eq("reparacion_id", reparacionId)
    .order("numero", { ascending: false })
    .limit(1);
  if (prevErr) throw mapearErrorReparacion(prevErr);

  const siguienteNumero = prevCots && prevCots.length > 0 ? Number(prevCots[0].numero) + 1 : 1;

  const { data: cot, error: insErr } = await serviceClient
    .from("reparacion_cotizaciones")
    .insert({
      organizacion_id: orgId,
      reparacion_id: reparacionId,
      numero: siguienteNumero,
      estado: "borrador",
      utilidad_pct: utilidadPct,
      iva_pct: ivaPct,
      subtotal_mano_obra: totales.subtotal_mano_obra,
      subtotal_materiales: totales.subtotal_materiales,
      subtotal_servicios: totales.subtotal_servicios,
      utilidad: totales.utilidad,
      subtotal: totales.subtotal,
      iva: totales.iva,
      total: totales.total,
      notas: normalizarTextoOpcional(payload.notas),
      valida_hasta: validaHasta,
    })
    .select(
      "id, organizacion_id, reparacion_id, numero, estado, utilidad_pct, iva_pct, subtotal_mano_obra, subtotal_materiales, subtotal_servicios, utilidad, subtotal, iva, total, notas, valida_hasta, created_at, updated_at",
    )
    .single();

  if (insErr) throw mapearErrorReparacion(insErr);

  if (manoObra.length > 0) {
    const moInsert = manoObra.map((m, idx) => ({
      organizacion_id: orgId,
      cotizacion_id: cot.id,
      trabajador: String(m.trabajador).trim(),
      operario_id: normalizarTextoOpcional(m.operario_id),
      descripcion: normalizarTextoOpcional(m.descripcion),
      horas: Number(m.horas),
      tarifa_hora: redondear2(Number(m.tarifa_hora)),
      importe: redondear2(Number(m.horas) * Number(m.tarifa_hora)),
      orden: idx + 1,
    }));
    const { error: moErr } = await serviceClient.from("reparacion_cotizacion_mano_obra").insert(moInsert);
    if (moErr) throw mapearErrorReparacion(moErr);
  }

  if (conceptos.length > 0) {
    const concInsert = conceptos.map((c, idx) => ({
      organizacion_id: orgId,
      cotizacion_id: cot.id,
      tipo: String(c.tipo || "pza").trim().toLowerCase(),
      descripcion: String(c.descripcion).trim(),
      cantidad: Number(c.cantidad),
      unidad: normalizarTextoOpcional(c.unidad),
      precio_unitario: redondear2(Number(c.precio_unitario)),
      importe: redondear2(Number(c.cantidad) * Number(c.precio_unitario)),
      orden: idx + 1,
    }));
    const { error: coErr } = await serviceClient.from("reparacion_cotizacion_conceptos").insert(concInsert);
    if (coErr) throw mapearErrorReparacion(coErr);
  }

  if (rep.estatus === "recibida" || rep.estatus === "en_revision") {
    await serviceClient
      .from("reparaciones")
      .update({ estatus: "cotizada" })
      .eq("id", reparacionId)
      .eq("organizacion_id", orgId);
  }

  const todas = await listarCotizacionesReparacion(supabase, orgId, reparacionId);
  return todas.find((c) => c.id === cot.id) || cot;
}

export async function actualizarCotizacionReparacionMotor(
  supabase: SupabaseClient,
  serviceClient: SupabaseClient,
  orgId: string,
  reparacionId: string,
  cotizacionId: string,
  payload: CotizacionRepPayload,
) {
  assertUuid(reparacionId, "reparación");
  assertUuid(cotizacionId, "cotización");

  const { data: actual, error: getErr } = await supabase
    .from("reparacion_cotizaciones")
    .select("id, organizacion_id, reparacion_id, estado")
    .eq("id", cotizacionId)
    .eq("reparacion_id", reparacionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (getErr) throw mapearErrorReparacion(getErr);
  if (!actual) throw new ReparacionError(404, "cotizacion_no_encontrada", "Cotización de reparación no encontrada.");

  if (actual.estado === "aprobada") {
    throw new ReparacionError(
      409,
      "cotizacion_aprobada_inmutable",
      "Una cotización aprobada no se puede editar; crea una nueva versión.",
    );
  }
  if (actual.estado === "cancelada") {
    throw new ReparacionError(400, "transicion_invalida", "No se puede editar una cotización cancelada.");
  }

  const { utilidadPct, ivaPct, validaHasta, manoObra, conceptos, totales } = prepararRenglonesYCalculo(payload);

  const { error: updErr } = await serviceClient
    .from("reparacion_cotizaciones")
    .update({
      utilidad_pct: utilidadPct,
      iva_pct: ivaPct,
      subtotal_mano_obra: totales.subtotal_mano_obra,
      subtotal_materiales: totales.subtotal_materiales,
      subtotal_servicios: totales.subtotal_servicios,
      utilidad: totales.utilidad,
      subtotal: totales.subtotal,
      iva: totales.iva,
      total: totales.total,
      notas: normalizarTextoOpcional(payload.notas),
      valida_hasta: validaHasta,
    })
    .eq("id", cotizacionId)
    .eq("organizacion_id", orgId);

  if (updErr) throw mapearErrorReparacion(updErr);

  const { error: delMoErr } = await serviceClient
    .from("reparacion_cotizacion_mano_obra")
    .delete()
    .eq("cotizacion_id", cotizacionId)
    .eq("organizacion_id", orgId);
  if (delMoErr) throw mapearErrorReparacion(delMoErr);

  const { error: delCoErr } = await serviceClient
    .from("reparacion_cotizacion_conceptos")
    .delete()
    .eq("cotizacion_id", cotizacionId)
    .eq("organizacion_id", orgId);
  if (delCoErr) throw mapearErrorReparacion(delCoErr);

  if (manoObra.length > 0) {
    const moInsert = manoObra.map((m, idx) => ({
      organizacion_id: orgId,
      cotizacion_id: cotizacionId,
      trabajador: String(m.trabajador).trim(),
      operario_id: normalizarTextoOpcional(m.operario_id),
      descripcion: normalizarTextoOpcional(m.descripcion),
      horas: Number(m.horas),
      tarifa_hora: redondear2(Number(m.tarifa_hora)),
      importe: redondear2(Number(m.horas) * Number(m.tarifa_hora)),
      orden: idx + 1,
    }));
    const { error: moErr } = await serviceClient.from("reparacion_cotizacion_mano_obra").insert(moInsert);
    if (moErr) throw mapearErrorReparacion(moErr);
  }

  if (conceptos.length > 0) {
    const concInsert = conceptos.map((c, idx) => ({
      organizacion_id: orgId,
      cotizacion_id: cotizacionId,
      tipo: String(c.tipo || "pza").trim().toLowerCase(),
      descripcion: String(c.descripcion).trim(),
      cantidad: Number(c.cantidad),
      unidad: normalizarTextoOpcional(c.unidad),
      precio_unitario: redondear2(Number(c.precio_unitario)),
      importe: redondear2(Number(c.cantidad) * Number(c.precio_unitario)),
      orden: idx + 1,
    }));
    const { error: coErr } = await serviceClient.from("reparacion_cotizacion_conceptos").insert(concInsert);
    if (coErr) throw mapearErrorReparacion(coErr);
  }

  const todas = await listarCotizacionesReparacion(supabase, orgId, reparacionId);
  return todas.find((c) => c.id === cotizacionId) || null;
}

export async function cambiarEstadoCotizacionReparacionMotor(
  supabase: SupabaseClient,
  serviceClient: SupabaseClient,
  orgId: string,
  reparacionId: string,
  cotizacionId: string,
  nuevoEstado: EstadoCotizacionReparacion,
) {
  assertUuid(reparacionId, "reparación");
  assertUuid(cotizacionId, "cotización");

  const { data: actual, error: getErr } = await supabase
    .from("reparacion_cotizaciones")
    .select("id, organizacion_id, reparacion_id, estado")
    .eq("id", cotizacionId)
    .eq("reparacion_id", reparacionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (getErr) throw mapearErrorReparacion(getErr);
  if (!actual) throw new ReparacionError(404, "cotizacion_no_encontrada", "Cotización de reparación no encontrada.");

  if (!esTransicionEstadoCotizacionRepValida(actual.estado as EstadoCotizacionReparacion, nuevoEstado)) {
    throw new ReparacionError(
      400,
      "transicion_invalida",
      `No se puede cambiar el estado de la cotización de '${actual.estado}' a '${nuevoEstado}'.`,
    );
  }

  const { data, error } = await serviceClient
    .from("reparacion_cotizaciones")
    .update({ estado: nuevoEstado })
    .eq("id", cotizacionId)
    .eq("organizacion_id", orgId)
    .select(
      "id, organizacion_id, reparacion_id, numero, estado, utilidad_pct, iva_pct, subtotal_mano_obra, subtotal_materiales, subtotal_servicios, utilidad, subtotal, iva, total, notas, valida_hasta, created_at, updated_at",
    )
    .single();

  if (error) throw mapearErrorReparacion(error);

  if (nuevoEstado === "aprobada") {
    const { data: rep } = await supabase
      .from("reparaciones")
      .select("estatus")
      .eq("id", reparacionId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (rep && (rep.estatus === "recibida" || rep.estatus === "en_revision" || rep.estatus === "cotizada")) {
      await serviceClient
        .from("reparaciones")
        .update({ estatus: "aprobada" })
        .eq("id", reparacionId)
        .eq("organizacion_id", orgId);
    }
  }

  return data;
}

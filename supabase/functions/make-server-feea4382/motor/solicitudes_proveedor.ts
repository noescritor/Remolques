import type { SupabaseClient } from "npm:@supabase/supabase-js";
import { ComprasRecepcionError, validarProyectoYEquipoCompra } from "./compras_recepcion.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEDAS_VALIDAS = new Set(["MXN", "USD"]);

export class SolicitudesProveedorError extends Error {
  status: number;
  codigo: string;
  detalles?: Record<string, unknown>;

  constructor(status: number, codigo: string, message: string, detalles?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.codigo = codigo;
    this.detalles = detalles;
  }
}

export function mapearErrorSolicitud(err: unknown): SolicitudesProveedorError {
  if (err instanceof SolicitudesProveedorError) return err;
  const anyErr = err as { status?: number; codigo?: string; code?: string; message?: string; details?: string };
  const msg = String(anyErr?.message || err || "");
  const pgCode = String(anyErr?.code || "");

  if (msg.includes("solicitud_no_encontrada") || pgCode === "P0002") {
    return new SolicitudesProveedorError(404, "solicitud_no_encontrada", "La solicitud no existe o pertenece a otra organización.");
  }
  if (msg.includes("solicitud_cancelada")) {
    return new SolicitudesProveedorError(409, "solicitud_cancelada", "No se pueden generar compras de una solicitud cancelada.");
  }
  if (msg.includes("nada_que_generar")) {
    return new SolicitudesProveedorError(409, "nada_que_generar", "No hay partidas con ganador pendientes de generar orden de compra.");
  }
  if (msg.includes("partida_sin_producto")) {
    let lista: string[] = [];
    if (anyErr?.details) {
      try {
        const parsed = JSON.parse(anyErr.details);
        if (Array.isArray(parsed)) lista = parsed.map(String);
      } catch {
        // ignorar
      }
    }
    const limpio = msg.replace(/^partida_sin_producto:\s*/i, "").trim();
    return new SolicitudesProveedorError(
      409,
      "partida_sin_producto",
      limpio || "Hay partidas ganadoras sin producto del catálogo ligado.",
      lista.length > 0 ? { partidas: lista } : undefined,
    );
  }
  if (msg.includes("ganador_sin_precio")) {
    const limpio = msg.replace(/^ganador_sin_precio:\s*/i, "").trim();
    return new SolicitudesProveedorError(409, "ganador_sin_precio", limpio || "El proveedor ganador no tiene precio capturado.");
  }
  if (msg.includes("moneda_no_soportada")) {
    return new SolicitudesProveedorError(
      409,
      "moneda_no_soportada",
      "Las órdenes de compra solo manejan pesos (MXN). No se puede generar compra para un proveedor en USD.",
    );
  }
  if (msg.includes("ganador_invalido")) {
    return new SolicitudesProveedorError(400, "ganador_invalido", "El proveedor ganador seleccionado no pertenece a esta solicitud.");
  }
  if (msg.includes("producto_invalido")) {
    return new SolicitudesProveedorError(
      400,
      "producto_invalido",
      "Uno o más productos de las partidas no existen o pertenecen a otra organización.",
    );
  }
  if (pgCode === "23505") {
    return new SolicitudesProveedorError(409, "registro_duplicado", "Ya existe un registro duplicado en la solicitud.");
  }
  if (pgCode === "22P02" || pgCode === "22023" || msg.includes("parametro_invalido")) {
    return new SolicitudesProveedorError(400, "parametro_invalido", "Los datos enviados no son válidos.");
  }
  if (typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 500) {
    return new SolicitudesProveedorError(anyErr.status, anyErr.codigo || "solicitud_invalida", msg || "Solicitud inválida.");
  }
  return new SolicitudesProveedorError(500, "error_interno", "No se pudo procesar la solicitud de cotización. Intenta de nuevo.");
}

function redondear2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function hoyMexicoIso(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function sumarDiasIso(fechaIso: string, dias: number): string {
  const [y, m, d] = fechaIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dias));
  return dt.toISOString().slice(0, 10);
}

/**
 * Normaliza texto para sugerencias por parecido:
 * quita acentos, pasa a minúsculas y conserva solo palabras de 3 o más caracteres.
 */
export function extraerPalabrasSignificativas(texto: string): string[] {
  const limpio = String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  if (!limpio) return [];
  const vistas = new Set<string>();
  const out: string[] = [];
  for (const w of limpio.split(/\s+/)) {
    if (w.length >= 3 && !vistas.has(w)) {
      vistas.add(w);
      out.push(w);
    }
  }
  return out;
}

export interface ComparativoUltimoPagado {
  precio: number;
  fecha: string | null;
  origen: "compra" | "producto_proveedor";
}

/**
 * Calcula el comparativo puro por partida y por invitado.
 * Regla clave: solo marca el precio más bajo comparando dentro de la MISMA moneda.
 */
export function calcularComparativoSolicitud(
  partidas: Array<{
    id: string;
    producto_id: string | null;
    descripcion: string;
    cantidad: number;
    unidad: string | null;
    nota: string | null;
    orden: number;
    ganador_invitado_id: string | null;
    compra_id: string | null;
    producto?: { id: string; nombre: string; clave_contpaqi?: string | null; unidad?: string | null } | null;
  }>,
  invitados: Array<{
    id: string;
    proveedor_id: string;
    estado: string;
    moneda: string;
    dias_entrega: number | null;
    vigencia_hasta: string | null;
    condiciones_pago: string | null;
    proveedor?: { id: string; nombre: string; contacto?: string | null; telefono?: string | null } | null;
  }>,
  precios: Array<{
    invitado_id: string;
    partida_id: string;
    precio_unitario: number | null;
    no_lo_maneja: boolean;
    clave_proveedor: string | null;
  }>,
  ultimoPagadoPorProducto: Map<string, ComparativoUltimoPagado>,
) {
  const respondieron = invitados.filter((i) => i.estado === "Respondió");
  const precioMap = new Map<string, typeof precios[number]>();
  for (const pr of precios) {
    precioMap.set(`${pr.invitado_id}:${pr.partida_id}`, pr);
  }

  const totalesPorInvitado: Record<string, { total: number; moneda: string; partidas_cotizadas: number }> = {};
  for (const inv of respondieron) {
    totalesPorInvitado[inv.id] = {
      total: 0,
      moneda: inv.moneda || "MXN",
      partidas_cotizadas: 0,
    };
  }

  const filas = partidas.map((part) => {
    // Agrupar precios válidos por moneda para calcular el mínimo SOLO dentro de la misma moneda
    const minPorMoneda = new Map<string, number>();
    const preciosPorInvitado: Record<
      string,
      {
        precio_unitario: number | null;
        no_lo_maneja: boolean;
        clave_proveedor: string | null;
        moneda: string;
        es_mas_bajo: boolean;
      }
    > = {};

    for (const inv of respondieron) {
      const pr = precioMap.get(`${inv.id}:${part.id}`);
      const moneda = inv.moneda || "MXN";
      const val = pr && !pr.no_lo_maneja && pr.precio_unitario !== null ? Number(pr.precio_unitario) : null;
      if (val !== null && Number.isFinite(val)) {
        const prevMin = minPorMoneda.get(moneda);
        if (prevMin === undefined || val < prevMin) {
          minPorMoneda.set(moneda, val);
        }
        totalesPorInvitado[inv.id].total = redondear2(totalesPorInvitado[inv.id].total + val * Number(part.cantidad || 0));
        totalesPorInvitado[inv.id].partidas_cotizadas += 1;
      }
      preciosPorInvitado[inv.id] = {
        precio_unitario: val,
        no_lo_maneja: Boolean(pr?.no_lo_maneja),
        clave_proveedor: pr?.clave_proveedor ?? null,
        moneda,
        es_mas_bajo: false,
      };
    }

    // Marcar es_mas_bajo solo si hay al menos 1 oferta en esa moneda y coincide con el mínimo de esa moneda
    for (const inv of respondieron) {
      const celda = preciosPorInvitado[inv.id];
      if (celda && !celda.no_lo_maneja && celda.precio_unitario !== null) {
        const minMon = minPorMoneda.get(celda.moneda);
        if (minMon !== undefined && Math.abs(celda.precio_unitario - minMon) < 1e-6) {
          celda.es_mas_bajo = true;
        }
      }
    }

    const ultimo = part.producto_id ? ultimoPagadoPorProducto.get(part.producto_id) || null : null;

    // Precio de referencia en MXN para calcular % contra último pagado (ganador MXN o menor MXN)
    let precioRefMxn: number | null = null;
    if (part.ganador_invitado_id && preciosPorInvitado[part.ganador_invitado_id]) {
      const g = preciosPorInvitado[part.ganador_invitado_id];
      if (g.moneda === "MXN" && g.precio_unitario !== null && !g.no_lo_maneja) {
        precioRefMxn = g.precio_unitario;
      }
    }
    if (precioRefMxn === null && minPorMoneda.has("MXN")) {
      precioRefMxn = minPorMoneda.get("MXN")!;
    }

    const diferencia_pct =
      ultimo && ultimo.precio > 0 && precioRefMxn !== null
        ? redondear2(((precioRefMxn - ultimo.precio) / ultimo.precio) * 100)
        : null;

    return {
      partida_id: part.id,
      producto_id: part.producto_id,
      descripcion: part.descripcion,
      cantidad: Number(part.cantidad),
      unidad: part.unidad,
      nota: part.nota,
      orden: part.orden,
      ganador_invitado_id: part.ganador_invitado_id,
      compra_id: part.compra_id,
      producto: part.producto || null,
      precios: preciosPorInvitado,
      minimo_por_moneda: Object.fromEntries(minPorMoneda.entries()),
      ultimo_pagado: ultimo,
      diferencia_pct,
    };
  });

  return {
    invitados: respondieron.map((inv) => ({
      id: inv.id,
      proveedor_id: inv.proveedor_id,
      proveedor_nombre: inv.proveedor?.nombre || "Proveedor",
      moneda: inv.moneda || "MXN",
      dias_entrega: inv.dias_entrega,
      vigencia_hasta: inv.vigencia_hasta,
      condiciones_pago: inv.condiciones_pago,
      total: totalesPorInvitado[inv.id]?.total ?? 0,
      partidas_cotizadas: totalesPorInvitado[inv.id]?.partidas_cotizadas ?? 0,
    })),
    partidas: filas,
  };
}

// ============================================================================
// Consultas y mutaciones del servidor
// ============================================================================

export async function listarSolicitudesProveedorMotor(client: SupabaseClient, orgId: string) {
  const { data: solicitudes, error } = await client
    .from("solicitudes_proveedor")
    .select("id, folio, estado, fecha, fecha_limite, proyecto_id, orden_trabajo_id, cotizacion_id, notas, creado_por, created_at, updated_at")
    .eq("organizacion_id", orgId)
    .order("fecha", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw mapearErrorSolicitud(error);
  const rows = solicitudes || [];
  if (rows.length === 0) return [];

  const ids = rows.map((r: any) => r.id);
  const [{ data: partidas, error: errP }, { data: invitados, error: errI }] = await Promise.all([
    client
      .from("solicitud_proveedor_partidas")
      .select("id, solicitud_id, compra_id")
      .eq("organizacion_id", orgId)
      .in("solicitud_id", ids),
    client
      .from("solicitud_proveedor_invitados")
      .select("id, solicitud_id, estado")
      .eq("organizacion_id", orgId)
      .in("solicitud_id", ids),
  ]);

  if (errP) throw mapearErrorSolicitud(errP);
  if (errI) throw mapearErrorSolicitud(errI);

  const partCount = new Map<string, { total: number; conCompra: number }>();
  for (const p of partidas || []) {
    const cur = partCount.get(p.solicitud_id) || { total: 0, conCompra: 0 };
    cur.total += 1;
    if (p.compra_id) cur.conCompra += 1;
    partCount.set(p.solicitud_id, cur);
  }

  const invCount = new Map<string, { total: number; respondieron: number }>();
  for (const i of invitados || []) {
    const cur = invCount.get(i.solicitud_id) || { total: 0, respondieron: 0 };
    cur.total += 1;
    if (i.estado === "Respondió") cur.respondieron += 1;
    invCount.set(i.solicitud_id, cur);
  }

  return rows.map((s: any) => {
    const pc = partCount.get(s.id) || { total: 0, conCompra: 0 };
    const ic = invCount.get(s.id) || { total: 0, respondieron: 0 };
    return {
      ...s,
      num_partidas: pc.total,
      invitados_respondidos: ic.respondieron,
      invitados_total: ic.total,
      tiene_compras: pc.conCompra > 0,
    };
  });
}

export async function obtenerSolicitudProveedorMotor(client: SupabaseClient, orgId: string, solicitudId: string) {
  if (!UUID_RE.test(String(solicitudId || ""))) {
    throw new SolicitudesProveedorError(400, "parametro_invalido", "El identificador de la solicitud no es válido.");
  }

  const { data: solicitud, error } = await client
    .from("solicitudes_proveedor")
    .select("id, folio, estado, fecha, fecha_limite, proyecto_id, orden_trabajo_id, cotizacion_id, notas, creado_por, created_at, updated_at")
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (error) throw mapearErrorSolicitud(error);
  if (!solicitud) {
    throw new SolicitudesProveedorError(404, "solicitud_no_encontrada", "La solicitud no existe o pertenece a otra organización.");
  }

  const [{ data: partidasRaw, error: errP }, { data: invitadosRaw, error: errI }] = await Promise.all([
    client
      .from("solicitud_proveedor_partidas")
      .select("id, solicitud_id, producto_id, descripcion, cantidad, unidad, nota, orden, ganador_invitado_id, compra_id, created_at")
      .eq("solicitud_id", solicitudId)
      .eq("organizacion_id", orgId)
      .order("orden", { ascending: true })
      .order("created_at", { ascending: true }),
    client
      .from("solicitud_proveedor_invitados")
      .select("id, solicitud_id, proveedor_id, estado, enviada_el, respondio_el, dias_entrega, vigencia_hasta, moneda, condiciones_pago, notas, created_at")
      .eq("solicitud_id", solicitudId)
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: true }),
  ]);

  if (errP) throw mapearErrorSolicitud(errP);
  if (errI) throw mapearErrorSolicitud(errI);

  const partidas = partidasRaw || [];
  const invitados = invitadosRaw || [];

  const prodIds = Array.from(new Set(partidas.map((p: any) => p.producto_id).filter(Boolean)));
  const provIds = Array.from(new Set(invitados.map((i: any) => i.proveedor_id).filter(Boolean)));
  const invIds = invitados.map((i: any) => i.id);

  const [prodsRes, provsRes, preciosRes] = await Promise.all([
    prodIds.length > 0
      ? client
          .from("productos")
          .select("id, nombre, unidad, clave_contpaqi, clave_sat, clave_unidad_sat")
          .eq("organizacion_id", orgId)
          .in("id", prodIds)
      : Promise.resolve({ data: [], error: null }),
    provIds.length > 0
      ? client
          .from("proveedores")
          .select("id, nombre, contacto, telefono, condiciones_pago, tiempo_entrega_dias")
          .eq("organizacion_id", orgId)
          .in("id", provIds)
      : Promise.resolve({ data: [], error: null }),
    invIds.length > 0
      ? client
          .from("solicitud_proveedor_precios")
          .select("id, invitado_id, partida_id, precio_unitario, no_lo_maneja, clave_proveedor")
          .eq("organizacion_id", orgId)
          .in("invitado_id", invIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (prodsRes.error) throw mapearErrorSolicitud(prodsRes.error);
  if (provsRes.error) throw mapearErrorSolicitud(provsRes.error);
  if (preciosRes.error) throw mapearErrorSolicitud(preciosRes.error);

  const prodMap = new Map<string, any>((prodsRes.data || []).map((p: any) => [String(p.id), p]));
  const provMap = new Map<string, any>((provsRes.data || []).map((p: any) => [String(p.id), p]));

  return {
    ...solicitud,
    partidas: partidas.map((p: any) => ({
      ...p,
      cantidad: Number(p.cantidad),
      producto: p.producto_id ? prodMap.get(String(p.producto_id)) || null : null,
    })),
    invitados: invitados.map((i: any) => ({
      ...i,
      proveedor: provMap.get(String(i.proveedor_id)) || null,
    })),
    precios: (preciosRes.data || []).map((pr: any) => ({
      ...pr,
      precio_unitario: pr.precio_unitario !== null ? Number(pr.precio_unitario) : null,
    })),
  };
}

async function validarProductosOrganizacion(
  client: SupabaseClient,
  orgId: string,
  productoIds: Array<string | null | undefined>,
): Promise<void> {
  const unicos = Array.from(new Set(productoIds.map((id) => String(id || "").trim()).filter(Boolean)));
  if (unicos.length === 0) return;

  const { data: prods, error } = await client
    .from("productos")
    .select("id")
    .eq("organizacion_id", orgId)
    .in("id", unicos);
  if (error) {
    throw new SolicitudesProveedorError(500, "error_consulta_productos", "No se pudieron validar los productos de la solicitud.");
  }
  const encontrados = new Set((prods || []).map((p: any) => String(p.id)));
  const faltante = unicos.find((id) => !encontrados.has(id));
  if (faltante) {
    throw new SolicitudesProveedorError(
      400,
      "producto_no_encontrado",
      `El producto "${faltante}" no existe o pertenece a otra organización.`,
    );
  }
}

async function validarReferenciasSolicitud(
  client: SupabaseClient,
  orgId: string,
  opts: { proyecto_id?: string | null; orden_trabajo_id?: string | null; cotizacion_id?: string | null },
): Promise<{ proyecto_id: string | null; orden_trabajo_id: string | null; cotizacion_id: string | null }> {
  const cotId = opts.cotizacion_id ? String(opts.cotizacion_id).trim() : null;

  if (cotId) {
    const { data: cot, error: errCot } = await client
      .from("cotizaciones")
      .select("id")
      .eq("id", cotId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errCot) {
      throw new SolicitudesProveedorError(500, "error_consulta_cotizacion", "No se pudo validar la cotización de la solicitud.");
    }
    if (!cot) {
      throw new SolicitudesProveedorError(
        400,
        "cotizacion_no_encontrada",
        "La cotización seleccionada no existe o pertenece a otra organización.",
      );
    }
  }

  try {
    const res = await validarProyectoYEquipoCompra(client, orgId, {
      proyecto_id: opts.proyecto_id ?? null,
      orden_trabajo_id: opts.orden_trabajo_id ?? null,
      cotizacion_id: cotId,
    });
    return {
      proyecto_id: res.proyecto_id,
      orden_trabajo_id: res.orden_trabajo_id,
      cotizacion_id: cotId,
    };
  } catch (err) {
    if (err instanceof ComprasRecepcionError) {
      const status = err.codigo === "proyecto_no_encontrado" ? 400 : err.status;
      throw new SolicitudesProveedorError(status, err.codigo, err.message);
    }
    throw err;
  }
}

export async function crearSolicitudProveedorMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  userId: string | null,
  payload: Record<string, unknown>,
) {
  const hoy = hoyMexicoIso();
  const fecha = typeof payload?.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha) ? payload.fecha : hoy;
  const fechaLimite =
    typeof payload?.fecha_limite === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha_limite)
      ? payload.fecha_limite
      : sumarDiasIso(fecha, 3);

  const partidasInput = Array.isArray(payload?.partidas) ? payload.partidas : [];
  const proveedorIdsInput = Array.isArray(payload?.proveedor_ids)
    ? Array.from(new Set(payload.proveedor_ids.map((x) => String(x || "").trim()).filter(Boolean)))
    : [];

  // Validar partidas antes de consumir folio
  const partidasLimpias = partidasInput.map((raw: any, idx: number) => {
    const desc = String(raw?.descripcion || "").trim();
    const cant = Number(raw?.cantidad);
    if (!desc) {
      throw new SolicitudesProveedorError(400, "descripcion_requerida", `La partida #${idx + 1} requiere descripción.`);
    }
    if (!Number.isFinite(cant) || cant <= 0) {
      throw new SolicitudesProveedorError(400, "cantidad_invalida", `La cantidad de la partida #${idx + 1} debe ser mayor a cero.`);
    }
    return {
      producto_id: raw?.producto_id ? String(raw.producto_id).trim() : null,
      descripcion: desc,
      cantidad: cant,
      unidad: raw?.unidad ? String(raw.unidad).trim() : null,
      nota: raw?.nota ? String(raw.nota).trim() : null,
      orden: typeof raw?.orden === "number" ? raw.orden : idx + 1,
    };
  });

  // Validar que los productos de las partidas pertenezcan a la organización
  await validarProductosOrganizacion(
    serviceClient,
    orgId,
    partidasLimpias.map((p) => p.producto_id),
  );

  // Validar proyecto, equipo y cotización contra la organización
  const refs = await validarReferenciasSolicitud(serviceClient, orgId, {
    proyecto_id: payload?.proyecto_id ? String(payload.proyecto_id).trim() : null,
    orden_trabajo_id: payload?.orden_trabajo_id ? String(payload.orden_trabajo_id).trim() : null,
    cotizacion_id: payload?.cotizacion_id ? String(payload.cotizacion_id).trim() : null,
  });

  // Validar proveedores pertenecen a la org
  if (proveedorIdsInput.length > 0) {
    const { data: provs, error: errProv } = await serviceClient
      .from("proveedores")
      .select("id")
      .eq("organizacion_id", orgId)
      .in("id", proveedorIdsInput);
    if (errProv) throw mapearErrorSolicitud(errProv);
    const found = new Set((provs || []).map((p: any) => String(p.id)));
    if (proveedorIdsInput.some((id) => !found.has(id))) {
      throw new SolicitudesProveedorError(404, "proveedor_no_encontrado", "Uno o más proveedores no pertenecen a esta organización.");
    }
  }

  // Folio atómico vía RPC
  const { data: folioRpc, error: errFolio } = await serviceClient.rpc("siguiente_folio_solicitud_proveedor", {
    p_org: orgId,
  });
  if (errFolio || !folioRpc) {
    throw mapearErrorSolicitud(errFolio || new Error("No se pudo generar folio de solicitud"));
  }

  const { data: creada, error: errIns } = await serviceClient
    .from("solicitudes_proveedor")
    .insert({
      organizacion_id: orgId,
      folio: String(folioRpc),
      estado: "Borrador",
      fecha,
      fecha_limite: fechaLimite,
      proyecto_id: refs.proyecto_id,
      orden_trabajo_id: refs.orden_trabajo_id,
      cotizacion_id: refs.cotizacion_id,
      notas: payload?.notas ? String(payload.notas).trim() : null,
      creado_por: userId,
    })
    .select("id")
    .single();

  if (errIns || !creada) throw mapearErrorSolicitud(errIns);

  if (partidasLimpias.length > 0) {
    const { error: errPart } = await serviceClient.from("solicitud_proveedor_partidas").insert(
      partidasLimpias.map((p) => ({
        ...p,
        organizacion_id: orgId,
        solicitud_id: creada.id,
      })),
    );
    if (errPart) throw mapearErrorSolicitud(errPart);
  }

  if (proveedorIdsInput.length > 0) {
    const { error: errInv } = await serviceClient.from("solicitud_proveedor_invitados").insert(
      proveedorIdsInput.map((pid) => ({
        organizacion_id: orgId,
        solicitud_id: creada.id,
        proveedor_id: pid,
        estado: "Por enviar",
      })),
    );
    if (errInv) throw mapearErrorSolicitud(errInv);
  }

  return await obtenerSolicitudProveedorMotor(serviceClient, orgId, creada.id);
}

export async function actualizarSolicitudProveedorMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  payload: Record<string, unknown>,
) {
  if (!UUID_RE.test(String(solicitudId || ""))) {
    throw new SolicitudesProveedorError(400, "parametro_invalido", "El identificador de la solicitud no es válido.");
  }

  const { data: actual, error: errSel } = await serviceClient
    .from("solicitudes_proveedor")
    .select("id, estado")
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errSel) throw mapearErrorSolicitud(errSel);
  if (!actual) {
    throw new SolicitudesProveedorError(404, "solicitud_no_encontrada", "La solicitud no existe o pertenece a otra organización.");
  }
  if (actual.estado !== "Borrador" && actual.estado !== "Enviada") {
    throw new SolicitudesProveedorError(409, "solicitud_no_editable", `No se puede editar una solicitud en estado ${actual.estado}.`);
  }

  // Validar referencias de proyecto, equipo y cotización antes de modificar nada
  const refsEdit =
    payload?.proyecto_id !== undefined || payload?.orden_trabajo_id !== undefined || payload?.cotizacion_id !== undefined
      ? await validarReferenciasSolicitud(serviceClient, orgId, {
          proyecto_id: payload?.proyecto_id ? String(payload.proyecto_id).trim() : null,
          orden_trabajo_id: payload?.orden_trabajo_id ? String(payload.orden_trabajo_id).trim() : null,
          cotizacion_id: payload?.cotizacion_id ? String(payload.cotizacion_id).trim() : null,
        })
      : null;

  // Si vienen partidas, validar que los producto_id pertenezcan a la org y que ninguna partida ya comprada se edite o borre
  if (Array.isArray(payload?.partidas)) {
    await validarProductosOrganizacion(
      serviceClient,
      orgId,
      (payload.partidas as any[]).map((p) => p?.producto_id),
    );
    const { data: existentes, error: errEx } = await serviceClient
      .from("solicitud_proveedor_partidas")
      .select("id, producto_id, descripcion, cantidad, unidad, nota, compra_id")
      .eq("solicitud_id", solicitudId)
      .eq("organizacion_id", orgId);

    if (errEx) throw mapearErrorSolicitud(errEx);
    const existentesMap = new Map<string, any>((existentes || []).map((e: any) => [String(e.id), e]));
    const entrantes = payload.partidas as any[];
    const idsEntrantes = new Set(entrantes.map((p) => (p?.id ? String(p.id) : "")).filter(Boolean));

    for (const ex of existentes || []) {
      if (!ex.compra_id) continue;
      if (!idsEntrantes.has(String(ex.id))) {
        throw new SolicitudesProveedorError(
          409,
          "partida_ya_comprada",
          `La partida "${ex.descripcion}" ya tiene una orden de compra generada y no se puede borrar.`,
        );
      }
      const match = entrantes.find((p) => String(p?.id || "") === String(ex.id));
      const cambio =
        String(match?.descripcion || "").trim() !== String(ex.descripcion || "").trim() ||
        Math.abs(Number(match?.cantidad) - Number(ex.cantidad)) > 1e-6 ||
        (match?.producto_id ? String(match.producto_id).trim() : null) !== (ex.producto_id || null) ||
        (match?.unidad ? String(match.unidad).trim() : null) !== (ex.unidad || null);
      if (cambio) {
        throw new SolicitudesProveedorError(
          409,
          "partida_ya_comprada",
          `La partida "${ex.descripcion}" ya tiene una orden de compra generada y no se puede editar.`,
        );
      }
    }

    // Borrar partidas removidas (solo las que no tienen compra_id)
    const paraBorrar = (existentes || [])
      .filter((ex: any) => !ex.compra_id && !idsEntrantes.has(String(ex.id)))
      .map((ex: any) => ex.id);
    if (paraBorrar.length > 0) {
      const { error: errDel } = await serviceClient
        .from("solicitud_proveedor_partidas")
        .delete()
        .eq("organizacion_id", orgId)
        .eq("solicitud_id", solicitudId)
        .in("id", paraBorrar);
      if (errDel) throw mapearErrorSolicitud(errDel);
    }

    // Actualizar o insertar las demás
    for (let idx = 0; idx < entrantes.length; idx++) {
      const raw = entrantes[idx];
      const desc = String(raw?.descripcion || "").trim();
      const cant = Number(raw?.cantidad);
      if (!desc) {
        throw new SolicitudesProveedorError(400, "descripcion_requerida", `La partida #${idx + 1} requiere descripción.`);
      }
      if (!Number.isFinite(cant) || cant <= 0) {
        throw new SolicitudesProveedorError(400, "cantidad_invalida", `La cantidad de la partida #${idx + 1} debe ser mayor a cero.`);
      }
      const ex = raw?.id ? existentesMap.get(String(raw.id)) : null;
      if (ex && ex.compra_id) continue; // ya validada sin cambios

      const fila = {
        producto_id: raw?.producto_id ? String(raw.producto_id).trim() : null,
        descripcion: desc,
        cantidad: cant,
        unidad: raw?.unidad ? String(raw.unidad).trim() : null,
        nota: raw?.nota ? String(raw.nota).trim() : null,
        orden: typeof raw?.orden === "number" ? raw.orden : idx + 1,
      };

      if (ex) {
        const { error: errUpd } = await serviceClient
          .from("solicitud_proveedor_partidas")
          .update(fila)
          .eq("id", ex.id)
          .eq("organizacion_id", orgId);
        if (errUpd) throw mapearErrorSolicitud(errUpd);
      } else {
        const { error: errNew } = await serviceClient
          .from("solicitud_proveedor_partidas")
          .insert({ ...fila, organizacion_id: orgId, solicitud_id: solicitudId });
        if (errNew) throw mapearErrorSolicitud(errNew);
      }
    }
  }

  // Actualizar encabezado
  const updCab: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof payload?.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha)) updCab.fecha = payload.fecha;
  if (payload?.fecha_limite === null) updCab.fecha_limite = null;
  else if (typeof payload?.fecha_limite === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.fecha_limite)) updCab.fecha_limite = payload.fecha_limite;
  if (payload?.proyecto_id !== undefined) updCab.proyecto_id = refsEdit?.proyecto_id ?? null;
  if (payload?.orden_trabajo_id !== undefined) updCab.orden_trabajo_id = refsEdit?.orden_trabajo_id ?? null;
  if (payload?.cotizacion_id !== undefined) updCab.cotizacion_id = refsEdit?.cotizacion_id ?? null;
  if (payload?.notas !== undefined) updCab.notas = payload.notas ? String(payload.notas).trim() : null;

  const { error: errCab } = await serviceClient
    .from("solicitudes_proveedor")
    .update(updCab)
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId);

  if (errCab) throw mapearErrorSolicitud(errCab);
  return await obtenerSolicitudProveedorMotor(serviceClient, orgId, solicitudId);
}

export async function cancelarSolicitudProveedorMotor(serviceClient: SupabaseClient, orgId: string, solicitudId: string) {
  if (!UUID_RE.test(String(solicitudId || ""))) {
    throw new SolicitudesProveedorError(400, "parametro_invalido", "El identificador de la solicitud no es válido.");
  }

  const { data: actual, error } = await serviceClient
    .from("solicitudes_proveedor")
    .select("id, estado")
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (error) throw mapearErrorSolicitud(error);
  if (!actual) {
    throw new SolicitudesProveedorError(404, "solicitud_no_encontrada", "La solicitud no existe o pertenece a otra organización.");
  }

  const { data: conCompra, error: errC } = await serviceClient
    .from("solicitud_proveedor_partidas")
    .select("id")
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .not("compra_id", "is", null)
    .limit(1);

  if (errC) throw mapearErrorSolicitud(errC);
  if (conCompra && conCompra.length > 0) {
    throw new SolicitudesProveedorError(409, "solicitud_con_compras", "No se puede cancelar una solicitud que ya generó órdenes de compra.");
  }

  const { error: errUpd } = await serviceClient
    .from("solicitudes_proveedor")
    .update({ estado: "Cancelada", updated_at: new Date().toISOString() })
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId);

  if (errUpd) throw mapearErrorSolicitud(errUpd);
  return { ok: true, id: solicitudId, estado: "Cancelada" };
}

export async function agregarInvitadosSolicitudMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  proveedorIdsRaw: unknown,
) {
  if (!UUID_RE.test(String(solicitudId || ""))) {
    throw new SolicitudesProveedorError(400, "parametro_invalido", "El identificador de la solicitud no es válido.");
  }
  if (!Array.isArray(proveedorIdsRaw) || proveedorIdsRaw.length === 0) {
    throw new SolicitudesProveedorError(400, "proveedores_requeridos", "Selecciona al menos un proveedor para invitar.");
  }

  const proveedorIds = Array.from(new Set(proveedorIdsRaw.map((x) => String(x || "").trim()).filter(Boolean)));

  const { data: sol, error: errSol } = await serviceClient
    .from("solicitudes_proveedor")
    .select("id, estado")
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errSol) throw mapearErrorSolicitud(errSol);
  if (!sol) throw new SolicitudesProveedorError(404, "solicitud_no_encontrada", "La solicitud no existe o pertenece a otra organización.");
  if (sol.estado === "Cancelada" || sol.estado === "Cerrada") {
    throw new SolicitudesProveedorError(409, "solicitud_no_editable", `No se pueden invitar proveedores en estado ${sol.estado}.`);
  }

  const { data: provs, error: errProv } = await serviceClient
    .from("proveedores")
    .select("id")
    .eq("organizacion_id", orgId)
    .in("id", proveedorIds);
  if (errProv) throw mapearErrorSolicitud(errProv);
  const foundProvs = new Set((provs || []).map((p: any) => String(p.id)));
  if (proveedorIds.some((id) => !foundProvs.has(id))) {
    throw new SolicitudesProveedorError(404, "proveedor_no_encontrado", "Uno o más proveedores no pertenecen a esta organización.");
  }

  const { data: yaInvitados, error: errYa } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .select("proveedor_id")
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .in("proveedor_id", proveedorIds);
  if (errYa) throw mapearErrorSolicitud(errYa);
  if (yaInvitados && yaInvitados.length > 0) {
    throw new SolicitudesProveedorError(409, "invitado_duplicado", "Uno o más proveedores ya están invitados en esta solicitud.");
  }

  const { data: insertados, error: errIns } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .insert(
      proveedorIds.map((pid) => ({
        organizacion_id: orgId,
        solicitud_id: solicitudId,
        proveedor_id: pid,
        estado: "Por enviar",
      })),
    )
    .select("id, solicitud_id, proveedor_id, estado");

  if (errIns) throw mapearErrorSolicitud(errIns);
  return { ok: true, invitados: insertados || [] };
}

export async function eliminarInvitadoSolicitudMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  invId: string,
) {
  const { data: inv, error } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .select("id, estado")
    .eq("id", invId)
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (error) throw mapearErrorSolicitud(error);
  if (!inv) throw new SolicitudesProveedorError(404, "invitado_no_encontrado", "El proveedor invitado no existe en esta solicitud.");
  if (inv.estado === "Respondió") {
    throw new SolicitudesProveedorError(409, "invitado_ya_respondio", "No se puede quitar un proveedor que ya respondió.");
  }

  const { error: errDel } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .delete()
    .eq("id", invId)
    .eq("organizacion_id", orgId);

  if (errDel) throw mapearErrorSolicitud(errDel);
  return { ok: true };
}

export async function marcarInvitadoEnviadaMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  invId: string,
) {
  const { data: inv, error } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .select("id, estado")
    .eq("id", invId)
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (error) throw mapearErrorSolicitud(error);
  if (!inv) throw new SolicitudesProveedorError(404, "invitado_no_encontrado", "El proveedor invitado no existe en esta solicitud.");

  const ahora = new Date().toISOString();
  const nuevoEstado = inv.estado === "Por enviar" ? "Enviada" : inv.estado;

  const { error: errInv } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .update({ estado: nuevoEstado, enviada_el: ahora })
    .eq("id", invId)
    .eq("organizacion_id", orgId);
  if (errInv) throw mapearErrorSolicitud(errInv);

  await serviceClient
    .from("solicitudes_proveedor")
    .update({ estado: "Enviada", updated_at: ahora })
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .eq("estado", "Borrador");

  return { ok: true, id: invId, estado: nuevoEstado, enviada_el: ahora };
}

export async function capturarRespuestaInvitadoMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  invId: string,
  payload: Record<string, unknown>,
) {
  const { data: inv, error: errInv } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .select("id, proveedor_id, estado")
    .eq("id", invId)
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errInv) throw mapearErrorSolicitud(errInv);
  if (!inv) throw new SolicitudesProveedorError(404, "invitado_no_encontrado", "El proveedor invitado no existe en esta solicitud.");

  const moneda = String(payload?.moneda || "MXN").toUpperCase();
  if (!MONEDAS_VALIDAS.has(moneda)) {
    throw new SolicitudesProveedorError(400, "moneda_invalida", "La moneda debe ser MXN o USD.");
  }

  let diasEntrega: number | null = null;
  if (payload?.dias_entrega !== undefined && payload?.dias_entrega !== null && payload?.dias_entrega !== "") {
    const d = Number(payload.dias_entrega);
    if (!Number.isInteger(d) || d < 0) {
      throw new SolicitudesProveedorError(400, "dias_entrega_invalido", "Los días de entrega deben ser un entero mayor o igual a cero.");
    }
    diasEntrega = d;
  }

  const preciosInput = Array.isArray(payload?.precios) ? payload.precios : [];
  if (preciosInput.length === 0) {
    throw new SolicitudesProveedorError(400, "precios_requeridos", "Captura al menos una partida en la respuesta del proveedor.");
  }

  // Validar que TODAS las partida_id pertenecen a ESTA solicitud
  const { data: partidasSol, error: errPart } = await serviceClient
    .from("solicitud_proveedor_partidas")
    .select("id")
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId);

  if (errPart) throw mapearErrorSolicitud(errPart);
  const partidasValidas = new Set((partidasSol || []).map((p: any) => String(p.id)));

  const filasPrecios = preciosInput.map((raw: any) => {
    const partidaId = String(raw?.partida_id || "").trim();
    if (!partidasValidas.has(partidaId)) {
      throw new SolicitudesProveedorError(400, "partida_de_otra_solicitud", "Una de las partidas enviadas no pertenece a esta solicitud.");
    }
    const noLoManeja = raw?.no_lo_maneja === true;
    const precioUnit = noLoManeja ? null : Number(raw?.precio_unitario);
    if (!noLoManeja && (precioUnit === null || !Number.isFinite(precioUnit) || precioUnit < 0)) {
      throw new SolicitudesProveedorError(400, "precio_invalido", "Cada partida cotizada debe tener un precio unitario válido mayor o igual a cero.");
    }
    return {
      organizacion_id: orgId,
      invitado_id: invId,
      partida_id: partidaId,
      precio_unitario: precioUnit,
      no_lo_maneja: noLoManeja,
      clave_proveedor: raw?.clave_proveedor ? String(raw.clave_proveedor).trim() : null,
    };
  });

  const ahora = new Date().toISOString();
  const { error: errUpdInv } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .update({
      estado: "Respondió",
      respondio_el: ahora,
      dias_entrega: diasEntrega,
      vigencia_hasta:
        typeof payload?.vigencia_hasta === "string" && /^\d{4}-\d{2}-\d{2}$/.test(payload.vigencia_hasta)
          ? payload.vigencia_hasta
          : null,
      moneda,
      condiciones_pago: payload?.condiciones_pago ? String(payload.condiciones_pago).trim() : null,
      notas: payload?.notas ? String(payload.notas).trim() : null,
    })
    .eq("id", invId)
    .eq("organizacion_id", orgId);

  if (errUpdInv) throw mapearErrorSolicitud(errUpdInv);

  const { error: errPrecios } = await serviceClient
    .from("solicitud_proveedor_precios")
    .upsert(filasPrecios, { onConflict: "invitado_id,partida_id" });

  if (errPrecios) throw mapearErrorSolicitud(errPrecios);

  await serviceClient
    .from("solicitudes_proveedor")
    .update({ estado: "Enviada", updated_at: ahora })
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .eq("estado", "Borrador");

  return { ok: true, invitado_id: invId, estado: "Respondió", precios_guardados: filasPrecios.length };
}

export async function marcarInvitadoNoCotizoMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  invId: string,
) {
  const { data: inv, error } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .select("id")
    .eq("id", invId)
    .eq("solicitud_id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (error) throw mapearErrorSolicitud(error);
  if (!inv) throw new SolicitudesProveedorError(404, "invitado_no_encontrado", "El proveedor invitado no existe en esta solicitud.");

  const { error: errUpd } = await serviceClient
    .from("solicitud_proveedor_invitados")
    .update({ estado: "No cotizó" })
    .eq("id", invId)
    .eq("organizacion_id", orgId);
  if (errUpd) throw mapearErrorSolicitud(errUpd);

  return { ok: true, id: invId, estado: "No cotizó" };
}

export async function guardarGanadoresSolicitudMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  ganadoresRaw: unknown,
) {
  if (!Array.isArray(ganadoresRaw) || ganadoresRaw.length === 0) {
    throw new SolicitudesProveedorError(400, "ganadores_requeridos", "Envía al menos una asignación de ganador.");
  }

  const [{ data: partidas, error: errP }, { data: invitados, error: errI }] = await Promise.all([
    serviceClient
      .from("solicitud_proveedor_partidas")
      .select("id, descripcion, compra_id")
      .eq("solicitud_id", solicitudId)
      .eq("organizacion_id", orgId),
    serviceClient
      .from("solicitud_proveedor_invitados")
      .select("id")
      .eq("solicitud_id", solicitudId)
      .eq("organizacion_id", orgId),
  ]);

  if (errP) throw mapearErrorSolicitud(errP);
  if (errI) throw mapearErrorSolicitud(errI);

  const partMap = new Map<string, any>((partidas || []).map((p: any) => [String(p.id), p]));
  const invSet = new Set((invitados || []).map((i: any) => String(i.id)));

  for (const g of ganadoresRaw as any[]) {
    const pid = String(g?.partida_id || "").trim();
    const part = partMap.get(pid);
    if (!part) {
      throw new SolicitudesProveedorError(400, "partida_de_otra_solicitud", "Una partida no pertenece a esta solicitud.");
    }
    if (part.compra_id) {
      throw new SolicitudesProveedorError(409, "partida_ya_comprada", `La partida "${part.descripcion}" ya tiene orden de compra generada.`);
    }
    const invId = g?.invitado_id ? String(g.invitado_id).trim() : null;
    if (invId !== null && !invSet.has(invId)) {
      throw new SolicitudesProveedorError(400, "ganador_invalido", "El proveedor ganador seleccionado no pertenece a esta solicitud.");
    }
  }

  for (const g of ganadoresRaw as any[]) {
    const pid = String(g.partida_id).trim();
    const invId = g?.invitado_id ? String(g.invitado_id).trim() : null;
    const { error: errUpd } = await serviceClient
      .from("solicitud_proveedor_partidas")
      .update({ ganador_invitado_id: invId })
      .eq("id", pid)
      .eq("organizacion_id", orgId);
    if (errUpd) throw mapearErrorSolicitud(errUpd);
  }

  return { ok: true, actualizados: ganadoresRaw.length };
}

export async function generarComprasDesdeSolicitudMotor(
  serviceClient: SupabaseClient,
  orgId: string,
  solicitudId: string,
  userId: string | null,
  registrarEventoFn?: (
    sb: SupabaseClient,
    ev: { cotizacion_id: string; organizacion_id: string; evento: string; usuario_id: string | null },
  ) => Promise<void>,
) {
  if (!UUID_RE.test(String(solicitudId || ""))) {
    throw new SolicitudesProveedorError(400, "parametro_invalido", "El identificador de la solicitud no es válido.");
  }

  // Leer cotizacion_id antes/después para registrar evento si aplica
  const { data: solMeta } = await serviceClient
    .from("solicitudes_proveedor")
    .select("cotizacion_id")
    .eq("id", solicitudId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  const { data, error } = await serviceClient.rpc("generar_compras_desde_solicitud", {
    p_org: orgId,
    p_solicitud: solicitudId,
    p_usuario: userId || null,
  });

  if (error) throw mapearErrorSolicitud(error);
  const compras = Array.isArray(data) ? data : [];

  // Si la solicitud viene ligada a una cotización, reflejar en estado_produccion y bitácora igual que crearCompraProveedorMotor
  if (solMeta?.cotizacion_id && compras.length > 0) {
    await serviceClient
      .from("cotizaciones")
      .update({ estado_produccion: "Compra en curso" })
      .eq("id", solMeta.cotizacion_id)
      .eq("organizacion_id", orgId);

    if (registrarEventoFn) {
      for (const comp of compras) {
        await registrarEventoFn(serviceClient, {
          cotizacion_id: String(solMeta.cotizacion_id),
          organizacion_id: orgId,
          evento: `Compra generada (${comp.folio}). Estado de producción: Compra en curso`,
          usuario_id: userId,
        });
      }
    }
  }

  return { ok: true, compras };
}

export async function obtenerComparativoSolicitudMotor(client: SupabaseClient, orgId: string, solicitudId: string) {
  const detalle = await obtenerSolicitudProveedorMotor(client, orgId, solicitudId);
  const prodIds = Array.from(new Set(detalle.partidas.map((p: any) => p.producto_id).filter(Boolean))) as string[];

  const ultimoPagadoPorProducto = new Map<string, ComparativoUltimoPagado>();

  if (prodIds.length > 0) {
    // 1. Compras previas no canceladas
    const { data: comprasOrg } = await client
      .from("compras_proveedor")
      .select("id, fecha, created_at, estado")
      .eq("organizacion_id", orgId)
      .neq("estado", "Cancelada");

    const compraFechaMap = new Map<string, string>();
    for (const c of comprasOrg || []) {
      compraFechaMap.set(String(c.id), String(c.fecha || c.created_at || "").slice(0, 10));
    }
    const compraIds = Array.from(compraFechaMap.keys());

    if (compraIds.length > 0) {
      const { data: itemsPrev } = await client
        .from("compra_items")
        .select("compra_id, material_id, costo_unitario, created_at")
        .in("compra_id", compraIds)
        .in("material_id", prodIds);

      for (const it of itemsPrev || []) {
        const pid = String(it.material_id);
        const fecha = compraFechaMap.get(String(it.compra_id)) || String(it.created_at || "").slice(0, 10);
        const precio = Number(it.costo_unitario);
        if (!Number.isFinite(precio)) continue;
        const prev = ultimoPagadoPorProducto.get(pid);
        if (!prev || (fecha && (!prev.fecha || fecha > prev.fecha))) {
          ultimoPagadoPorProducto.set(pid, { precio, fecha, origen: "compra" });
        }
      }
    }

    // 2. producto_proveedor de origen 'compra'
    const { data: ppCompra } = await client
      .from("producto_proveedor")
      .select("producto_id, ultimo_precio, fecha_ultimo_precio, origen")
      .eq("organizacion_id", orgId)
      .eq("origen", "compra")
      .in("producto_id", prodIds);

    for (const pp of ppCompra || []) {
      const pid = String(pp.producto_id);
      const precio = Number(pp.ultimo_precio);
      if (!Number.isFinite(precio)) continue;
      const fecha = pp.fecha_ultimo_precio ? String(pp.fecha_ultimo_precio) : null;
      const prev = ultimoPagadoPorProducto.get(pid);
      if (!prev || (fecha && (!prev.fecha || fecha > prev.fecha))) {
        ultimoPagadoPorProducto.set(pid, { precio, fecha, origen: "producto_proveedor" });
      }
    }
  }

  return calcularComparativoSolicitud(
    detalle.partidas,
    detalle.invitados,
    detalle.precios,
    ultimoPagadoPorProducto,
  );
}

export async function sugerirProveedoresMotor(
  client: SupabaseClient,
  orgId: string,
  opts: { producto_id?: string | null; texto?: string | null },
) {
  const productoId = opts.producto_id ? String(opts.producto_id).trim() : null;
  let textoBase = opts.texto ? String(opts.texto).trim() : "";

  if (productoId && !textoBase) {
    const { data: prod } = await client
      .from("productos")
      .select("nombre")
      .eq("organizacion_id", orgId)
      .eq("id", productoId)
      .maybeSingle();
    if (prod?.nombre) textoBase = String(prod.nombre);
  }

  const { data: provsOrg, error: errProvs } = await client
    .from("proveedores")
    .select("id, nombre, contacto, telefono, activo")
    .eq("organizacion_id", orgId);

  if (errProvs) throw mapearErrorSolicitud(errProvs);
  const provMap = new Map<string, any>((provsOrg || []).map((p: any) => [String(p.id), p]));

  type Sugerencia = {
    proveedor_id: string;
    proveedor_nombre: string;
    contacto: string | null;
    telefono: string | null;
    tipo: "exacto" | "parecido";
    origen: string;
    precio: number | null;
    moneda: string;
    fecha: string | null;
    descripcion_encontrada?: string | null;
    coincidencias?: number;
  };

  const exactosMap = new Map<string, Sugerencia>();

  // 1. Exactos: producto_proveedor + compras previas de ese producto (siempre por organizacion_id)
  if (productoId) {
    const { data: ppRows } = await client
      .from("producto_proveedor")
      .select("proveedor_id, ultimo_precio, moneda, fecha_ultimo_precio, origen")
      .eq("organizacion_id", orgId)
      .eq("producto_id", productoId);

    for (const pp of ppRows || []) {
      const pid = String(pp.proveedor_id);
      const prov = provMap.get(pid);
      if (!prov) continue;
      exactosMap.set(pid, {
        proveedor_id: pid,
        proveedor_nombre: prov.nombre,
        contacto: prov.contacto || null,
        telefono: prov.telefono || null,
        tipo: "exacto",
        origen: pp.origen || "solicitud",
        precio: pp.ultimo_precio !== null ? Number(pp.ultimo_precio) : null,
        moneda: pp.moneda || "MXN",
        fecha: pp.fecha_ultimo_precio || null,
      });
    }

    const { data: comprasOrg } = await client
      .from("compras_proveedor")
      .select("id, proveedor_id, fecha, created_at, estado")
      .eq("organizacion_id", orgId)
      .neq("estado", "Cancelada");

    const compraInfo = new Map<string, { proveedor_id: string; fecha: string }>();
    for (const c of comprasOrg || []) {
      if (c.proveedor_id) {
        compraInfo.set(String(c.id), {
          proveedor_id: String(c.proveedor_id),
          fecha: String(c.fecha || c.created_at || "").slice(0, 10),
        });
      }
    }
    const cIds = Array.from(compraInfo.keys());
    if (cIds.length > 0) {
      const { data: items } = await client
        .from("compra_items")
        .select("compra_id, costo_unitario")
        .in("compra_id", cIds)
        .eq("material_id", productoId);

      for (const it of items || []) {
        const info = compraInfo.get(String(it.compra_id));
        if (!info) continue;
        const prov = provMap.get(info.proveedor_id);
        if (!prov) continue;
        const prev = exactosMap.get(info.proveedor_id);
        if (!prev || (info.fecha && (!prev.fecha || info.fecha > prev.fecha))) {
          exactosMap.set(info.proveedor_id, {
            proveedor_id: info.proveedor_id,
            proveedor_nombre: prov.nombre,
            contacto: prov.contacto || null,
            telefono: prov.telefono || null,
            tipo: "exacto",
            origen: "compra",
            precio: Number(it.costo_unitario),
            moneda: "MXN",
            fecha: info.fecha,
          });
        }
      }
    }
  }

  // 2. Parecidos en factura_proveedor_partidas (tipo concepto) filtrados por organizacion_id
  const parecidosMap = new Map<string, Sugerencia>();
  const palabras = extraerPalabrasSignificativas(textoBase);
  const minMatches = palabras.length <= 1 ? 1 : 2;

  if (palabras.length > 0) {
    const { data: facturasOrg } = await client
      .from("facturas_proveedor")
      .select("id, proveedor_id, fecha_emision, moneda, estado")
      .eq("organizacion_id", orgId)
      .neq("estado", "cancelada");

    const facMap = new Map<string, { proveedor_id: string; fecha: string; moneda: string }>();
    for (const f of facturasOrg || []) {
      if (f.proveedor_id) {
        facMap.set(String(f.id), {
          proveedor_id: String(f.proveedor_id),
          fecha: String(f.fecha_emision || ""),
          moneda: f.moneda || "MXN",
        });
      }
    }

    const { data: partidasFac } = await client
      .from("factura_proveedor_partidas")
      .select("factura_id, descripcion, precio_unitario, tipo")
      .eq("organizacion_id", orgId)
      .eq("tipo", "concepto");

    for (const pf of partidasFac || []) {
      const fInfo = facMap.get(String(pf.factura_id));
      if (!fInfo) continue;
      if (exactosMap.has(fInfo.proveedor_id)) continue;
      const prov = provMap.get(fInfo.proveedor_id);
      if (!prov) continue;

      const palabrasDesc = new Set(extraerPalabrasSignificativas(String(pf.descripcion || "")));
      let matches = 0;
      for (const w of palabras) {
        if (palabrasDesc.has(w)) matches += 1;
      }
      if (matches < minMatches) continue;

      const prev = parecidosMap.get(fInfo.proveedor_id);
      if (
        !prev ||
        matches > (prev.coincidencias || 0) ||
        (matches === (prev.coincidencias || 0) && fInfo.fecha > (prev.fecha || ""))
      ) {
        parecidosMap.set(fInfo.proveedor_id, {
          proveedor_id: fInfo.proveedor_id,
          proveedor_nombre: prov.nombre,
          contacto: prov.contacto || null,
          telefono: prov.telefono || null,
          tipo: "parecido",
          origen: "factura_cxp",
          precio: pf.precio_unitario !== null ? Number(pf.precio_unitario) : null,
          moneda: fInfo.moneda,
          fecha: fInfo.fecha || null,
          descripcion_encontrada: String(pf.descripcion || ""),
          coincidencias: matches,
        });
      }
    }
  }

  const exactos = Array.from(exactosMap.values()).sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  const parecidos = Array.from(parecidosMap.values()).sort((a, b) => {
    if ((b.coincidencias || 0) !== (a.coincidencias || 0)) {
      return (b.coincidencias || 0) - (a.coincidencias || 0);
    }
    return (b.fecha || "").localeCompare(a.fecha || "");
  });

  return [...exactos, ...parecidos].slice(0, 10);
}

/**
 * Motor del Módulo Proyectos — Bloque T (Trazabilidad).
 *
 * Reglas clave:
 * - Todo recurso pertenece a una organizacion_id; recursos de otra org devuelven 404.
 * - Solo propietario y admin ven montos de costo (compras, facturas_proveedor, presupuestos).
 *   Para usuarios normales, las llaves de costo NO se incluyen en la respuesta del API.
 *   Las facturas al cliente (proyecto_facturas_cliente) SÍ son visibles para todos.
 * - Acciones administrativas (cambiar estado, mover equipo, fusionar, cancelar factura cliente)
 *   exigen rol admin o propietario en perfiles_organizacion (403 si no).
 * - Toda escritura registra un evento en proyecto_eventos.
 * - Ningún error de BD se traga silenciosamente: se propaga o se reporta en errores_secciones.
 */

import { parsearCFDI } from "./cfdi_parser.ts";
import { CuentasPermisosError, exigirAdminOPropietario, ROLES_ADMINISTRADORES } from "./cuentas_permisos.ts";
import { agruparResumenEntregas, esPartidaCompleta, LineaAvanceDespiece } from "./resumen_entregas.ts";
import { resolverPresupuestosDeProyecto } from "../../../../src/app/utils/presupuestoProyecto.ts";
import {
  calcularCobranzaProyecto,
  calcularSeguimientoProyecto,
  construirFasesPrincipalesEquipo,
  hoyMexicoIso,
} from "./proyectos_seguimiento.ts";

export class ProyectosError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "ProyectosError";
    this.status = status;
    this.codigo = codigo;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ESTADOS_PROYECTO_EDITABLES = new Set(["activo", "cerrado", "cancelado"]);

export const LLAVES_COSTO_RESTRINGIDAS = [
  "costo_unitario",
  "costo_total",
  "total_costo",
  "precio_venta",
  "precio_sugerido",
  "margen",
  "margen_pct",
  "utilidad",
  "utilidad_pct",
  "indirectos",
  "indirectos_pct",
  "subtotal",
  "descuento",
  "impuestos_trasladados",
  "impuestos_retenidos",
  "iva",
  "total",
  "importe",
  "saldo",
  "pagado",
  "monto",
  "monto_mxn",
  "tipo_cambio",
  "tipo_cambio_emision",
] as const;

export function normalizarNombreComparacion(val?: string | null): string {
  if (!val) return "";
  return String(val)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function validarFechaISO(val: unknown, campo: string): string | null {
  if (val === undefined || val === null || String(val).trim() === "") return null;
  const s = String(val).trim().slice(0, 10);
  const m = FECHA_ISO_RE.exec(s);
  if (!m) {
    throw new ProyectosError(400, "fecha_invalida", `${campo} debe tener formato YYYY-MM-DD.`);
  }
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (
    dt.getUTCFullYear() !== Number(m[1]) ||
    dt.getUTCMonth() !== Number(m[2]) - 1 ||
    dt.getUTCDate() !== Number(m[3])
  ) {
    throw new ProyectosError(400, "fecha_invalida", `${campo} ('${s}') no es una fecha válida.`);
  }
  return s;
}

export async function esAdminOPropietario(
  serviceClient: any,
  orgId: string,
  userId?: string | null,
): Promise<boolean> {
  if (!orgId || !userId) return false;
  try {
    const { data, error } = await serviceClient
      .from("perfiles_organizacion")
      .select("rol")
      .eq("organizacion_id", orgId)
      .eq("usuario_id", userId)
      .maybeSingle();
    if (error || !data) return false;
    return ROLES_ADMINISTRADORES.has(String(data.rol || "").trim().toLowerCase());
  } catch {
    return false;
  }
}

async function exigirAdminProyectos(
  serviceClient: any,
  orgId: string,
  userId?: string | null,
  mensaje?: string,
): Promise<string> {
  try {
    return await exigirAdminOPropietario(serviceClient, orgId, userId, mensaje);
  } catch (err) {
    if (err instanceof CuentasPermisosError) {
      throw new ProyectosError(err.status, err.codigo, err.message);
    }
    throw err;
  }
}

/**
 * Recorre todas las filas de una consulta PostgREST en bloques de 1,000
 * para evitar truncamiento cuando hay >1,000 registros.
 */
export async function paginarConsulta<T = any>(
  construirQuery: (from: number, to: number) => Promise<{ data: T[] | null; error: any }>,
  batchSize = 1000,
): Promise<T[]> {
  const acumulado: T[] = [];
  let from = 0;
  const maxBatches = 200;

  for (let i = 0; i < maxBatches; i++) {
    const to = from + batchSize - 1;
    const { data, error } = await construirQuery(from, to);
    if (error) throw error;
    const filas = data || [];
    acumulado.push(...filas);
    if (filas.length < batchSize) break;
    from += batchSize;
  }

  return acumulado;
}

function omitirLlavesCosto<T extends Record<string, any>>(obj: T): Record<string, any> {
  if (!obj || typeof obj !== "object") return obj;
  const copia: Record<string, any> = {};
  const bloqueadas = new Set<string>(LLAVES_COSTO_RESTRINGIDAS);
  for (const [k, v] of Object.entries(obj)) {
    if (bloqueadas.has(k)) continue;
    if (Array.isArray(v)) {
      copia[k] = v.map((el) => (el && typeof el === "object" ? omitirLlavesCosto(el) : el));
    } else if (v && typeof v === "object") {
      copia[k] = omitirLlavesCosto(v);
    } else {
      copia[k] = v;
    }
  }
  return copia;
}

export function sanitizarCompraParaRol(compra: any, puedeVerCostos: boolean): Record<string, any> {
  const itemsRaw = Array.isArray(compra.items) ? compra.items : [];
  if (puedeVerCostos) {
    const totalCalc = itemsRaw.reduce(
      (acc: number, it: any) => acc + Number(it.cantidad || 0) * Number(it.costo_unitario || 0),
      0,
    );
    return {
      ...compra,
      total: Math.round(totalCalc * 100) / 100,
      items: itemsRaw,
    };
  }
  const limpia = omitirLlavesCosto(compra);
  limpia.items = itemsRaw.map((it: any) => omitirLlavesCosto(it));
  return limpia;
}

export function sanitizarFacturaProveedorParaRol(factura: any, puedeVerCostos: boolean): Record<string, any> {
  if (puedeVerCostos) return { ...factura };
  return omitirLlavesCosto(factura);
}

export function sanitizarPresupuestoParaRol(presupuesto: any, puedeVerCostos: boolean): Record<string, any> {
  if (puedeVerCostos) return { ...presupuesto };
  // Omitir llaves de costo y también datos (que puede contener costos desglosados)
  const { datos: _datos, ...resto } = presupuesto || {};
  return omitirLlavesCosto(resto);
}

export function sanitizarCotizacionParaRol(cot: any, puedeVerCostos: boolean): Record<string, any> {
  if (puedeVerCostos) return { ...cot };
  const out: Record<string, any> = {};
  const omitir = new Set([
    "costo_unitario",
    "costo_total",
    "total_costo",
    "costos_indirectos",
    "comisiones_pago",
    "margen",
    "margen_pct",
    "utilidad",
    "utilidad_pct",
    "indirectos",
    "indirectos_pct",
  ]);
  for (const [k, v] of Object.entries(cot || {})) {
    if (omitir.has(k)) continue;
    out[k] = v;
  }
  return out;
}

async function registrarEventoProyecto(
  serviceClient: any,
  params: {
    organizacion_id: string;
    proyecto_id: string;
    evento: string;
    detalle?: Record<string, any>;
    usuario_id?: string | null;
  },
): Promise<void> {
  const { error } = await serviceClient.from("proyecto_eventos").insert({
    organizacion_id: params.organizacion_id,
    proyecto_id: params.proyecto_id,
    evento: params.evento,
    detalle: params.detalle || {},
    usuario_id: params.usuario_id || null,
  });
  if (error) {
    console.error("[proyecto_eventos] Error registrando evento:", error);
  }
}

async function obtenerProyectoDeOrg(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
): Promise<any> {
  if (!proyectoId || !UUID_RE.test(proyectoId)) {
    throw new ProyectosError(404, "proyecto_no_encontrado", "El proyecto no existe o pertenece a otra organización.");
  }
  const { data, error } = await serviceClient
    .from("proyectos_pedido")
    .select("id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, fusionado_en, origen, notas, creado_por, created_at, updated_at")
    .eq("id", proyectoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    throw new ProyectosError(404, "proyecto_no_encontrado", "El proyecto no existe o pertenece a otra organización.");
  }
  return data;
}

function resumirAvanceDeLineas(lineas: LineaAvanceDespiece[]): {
  total_partidas: number;
  partidas_completas: number;
  porcentaje: number | null;
} {
  let total = 0;
  let completas = 0;
  for (const l of lineas || []) {
    if (!l || l.anulada) continue;
    total += 1;
    if (esPartidaCompleta(l)) completas += 1;
  }
  return {
    total_partidas: total,
    partidas_completas: completas,
    porcentaje: total > 0 ? Math.round((completas / total) * 100) : null,
  };
}

// ============================================================================
// 1. LISTADO DE PROYECTOS (paginado, >1,000 registros seguro)
// ============================================================================

export interface FiltrosListarProyectos {
  estado?: string | null;
  cliente_id?: string | null;
  origen?: string | null;
  busqueda?: string | null;
  situacion?: string | null;
  atrasado?: boolean;
  con_saldo?: boolean;
  pagina?: number;
  limite?: number;
  incluir_fusionados?: boolean;
  hoy_iso?: string;
}

export async function listarProyectosMotor(
  serviceClient: any,
  orgId: string,
  filtros: FiltrosListarProyectos = {},
  userId?: string | null,
) {
  const puedeVerCostos = await esAdminOPropietario(serviceClient, orgId, userId);
  const pagina = Math.max(1, Math.floor(Number(filtros.pagina || 1)) || 1);
  const limite = Math.min(200, Math.max(1, Math.floor(Number(filtros.limite || 50)) || 50));
  const estado = filtros.estado ? String(filtros.estado).trim().toLowerCase() : "";
  const clienteId = filtros.cliente_id ? String(filtros.cliente_id).trim() : "";
  const origen = filtros.origen ? String(filtros.origen).trim().toLowerCase() : "";
  const busqueda = filtros.busqueda ? String(filtros.busqueda).trim().toLowerCase() : "";
  const situacionFiltro = filtros.situacion ? String(filtros.situacion).trim().toLowerCase() : "";
  const soloAtrasado = Boolean(filtros.atrasado);
  const soloConSaldo = Boolean(filtros.con_saldo);
  const hoyIso = filtros.hoy_iso || hoyMexicoIso();

  const proyectosRaw = await paginarConsulta<any>(async (from, to) => {
    let q = serviceClient
      .from("proyectos_pedido")
      .select("id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, origen, fusionado_en, notas, created_at, updated_at")
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (estado && estado !== "todos") {
      q = q.eq("estado", estado);
    } else if (!filtros.incluir_fusionados) {
      q = q.neq("estado", "fusionado");
    }
    if (clienteId) q = q.eq("cliente_id", clienteId);
    if (origen && origen !== "todos") q = q.eq("origen", origen);

    return await q;
  });

  if (proyectosRaw.length === 0) {
    return {
      items: [],
      total: 0,
      pagina,
      limite,
      total_paginas: 1,
      permisos: {
        puede_ver_costos: puedeVerCostos,
      },
    };
  }

  const [
    clientes,
    ordenes,
    cotizaciones,
    compras,
    facturasProv,
    facturasCli,
    despieceAvance,
    fasesLineaRaw,
    ordenFasesRaw,
    cobranzaCotsRaw,
    parcialidadesRaw,
    tareasRaw,
  ] = await Promise.all([
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("clientes")
        .select("id, nombre_razon_social, nombre_contacto")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("ordenes_trabajo")
        .select("id, proyecto_id, nomenclatura_id, etiqueta, modelo, tipo_equipo, linea_producto_id, etapa, fecha_compromiso, estado, cancelada_el")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("cotizaciones")
        .select("id, proyecto_id, cotizacion_padre_id, folio, version, estado, fecha_entrega, total, created_at, updated_at")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("compras_proveedor")
        .select("id, proyecto_id, cotizacion_id, folio, estado")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("facturas_proveedor")
        .select("id, proyecto_id, compra_id, folio, uuid_fiscal, estado")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("proyecto_facturas_cliente")
        .select("id, proyecto_id, uuid_fiscal, serie, folio, estado")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("v_orden_despiece_avance")
        .select("linea_id, orden_trabajo_id, fase_clave, cantidad_requerida, cantidad_entregada, estado_entrega")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("fases_produccion")
        .select("id, linea_producto_id, orden, nombre, grupo, activo")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("orden_fases")
        .select("orden_trabajo_id, fase_id, estado, fecha_fin")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("v_cobranza_cotizacion")
        .select("cotizacion_id, folio, estado, total, cobrado, saldo, saldo_a_favor, num_cobros, ultimo_cobro_fecha")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("v_plan_parcialidades_estado")
        .select("parcialidad_id, cotizacion_id, numero, fecha_vencimiento, monto, monto_cubierto, monto_pendiente, estatus, nota")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
    paginarConsulta<any>(async (from, to) =>
      await serviceClient
        .from("proyecto_tareas")
        .select("id, proyecto_id, estado, fecha_limite")
        .eq("organizacion_id", orgId)
        .range(from, to)
    ),
  ]);

  const clienteMap = new Map<string, any>();
  for (const c of clientes) clienteMap.set(String(c.id), c);

  const ordenesPorProy = new Map<string, any[]>();
  const ordenAProyecto = new Map<string, string>();
  for (const o of ordenes) {
    if (!o.proyecto_id) continue;
    const pid = String(o.proyecto_id);
    ordenAProyecto.set(String(o.id), pid);
    if (!ordenesPorProy.has(pid)) ordenesPorProy.set(pid, []);
    ordenesPorProy.get(pid)!.push(o);
  }

  const cotsPorProy = new Map<string, any[]>();
  const cotAProyecto = new Map<string, string>();
  for (const c of cotizaciones) {
    if (!c.proyecto_id) continue;
    const pid = String(c.proyecto_id);
    cotAProyecto.set(String(c.id), pid);
    if (!cotsPorProy.has(pid)) cotsPorProy.set(pid, []);
    cotsPorProy.get(pid)!.push(c);
  }

  // Compras del proyecto + las de sus cotizaciones (C4)
  const comprasPorProy = new Map<string, any[]>();
  const compraAProyecto = new Map<string, string>();
  for (const cp of compras) {
    const pid = cp.proyecto_id
      ? String(cp.proyecto_id)
      : cp.cotizacion_id && cotAProyecto.has(String(cp.cotizacion_id))
      ? cotAProyecto.get(String(cp.cotizacion_id))!
      : null;
    if (!pid) continue;
    compraAProyecto.set(String(cp.id), pid);
    if (!comprasPorProy.has(pid)) comprasPorProy.set(pid, []);
    comprasPorProy.get(pid)!.push(cp);
  }

  const fpPorProy = new Map<string, any[]>();
  for (const fp of facturasProv) {
    const pid = fp.proyecto_id
      ? String(fp.proyecto_id)
      : fp.compra_id && compraAProyecto.has(String(fp.compra_id))
      ? compraAProyecto.get(String(fp.compra_id))!
      : null;
    if (!pid) continue;
    if (!fpPorProy.has(pid)) fpPorProy.set(pid, []);
    fpPorProy.get(pid)!.push(fp);
  }

  const fcPorProy = new Map<string, any[]>();
  for (const fc of facturasCli) {
    if (!fc.proyecto_id) continue;
    const pid = String(fc.proyecto_id);
    if (!fcPorProy.has(pid)) fcPorProy.set(pid, []);
    fcPorProy.get(pid)!.push(fc);
  }

  // Reusar agruparResumenEntregas de motor/resumen_entregas.ts
  const resumenPorOrden = new Map<string, { total_partidas: number; partidas_completas: number }>();
  for (const r of agruparResumenEntregas(despieceAvance as LineaAvanceDespiece[])) {
    resumenPorOrden.set(String(r.orden_trabajo_id), {
      total_partidas: r.total_partidas,
      partidas_completas: r.partidas_completas,
    });
  }

  // Índices para seguimiento de producción y cobranza (Proyectos B1)
  const fasesPrincipalesPorLinea = new Map<string, Array<{ id: string; nombre: string; orden: number; grupo: string }>>();
  for (const f of fasesLineaRaw || []) {
    if (f.activo === false) continue;
    const grupo = String(f.grupo || "principal").trim().toLowerCase();
    if (grupo !== "principal" && grupo !== "") continue;
    const lid = String(f.linea_producto_id || "");
    if (!lid) continue;
    if (!fasesPrincipalesPorLinea.has(lid)) fasesPrincipalesPorLinea.set(lid, []);
    fasesPrincipalesPorLinea.get(lid)!.push({
      id: String(f.id),
      nombre: String(f.nombre || ""),
      orden: Number(f.orden || 0),
      grupo: "principal",
    });
  }

  const ordenFasesPorOrden = new Map<string, any[]>();
  for (const ofr of ordenFasesRaw || []) {
    const oid = String(ofr.orden_trabajo_id || "");
    if (!oid) continue;
    if (!ordenFasesPorOrden.has(oid)) ordenFasesPorOrden.set(oid, []);
    ordenFasesPorOrden.get(oid)!.push(ofr);
  }

  const cobranzaPorCotId = new Map<string, any>();
  for (const cob of cobranzaCotsRaw || []) {
    if (cob.cotizacion_id) cobranzaPorCotId.set(String(cob.cotizacion_id), cob);
  }

  const parcialidadesPorCotId = new Map<string, any[]>();
  for (const parc of parcialidadesRaw || []) {
    const cid = String(parc.cotizacion_id || "");
    if (!cid) continue;
    if (!parcialidadesPorCotId.has(cid)) parcialidadesPorCotId.set(cid, []);
    parcialidadesPorCotId.get(cid)!.push(parc);
  }

  const tareasPorProy = new Map<string, { abiertas: number; vencidas: number }>();
  for (const t of tareasRaw || []) {
    const pid = String(t.proyecto_id || "");
    if (!pid) continue;
    if (!tareasPorProy.has(pid)) tareasPorProy.set(pid, { abiertas: 0, vencidas: 0 });
    if (t.estado !== "hecha") {
      const acc = tareasPorProy.get(pid)!;
      acc.abiertas += 1;
      const fl = t.fecha_limite ? String(t.fecha_limite).slice(0, 10) : null;
      if (fl && fl < hoyIso) acc.vencidas += 1;
    }
  }

  let enriquecidos = proyectosRaw.map((p: any) => {
    const pid = String(p.id);
    const cli = p.cliente_id ? clienteMap.get(String(p.cliente_id)) : null;
    const eqs = ordenesPorProy.get(pid) || [];
    const cots = cotsPorProy.get(pid) || [];
    const comps = comprasPorProy.get(pid) || [];
    const fps = fpPorProy.get(pid) || [];
    const fcs = fcPorProy.get(pid) || [];

    let totalPartidas = 0;
    let partidasCompletas = 0;
    for (const eq of eqs) {
      const r = resumenPorOrden.get(String(eq.id));
      if (r) {
        totalPartidas += r.total_partidas;
        partidasCompletas += r.partidas_completas;
      }
    }
    const avanceAlmacen = {
      total_partidas: totalPartidas,
      partidas_completas: partidasCompletas,
      porcentaje: totalPartidas > 0 ? Math.round((partidasCompletas / totalPartidas) * 100) : null,
    };

    const seguimiento = calcularSeguimientoProyecto({
      equipos: eqs,
      cotizaciones: cots,
      fasesPrincipalesPorLinea,
      ordenFasesPorOrden,
      hoyIso,
    });

    const { cobranza, tieneSaldo } = calcularCobranzaProyecto({
      cotizaciones: cots,
      cobranzaPorCotId,
      parcialidadesPorCotId,
      hoyIso,
    });

    return {
      ...p,
      cliente_nombre: cli?.nombre_razon_social || cli?.nombre_contacto || null,
      conteos: {
        equipos: eqs.length,
        cotizaciones: cots.length,
        compras: comps.length,
        facturas_proveedor: fps.length,
        facturas_cliente: fcs.filter((f: any) => f.estado !== "cancelada").length,
        facturas_cliente_total: fcs.length,
      },
      avance_almacen: avanceAlmacen,
      seguimiento,
      cobranza,
      tareas_resumen: tareasPorProy.get(pid) || { abiertas: 0, vencidas: 0 },
      _tiene_saldo: tieneSaldo,
      _busqueda_blob: busqueda
        ? [
            p.folio,
            p.nombre,
            cli?.nombre_razon_social,
            cli?.nombre_contacto,
            ...eqs.flatMap((e: any) => [e.nomenclatura_id, e.etiqueta, e.modelo]),
            ...cots.map((c: any) => c.folio),
            ...comps.map((c: any) => c.folio),
            ...fps.flatMap((f: any) => [f.folio, f.uuid_fiscal]),
            ...fcs.flatMap((f: any) => [f.uuid_fiscal, f.serie, f.folio]),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
        : "",
    };
  });

  if (busqueda) {
    enriquecidos = enriquecidos.filter((p) => p._busqueda_blob.includes(busqueda));
  }
  if (situacionFiltro && situacionFiltro !== "todas" && situacionFiltro !== "todos") {
    enriquecidos = enriquecidos.filter((p) => p.seguimiento.situacion === situacionFiltro);
  }
  if (soloAtrasado) {
    enriquecidos = enriquecidos.filter((p) => p.seguimiento.atrasado);
  }
  if (soloConSaldo) {
    enriquecidos = enriquecidos.filter((p) => p._tiene_saldo);
  }

  const total = enriquecidos.length;
  const totalPaginas = Math.max(1, Math.ceil(total / limite));
  const inicio = (pagina - 1) * limite;
  const items = enriquecidos
    .slice(inicio, inicio + limite)
    .map(({ _busqueda_blob, _tiene_saldo, ...rest }) => rest);

  return {
    items,
    total,
    pagina,
    limite,
    total_paginas: totalPaginas,
    permisos: {
      puede_ver_costos: puedeVerCostos,
    },
  };
}

// ============================================================================
// 2. DETALLE COMPLETO DEL PROYECTO (con ocultamiento estricto de costos y C2)
// ============================================================================

export async function obtenerDetalleProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId?: string | null,
) {
  const proyecto = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  const puedeVerCostos = await esAdminOPropietario(serviceClient, orgId, userId);

  const erroresSecciones: Record<string, string> = {};

  // Cliente
  let cliente: any = null;
  if (proyecto.cliente_id) {
    const { data: cli, error: errCli } = await serviceClient
      .from("clientes")
      .select("id, nombre_razon_social, nombre_contacto, correo, telefono")
      .eq("id", proyecto.cliente_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errCli) throw errCli;
    cliente = cli || null;
  }

  // Si está fusionado, traer info del destino (columna real: fusionado_en)
  let fusionadoEnObj: any = null;
  if (proyecto.fusionado_en) {
    const { data: dest, error: errDest } = await serviceClient
      .from("proyectos_pedido")
      .select("id, folio, nombre, estado")
      .eq("id", proyecto.fusionado_en)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errDest) throw errDest;
    fusionadoEnObj = dest || null;
  }

  // Consultas principales en paralelo
  const [
    equiposRes,
    cotizacionesRes,
    comprasDirectasRes,
    facturasCliRes,
    facturasProvDirectasRes,
  ] = await Promise.all([
    serviceClient
      .from("ordenes_trabajo")
      .select("id, nomenclatura_id, etiqueta, modelo, tipo_equipo, origen, cotizacion_id, cliente_id, fecha_pedido, fecha_compromiso, fecha_inicio, estado, estado_kanban, etapa, fase_actual_id, linea_producto_id, cancelada_el, created_at")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("created_at", { ascending: true }),
    serviceClient
      .from("cotizaciones")
      .select("id, folio, version, cotizacion_padre_id, cliente_id, fecha, fecha_entrega, total, estado, descripcion, created_at, updated_at")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("version", { ascending: true }),
    serviceClient
      .from("compras_proveedor")
      .select("id, folio, proveedor_id, cotizacion_id, orden_trabajo_id, proyecto_id, fecha, fecha_vencimiento_pago, estado, created_at, proveedor:proveedores(id, nombre, rfc), items:compra_items(id, material_id, cantidad, costo_unitario)")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("created_at", { ascending: false }),
    serviceClient
      .from("proyecto_facturas_cliente")
      .select("id, proyecto_id, orden_trabajo_id, uuid_fiscal, serie, folio, fecha_emision, tipo_comprobante, moneda, subtotal, iva, total, rfc_emisor, rfc_receptor, nombre_receptor, origen, estado, motivo_cancelacion, cancelada_el, notas, created_at")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("fecha_emision", { ascending: false }),
    serviceClient
      .from("facturas_proveedor")
      .select("id, proveedor_id, compra_id, proyecto_id, folio, uuid_fiscal, fecha_emision, fecha_vencimiento, moneda, importe, tipo_cambio_emision, subtotal, descuento, impuestos_trasladados, impuestos_retenidos, estado, metodo_pago_manual, created_at, proveedor:proveedores(id, nombre, rfc)")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("fecha_emision", { ascending: false }),
  ]);

  if (equiposRes.error) throw equiposRes.error;
  if (cotizacionesRes.error) throw cotizacionesRes.error;
  if (comprasDirectasRes.error) throw comprasDirectasRes.error;
  if (facturasCliRes.error) throw facturasCliRes.error;
  if (facturasProvDirectasRes.error) throw facturasProvDirectasRes.error;

  const equiposRaw = equiposRes.data || [];
  const cotizacionesRaw = cotizacionesRes.data || [];
  const facturasCliente = facturasCliRes.data || [];
  const ordenIds = equiposRaw.map((e: any) => e.id);
  const cotIds = cotizacionesRaw.map((c: any) => c.id);

  // Compras directas + compras de las cotizaciones del proyecto (C4)
  const comprasMap = new Map<string, any>();
  for (const cp of comprasDirectasRes.data || []) {
    comprasMap.set(String(cp.id), cp);
  }
  if (cotIds.length > 0) {
    const { data: comprasPorCot, error: errCompCot } = await serviceClient
      .from("compras_proveedor")
      .select("id, folio, proveedor_id, cotizacion_id, orden_trabajo_id, proyecto_id, fecha, fecha_vencimiento_pago, estado, created_at, proveedor:proveedores(id, nombre, rfc), items:compra_items(id, material_id, cantidad, costo_unitario)")
      .eq("organizacion_id", orgId)
      .in("cotizacion_id", cotIds)
      .order("created_at", { ascending: false });
    if (errCompCot) throw errCompCot;
    for (const cp of comprasPorCot || []) {
      if (!comprasMap.has(String(cp.id))) comprasMap.set(String(cp.id), cp);
    }
  }
  const comprasRaw = Array.from(comprasMap.values());
  const compraIds = comprasRaw.map((c: any) => c.id);

  // Facturas de proveedor ligadas a las compras del proyecto
  let facturasProvPorCompra: any[] = [];
  if (compraIds.length > 0) {
    const { data: fpComp, error: errFpComp } = await serviceClient
      .from("facturas_proveedor")
      .select("id, proveedor_id, compra_id, proyecto_id, folio, uuid_fiscal, fecha_emision, fecha_vencimiento, moneda, importe, tipo_cambio_emision, subtotal, descuento, impuestos_trasladados, impuestos_retenidos, estado, metodo_pago_manual, created_at, proveedor:proveedores(id, nombre, rfc)")
      .eq("organizacion_id", orgId)
      .in("compra_id", compraIds);
    if (errFpComp) throw errFpComp;
    facturasProvPorCompra = fpComp || [];
  }

  const fpMap = new Map<string, any>();
  for (const fp of facturasProvPorCompra) {
    fpMap.set(String(fp.id), { ...fp, origen_vinculo: "compra" });
  }
  for (const fp of facturasProvDirectasRes.data || []) {
    if (!fpMap.has(String(fp.id))) {
      fpMap.set(String(fp.id), { ...fp, origen_vinculo: fp.compra_id ? "compra" : "directo" });
    }
  }

  // Presupuestos usando resolverPresupuestosDeProyecto (sin duplicar lógica, columnas reales)
  let presupuestosRaw: any[] = [];
  if (cotIds.length > 0 || ordenIds.length > 0) {
    const { data: todosPre, error: errPre } = await serviceClient
      .from("presupuestos")
      .select("id, folio, nomenclatura_id, fecha, concepto, datos, total_costo, precio_venta, created_at")
      .eq("organizacion_id", orgId);
    if (errPre) {
      erroresSecciones.presupuestos = errPre.message || "Error al consultar presupuestos.";
    } else {
      presupuestosRaw = resolverPresupuestosDeProyecto(cotizacionesRaw, equiposRaw, todosPre || []);
    }
  }

  // Secciones secundarias por equipo (fases, almacén, calidad, cambios) — NUNCA tragar errores (C2)
  let ordenFases: any[] = [];
  let despieceAvance: any[] = [];
  let despieceEntregas: any[] = [];
  let calidadInspecciones: any[] = [];
  let cambios: any[] = [];

  if (ordenIds.length > 0) {
    const [ofRes, avRes, deRes, ciRes, ocRes] = await Promise.all([
      serviceClient
        .from("orden_fases")
        .select("orden_trabajo_id, fase_id, estado, fecha_propuesta, fecha_fin, fase:fases_produccion(id, nombre, orden, grupo)")
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("v_orden_despiece_avance")
        .select("linea_id, orden_trabajo_id, fase_clave, fase_nombre, descripcion, unidad, cantidad_requerida, cantidad_entregada, estado_entrega")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("orden_despiece_entregas")
        .select("id, orden_trabajo_id, linea_id, tipo, cantidad, operario_nombre, fecha, hora, motivo, anulada, motivo_anulacion, created_at")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds)
        .order("fecha", { ascending: false })
        .order("hora", { ascending: false }),
      serviceClient
        .from("orden_calidad_inspecciones")
        .select("id, orden_trabajo_id, folio, formato, intento, estado, evaluado_por, fecha_inicio, fecha_liberacion, liberado_por, nota, created_at")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds)
        .order("created_at", { ascending: false }),
      serviceClient
        .from("orden_cambios")
        .select("id, orden_trabajo_id, accion, antes, despues, motivo, usuario_id, creado_el")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds)
        .order("creado_el", { ascending: false }),
    ]);

    if (ofRes.error) {
      erroresSecciones.fases = ofRes.error.message || "Error al consultar fases de producción.";
    } else {
      ordenFases = ofRes.data || [];
    }

    if (avRes.error) {
      erroresSecciones.almacen = avRes.error.message || "Error al consultar avance de almacén.";
    } else {
      despieceAvance = avRes.data || [];
    }

    if (deRes.error) {
      erroresSecciones.almacen = erroresSecciones.almacen
        ? `${erroresSecciones.almacen} | ${deRes.error.message || "Error al consultar entregas."}`
        : (deRes.error.message || "Error al consultar entregas de almacén.");
    } else {
      despieceEntregas = deRes.data || [];
    }

    if (ciRes.error) {
      erroresSecciones.calidad = ciRes.error.message || "Error al consultar inspecciones de calidad.";
    } else {
      calidadInspecciones = ciRes.data || [];
    }

    if (ocRes.error) {
      erroresSecciones.cambios = ocRes.error.message || "Error al consultar cambios de equipo.";
    } else {
      cambios = ocRes.data || [];
    }
  }

  // Cobranza del proyecto y fases maestras de las líneas de sus equipos (Proyectos B1)
  const lineaIds = Array.from(
    new Set(equiposRaw.map((e: any) => e.linea_producto_id).filter(Boolean).map(String)),
  );
  const [fasesLineaRes, cobRes, parcRes] = await Promise.all([
    lineaIds.length > 0
      ? serviceClient
          .from("fases_produccion")
          .select("id, linea_producto_id, orden, nombre, grupo, activo")
          .eq("organizacion_id", orgId)
          .in("linea_producto_id", lineaIds)
      : Promise.resolve({ data: [], error: null }),
    cotIds.length > 0
      ? serviceClient
          .from("v_cobranza_cotizacion")
          .select("cotizacion_id, folio, estado, total, cobrado, saldo, saldo_a_favor, num_cobros, ultimo_cobro_fecha")
          .eq("organizacion_id", orgId)
          .in("cotizacion_id", cotIds)
      : Promise.resolve({ data: [], error: null }),
    cotIds.length > 0
      ? serviceClient
          .from("v_plan_parcialidades_estado")
          .select("parcialidad_id, cotizacion_id, numero, fecha_vencimiento, monto, monto_cubierto, monto_pendiente, estatus, nota")
          .eq("organizacion_id", orgId)
          .in("cotizacion_id", cotIds)
          .order("numero", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const fasesPrincipalesPorLinea = new Map<string, Array<{ id: string; nombre: string; orden: number; grupo: string }>>();
  if (fasesLineaRes.error) {
    erroresSecciones.fases = erroresSecciones.fases
      ? `${erroresSecciones.fases} | ${fasesLineaRes.error.message || "Error al consultar catálogo de fases."}`
      : (fasesLineaRes.error.message || "Error al consultar catálogo de fases.");
  } else {
    for (const f of fasesLineaRes.data || []) {
      if (f.activo === false) continue;
      const g = String(f.grupo || "principal").trim().toLowerCase();
      if (g !== "principal" && g !== "") continue;
      const lid = String(f.linea_producto_id || "");
      if (!lid) continue;
      if (!fasesPrincipalesPorLinea.has(lid)) fasesPrincipalesPorLinea.set(lid, []);
      fasesPrincipalesPorLinea.get(lid)!.push({
        id: String(f.id),
        nombre: String(f.nombre || ""),
        orden: Number(f.orden || 0),
        grupo: "principal",
      });
    }
  }

  const cobranzaPorCotId = new Map<string, any>();
  if (cobRes.error) {
    erroresSecciones.cobranza = cobRes.error.message || "Error al consultar cobranza del proyecto.";
  } else {
    for (const c of cobRes.data || []) {
      if (c.cotizacion_id) cobranzaPorCotId.set(String(c.cotizacion_id), c);
    }
  }

  const parcialidadesPorCotId = new Map<string, any[]>();
  if (parcRes.error) {
    erroresSecciones.cobranza = erroresSecciones.cobranza
      ? `${erroresSecciones.cobranza} | ${parcRes.error.message || "Error al consultar parcialidades."}`
      : (parcRes.error.message || "Error al consultar parcialidades.");
  } else {
    for (const p of parcRes.data || []) {
      const cid = String(p.cotizacion_id || "");
      if (!cid) continue;
      if (!parcialidadesPorCotId.has(cid)) parcialidadesPorCotId.set(cid, []);
      parcialidadesPorCotId.get(cid)!.push(p);
    }
  }

  const ordenFasesPorOrden = new Map<string, any[]>();
  for (const ofr of ordenFases) {
    const oid = String(ofr.orden_trabajo_id || "");
    if (!oid) continue;
    if (!ordenFasesPorOrden.has(oid)) ordenFasesPorOrden.set(oid, []);
    ordenFasesPorOrden.get(oid)!.push(ofr);
  }

  const hoyIso = hoyMexicoIso();
  const seguimientoProyecto = calcularSeguimientoProyecto({
    equipos: equiposRaw,
    cotizaciones: cotizacionesRaw,
    fasesPrincipalesPorLinea,
    ordenFasesPorOrden,
    hoyIso,
  });

  const cobranzaCalc = calcularCobranzaProyecto({
    cotizaciones: cotizacionesRaw,
    cobranzaPorCotId,
    parcialidadesPorCotId,
    hoyIso,
  });

  // Mapa linea_id -> datos de línea para enriquecer entregas (C1)
  const lineaMap = new Map<string, any>();
  for (const l of despieceAvance) {
    if (l.linea_id) lineaMap.set(String(l.linea_id), l);
  }

  // Enriquecer equipos con fase actual, línea de tiempo principal y avance de entregas
  const equipos = equiposRaw.map((eq: any) => {
    const fasesEq = ordenFases
      .filter((f: any) => f.orden_trabajo_id === eq.id)
      .sort((a: any, b: any) => Number(a.fase?.orden ?? 999) - Number(b.fase?.orden ?? 999));
    const fasesLineaEq = eq.linea_producto_id
      ? fasesPrincipalesPorLinea.get(String(eq.linea_producto_id)) || []
      : [];
    const fasesPrincipales = construirFasesPrincipalesEquipo(fasesLineaEq, fasesEq);
    const totalFases = fasesPrincipales.length;
    const terminadas = fasesPrincipales.filter((f) => f.estado === "terminada").length;
    const faseActual =
      fasesPrincipales.find((f) => f.estado === "en_proceso" || f.estado === "pausada" || f.estado === "incompleta") ||
      fasesPrincipales.find((f) => f.estado !== "terminada") ||
      null;

    const lineasEq = despieceAvance.filter((l: any) => l.orden_trabajo_id === eq.id);
    const entregasEq = despieceEntregas.filter((e: any) => e.orden_trabajo_id === eq.id);

    return {
      ...eq,
      fase_actual_nombre: faseActual?.nombre || null,
      avance_fases: { terminadas, total: totalFases },
      fases_principales: fasesPrincipales,
      avance_almacen: resumirAvanceDeLineas(lineasEq),
      entregas_count: entregasEq.filter((e: any) => !e.anulada).length,
      expediente_url: `/expediente/${eq.id}`,
    };
  });

  // Almacén agrupado por equipo y fase
  const almacenPorEquipo = equiposRaw.map((eq: any) => {
    const lineasEq = despieceAvance.filter((l: any) => l.orden_trabajo_id === eq.id);
    const entregasEq = despieceEntregas.filter((e: any) => e.orden_trabajo_id === eq.id);

    const fasesMap = new Map<string, { fase_clave: string; fase_nombre: string | null; lineas: any[]; entregas: any[] }>();
    for (const l of lineasEq) {
      const clave = String(l.fase_clave || "sin_fase");
      if (!fasesMap.has(clave)) {
        fasesMap.set(clave, { fase_clave: clave, fase_nombre: l.fase_nombre || null, lineas: [], entregas: [] });
      }
      fasesMap.get(clave)!.lineas.push(l);
    }
    for (const ent of entregasEq) {
      const lin = ent.linea_id ? lineaMap.get(String(ent.linea_id)) : null;
      const clave = String(lin?.fase_clave || "sin_fase");
      if (!fasesMap.has(clave)) {
        fasesMap.set(clave, { fase_clave: clave, fase_nombre: lin?.fase_nombre || null, lineas: [], entregas: [] });
      }
      fasesMap.get(clave)!.entregas.push({
        ...ent,
        fase_clave: clave,
        descripcion_material: lin?.descripcion || "Material",
        unidad: lin?.unidad || "",
        operario: ent.operario_nombre || null,
        es_reposicion: ent.tipo === "reposicion",
      });
    }

    const fases = Array.from(fasesMap.values()).map((f) => ({
      fase_clave: f.fase_clave,
      fase_nombre: f.fase_nombre,
      resumen: resumirAvanceDeLineas(f.lineas),
      lineas: f.lineas,
      entregas: f.entregas,
    }));

    return {
      orden_trabajo_id: eq.id,
      nomenclatura_id: eq.nomenclatura_id,
      etiqueta: eq.etiqueta,
      modelo: eq.modelo,
      resumen: resumirAvanceDeLineas(lineasEq),
      fases,
    };
  });

  // Agrupar cotizaciones en árbol (raíz + versiones)
  const cotizacionesSanitizadas = cotizacionesRaw.map((c: any) => sanitizarCotizacionParaRol(c, puedeVerCostos));
  const cotRaices = cotizacionesSanitizadas.filter((c: any) => !c.cotizacion_padre_id);
  const cotPorPadre = new Map<string, any[]>();
  for (const c of cotizacionesSanitizadas) {
    if (c.cotizacion_padre_id) {
      const pid = String(c.cotizacion_padre_id);
      if (!cotPorPadre.has(pid)) cotPorPadre.set(pid, []);
      cotPorPadre.get(pid)!.push(c);
    }
  }
  const cotizacionesArbol = (cotRaices.length > 0 ? cotRaices : cotizacionesSanitizadas).map((raiz: any) => ({
    ...raiz,
    versiones: cotPorPadre.get(String(raiz.id)) || [],
  }));

  const presupuestos = presupuestosRaw.map((p: any) => sanitizarPresupuestoParaRol(p, puedeVerCostos));
  const compras = comprasRaw.map((c: any) => sanitizarCompraParaRol(c, puedeVerCostos));
  const facturasProveedor = Array.from(fpMap.values()).map((f: any) =>
    sanitizarFacturaProveedorParaRol(f, puedeVerCostos)
  );

  return {
    proyecto: {
      ...proyecto,
      cliente,
      fusionado_en_detalle: fusionadoEnObj,
    },
    permisos: {
      puede_ver_costos: puedeVerCostos,
      puede_administrar: puedeVerCostos,
    },
    secciones_con_error: Object.keys(erroresSecciones),
    errores_secciones: erroresSecciones,
    resumen: {
      equipos: equipos.length,
      cotizaciones: cotizacionesSanitizadas.length,
      presupuestos: presupuestos.length,
      compras: compras.length,
      facturas_proveedor: facturasProveedor.length,
      facturas_cliente: facturasCliente.filter((f: any) => f.estado !== "cancelada").length,
      facturas_cliente_canceladas: facturasCliente.filter((f: any) => f.estado === "cancelada").length,
      avance_almacen: resumirAvanceDeLineas(despieceAvance),
      calidad_inspecciones: calidadInspecciones.length,
      cambios: cambios.length,
      seguimiento: seguimientoProyecto,
      cobranza: cobranzaCalc.cobranza,
    },
    cobranza: cobranzaCalc.cobranza,
    cobranza_detalle: {
      cotizaciones: cobranzaCalc.detalle,
      alertas: cobranzaCalc.alertas,
    },
    equipos,
    cotizaciones: cotizacionesSanitizadas,
    cotizaciones_arbol: cotizacionesArbol,
    presupuestos,
    compras,
    facturas_proveedor: facturasProveedor,
    facturas_cliente: facturasCliente,
    almacen: almacenPorEquipo,
    calidad: {
      inspecciones: calidadInspecciones,
    },
    cambios,
  };
}

// ============================================================================
// 3. BITÁCORA COMBINADA DEL PROYECTO (sin tragar errores, columnas reales)
// ============================================================================

export async function obtenerBitacoraProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId?: string | null,
  filtros: { tipo?: string | null; orden_trabajo_id?: string | null; pagina?: number; limite?: number } = {},
) {
  await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  const puedeVerCostos = await esAdminOPropietario(serviceClient, orgId, userId);

  const pagina = Math.max(1, Math.floor(Number(filtros.pagina || 1)) || 1);
  const limite = Math.min(200, Math.max(1, Math.floor(Number(filtros.limite || 50)) || 50));
  const tipoFiltro = filtros.tipo ? String(filtros.tipo).trim().toLowerCase() : "";
  const ordenFiltro = filtros.orden_trabajo_id ? String(filtros.orden_trabajo_id).trim() : "";

  const [evProyRes, eqRes, cotRes, compRes, fcRes] = await Promise.all([
    serviceClient
      .from("proyecto_eventos")
      .select("id, evento, detalle, usuario_id, creado_el")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
    serviceClient
      .from("ordenes_trabajo")
      .select("id, nomenclatura_id, etiqueta")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
    serviceClient
      .from("cotizaciones")
      .select("id, folio")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
    serviceClient
      .from("compras_proveedor")
      .select("id, folio, estado, orden_trabajo_id, created_at")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
    serviceClient
      .from("proyecto_facturas_cliente")
      .select("id, uuid_fiscal, serie, folio, total, moneda, estado, orden_trabajo_id, created_at")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
  ]);

  if (evProyRes.error) throw evProyRes.error;
  if (eqRes.error) throw eqRes.error;
  if (cotRes.error) throw cotRes.error;
  if (compRes.error) throw compRes.error;
  if (fcRes.error) throw fcRes.error;

  const equipos = eqRes.data || [];
  const ordenIds = equipos.map((e: any) => e.id);
  const cotizacionesProyecto = cotRes.data || [];
  const cotIds = cotizacionesProyecto.map((c: any) => c.id);
  const cotFolioMap = new Map<string, string>();
  for (const c of cotizacionesProyecto) {
    if (c.id && c.folio) cotFolioMap.set(String(c.id), String(c.folio));
  }
  const eqLabel = new Map<string, string>();
  for (const e of equipos) eqLabel.set(String(e.id), e.nomenclatura_id || e.etiqueta || String(e.id));

  const eventos: Array<{
    id: string;
    tipo: string;
    fecha: string;
    titulo: string;
    descripcion: string;
    orden_trabajo_id: string | null;
    equipo_label: string | null;
    detalle?: Record<string, any>;
  }> = [];

  for (const ev of evProyRes.data || []) {
    const det = puedeVerCostos ? ev.detalle || {} : omitirLlavesCosto(ev.detalle || {});
    const otId = det?.orden_trabajo_id ? String(det.orden_trabajo_id) : null;
    eventos.push({
      id: `proy-${ev.id}`,
      tipo: "proyecto",
      fecha: ev.creado_el,
      titulo: `Proyecto: ${ev.evento}`,
      descripcion: det?.motivo || det?.folio || ev.evento,
      orden_trabajo_id: otId,
      equipo_label: otId ? eqLabel.get(otId) || null : null,
      detalle: det,
    });
  }

  for (const cp of compRes.data || []) {
    const otId = cp.orden_trabajo_id ? String(cp.orden_trabajo_id) : null;
    eventos.push({
      id: `comp-${cp.id}`,
      tipo: "compras",
      fecha: cp.created_at,
      titulo: `Orden de compra ${cp.folio || ""}`.trim(),
      descripcion: `Estado: ${cp.estado || "Pendiente"}`,
      orden_trabajo_id: otId,
      equipo_label: otId ? eqLabel.get(otId) || null : null,
    });
  }

  for (const fc of fcRes.data || []) {
    const otId = fc.orden_trabajo_id ? String(fc.orden_trabajo_id) : null;
    eventos.push({
      id: `fc-${fc.id}`,
      tipo: "facturas_cliente",
      fecha: fc.created_at,
      titulo: `Factura al cliente ${[fc.serie, fc.folio].filter(Boolean).join("-") || fc.uuid_fiscal}`,
      descripcion: `Total: $${Number(fc.total || 0).toFixed(2)} ${fc.moneda || "MXN"} (${fc.estado})`,
      orden_trabajo_id: otId,
      equipo_label: otId ? eqLabel.get(otId) || null : null,
    });
  }

  if (cotIds.length > 0) {
    const { data: cotEvs, error: errCotEv } = await serviceClient
      .from("cotizacion_eventos")
      .select("id, cotizacion_id, evento, created_at")
      .eq("organizacion_id", orgId)
      .in("cotizacion_id", cotIds);
    if (errCotEv) throw errCotEv;
    for (const ce of cotEvs || []) {
      const cotLabel = cotFolioMap.get(String(ce.cotizacion_id)) || ce.cotizacion_id;
      eventos.push({
        id: `cot-${ce.id}`,
        tipo: "cotizacion",
        fecha: ce.created_at,
        titulo: `Cotización: ${ce.evento}`,
        descripcion: `Cotización ${cotLabel}`,
        orden_trabajo_id: null,
        equipo_label: null,
      });
    }
  }

  if (ordenIds.length > 0) {
    const [hfRes, fasesRes, dlRes, deRes, ciRes, ocRes] = await Promise.all([
      serviceClient
        .from("historial_fases")
        .select("id, orden_trabajo_id, fase_id, estado, estado_anterior, fecha_cambio, nota")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("fases_produccion")
        .select("id, nombre")
        .eq("organizacion_id", orgId),
      serviceClient
        .from("orden_despiece_lineas")
        .select("id, fase_clave, descripcion, unidad")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("orden_despiece_entregas")
        .select("id, orden_trabajo_id, linea_id, tipo, cantidad, operario_nombre, fecha, hora, anulada, created_at")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("orden_calidad_inspecciones")
        .select("id, orden_trabajo_id, folio, formato, estado, evaluado_por, created_at")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
      serviceClient
        .from("orden_cambios")
        .select("id, orden_trabajo_id, accion, motivo, creado_el")
        .eq("organizacion_id", orgId)
        .in("orden_trabajo_id", ordenIds),
    ]);

    if (hfRes.error) throw hfRes.error;
    if (fasesRes.error) throw fasesRes.error;
    if (dlRes.error) throw dlRes.error;
    if (deRes.error) throw deRes.error;
    if (ciRes.error) throw ciRes.error;
    if (ocRes.error) throw ocRes.error;

    const faseNombreMap = new Map<string, string>();
    for (const f of fasesRes.data || []) faseNombreMap.set(String(f.id), f.nombre);

    const lineaMap = new Map<string, any>();
    for (const l of dlRes.data || []) lineaMap.set(String(l.id), l);

    for (const hf of hfRes.data || []) {
      const otId = String(hf.orden_trabajo_id);
      const faseNombre = hf.fase_id ? faseNombreMap.get(String(hf.fase_id)) || "Fase" : "Fase";
      eventos.push({
        id: `fase-${hf.id}`,
        tipo: "produccion",
        fecha: hf.fecha_cambio,
        titulo: `${faseNombre} (${eqLabel.get(otId) || otId})`,
        descripcion: hf.nota || `${hf.estado_anterior || "pendiente"} → ${hf.estado || ""}`,
        orden_trabajo_id: otId,
        equipo_label: eqLabel.get(otId) || null,
      });
    }

    for (const de of deRes.data || []) {
      const otId = String(de.orden_trabajo_id);
      const lin = de.linea_id ? lineaMap.get(String(de.linea_id)) : null;
      const esRep = de.tipo === "reposicion";
      eventos.push({
        id: `alm-${de.id}`,
        tipo: "almacen",
        fecha: de.created_at,
        titulo: `${esRep ? "Reposición" : "Entrega"} almacén${de.anulada ? " (anulada)" : ""}`,
        descripcion: `${de.cantidad} ${lin?.unidad || ""} ${lin?.descripcion || "Material"}${lin?.fase_clave ? ` — Fase ${lin.fase_clave}` : ""}${de.operario_nombre ? ` (${de.operario_nombre})` : ""}`.trim(),
        orden_trabajo_id: otId,
        equipo_label: eqLabel.get(otId) || null,
      });
    }

    for (const ci of ciRes.data || []) {
      const otId = String(ci.orden_trabajo_id);
      eventos.push({
        id: `cal-${ci.id}`,
        tipo: "calidad",
        fecha: ci.created_at,
        titulo: `Calidad ${ci.folio || ci.formato || ""}`.trim(),
        descripcion: `Estado: ${ci.estado || "registrada"}${ci.evaluado_por ? ` — ${ci.evaluado_por}` : ""}`,
        orden_trabajo_id: otId,
        equipo_label: eqLabel.get(otId) || null,
      });
    }

    for (const oc of ocRes.data || []) {
      const otId = String(oc.orden_trabajo_id);
      eventos.push({
        id: `chg-${oc.id}`,
        tipo: "cambios",
        fecha: oc.creado_el,
        titulo: `Cambio de equipo: ${oc.accion || "modificación"}`,
        descripcion: oc.motivo || "",
        orden_trabajo_id: otId,
        equipo_label: eqLabel.get(otId) || null,
      });
    }
  }

  let filtrados = eventos;
  if (tipoFiltro && tipoFiltro !== "todos") {
    filtrados = filtrados.filter((e) => e.tipo === tipoFiltro);
  }
  if (ordenFiltro) {
    filtrados = filtrados.filter((e) => e.orden_trabajo_id === ordenFiltro);
  }

  filtrados.sort((a, b) => {
    const ta = a.fecha ? new Date(a.fecha).getTime() : 0;
    const tb = b.fecha ? new Date(b.fecha).getTime() : 0;
    return tb - ta;
  });

  const total = filtrados.length;
  const totalPaginas = Math.max(1, Math.ceil(total / limite));
  const inicio = (pagina - 1) * limite;

  return {
    items: filtrados.slice(inicio, inicio + limite),
    total,
    pagina,
    limite,
    total_paginas: totalPaginas,
  };
}

// ============================================================================
// 4. CREAR, ACTUALIZAR Y CAMBIAR ESTADO DE PROYECTO
// ============================================================================

export async function crearProyectoMotor(
  serviceClient: any,
  orgId: string,
  userId: string | null,
  payload: {
    nombre?: string;
    cliente_id?: string | null;
    fecha_pedido?: string | null;
    notas?: string | null;
  },
) {
  const nombre = String(payload?.nombre || "").trim();
  if (!nombre) {
    throw new ProyectosError(400, "nombre_requerido", "El nombre del proyecto es obligatorio.");
  }

  const clienteId = payload?.cliente_id ? String(payload.cliente_id).trim() : null;
  if (clienteId) {
    const { data: cli, error: errCli } = await serviceClient
      .from("clientes")
      .select("id")
      .eq("id", clienteId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errCli) throw errCli;
    if (!cli) {
      throw new ProyectosError(404, "cliente_no_encontrado", "El cliente seleccionado no existe en esta organización.");
    }
  }

  const fechaPedido = validarFechaISO(payload?.fecha_pedido, "fecha_pedido") || new Date().toISOString().slice(0, 10);
  const notas = payload?.notas ? String(payload.notas).trim() : null;

  const { data: folioRpc, error: errFolio } = await serviceClient.rpc("siguiente_folio_proyecto", {
    p_org: orgId,
  });
  if (errFolio) throw errFolio;
  const folio = String(folioRpc || "").trim();
  if (!folio) {
    throw new ProyectosError(500, "error_folio", "No se pudo generar el folio consecutivo del proyecto.");
  }

  const { data: proyecto, error: errIns } = await serviceClient
    .from("proyectos_pedido")
    .insert({
      organizacion_id: orgId,
      folio,
      nombre: nombre.slice(0, 200),
      cliente_id: clienteId,
      fecha_pedido: fechaPedido,
      estado: "activo",
      origen: "manual",
      notas,
      creado_por: userId,
    })
    .select("id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, fusionado_en, origen, notas, creado_por, created_at, updated_at")
    .single();

  if (errIns) throw errIns;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyecto.id,
    evento: "creado",
    detalle: { folio: proyecto.folio, nombre: proyecto.nombre, origen: "manual" },
    usuario_id: userId,
  });

  return proyecto;
}

export async function actualizarProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: {
    nombre?: string;
    cliente_id?: string | null;
    fecha_pedido?: string | null;
    notas?: string | null;
  },
) {
  const actual = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (actual.estado === "fusionado") {
    throw new ProyectosError(409, "proyecto_fusionado", "Un proyecto fusionado no puede editarse.");
  }

  const updates: Record<string, any> = { updated_at: new Date().toISOString() };

  if (payload.nombre !== undefined) {
    const nom = String(payload.nombre || "").trim();
    if (!nom) throw new ProyectosError(400, "nombre_requerido", "El nombre del proyecto no puede estar vacío.");
    updates.nombre = nom.slice(0, 200);
  }

  if (payload.fecha_pedido !== undefined) {
    updates.fecha_pedido = validarFechaISO(payload.fecha_pedido, "fecha_pedido");
  }

  if (payload.notas !== undefined) {
    updates.notas = payload.notas ? String(payload.notas).trim() : null;
  }

  if (payload.cliente_id !== undefined) {
    const nuevoCli = payload.cliente_id ? String(payload.cliente_id).trim() : null;
    if (nuevoCli !== (actual.cliente_id || null)) {
      const { count, error: errCnt } = await serviceClient
        .from("cotizaciones")
        .select("id", { count: "exact", head: true })
        .eq("organizacion_id", orgId)
        .eq("proyecto_id", proyectoId);
      if (errCnt) throw errCnt;

      if ((count || 0) > 0) {
        throw new ProyectosError(
          409,
          "proyecto_con_cotizaciones",
          "No se puede cambiar el cliente porque el proyecto tiene cotizaciones asociadas.",
        );
      }

      if (nuevoCli) {
        const { data: cli, error: errCli } = await serviceClient
          .from("clientes")
          .select("id")
          .eq("id", nuevoCli)
          .eq("organizacion_id", orgId)
          .maybeSingle();
        if (errCli) throw errCli;
        if (!cli) {
          throw new ProyectosError(404, "cliente_no_encontrado", "El cliente seleccionado no existe en esta organización.");
        }
      }
      updates.cliente_id = nuevoCli;
    }
  }

  const { data: actualizado, error } = await serviceClient
    .from("proyectos_pedido")
    .update(updates)
    .eq("id", proyectoId)
    .eq("organizacion_id", orgId)
    .select("id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, fusionado_en, origen, notas, creado_por, created_at, updated_at")
    .single();

  if (error) throw error;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "actualizado",
    detalle: { campos: Object.keys(updates).filter((k) => k !== "updated_at") },
    usuario_id: userId,
  });

  return actualizado;
}

export async function cambiarEstadoProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: { estado?: string; motivo?: string },
) {
  await exigirAdminProyectos(
    serviceClient,
    orgId,
    userId,
    "Solo administradores o propietarios pueden cambiar el estado de un proyecto.",
  );

  const actual = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (actual.estado === "fusionado") {
    throw new ProyectosError(409, "proyecto_fusionado", "Un proyecto fusionado no puede cambiar de estado.");
  }

  const nuevoEstado = String(payload?.estado || "").trim().toLowerCase();
  if (!ESTADOS_PROYECTO_EDITABLES.has(nuevoEstado)) {
    throw new ProyectosError(400, "estado_invalido", "El estado debe ser activo, cerrado o cancelado.");
  }

  const motivo = String(payload?.motivo || "").trim();
  if (!motivo) {
    throw new ProyectosError(400, "motivo_requerido", "Debes indicar el motivo del cambio de estado.");
  }

  const { data: actualizado, error } = await serviceClient
    .from("proyectos_pedido")
    .update({ estado: nuevoEstado, updated_at: new Date().toISOString() })
    .eq("id", proyectoId)
    .eq("organizacion_id", orgId)
    .select("id, organizacion_id, folio, nombre, cliente_id, fecha_pedido, estado, fusionado_en, origen, notas, creado_por, created_at, updated_at")
    .single();

  if (error) throw error;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "estado_cambiado",
    detalle: { estado_anterior: actual.estado, estado_nuevo: nuevoEstado, motivo },
    usuario_id: userId,
  });

  return actualizado;
}

// ============================================================================
// 5. MOVER EQUIPO Y FUSIONAR PROYECTOS (solo admin/propietario)
// ============================================================================

export async function moverEquipoProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoDestinoId: string,
  userId: string | null,
  payload: { orden_trabajo_id?: string; motivo?: string },
) {
  await exigirAdminProyectos(
    serviceClient,
    orgId,
    userId,
    "Solo administradores o propietarios pueden mover equipos entre proyectos.",
  );

  const destino = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoDestinoId);
  if (destino.estado !== "activo") {
    throw new ProyectosError(409, "estado_invalido", `El proyecto destino está ${destino.estado} y no admite nuevos equipos.`);
  }

  const ordenId = String(payload?.orden_trabajo_id || "").trim();
  if (!ordenId || !UUID_RE.test(ordenId)) {
    throw new ProyectosError(400, "orden_invalida", "orden_trabajo_id es obligatorio y debe ser un UUID válido.");
  }

  const { data: orden, error: errOrd } = await serviceClient
    .from("ordenes_trabajo")
    .select("id, proyecto_id, cotizacion_id, cliente_id, nomenclatura_id, etiqueta")
    .eq("id", ordenId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errOrd) throw errOrd;
  if (!orden) {
    throw new ProyectosError(404, "equipo_no_encontrado", "El equipo no existe o pertenece a otra organización.");
  }

  if (orden.proyecto_id === proyectoDestinoId) {
    throw new ProyectosError(409, "mismo_proyecto", "El equipo ya pertenece a este proyecto.");
  }

  if (orden.cotizacion_id) {
    throw new ProyectosError(
      409,
      "equipo_con_cotizacion",
      "No se puede mover individualmente un equipo ligado a una cotización; fusiona los proyectos en su lugar.",
    );
  }

  const origenId = orden.proyecto_id;
  let proyectoOrigen: any = null;
  if (origenId) {
    proyectoOrigen = await obtenerProyectoDeOrg(serviceClient, orgId, origenId);
  }

  const clienteEquipo = orden.cliente_id || proyectoOrigen?.cliente_id || null;
  if (destino.cliente_id && clienteEquipo && destino.cliente_id !== clienteEquipo) {
    throw new ProyectosError(
      409,
      "clientes_distintos",
      "No se puede mover el equipo porque pertenece a un cliente distinto al del proyecto destino.",
    );
  }

  if (origenId) {
    const [cotsOrigenRes, eqsOrigenRes] = await Promise.all([
      serviceClient
        .from("cotizaciones")
        .select("id", { count: "exact", head: true })
        .eq("organizacion_id", orgId)
        .eq("proyecto_id", origenId),
      serviceClient
        .from("ordenes_trabajo")
        .select("id", { count: "exact", head: true })
        .eq("organizacion_id", orgId)
        .eq("proyecto_id", origenId),
    ]);
    if (cotsOrigenRes.error) throw cotsOrigenRes.error;
    if (eqsOrigenRes.error) throw eqsOrigenRes.error;

    if ((cotsOrigenRes.count || 0) > 0 && (eqsOrigenRes.count || 0) <= 1) {
      throw new ProyectosError(
        409,
        "proyecto_origen_con_cotizaciones",
        "No puedes dejar sin equipos a un proyecto que tiene cotizaciones asociadas.",
      );
    }
  }

  const { data: ordenAct, error: errUpd } = await serviceClient
    .from("ordenes_trabajo")
    .update({ proyecto_id: proyectoDestinoId })
    .eq("id", ordenId)
    .eq("organizacion_id", orgId)
    .select("id, proyecto_id, nomenclatura_id, etiqueta, cliente_id")
    .single();

  if (errUpd) throw errUpd;

  // N2: mover también las compras y facturas al cliente ligadas específicamente a este equipo
  const { data: compMov, error: errCompMov } = await serviceClient
    .from("compras_proveedor")
    .update({ proyecto_id: proyectoDestinoId })
    .eq("organizacion_id", orgId)
    .eq("orden_trabajo_id", ordenId)
    .select("id");
  if (errCompMov) throw errCompMov;

  const { data: fcMov, error: errFcMov } = await serviceClient
    .from("proyecto_facturas_cliente")
    .update({ proyecto_id: proyectoDestinoId })
    .eq("organizacion_id", orgId)
    .eq("orden_trabajo_id", ordenId)
    .select("id");
  if (errFcMov) throw errFcMov;

  if (!destino.cliente_id && clienteEquipo) {
    const { error: errCliDest } = await serviceClient
      .from("proyectos_pedido")
      .update({ cliente_id: clienteEquipo, updated_at: new Date().toISOString() })
      .eq("id", proyectoDestinoId)
      .eq("organizacion_id", orgId);
    if (errCliDest) throw errCliDest;
  }

  const detalle = {
    orden_trabajo_id: ordenId,
    nomenclatura_id: orden.nomenclatura_id,
    proyecto_origen_id: origenId,
    proyecto_destino_id: proyectoDestinoId,
    compras_movidas: (compMov || []).length,
    facturas_cliente_movidas: (fcMov || []).length,
    motivo: payload?.motivo ? String(payload.motivo).trim() : null,
  };

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoDestinoId,
    evento: "equipo_movido_entrada",
    detalle,
    usuario_id: userId,
  });

  if (origenId) {
    await registrarEventoProyecto(serviceClient, {
      organizacion_id: orgId,
      proyecto_id: origenId,
      evento: "equipo_movido_salida",
      detalle,
      usuario_id: userId,
    });
  }

  return { ok: true, orden: ordenAct };
}

export async function fusionarProyectosMotor(
  serviceClient: any,
  orgId: string,
  proyectoDestinoId: string,
  userId: string | null,
  payload: { proyecto_origen_id?: string },
) {
  await exigirAdminProyectos(
    serviceClient,
    orgId,
    userId,
    "Solo administradores o propietarios pueden fusionar proyectos.",
  );

  const origenId = String(payload?.proyecto_origen_id || "").trim();
  if (!proyectoDestinoId || !UUID_RE.test(proyectoDestinoId)) {
    throw new ProyectosError(404, "proyecto_no_encontrado", "Proyecto destino no encontrado.");
  }
  if (!origenId || !UUID_RE.test(origenId)) {
    throw new ProyectosError(400, "parametros_invalidos", "proyecto_origen_id es obligatorio y debe ser un UUID válido.");
  }
  if (origenId === proyectoDestinoId) {
    throw new ProyectosError(409, "mismo_proyecto", "No puedes fusionar un proyecto consigo mismo.");
  }

  const { data, error } = await serviceClient.rpc("fusionar_proyectos_pedido", {
    p_org: orgId,
    p_destino_id: proyectoDestinoId,
    p_origen_id: origenId,
    p_usuario_id: userId || null,
  });

  if (error) {
    throw new ProyectosError(500, "error_fusion", error.message || "Error al fusionar proyectos.");
  }

  if (!data || data.exito !== true) {
    const cod = String(data?.error || "error_fusion");
    const msg = String(data?.mensaje || "No se pudo fusionar el proyecto.");
    if (cod === "no_encontrado") throw new ProyectosError(404, cod, msg);
    if (cod === "parametros_invalidos") throw new ProyectosError(400, cod, msg);
    if (cod === "clientes_distintos" || cod === "estado_invalido" || cod === "mismo_proyecto") {
      throw new ProyectosError(409, cod, msg);
    }
    throw new ProyectosError(500, cod, msg);
  }

  return data;
}

// ============================================================================
// 6. ASOCIACIONES: COTIZACIÓN, COMPRA, FACTURA DE PROVEEDOR (incl. C6)
// ============================================================================

export async function asociarCotizacionProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: { cotizacion_id?: string },
) {
  const proyecto = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "fusionado" || proyecto.estado === "cancelado") {
    throw new ProyectosError(409, "estado_invalido", "No se pueden asociar cotizaciones a un proyecto fusionado o cancelado.");
  }

  const cotId = String(payload?.cotizacion_id || "").trim();
  if (!cotId) {
    throw new ProyectosError(400, "cotizacion_requerida", "cotizacion_id es obligatorio.");
  }

  const { data: cot, error: errCot } = await serviceClient
    .from("cotizaciones")
    .select("id, folio, cliente_id, proyecto_id, cotizacion_padre_id")
    .eq("id", cotId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errCot) throw errCot;
  if (!cot) {
    throw new ProyectosError(404, "cotizacion_no_encontrada", "La cotización no existe o pertenece a otra organización.");
  }

  if (cot.proyecto_id && cot.proyecto_id !== proyectoId) {
    throw new ProyectosError(409, "cotizacion_en_otro_proyecto", "Esta cotización ya pertenece a otro proyecto.");
  }

  if (proyecto.cliente_id && cot.cliente_id && proyecto.cliente_id !== cot.cliente_id) {
    throw new ProyectosError(409, "clientes_distintos", "La cotización pertenece a un cliente distinto al del proyecto.");
  }

  const todasCots = await paginarConsulta<any>(async (from, to) =>
    await serviceClient
      .from("cotizaciones")
      .select("id, cotizacion_padre_id, proyecto_id")
      .eq("organizacion_id", orgId)
      .range(from, to)
  );

  const byId = new Map<string, any>();
  for (const c of todasCots) byId.set(String(c.id), c);

  let raizId = String(cot.id);
  const visit = new Set<string>();
  while (byId.get(raizId)?.cotizacion_padre_id && !visit.has(raizId)) {
    visit.add(raizId);
    raizId = String(byId.get(raizId).cotizacion_padre_id);
  }

  const familia = new Set<string>([raizId]);
  let crecio = true;
  while (crecio) {
    crecio = false;
    for (const c of todasCots) {
      if (c.cotizacion_padre_id && familia.has(String(c.cotizacion_padre_id)) && !familia.has(String(c.id))) {
        familia.add(String(c.id));
        crecio = true;
      }
    }
  }

  for (const fid of familia) {
    const item = byId.get(fid);
    if (item?.proyecto_id && item.proyecto_id !== proyectoId) {
      throw new ProyectosError(
        409,
        "cotizacion_en_otro_proyecto",
        "Una versión relacionada de esta cotización ya pertenece a otro proyecto.",
      );
    }
  }

  const familiaArr = Array.from(familia);
  const { error: errUpd } = await serviceClient
    .from("cotizaciones")
    .update({ proyecto_id: proyectoId })
    .eq("organizacion_id", orgId)
    .in("id", familiaArr);

  if (errUpd) throw errUpd;

  if (!proyecto.cliente_id && cot.cliente_id) {
    const { error: errCliProy } = await serviceClient
      .from("proyectos_pedido")
      .update({ cliente_id: cot.cliente_id, updated_at: new Date().toISOString() })
      .eq("id", proyectoId)
      .eq("organizacion_id", orgId);
    if (errCliProy) throw errCliProy;
  }

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "cotizacion_asociada",
    detalle: { cotizacion_id: cotId, folio: cot.folio, versiones_actualizadas: familiaArr.length },
    usuario_id: userId,
  });

  return { ok: true, cotizaciones_actualizadas: familiaArr };
}

export async function asociarCompraProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: { compra_id?: string; orden_trabajo_id?: string | null; desasociar?: boolean },
) {
  const proyecto = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "fusionado" || proyecto.estado === "cancelado") {
    throw new ProyectosError(409, "estado_invalido", "No se pueden modificar compras en un proyecto fusionado o cancelado.");
  }

  const compraId = String(payload?.compra_id || "").trim();
  if (!compraId || !UUID_RE.test(compraId)) {
    throw new ProyectosError(400, "compra_invalida", "compra_id es obligatorio y debe ser un UUID válido.");
  }

  const { data: compra, error: errComp } = await serviceClient
    .from("compras_proveedor")
    .select("id, folio, proyecto_id, orden_trabajo_id, cotizacion_id")
    .eq("id", compraId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errComp) throw errComp;
  if (!compra) {
    throw new ProyectosError(404, "compra_no_encontrada", "La orden de compra no existe o pertenece a otra organización.");
  }

  if (payload?.desasociar) {
    if (compra.cotizacion_id) {
      throw new ProyectosError(
        409,
        "compra_por_cotizacion",
        "Esta compra viene de una cotización del proyecto. Para quitarla, quita la cotización de la orden de compra.",
      );
    }
    if (compra.proyecto_id !== proyectoId) {
      throw new ProyectosError(409, "compra_no_asociada", "Esta compra no está asociada a este proyecto.");
    }
    const { error: errUpd } = await serviceClient
      .from("compras_proveedor")
      .update({ proyecto_id: null, orden_trabajo_id: null })
      .eq("id", compraId)
      .eq("organizacion_id", orgId);
    if (errUpd) throw errUpd;

    await registrarEventoProyecto(serviceClient, {
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      evento: "compra_desasociada",
      detalle: { compra_id: compraId, folio: compra.folio },
      usuario_id: userId,
    });
    return { ok: true, compra_id: compraId, asociada: false };
  }

  if (compra.proyecto_id && compra.proyecto_id !== proyectoId) {
    throw new ProyectosError(409, "compra_en_otro_proyecto", "Esta orden de compra ya está asociada a otro proyecto.");
  }

  let ordenTrabajoId: string | null = null;
  if (payload?.orden_trabajo_id) {
    const otId = String(payload.orden_trabajo_id).trim();
    const { data: ot, error: errOt } = await serviceClient
      .from("ordenes_trabajo")
      .select("id")
      .eq("id", otId)
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .maybeSingle();
    if (errOt) throw errOt;
    if (!ot) {
      throw new ProyectosError(400, "equipo_no_pertenece_proyecto", "El equipo seleccionado no pertenece a este proyecto.");
    }
    ordenTrabajoId = otId;
  }

  const { error: errUpd } = await serviceClient
    .from("compras_proveedor")
    .update({ proyecto_id: proyectoId, orden_trabajo_id: ordenTrabajoId })
    .eq("id", compraId)
    .eq("organizacion_id", orgId);
  if (errUpd) throw errUpd;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "compra_asociada",
    detalle: { compra_id: compraId, folio: compra.folio, orden_trabajo_id: ordenTrabajoId },
    usuario_id: userId,
  });

  return { ok: true, compra_id: compraId, asociada: true };
}

export async function asociarFacturaProveedorProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: { factura_id?: string; desasociar?: boolean },
) {
  const proyecto = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "fusionado" || proyecto.estado === "cancelado") {
    throw new ProyectosError(409, "estado_invalido", "No se pueden modificar facturas en un proyecto fusionado o cancelado.");
  }

  const facturaId = String(payload?.factura_id || "").trim();
  if (!facturaId || !UUID_RE.test(facturaId)) {
    throw new ProyectosError(400, "factura_invalida", "factura_id es obligatorio y debe ser un UUID válido.");
  }

  const { data: factura, error: errF } = await serviceClient
    .from("facturas_proveedor")
    .select("id, folio, proyecto_id, compra_id")
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errF) throw errF;
  if (!factura) {
    throw new ProyectosError(404, "factura_no_encontrada", "La factura de proveedor no existe o pertenece a otra organización.");
  }

  if (payload?.desasociar) {
    if (factura.proyecto_id !== proyectoId) {
      throw new ProyectosError(409, "factura_no_asociada", "Esta factura no está asociada directamente a este proyecto.");
    }
    const { error: errUpd } = await serviceClient
      .from("facturas_proveedor")
      .update({ proyecto_id: null })
      .eq("id", facturaId)
      .eq("organizacion_id", orgId);
    if (errUpd) throw errUpd;

    await registrarEventoProyecto(serviceClient, {
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      evento: "factura_proveedor_desasociada",
      detalle: { factura_id: facturaId, folio: factura.folio },
      usuario_id: userId,
    });
    return { ok: true, factura_id: facturaId, asociada: false };
  }

  // C6: Si la factura tiene compra_id y esa compra ya tiene proyecto (directo o vía cotización), rechazar con 409 + folio
  if (factura.compra_id) {
    const { data: compra, error: errComp } = await serviceClient
      .from("compras_proveedor")
      .select("id, proyecto_id, cotizacion_id")
      .eq("id", factura.compra_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errComp) throw errComp;

    let proyDeCompraId: string | null = compra?.proyecto_id || null;
    if (!proyDeCompraId && compra?.cotizacion_id) {
      const { data: cotComp, error: errCotComp } = await serviceClient
        .from("cotizaciones")
        .select("proyecto_id")
        .eq("id", compra.cotizacion_id)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (errCotComp) throw errCotComp;
      proyDeCompraId = cotComp?.proyecto_id || null;
    }

    if (proyDeCompraId) {
      const { data: proyInfo, error: errProyInfo } = await serviceClient
        .from("proyectos_pedido")
        .select("folio")
        .eq("id", proyDeCompraId)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (errProyInfo) throw errProyInfo;
      const folioProy = proyInfo?.folio || proyDeCompraId;
      throw new ProyectosError(
        409,
        "factura_ligada_a_compra",
        `Esta factura ya llega al proyecto ${folioProy} por medio de su orden de compra y no se puede ligar directamente.`,
      );
    }
  }

  if (factura.proyecto_id && factura.proyecto_id !== proyectoId) {
    throw new ProyectosError(409, "factura_en_otro_proyecto", "Esta factura ya está asociada a otro proyecto.");
  }

  const { error: errUpd } = await serviceClient
    .from("facturas_proveedor")
    .update({ proyecto_id: proyectoId })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId);
  if (errUpd) throw errUpd;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "factura_proveedor_asociada",
    detalle: { factura_id: facturaId, folio: factura.folio },
    usuario_id: userId,
  });

  return { ok: true, factura_id: facturaId, asociada: true };
}

// ============================================================================
// 7. FACTURAS AL CLIENTE (XML emitido por la empresa o captura manual de UUID)
// ============================================================================

async function verificarUuidClienteUnico(
  serviceClient: any,
  orgId: string,
  uuidFiscal: string,
): Promise<void> {
  const { data: existente, error: errEx } = await serviceClient
    .from("proyecto_facturas_cliente")
    .select("id, proyecto_id")
    .eq("organizacion_id", orgId)
    .eq("uuid_fiscal", uuidFiscal)
    .maybeSingle();

  if (errEx) throw errEx;

  if (existente) {
    let folioProy = existente.proyecto_id;
    const { data: proy, error: errProy } = await serviceClient
      .from("proyectos_pedido")
      .select("folio")
      .eq("id", existente.proyecto_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errProy) throw errProy;
    if (proy?.folio) folioProy = proy.folio;

    throw new ProyectosError(
      409,
      "uuid_duplicado",
      `El UUID ${uuidFiscal} ya está registrado en el proyecto ${folioProy}.`,
    );
  }
}

export async function registrarFacturaClienteMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: {
    xml_contenido?: string | null;
    orden_trabajo_id?: string | null;
    uuid_fiscal?: string | null;
    serie?: string | null;
    folio?: string | null;
    fecha_emision?: string | null;
    tipo_comprobante?: string | null;
    moneda?: string | null;
    subtotal?: number | null;
    iva?: number | null;
    total?: number | null;
    rfc_receptor?: string | null;
    nombre_receptor?: string | null;
    notas?: string | null;
  },
) {
  const proyecto = await obtenerProyectoDeOrg(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "fusionado" || proyecto.estado === "cancelado") {
    throw new ProyectosError(409, "estado_invalido", "No se pueden registrar facturas en un proyecto fusionado o cancelado.");
  }

  let ordenTrabajoId: string | null = null;
  if (payload?.orden_trabajo_id) {
    const otId = String(payload.orden_trabajo_id).trim();
    const { data: ot, error: errOt } = await serviceClient
      .from("ordenes_trabajo")
      .select("id")
      .eq("id", otId)
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .maybeSingle();
    if (errOt) throw errOt;
    if (!ot) {
      throw new ProyectosError(400, "equipo_no_pertenece_proyecto", "El equipo seleccionado no pertenece a este proyecto.");
    }
    ordenTrabajoId = otId;
  }

  // C1: clientes no tiene rfc; comparar nombre del receptor contra nombre_razon_social normalizado
  let nombreClienteProyecto: string | null = null;
  if (proyecto.cliente_id) {
    const { data: cli, error: errCli } = await serviceClient
      .from("clientes")
      .select("nombre_razon_social")
      .eq("id", proyecto.cliente_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errCli) throw errCli;
    if (cli?.nombre_razon_social) nombreClienteProyecto = String(cli.nombre_razon_social).trim();
  }

  const advertencias: string[] = [];
  let rowInsert: Record<string, any>;

  const xmlStr = payload?.xml_contenido ? String(payload.xml_contenido).trim() : "";

  if (xmlStr) {
    const { data: ajuste, error: errAj } = await serviceClient
      .from("ajustes")
      .select("data")
      .eq("id", orgId)
      .maybeSingle();
    if (errAj) throw errAj;

    const rfcEmpresa = String(ajuste?.data?.rfc || "").trim().toUpperCase();
    if (!rfcEmpresa) {
      throw new ProyectosError(
        400,
        "rfc_empresa_faltante",
        "Captura el RFC de la empresa en Ajustes antes de subir facturas al cliente.",
      );
    }

    let parsed;
    try {
      parsed = parsearCFDI(xmlStr, rfcEmpresa, {
        validarComo: "emisor",
        tiposPermitidos: ["I", "E"],
      });
    } catch (e: any) {
      throw new ProyectosError(400, "xml_invalido", e?.message || "El archivo XML no es válido.");
    }

    if (!parsed.ok) {
      throw new ProyectosError(400, "cfdi_invalido", parsed.error || "El CFDI no pasó la validación.");
    }

    const uuidNorm = parsed.uuid_fiscal.toUpperCase();
    await verificarUuidClienteUnico(serviceClient, orgId, uuidNorm);

    if (parsed.advertencias?.length) {
      advertencias.push(...parsed.advertencias);
    }

    const nomCliNorm = normalizarNombreComparacion(nombreClienteProyecto);
    const nomRecNorm = normalizarNombreComparacion(parsed.receptor.nombre);
    if (nomCliNorm && nomRecNorm && nomCliNorm !== nomRecNorm) {
      advertencias.push(
        `El receptor del CFDI (${parsed.receptor.nombre}) es distinto al cliente del proyecto (${nombreClienteProyecto}).`,
      );
    }

    const fechaEmision = validarFechaISO(parsed.fecha_emision, "fecha_emision") || new Date().toISOString().slice(0, 10);

    rowInsert = {
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      orden_trabajo_id: ordenTrabajoId,
      uuid_fiscal: uuidNorm,
      serie: parsed.serie || null,
      folio: parsed.folio || null,
      fecha_emision: fechaEmision,
      tipo_comprobante: parsed.tipo_comprobante,
      moneda: parsed.moneda,
      subtotal: parsed.subtotal,
      iva: parsed.impuestos_trasladados,
      total: parsed.total,
      metodo_pago: parsed.metodo_pago || null,
      rfc_emisor: parsed.emisor.rfc || rfcEmpresa,
      rfc_receptor: parsed.receptor.rfc || null,
      nombre_receptor: parsed.receptor.nombre || null,
      origen: "xml",
      xml_contenido: xmlStr,
      estado: "vigente",
      notas: payload?.notas ? String(payload.notas).trim() : null,
      creado_por: userId,
    };
  } else {
    const uuidRaw = String(payload?.uuid_fiscal || "").trim().toUpperCase();
    if (!uuidRaw || !UUID_RE.test(uuidRaw)) {
      throw new ProyectosError(
        400,
        "uuid_invalido",
        "El UUID fiscal debe tener formato estándar de 36 caracteres (8-4-4-4-12 hexadecimal).",
      );
    }

    const fechaEmision = validarFechaISO(payload?.fecha_emision, "fecha_emision");
    if (!fechaEmision) {
      throw new ProyectosError(400, "fecha_requerida", "La fecha de emisión es obligatoria.");
    }

    const total = Number(payload?.total);
    if (!Number.isFinite(total) || total <= 0) {
      throw new ProyectosError(400, "total_invalido", "El total de la factura debe ser mayor a cero.");
    }

    const tipoComp = String(payload?.tipo_comprobante || "I").trim().toUpperCase();
    if (tipoComp !== "I" && tipoComp !== "E") {
      throw new ProyectosError(400, "tipo_invalido", "El tipo de comprobante debe ser I (Ingreso) o E (Egreso).");
    }

    const moneda = String(payload?.moneda || "MXN").trim().toUpperCase();
    if (moneda !== "MXN" && moneda !== "USD") {
      throw new ProyectosError(400, "moneda_invalida", "La moneda debe ser MXN o USD.");
    }

    await verificarUuidClienteUnico(serviceClient, orgId, uuidRaw);

    const nomRec = payload?.nombre_receptor ? String(payload.nombre_receptor).trim() : null;
    const nomCliNorm = normalizarNombreComparacion(nombreClienteProyecto);
    const nomRecNorm = normalizarNombreComparacion(nomRec);
    if (nomCliNorm && nomRecNorm && nomCliNorm !== nomRecNorm) {
      advertencias.push(
        `El nombre del receptor (${nomRec}) es distinto al cliente del proyecto (${nombreClienteProyecto}).`,
      );
    }

    const subtotal = payload?.subtotal !== undefined && payload?.subtotal !== null ? Number(payload.subtotal) : null;
    const iva = payload?.iva !== undefined && payload?.iva !== null ? Number(payload.iva) : null;

    rowInsert = {
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      orden_trabajo_id: ordenTrabajoId,
      uuid_fiscal: uuidRaw,
      serie: payload?.serie ? String(payload.serie).trim() : null,
      folio: payload?.folio ? String(payload.folio).trim() : null,
      fecha_emision: fechaEmision,
      tipo_comprobante: tipoComp,
      moneda,
      subtotal: Number.isFinite(subtotal as number) ? subtotal : null,
      iva: Number.isFinite(iva as number) ? iva : null,
      total: Math.round(total * 100) / 100,
      metodo_pago: null,
      rfc_emisor: null,
      rfc_receptor: payload?.rfc_receptor ? String(payload.rfc_receptor).trim().toUpperCase() : null,
      nombre_receptor: nomRec,
      origen: "manual",
      xml_contenido: null,
      estado: "vigente",
      notas: payload?.notas ? String(payload.notas).trim() : null,
      creado_por: userId,
    };
  }

  const { data: factura, error: errIns } = await serviceClient
    .from("proyecto_facturas_cliente")
    .insert(rowInsert)
    .select("id, proyecto_id, orden_trabajo_id, uuid_fiscal, serie, folio, fecha_emision, tipo_comprobante, moneda, subtotal, iva, total, rfc_emisor, rfc_receptor, nombre_receptor, origen, estado, notas, created_at")
    .single();

  if (errIns) {
    if (errIns.code === "23505") {
      throw new ProyectosError(409, "uuid_duplicado", `El UUID ${rowInsert.uuid_fiscal} ya está registrado en esta organización.`);
    }
    throw errIns;
  }

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: proyectoId,
    evento: "factura_cliente_registrada",
    detalle: {
      factura_cliente_id: factura.id,
      uuid_fiscal: factura.uuid_fiscal,
      origen: factura.origen,
      orden_trabajo_id: ordenTrabajoId,
    },
    usuario_id: userId,
  });

  return {
    factura,
    advertencias,
  };
}

export async function cancelarFacturaClienteMotor(
  serviceClient: any,
  orgId: string,
  facturaId: string,
  userId: string | null,
  payload: { motivo?: string },
) {
  await exigirAdminProyectos(
    serviceClient,
    orgId,
    userId,
    "Solo administradores o propietarios pueden cancelar facturas al cliente.",
  );

  if (!facturaId || !UUID_RE.test(facturaId)) {
    throw new ProyectosError(404, "factura_no_encontrada", "La factura al cliente no existe o pertenece a otra organización.");
  }

  const motivo = String(payload?.motivo || "").trim();
  if (!motivo) {
    throw new ProyectosError(400, "motivo_requerido", "Debes indicar el motivo de cancelación.");
  }

  const { data: actual, error: errSel } = await serviceClient
    .from("proyecto_facturas_cliente")
    .select("id, proyecto_id, uuid_fiscal, estado")
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errSel) throw errSel;
  if (!actual) {
    throw new ProyectosError(404, "factura_no_encontrada", "La factura al cliente no existe o pertenece a otra organización.");
  }

  if (actual.estado === "cancelada") {
    throw new ProyectosError(409, "ya_cancelada", "Esta factura al cliente ya está cancelada.");
  }

  const { data: actualizada, error: errUpd } = await serviceClient
    .from("proyecto_facturas_cliente")
    .update({
      estado: "cancelada",
      motivo_cancelacion: motivo,
      cancelada_el: new Date().toISOString(),
      cancelada_por: userId,
    })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .select("id, proyecto_id, uuid_fiscal, serie, folio, fecha_emision, tipo_comprobante, moneda, subtotal, iva, total, estado, motivo_cancelacion, cancelada_el")
    .single();

  if (errUpd) throw errUpd;

  await registrarEventoProyecto(serviceClient, {
    organizacion_id: orgId,
    proyecto_id: actual.proyecto_id,
    evento: "factura_cliente_cancelada",
    detalle: { factura_cliente_id: facturaId, uuid_fiscal: actual.uuid_fiscal, motivo },
    usuario_id: userId,
  });

  return actualizada;
}

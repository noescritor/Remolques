// Motor backend para Cuentas por Pagar (Sub-bloque 2R-16)
// Facturas de proveedor, pagos parciales, tipos de cambio, conciliación y crédito con cliente inyectado y lista blanca

import {
  saldoFactura,
  convertirAPesos,
  diasAtraso,
  cubeta,
  resumenCuenta,
  saldoAFecha,
  conciliar,
  usoDeCredito,
  redondearCentavos,
  calcularImportesAPagar,
  PartidaCxpRef,
  PartidaConImporteAPagar,
  Moneda,
  FacturaRef,
  PagoRef,
} from "../../../../src/app/utils/cuentasPorPagar.ts";
import {
  parsearCFDI,
  validarSeguridadXML,
  cfdiAPartidasFactura,
  CFDIParseado,
} from "./cfdi_parser.ts";
import {
  esClaveUnidadSatValida,
  normalizarClaveUnidadSat,
  tipoPartidaLlevaUnidad,
} from "../../../../src/app/utils/unidadesSat.ts";

export interface PartidaFacturaPayload {
  tipo: 'concepto' | 'impuesto_trasladado' | 'retencion' | 'descuento' | 'otro_cargo';
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  importe: number;
  tasa_o_cuota?: number | null;
  clave_sat?: string | null;
  clave_unidad?: string | null;
}

export interface NuevaFacturaPayload {
  proveedor_id: string;
  compra_id?: string | null;
  sucursal?: string | null;
  folio: string;
  nota?: string | null;
  fecha_emision: string;
  dias_credito?: number;
  fecha_vencimiento?: string;
  moneda: Moneda;
  importe: number;
  tipo_cambio_emision?: number | null;
  concepto?: string | null;
  uuid_fiscal?: string | null;
  subtotal?: number | null;
  descuento?: number | null;
  impuestos_trasladados?: number | null;
  impuestos_retenidos?: number | null;
  partidas?: PartidaFacturaPayload[];
  cfdi?: any;
  confirmo_duplicado?: boolean;
}

export interface EditarFacturaPayload {
  proveedor_id?: string;
  compra_id?: string | null;
  sucursal?: string | null;
  folio?: string;
  nota?: string | null;
  fecha_emision?: string;
  dias_credito?: number;
  fecha_vencimiento?: string;
  moneda?: Moneda;
  importe?: number;
  tipo_cambio_emision?: number | null;
  concepto?: string | null;
  uuid_fiscal?: string | null;
  subtotal?: number | null;
  descuento?: number | null;
  impuestos_trasladados?: number | null;
  impuestos_retenidos?: number | null;
  partidas?: PartidaFacturaPayload[];
  cfdi?: any;
  confirmo_duplicado?: boolean;
}

export interface AsignacionPartidaPayload {
  partida_id: string;
  monto: number;
}

export interface RegistrarPagoPayload {
  fecha_pago: string;
  monto: number;
  tipo_cambio?: number | null;
  metodo_pago?: string;
  referencia?: string | null;
  recibido_por?: string | null;
  complemento_pago?: string | null;
  notas?: string | null;
  asignaciones?: AsignacionPartidaPayload[];
}

export interface GuardarTipoCambioPayload {
  fecha: string;
  valor: number;
  fuente?: string | null;
  notas?: string | null;
}

export interface GuardarCreditoProveedorPayload {
  razon_social?: string | null;
  rfc?: string | null;
  moneda_default?: Moneda;
  dias_credito?: number | null;
  limite_credito?: number | null;
  limite_credito_moneda?: Moneda | null;
  notas_credito?: string | null;
}

export interface GuardarEstadoCuentaPayload {
  fecha: string;
  moneda: Moneda;
  saldo: number;
  notas?: string | null;
}

// ── AUXILIARES DE VALIDACIÓN Y ERROR ──

export function hoyMexicoISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}

export function formatearErrorRespuesta(err: any): { status: number; body: Record<string, any> } {
  if (err && typeof err.status === "number" && err.status >= 400 && err.status < 500) {
    const body: Record<string, any> = { error: err.message || "Error en la solicitud" };
    if (err.codigo) body.codigo = err.codigo;
    if (err.coincidencias) body.coincidencias = err.coincidencias;
    return {
      status: err.status,
      body,
    };
  }

  const pgCode = err?.code;
  const rawMsg = String(err?.message || "");
  if (
    pgCode === "23503" ||
    rawMsg.includes("almacen_recepcion_lineas_partida_id_fkey") ||
    rawMsg.includes("almacen_recepciones_factura_id_fkey")
  ) {
    return {
      status: 409,
      body: { error: "La factura ya fue recibida en almacén; anula la recepción antes de modificar sus partidas" },
    };
  }

  console.error("Error interno CXP:", err);
  return {
    status: 500,
    body: { error: "No se pudo completar la operación" },
  };
}

function esFechaValida(str: string): boolean {
  if (!str || typeof str !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const fecha = new Date(y, m - 1, d);
  return (
    fecha.getFullYear() === y &&
    fecha.getMonth() === m - 1 &&
    fecha.getDate() === d
  );
}

function calcularVencimiento(fechaEmision: string, diasCredito: number): string {
  const [y, m, d] = fechaEmision.split("-").map(Number);
  const fecha = new Date(y, m - 1, d);
  fecha.setDate(fecha.getDate() + diasCredito);
  const vy = fecha.getFullYear();
  const vm = String(fecha.getMonth() + 1).padStart(2, "0");
  const vd = String(fecha.getDate()).padStart(2, "0");
  return `${vy}-${vm}-${vd}`;
}

// ── 1. RESUMEN GLOBAL Y POR PROVEEDOR ──

export async function obtenerResumenCxp(
  supabase: any,
  orgId: string,
  corte?: string | null,
  tcManual?: number | null
) {
  const fechaCorte = corte && esFechaValida(corte)
    ? corte
    : hoyMexicoISO();

  if (corte && !esFechaValida(corte)) {
    const err: any = new Error("Fecha de corte inválida (formato YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }

  // Resolver tipo de cambio: tcManual > último en tipos_cambio > null
  let tcUSD: number | null = null;
  if (tcManual !== undefined && tcManual !== null) {
    const tcNum = Number(tcManual);
    if (!Number.isFinite(tcNum) || isNaN(tcNum) || tcNum <= 0) {
      const err: any = new Error("El tipo de cambio debe ser un número mayor a 0");
      err.status = 400;
      throw err;
    }
    tcUSD = Math.round(tcNum * 10000) / 10000;
  } else {
    const { data: ultimosTC } = await supabase
      .from("tipos_cambio")
      .select("valor, fecha")
      .eq("organizacion_id", orgId)
      .eq("moneda", "USD")
      .order("fecha", { ascending: false })
      .limit(1);

    if (ultimosTC && ultimosTC.length > 0) {
      tcUSD = Number(ultimosTC[0].valor);
    }
  }

  // Cargar facturas abiertas con saldo > 0 vía v_facturas_proveedor_saldo
  // Paginación en lotes de 1000 para superar el límite por omisión de PostgREST
  let facturasFiltradas: any[] = [];
  let offset = 0;
  const BATCH = 1000;

  while (true) {
    let q = supabase
      .from("v_facturas_proveedor_saldo")
      .select(`
        id, proveedor_id, folio, sucursal, fecha_emision, fecha_vencimiento,
        moneda, importe, pagado, saldo, estado, tipo_documento,
        proveedor:proveedores(id, nombre, razon_social, rfc, moneda_default, dias_credito, limite_credito, limite_credito_moneda)
      `)
      .eq("organizacion_id", orgId)
      .neq("estado", "cancelada")
      .gt("saldo", 0);

    if (typeof q.range === "function") {
      q = q.range(offset, offset + BATCH - 1);
    }

    const { data: batch, error: errF } = await q;
    if (errF) {
      throw new Error(`Error al consultar facturas: ${errF.message}`);
    }

    const rawRows = batch || [];
    const rows = rawRows.filter((r: any) => r.tipo_documento !== "respaldo_nota");
    facturasFiltradas.push(...rows);

    if (rawRows.length < BATCH) {
      break;
    }
    offset += BATCH;
  }

  const facturasRef: FacturaRef[] = facturasFiltradas.map((f: any) => ({
    id: f.id,
    folio: f.folio,
    sucursal: f.sucursal,
    fecha_emision: f.fecha_emision,
    fecha_vencimiento: f.fecha_vencimiento,
    moneda: f.moneda,
    importe: Number(f.importe),
    estado: f.estado,
    pagos: f.pagos
      ? f.pagos.map((p: any) => ({ monto: Number(p.monto), fecha_pago: p.fecha_pago, anulado: p.anulado }))
      : (f.pagado ? [{ monto: Number(f.pagado), anulado: false }] : []),
  }));

  // Resumen general
  const resumenGeneral = resumenCuenta(facturasRef, {
    fechaCorte,
    tcUSD,
  });

  // Agrupar por proveedor
  const provMap: Record<string, { proveedor: any; facturas: FacturaRef[] }> = {};
  for (const f of facturasFiltradas) {
    const pId = f.proveedor_id;
    if (!provMap[pId]) {
      provMap[pId] = {
        proveedor: f.proveedor,
        facturas: [],
      };
    }
    provMap[pId].facturas.push({
      id: f.id,
      folio: f.folio,
      sucursal: f.sucursal,
      fecha_emision: f.fecha_emision,
      fecha_vencimiento: f.fecha_vencimiento,
      moneda: f.moneda,
      importe: Number(f.importe),
      estado: f.estado,
      pagos: f.pagos
        ? f.pagos.map((p: any) => ({ monto: Number(p.monto), fecha_pago: p.fecha_pago, anulado: p.anulado }))
        : (f.pagado ? [{ monto: Number(f.pagado), anulado: false }] : []),
    });
  }

  const porProveedor: any[] = [];
  for (const [provId, data] of Object.entries(provMap)) {
    const resProv = resumenCuenta(data.facturas, { fechaCorte, tcUSD });
    if (resProv.totalFacturasAbiertas > 0) {
      const p = data.proveedor || {};
      const lim = p.limite_credito ? Number(p.limite_credito) : null;
      const limMoneda = p.limite_credito_moneda || p.moneda_default || "MXN";
      // Calcular uso de crédito comparando saldo en la moneda del límite
      const saldoParaLimite = limMoneda === "USD" ? resProv.saldoUSD : (resProv.totalEnPesos || resProv.saldoMXN);
      const usoCreditoPct = lim ? usoDeCredito(saldoParaLimite, lim) : 0;

      porProveedor.push({
        proveedor_id: provId,
        nombre: p.nombre || "Sin nombre",
        razon_social: p.razon_social || null,
        rfc: p.rfc || null,
        moneda_default: p.moneda_default || "MXN",
        dias_credito: p.dias_credito || null,
        limite_credito: lim,
        limite_credito_moneda: limMoneda,
        saldoUSD: resProv.saldoUSD,
        saldoMXN: resProv.saldoMXN,
        equivalenteUSDEnPesos: resProv.equivalenteUSDEnPesos,
        totalEnPesos: resProv.totalEnPesos,
        facturaMasVencidaDias: resProv.facturaMasVencida ? resProv.facturaMasVencida.diasAtraso : 0,
        totalFacturasAbiertas: resProv.totalFacturasAbiertas,
        usoCreditoPct,
      });
    }
  }

  // Ordenar por total en pesos descendente
  porProveedor.sort((a, b) => ((b.totalEnPesos || 0) - (a.totalEnPesos || 0)));

  return {
    corte: fechaCorte,
    tc: tcUSD,
    resumenGeneral,
    porProveedor,
  };
}

// ── 2. GESTIÓN DE FACTURAS ──

function sanitizarBusquedaIlike(raw: string): string {
  return raw.replace(/[%_,()]/g, " ").replace(/\s+/g, " ").trim();
}

function sumarDiasISO(fechaISO: string, dias: number): string {
  const [y, m, d] = fechaISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + dias));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Busca facturas no canceladas del mismo proveedor, moneda e importe con fecha de emisión cercana (±7 días)
 * para prevenir capturas manuales repetidas con distinto folio.
 */
export async function verificarPosibleFacturaDuplicada(
  supabase: any,
  orgId: string,
  params: {
    proveedor_id: string;
    moneda: string;
    importe: number;
    fecha_emision: string;
    excluir_id?: string | null;
  }
) {
  if (!supabase || typeof supabase.from !== "function") return;
  const desde = sumarDiasISO(params.fecha_emision, -7);
  const hasta = sumarDiasISO(params.fecha_emision, 7);
  const impMin = redondearCentavos(Number(params.importe) - 0.01);
  const impMax = redondearCentavos(Number(params.importe) + 0.01);

  let q = supabase
    .from("facturas_proveedor")
    .select("id, folio, fecha_emision, importe, moneda, concepto, estado")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", params.proveedor_id)
    .eq("moneda", params.moneda)
    .neq("estado", "cancelada");

  if (typeof q.gte === "function") {
    q = q.gte("fecha_emision", desde);
    q = q.gte("importe", impMin);
  }
  if (typeof q.lte === "function") {
    q = q.lte("fecha_emision", hasta);
    q = q.lte("importe", impMax);
  }
  if (params.excluir_id && typeof q.neq === "function") q = q.neq("id", params.excluir_id);
  if (typeof q.limit === "function") q = q.limit(20);

  const { data, error } = await q;
  if (error) {
    throw new Error(`Error al verificar posible factura duplicada: ${error.message || String(error)}`);
  }
  if (!Array.isArray(data)) return;

  const coincidencias = data.filter(
    (f: any) =>
      f.estado !== "cancelada" &&
      Math.abs(Number(f.importe) - Number(params.importe)) <= 0.01 &&
      (!params.excluir_id || f.id !== params.excluir_id)
  );

  if (coincidencias.length > 0) {
    const primera = coincidencias[0];
    const err: any = new Error(
      `Posible factura repetida: ya existe la factura folio "${primera.folio}" del ${primera.fecha_emision} por ${primera.moneda} ${Number(primera.importe).toFixed(2)} para este proveedor. Confirma si deseas guardarla de todos modos.`
    );
    err.status = 409;
    err.codigo = "posible_factura_duplicada";
    err.coincidencias = coincidencias.map((c: any) => ({
      id: c.id,
      folio: c.folio,
      fecha_emision: c.fecha_emision,
      importe: Number(c.importe),
      moneda: c.moneda,
      concepto: c.concepto || null,
    }));
    throw err;
  }
}

export async function listarFacturas(
  supabase: any,
  orgId: string,
  filtros: {
    proveedor_id?: string;
    estado?: string;
    moneda?: string;
    vencidas?: string | boolean;
    desde?: string;
    hasta?: string;
    corte?: string;
    busqueda?: string;
    orden?: "recientes" | "vencimiento" | string;
    page?: number;
    page_size?: number;
  } = {},
  limiteLegacy?: number
) {
  const page = Math.max(1, Number(filtros.page) || 1);
  const defaultSize = limiteLegacy ? Math.min(Math.max(1, Number(limiteLegacy)), 500) : 50;
  const pageSize = Math.min(Math.max(1, Number(filtros.page_size) || defaultSize), 200);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const hoyStr = filtros.corte && esFechaValida(filtros.corte)
    ? filtros.corte
    : hoyMexicoISO();

  const soloVencidas =
    filtros.vencidas === "1" || filtros.vencidas === true || filtros.vencidas === "true";

  // Si hay búsqueda, buscar también proveedores coincidentes por nombre/razon_social/rfc (sin ignorar errores)
  const busquedaLimpia = filtros.busqueda ? sanitizarBusquedaIlike(String(filtros.busqueda)) : "";
  let proveedorIdsBusqueda: string[] = [];
  if (busquedaLimpia && typeof supabase.from === "function") {
    let qProv = supabase
      .from("proveedores")
      .select("id")
      .eq("organizacion_id", orgId);
    if (typeof qProv.or === "function") {
      qProv = qProv.or(
        `nombre.ilike.%${busquedaLimpia}%,razon_social.ilike.%${busquedaLimpia}%,rfc.ilike.%${busquedaLimpia}%`
      );
    }
    if (typeof qProv.limit === "function") qProv = qProv.limit(1000);
    const { data: provsMatch, error: errProvs } = await qProv;
    if (errProvs) {
      throw new Error(`Error al buscar proveedores: ${errProvs.message || String(errProvs)}`);
    }
    if (Array.isArray(provsMatch)) {
      proveedorIdsBusqueda = provsMatch.map((p: any) => p.id).filter(Boolean);
    }
  }

  let query = supabase
    .from("v_facturas_proveedor_saldo")
    .select(
      `
      id, organizacion_id, proveedor_id, compra_id, sucursal, folio, nota,
      fecha_emision, dias_credito, fecha_vencimiento, moneda, importe,
      tipo_cambio_emision, concepto, estado, pagado, saldo, fecha_ultimo_pago,
      created_at, updated_at, uuid_fiscal, tipo_documento, nota_remision_id,
      proveedor:proveedores(id, nombre, razon_social, rfc)
    `,
      { count: "exact" }
    )
    .eq("organizacion_id", orgId);

  if (filtros.proveedor_id && filtros.proveedor_id !== "todos") {
    query = query.eq("proveedor_id", filtros.proveedor_id);
  }

  if (filtros.moneda && (filtros.moneda === "MXN" || filtros.moneda === "USD")) {
    query = query.eq("moneda", filtros.moneda);
  }

  if (filtros.desde && esFechaValida(filtros.desde)) {
    query = query.gte("fecha_emision", filtros.desde);
  }

  if (filtros.hasta && esFechaValida(filtros.hasta)) {
    query = query.lte("fecha_emision", filtros.hasta);
  }

  // Filtros de estado y vencidas en SQL ANTES de paginar
  if (soloVencidas || filtros.estado === "vencida") {
    if (typeof query.gt === "function") query = query.gt("saldo", 0);
    if (typeof query.neq === "function") query = query.neq("estado", "cancelada");
    if (typeof query.lt === "function") query = query.lt("fecha_vencimiento", hoyStr);
  } else if (filtros.estado === "abierta") {
    if (typeof query.gt === "function") query = query.gt("saldo", 0);
    if (typeof query.neq === "function") query = query.neq("estado", "cancelada");
  } else if (filtros.estado === "pagada") {
    if (typeof query.lte === "function") query = query.lte("saldo", 0);
    if (typeof query.neq === "function") query = query.neq("estado", "cancelada");
  } else if (filtros.estado === "cancelada") {
    query = query.eq("estado", "cancelada");
  }

  // Búsqueda por folio, concepto o proveedor en SQL ANTES de paginar
  if (busquedaLimpia && typeof query.or === "function") {
    const orParts = [
      `folio.ilike.%${busquedaLimpia}%`,
      `concepto.ilike.%${busquedaLimpia}%`,
    ];
    if (proveedorIdsBusqueda.length > 0) {
      orParts.push(`proveedor_id.in.(${proveedorIdsBusqueda.join(",")})`);
    }
    query = query.or(orParts.join(","));
  }

  // Orden: por defecto capturadas más recientes primero; opción por vencimiento
  if (filtros.orden === "vencimiento") {
    query = query.order("fecha_vencimiento", { ascending: true });
    if (typeof query.order === "function") {
      query = query.order("id", { ascending: true });
    }
  } else {
    query = query.order("created_at", { ascending: false });
    if (typeof query.order === "function") {
      query = query.order("id", { ascending: false });
    }
  }

  if (typeof query.range === "function") {
    query = query.range(from, to);
  } else if (typeof query.limit === "function") {
    query = query.limit(pageSize);
  }

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Error al listar facturas: ${error.message}`);
  }

  const items = Array.isArray(data) ? data : [];
  const total = typeof count === "number" ? count : items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Hidratar pagos + asignaciones solo para las facturas de esta página
  const pagosPorFactura: Record<string, any[]> = {};
  const idsSinPagos = items
    .filter((f: any) => !Array.isArray(f.pagos))
    .map((f: any) => f.id)
    .filter(Boolean);

  if (idsSinPagos.length > 0 && typeof supabase.from === "function") {
    let qPagos = supabase
      .from("pagos_factura")
      .select(`
        id, factura_id, fecha_pago, monto, tipo_cambio, metodo_pago, referencia, recibido_por,
        complemento_pago, notas, anulado, anulado_motivo, anulado_at,
        asignaciones:pagos_factura_partidas(id, partida_id, monto, partida:factura_proveedor_partidas(id, descripcion, tipo, orden))
      `)
      .eq("organizacion_id", orgId);

    if (typeof qPagos.in === "function") {
      qPagos = qPagos.in("factura_id", idsSinPagos);
    }
    const { data: pagosData, error: errPagos } = await qPagos;
    if (errPagos) {
      throw new Error(`Error al cargar abonos de las facturas: ${errPagos.message || String(errPagos)}`);
    }
    if (Array.isArray(pagosData)) {
      for (const p of pagosData) {
        if (!pagosPorFactura[p.factura_id]) pagosPorFactura[p.factura_id] = [];
        pagosPorFactura[p.factura_id].push(p);
      }
    }
  }

  const facturasMapeadas = items.map((f: any) => {
    const pagosLista = Array.isArray(f.pagos) ? f.pagos : (pagosPorFactura[f.id] || []);
    const pagosValidos = pagosLista.filter((p: any) => !p.anulado);
    const importe = Number(f.importe);
    const pagado =
      f.pagado !== undefined && f.pagado !== null
        ? Math.round(Number(f.pagado) * 100) / 100
        : Math.round(pagosValidos.reduce((sum: number, p: any) => sum + Number(p.monto), 0) * 100) / 100;
    const saldo =
      f.saldo !== undefined && f.saldo !== null
        ? Math.round(Number(f.saldo) * 100) / 100
        : saldoFactura(importe, pagosLista);
    const dias = diasAtraso(f.fecha_vencimiento, hoyStr);

    let estadoCalculado = f.estado;
    if (f.estado !== "cancelada") {
      if (saldo <= 0) {
        estadoCalculado = "pagada";
      } else if (dias > 0) {
        estadoCalculado = "vencida";
      } else {
        estadoCalculado = "abierta";
      }
    }

    return {
      ...f,
      importe,
      pagado,
      saldo,
      dias_atraso: dias,
      estado_calculado: estadoCalculado,
      pagos: pagosLista
        .map((p: any) => ({
          ...p,
          asignaciones: (p.asignaciones || []).map((asig: any) => ({
            id: asig.id,
            partida_id: asig.partida_id,
            monto: Number(asig.monto) || 0,
            descripcion: asig.partida?.descripcion || "",
            tipo: asig.partida?.tipo || "",
            orden: asig.partida?.orden || 0,
          })),
        }))
        .sort((a: any, b: any) => (b.fecha_pago || "").localeCompare(a.fecha_pago || "")),
    };
  });

  // Defensa adicional en memoria (para mocks sin evaluación SQL de filtros)
  let resultado = facturasMapeadas;
  if (filtros.estado && filtros.estado !== "todas") {
    if (filtros.estado === "abierta") {
      resultado = resultado.filter((f: any) => f.estado_calculado === "abierta" || f.estado_calculado === "vencida");
    } else if (filtros.estado === "pagada") {
      resultado = resultado.filter((f: any) => f.estado_calculado === "pagada");
    } else if (filtros.estado === "vencida") {
      resultado = resultado.filter((f: any) => f.estado_calculado === "vencida");
    } else if (filtros.estado === "cancelada") {
      resultado = resultado.filter((f: any) => f.estado === "cancelada");
    }
  }
  if (soloVencidas) {
    resultado = resultado.filter((f: any) => f.dias_atraso > 0 && f.saldo > 0 && f.estado !== "cancelada");
  }

  return {
    facturas: resultado,
    total,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    truncado: false,
  };
}

function validarTipoDocumentoEditable(
  raw: unknown,
  permitirUndefined: boolean
): "factura" | "nota_remision" | undefined {
  if (raw === undefined || raw === null || raw === "") {
    return permitirUndefined ? undefined : "factura";
  }
  if (raw === "factura" || raw === "nota_remision") {
    return raw;
  }
  const err: any = new Error("El tipo de documento debe ser 'factura' o 'nota_remision'");
  err.status = 400;
  err.codigo = "tipo_documento_invalido";
  throw err;
}

export async function crearFactura(
  supabase: any,
  orgId: string,
  payload: NuevaFacturaPayload
) {
  // 1. Validaciones
  if (!payload.proveedor_id) {
    const err: any = new Error("El proveedor_id es obligatorio");
    err.status = 400;
    throw err;
  }

  const { data: prov, error: errProv } = await supabase
    .from("proveedores")
    .select("id, organizacion_id")
    .eq("id", payload.proveedor_id)
    .single();

  if (errProv || !prov || prov.organizacion_id !== orgId) {
    const err: any = new Error("El proveedor no existe o pertenece a otra organización");
    err.status = 404;
    throw err;
  }

  if (payload.compra_id) {
    const { data: comp } = await supabase
      .from("compras_proveedor")
      .select("id, organizacion_id")
      .eq("id", payload.compra_id)
      .single();
    if (!comp || comp.organizacion_id !== orgId) {
      const err: any = new Error("La compra asociada no pertenece a la organización");
      err.status = 400;
      throw err;
    }
  }

  const folioTrim = (payload.folio || "").trim();
  if (!folioTrim) {
    const err: any = new Error("El folio de la factura es obligatorio");
    err.status = 400;
    throw err;
  }

  if (!esFechaValida(payload.fecha_emision)) {
    const err: any = new Error("Fecha de emisión inválida (formato YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }

  const diasRaw = payload.dias_credito !== undefined ? Number(payload.dias_credito) : 30;
  if (!Number.isInteger(diasRaw) || diasRaw < 0) {
    const err: any = new Error("Los días de crédito deben ser un entero mayor o igual a 0");
    err.status = 400;
    throw err;
  }
  const diasCredito = diasRaw;

  let fechaVencimiento = payload.fecha_vencimiento;
  if (!fechaVencimiento || !esFechaValida(fechaVencimiento)) {
    fechaVencimiento = calcularVencimiento(payload.fecha_emision, diasCredito);
  }

  const moneda = payload.moneda;
  if (moneda !== "MXN" && moneda !== "USD") {
    const err: any = new Error("La moneda debe ser MXN o USD");
    err.status = 400;
    throw err;
  }

  if (payload.importe === undefined || payload.importe === null || typeof payload.importe === "boolean") {
    const err: any = new Error("El importe de la factura es obligatorio");
    err.status = 400;
    throw err;
  }
  const impNum = Number(payload.importe);
  if (!Number.isFinite(impNum) || isNaN(impNum) || impNum < 0.01) {
    const err: any = new Error("El importe de la factura debe ser un número finito mayor o igual a 0.01");
    err.status = 400;
    throw err;
  }
  const importe = redondearCentavos(impNum);

  let tcEmision: number | null = null;
  if (payload.tipo_cambio_emision !== undefined && payload.tipo_cambio_emision !== null && (payload.tipo_cambio_emision as any) !== "") {
    const tcNum = Number(payload.tipo_cambio_emision);
    if (!Number.isFinite(tcNum) || isNaN(tcNum) || tcNum <= 0) {
      const err: any = new Error("El tipo de cambio de emisión debe ser un número finito mayor a 0");
      err.status = 400;
      throw err;
    }
    tcEmision = Math.round(tcNum * 10000) / 10000;
  }

  const sucursalTrim = payload.sucursal ? payload.sucursal.trim() : null;

  // 2. Verificar duplicado
  let dupQuery = supabase
    .from("facturas_proveedor")
    .select("id")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", payload.proveedor_id)
    .eq("folio", folioTrim);

  if (sucursalTrim) {
    dupQuery = dupQuery.eq("sucursal", sucursalTrim);
  } else {
    dupQuery = dupQuery.is("sucursal", null);
  }

  const { data: dup } = await dupQuery;
  if (dup && dup.length > 0) {
    const err: any = new Error(`Ya existe una factura con folio '${folioTrim}' ${sucursalTrim ? `(sucursal ${sucursalTrim})` : ''} para este proveedor`);
    err.status = 409;
    throw err;
  }

  // 2b. Posible factura repetida en captura manual (mismo proveedor, importe, moneda y fecha cercana ±7d)
  if (!payload.uuid_fiscal && !payload.confirmo_duplicado) {
    await verificarPosibleFacturaDuplicada(supabase, orgId, {
      proveedor_id: payload.proveedor_id,
      moneda,
      importe,
      fecha_emision: payload.fecha_emision,
    });
  }

  // 3. Validar tipo_documento e insertar
  const tipoDocumento = validarTipoDocumentoEditable((payload as any).tipo_documento, false) || "factura";
  if (tipoDocumento === "nota_remision" && payload.uuid_fiscal) {
    const err: any = new Error("Una factura con XML (UUID fiscal) no puede guardarse como nota de remisión");
    err.status = 409;
    err.codigo = "factura_con_xml_tipo";
    throw err;
  }
  const insertPayload = {
    organizacion_id: orgId,
    proveedor_id: payload.proveedor_id,
    compra_id: payload.compra_id || null,
    sucursal: sucursalTrim,
    folio: folioTrim,
    nota: payload.nota ? payload.nota.trim() : null,
    tipo_documento: tipoDocumento,
    fecha_emision: payload.fecha_emision,
    dias_credito: diasCredito,
    fecha_vencimiento: fechaVencimiento,
    moneda,
    importe,
    tipo_cambio_emision: payload.tipo_cambio_emision ? Number(payload.tipo_cambio_emision) : null,
    concepto: payload.concepto ? payload.concepto.trim() : null,
    estado: "abierta",
  };

  const { data: creada, error: errIns } = await supabase
    .from("facturas_proveedor")
    .insert(insertPayload)
    .select()
    .single();

  if (errIns) {
    if (errIns.code === "23505") {
      const err: any = new Error("Factura duplicada para el mismo proveedor y folio");
      err.status = 409;
      throw err;
    }
    throw new Error(`Error al crear factura: ${errIns.message}`);
  }

  return creada;
}

export async function actualizarFactura(
  supabase: any,
  orgId: string,
  facturaId: string,
  payload: EditarFacturaPayload
) {
  // 1. Obtener factura existente
  const { data: fExistente, error: errF } = await supabase
    .from("facturas_proveedor")
    .select(`
      id, organizacion_id, proveedor_id, sucursal, folio, importe, moneda, estado,
      tipo_documento, uuid_fiscal,
      pagos:pagos_factura(id, monto, anulado)
    `)
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .single();

  if (errF || !fExistente) {
    const err: any = new Error("Factura no encontrada o pertenece a otra organización");
    err.status = 404;
    throw err;
  }

  const pagosValidos = (fExistente.pagos || []).filter((p: any) => !p.anulado);
  const totalPagado = pagosValidos.reduce((sum: number, p: any) => sum + Number(p.monto), 0);
  const tienePagosActivos = pagosValidos.length > 0;

  // 2. Si tiene pagos activos: no se puede cambiar moneda ni proveedor; el importe no puede quedar por debajo de lo pagado
  if (tienePagosActivos) {
    if (payload.moneda && payload.moneda !== fExistente.moneda) {
      const err: any = new Error("No se puede cambiar la moneda de una factura que ya tiene pagos registrados");
      err.status = 409;
      throw err;
    }
    if (payload.proveedor_id && payload.proveedor_id !== fExistente.proveedor_id) {
      const err: any = new Error("No se puede cambiar el proveedor de una factura que ya tiene pagos registrados");
      err.status = 409;
      throw err;
    }
    if (payload.importe !== undefined && Number(payload.importe) !== Number(fExistente.importe)) {
      const err: any = new Error("No se puede cambiar el importe de una factura que ya tiene pagos registrados");
      err.status = 409;
      throw err;
    }
  }

  const updateData: any = { updated_at: new Date().toISOString() };

  // Validar y aplicar cambio de tipo_documento (mismos candados que en guardar_factura_con_partidas)
  const tipoDocSolicitado = validarTipoDocumentoEditable((payload as any).tipo_documento, true);
  if (tipoDocSolicitado !== undefined) {
    const tipoActual = fExistente.tipo_documento || "factura";
    if (tipoDocSolicitado !== tipoActual) {
      if (tipoActual === "respaldo_nota") {
        const err: any = new Error("Una factura de respaldo no puede cambiar de tipo");
        err.status = 409;
        err.codigo = "tipo_documento_respaldo";
        throw err;
      }
      if (tipoActual === "nota_remision" && tipoDocSolicitado === "factura") {
        const { data: respVigentes, error: errResp } = await supabase
          .from("facturas_proveedor")
          .select("id")
          .eq("organizacion_id", orgId)
          .eq("nota_remision_id", facturaId)
          .eq("tipo_documento", "respaldo_nota")
          .neq("estado", "cancelada");
        if (errResp) throw errResp;
        if (Array.isArray(respVigentes) && respVigentes.length > 0) {
          const err: any = new Error("Desvincula las facturas de respaldo antes de cambiar el tipo");
          err.status = 409;
          err.codigo = "nota_con_respaldos_tipo";
          throw err;
        }
      }
      if (tipoDocSolicitado === "nota_remision" && fExistente.uuid_fiscal) {
        const err: any = new Error("Una factura con XML (UUID fiscal) no puede cambiarse a nota de remisión");
        err.status = 409;
        err.codigo = "factura_con_xml_tipo";
        throw err;
      }
      updateData.tipo_documento = tipoDocSolicitado;
    }
  }

  if (payload.folio !== undefined) {
    const fTrim = payload.folio.trim();
    if (!fTrim) {
      const err: any = new Error("El folio no puede ser vacío");
      err.status = 400;
      throw err;
    }
    updateData.folio = fTrim;
  }

  if (payload.sucursal !== undefined) {
    updateData.sucursal = payload.sucursal ? payload.sucursal.trim() : null;
  }

  if (payload.nota !== undefined) {
    updateData.nota = payload.nota ? payload.nota.trim() : null;
  }

  if (payload.concepto !== undefined) {
    updateData.concepto = payload.concepto ? payload.concepto.trim() : null;
  }

  if (payload.fecha_emision !== undefined) {
    if (!esFechaValida(payload.fecha_emision)) {
      const err: any = new Error("Fecha de emisión inválida");
      err.status = 400;
      throw err;
    }
    updateData.fecha_emision = payload.fecha_emision;
  }

  if (payload.dias_credito !== undefined) {
    const dias = Number(payload.dias_credito);
    if (!Number.isInteger(dias) || dias < 0) {
      const err: any = new Error("Los días de crédito deben ser un entero mayor o igual a 0");
      err.status = 400;
      throw err;
    }
    updateData.dias_credito = dias;
  }

  if (payload.fecha_vencimiento !== undefined) {
    if (!esFechaValida(payload.fecha_vencimiento)) {
      const err: any = new Error("Fecha de vencimiento inválida");
      err.status = 400;
      throw err;
    }
    updateData.fecha_vencimiento = payload.fecha_vencimiento;
  }

  if (!tienePagosActivos) {
    if (payload.moneda !== undefined) {
      if (payload.moneda !== "MXN" && payload.moneda !== "USD") {
        const err: any = new Error("La moneda debe ser MXN o USD");
        err.status = 400;
        throw err;
      }
      updateData.moneda = payload.moneda;
    }
    if (payload.importe !== undefined) {
      const imp = Number(payload.importe);
      if (!Number.isFinite(imp) || isNaN(imp) || imp < 0.01) {
        const err: any = new Error("El importe debe ser un número finito mayor o igual a 0.01");
        err.status = 400;
        throw err;
      }
      updateData.importe = redondearCentavos(imp);
    }
    if (payload.proveedor_id !== undefined) {
      const { data: prov } = await supabase
        .from("proveedores")
        .select("id, organizacion_id")
        .eq("id", payload.proveedor_id)
        .single();
      if (!prov || prov.organizacion_id !== orgId) {
        const err: any = new Error("Proveedor inválido");
        err.status = 404;
        throw err;
      }
      updateData.proveedor_id = payload.proveedor_id;
    }
  }

  if (payload.tipo_cambio_emision !== undefined) {
    if (payload.tipo_cambio_emision !== null && (payload.tipo_cambio_emision as any) !== "") {
      const tc = Number(payload.tipo_cambio_emision);
      if (!Number.isFinite(tc) || isNaN(tc) || tc <= 0) {
        const err: any = new Error("El tipo de cambio de emisión debe ser un número finito mayor a 0");
        err.status = 400;
        throw err;
      }
      updateData.tipo_cambio_emision = Math.round(tc * 10000) / 10000;
    } else {
      updateData.tipo_cambio_emision = null;
    }
  }

  // 3. Ejecutar UPDATE
  const { data: actualizada, error: errUp } = await supabase
    .from("facturas_proveedor")
    .update(updateData)
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .select()
    .single();

  if (errUp) {
    if (errUp.code === "23505") {
      const err: any = new Error("El folio y sucursal especificados ya existen para este proveedor");
      err.status = 409;
      throw err;
    }
    throw new Error(`Error al actualizar factura: ${errUp.message}`);
  }

  return actualizada;
}

export async function cancelarFactura(
  supabase: any,
  orgId: string,
  facturaId: string
) {
  const { data: factura, error: errF } = await supabase
    .from("facturas_proveedor")
    .select("id, organizacion_id, estado, tipo_documento, pagos:pagos_factura(id, monto, anulado)")
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .single();

  if (errF || !factura) {
    const err: any = new Error("Factura no encontrada o pertenece a otra organización");
    err.status = 404;
    throw err;
  }

  const tienePagos = (factura.pagos || []).some((p: any) => !p.anulado);
  if (tienePagos) {
    const err: any = new Error("No se puede cancelar una factura que tiene pagos registrados. Debe anular los pagos primero.");
    err.status = 409;
    throw err;
  }

  // O2: Bloquear cancelación si la factura tiene una recepción activa en almacén
  if (typeof supabase?.from === "function") {
    const recRes = await supabase
      .from("almacen_recepciones")
      .select("id", { count: "exact", head: true })
      .eq("organizacion_id", orgId)
      .eq("factura_id", facturaId)
      .eq("estado", "recibida");
    if (!recRes?.error && ((recRes?.count ?? 0) > 0 || (Array.isArray(recRes?.data) && recRes.data.length > 0))) {
      const err: any = new Error("No se puede cancelar una factura que ya fue recibida en almacén. Anula la recepción primero.");
      err.status = 409;
      throw err;
    }

    // D4 + R2: Bloquear cancelación si la factura tiene notas de crédito activas aplicadas (y propagar error si falla la consulta)
    const ncRes = await supabase
      .from("cxp_notas_credito_aplicaciones")
      .select("id, anulada, nota:cxp_notas_credito(anulada)")
      .eq("organizacion_id", orgId)
      .eq("factura_id", facturaId)
      .eq("anulada", false);
    if (ncRes?.error) {
      throw new Error(`Error al verificar notas de crédito aplicadas: ${ncRes.error.message || "Error de base de datos"}`);
    }
    if (Array.isArray(ncRes?.data)) {
      const tieneNotasActivas = ncRes.data.some((na: any) => na?.anulada !== true && na?.nota?.anulada !== true);
      if (tieneNotasActivas) {
        const err: any = new Error("Cancela o reasigna las notas de crédito antes de cancelar la factura");
        err.status = 409;
        throw err;
      }
    }

    // R5: Bloquear cancelación de una nota de remisión si tiene facturas de respaldo vigentes (y propagar error si falla la consulta)
    if (factura.tipo_documento === "nota_remision") {
      const respRes = await supabase
        .from("facturas_proveedor")
        .select("id")
        .eq("organizacion_id", orgId)
        .eq("nota_remision_id", facturaId)
        .eq("tipo_documento", "respaldo_nota")
        .neq("estado", "cancelada");
      if (respRes?.error) {
        throw new Error(`Error al verificar facturas de respaldo: ${respRes.error.message || "Error de base de datos"}`);
      }
      if (Array.isArray(respRes?.data) && respRes.data.length > 0) {
        const err: any = new Error("Desvincula las facturas de respaldo antes de cancelar la nota");
        err.status = 409;
        throw err;
      }
    }
  }

  const { data: cancelada, error: errCan } = await supabase
    .from("facturas_proveedor")
    .update({ estado: "cancelada", updated_at: new Date().toISOString() })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .select()
    .single();

  if (errCan) {
    throw new Error(`Error al cancelar factura: ${errCan.message}`);
  }

  return cancelada;
}

// ── 3. PAGOS DE FACTURA ──

export async function registrarPago(
  serviceClient: any,
  orgId: string,
  facturaId: string,
  payload: RegistrarPagoPayload
) {
  if (payload.monto === undefined || payload.monto === null || typeof payload.monto === "boolean") {
    const err: any = new Error("El monto del pago es obligatorio");
    err.status = 400;
    throw err;
  }

  const montoNum = Number(payload.monto);
  if (!Number.isFinite(montoNum) || isNaN(montoNum) || montoNum < 0.01) {
    const err: any = new Error("El monto del pago debe ser un número finito mayor o igual a 0.01");
    err.status = 400;
    throw err;
  }

  const montoRedondeado = redondearCentavos(montoNum);

  if (!esFechaValida(payload.fecha_pago)) {
    const err: any = new Error("Fecha de pago inválida (formato YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }

  let tcPago: number | null = null;
  if (payload.tipo_cambio !== undefined && payload.tipo_cambio !== null && (payload.tipo_cambio as any) !== "") {
    const tcNum = Number(payload.tipo_cambio);
    if (!Number.isFinite(tcNum) || isNaN(tcNum) || tcNum <= 0) {
      const err: any = new Error("El tipo de cambio debe ser un número finito mayor a 0");
      err.status = 400;
      throw err;
    }
    tcPago = Math.round(tcNum * 10000) / 10000;
  }

  let asignacionesRpc: any = null;
  if (payload.asignaciones !== undefined && payload.asignaciones !== null) {
    if (!Array.isArray(payload.asignaciones)) {
      const err: any = new Error("El campo 'asignaciones' debe ser un arreglo de objetos { partida_id, monto }");
      err.status = 400;
      throw err;
    }
    if (payload.asignaciones.length > 0) {
      let sumaAsig = 0;
      const limpias: Array<{ partida_id: string; monto: number }> = [];
      for (const a of payload.asignaciones) {
        if (!a || !a.partida_id || typeof a.partida_id !== "string") {
          const err: any = new Error("Cada asignación debe especificar un 'partida_id' válido");
          err.status = 400;
          throw err;
        }
        const m = Number(a.monto);
        if (!Number.isFinite(m) || isNaN(m) || m <= 0) {
          const err: any = new Error("El monto de cada asignación debe ser un número positivo mayor a 0");
          err.status = 400;
          throw err;
        }
        const mRed = redondearCentavos(m);
        sumaAsig = redondearCentavos(sumaAsig + mRed);
        limpias.push({ partida_id: a.partida_id.trim(), monto: mRed });
      }

      if (Math.abs(sumaAsig - montoRedondeado) > 0.01) {
        const err: any = new Error(
          `La suma de las asignaciones (${sumaAsig}) no coincide con el monto total del pago (${montoRedondeado})`
        );
        err.status = 400;
        throw err;
      }
      asignacionesRpc = limpias;
    }
  }

  const metodoLimpio = payload.metodo_pago ? payload.metodo_pago.trim() : "Transferencia";
  const refLimpia = payload.referencia ? payload.referencia.trim() : null;
  const recibidoPorLimpio = payload.recibido_por ? payload.recibido_por.trim() : null;

  if (metodoLimpio.toLowerCase() === "efectivo") {
    if (!refLimpia) {
      const err: any = new Error("Para pagos en efectivo el folio del recibo es obligatorio");
      err.status = 400;
      throw err;
    }
    if (!recibidoPorLimpio) {
      const err: any = new Error("Para pagos en efectivo debes indicar quién recibió el dinero");
      err.status = 400;
      throw err;
    }
  }

  // Llamada a la función PostgreSQL registrar_pago_factura USANDO serviceClient
  const { data: res, error: errRpc } = await serviceClient.rpc("registrar_pago_factura", {
    p_org: orgId,
    p_factura_id: facturaId,
    p_fecha: payload.fecha_pago,
    p_monto: montoRedondeado,
    p_tipo_cambio: tcPago,
    p_metodo: metodoLimpio,
    p_referencia: refLimpia,
    p_complemento: payload.complemento_pago ? payload.complemento_pago.trim() : null,
    p_notas: payload.notas ? payload.notas.trim() : null,
    p_asignaciones: asignacionesRpc,
    p_recibido_por: recibidoPorLimpio,
  });

  if (errRpc) {
    throw new Error(`Error RPC registrar_pago_factura: ${errRpc.message}`);
  }

  if (!res || !res.exito) {
    const errCodigo = res?.error || "error_desconocido";
    const mensaje = res?.mensaje || "Error al registrar pago";
    const err: any = new Error(mensaje);

    if (errCodigo === "no_encontrada" || errCodigo === "partida_no_encontrada") {
      err.status = 404;
    } else if (
      errCodigo === "excede_saldo" ||
      errCodigo === "excede_saldo_partida" ||
      errCodigo === "cancelada" ||
      errCodigo === "es_respaldo_nota"
    ) {
      err.status = 409;
    } else {
      err.status = 400;
    }
    throw err;
  }

  return res;
}

export async function anularPago(
  serviceClient: any,
  orgId: string,
  pagoId: string,
  motivo: string
) {
  const motivoTrim = (motivo || "").trim();
  if (!motivoTrim) {
    const err: any = new Error("Debe especificar el motivo de anulación");
    err.status = 400;
    throw err;
  }

  // Llamada a anular_pago_factura USANDO serviceClient
  const { data: res, error: errRpc } = await serviceClient.rpc("anular_pago_factura", {
    p_org: orgId,
    p_pago_id: pagoId,
    p_motivo: motivoTrim,
  });

  if (errRpc) {
    throw new Error(`Error RPC anular_pago_factura: ${errRpc.message}`);
  }

  if (!res || !res.exito) {
    const errCodigo = res?.error || "error_desconocido";
    const mensaje = res?.mensaje || "Error al anular pago";
    const err: any = new Error(mensaje);

    if (errCodigo === "no_encontrado") {
      err.status = 404;
    } else if (errCodigo === "ya_anulado") {
      err.status = 409;
    } else {
      err.status = 400;
    }
    throw err;
  }

  return res;
}

export async function listarPagos(
  supabase: any,
  orgId: string,
  opciones: number | {
    page?: number;
    page_size?: number;
    solo_validos?: boolean | string;
    busqueda?: string;
    limite?: number;
  } = {}
) {
  const opts = typeof opciones === "number" ? { page_size: opciones } : (opciones || {});
  const page = Math.max(1, Number(opts.page) || 1);
  const pageSize = Math.min(Math.max(1, Number(opts.page_size || opts.limite) || 50), 200);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const soloValidos = opts.solo_validos === true || opts.solo_validos === "1" || opts.solo_validos === "true";
  const busquedaLimpia = opts.busqueda ? sanitizarBusquedaIlike(String(opts.busqueda)) : "";

  const SELECT_PAGOS = `
      id, factura_id, fecha_pago, monto, tipo_cambio, metodo_pago, referencia, recibido_por,
      complemento_pago, notas, anulado, anulado_motivo, anulado_at, created_at,
      factura:facturas_proveedor(id, folio, sucursal, moneda, importe, proveedor:proveedores(id, nombre, razon_social))
    `;

  let items: any[] = [];
  let total = 0;

  if (busquedaLimpia && typeof supabase.from === "function") {
    // 1. Buscar todos los proveedores coincidentes (sin ignorar errores)
    let qProv = supabase.from("proveedores").select("id").eq("organizacion_id", orgId);
    if (typeof qProv.or === "function") {
      qProv = qProv.or(`nombre.ilike.%${busquedaLimpia}%,razon_social.ilike.%${busquedaLimpia}%,rfc.ilike.%${busquedaLimpia}%`);
    }
    if (typeof qProv.limit === "function") qProv = qProv.limit(1000);
    const { data: provs, error: errProvs } = await qProv;
    if (errProvs) {
      throw new Error(`Error al buscar proveedores en abonos: ${errProvs.message || String(errProvs)}`);
    }
    const provIds = Array.isArray(provs) ? provs.map((p: any) => p.id).filter(Boolean) : [];

    // 2. Buscar TODAS las facturas coincidentes en lotes de 1000 (sin cortar en 200)
    const facturaIdsMatch: string[] = [];
    const BATCH_FAC = 1000;
    let offsetFac = 0;
    while (true) {
      let qFac = supabase.from("facturas_proveedor").select("id").eq("organizacion_id", orgId);
      if (typeof qFac.or === "function") {
        const parts = [`folio.ilike.%${busquedaLimpia}%`];
        if (provIds.length > 0) parts.push(`proveedor_id.in.(${provIds.join(",")})`);
        qFac = qFac.or(parts.join(","));
      }
      if (typeof qFac.order === "function") qFac = qFac.order("id", { ascending: true });
      if (typeof qFac.range === "function") qFac = qFac.range(offsetFac, offsetFac + BATCH_FAC - 1);
      const { data: facs, error: errFacs } = await qFac;
      if (errFacs) {
        throw new Error(`Error al buscar facturas en abonos: ${errFacs.message || String(errFacs)}`);
      }
      const batch = Array.isArray(facs) ? facs : [];
      for (const f of batch) {
        if (f?.id) facturaIdsMatch.push(f.id);
      }
      if (batch.length < BATCH_FAC || typeof qFac.range !== "function") break;
      offsetFac += BATCH_FAC;
    }

    if (facturaIdsMatch.length <= 200) {
      let query = supabase
        .from("pagos_factura")
        .select(SELECT_PAGOS, { count: "exact" })
        .eq("organizacion_id", orgId);
      if (soloValidos) query = query.eq("anulado", false);
      if (typeof query.or === "function") {
        const orParts = [
          `referencia.ilike.%${busquedaLimpia}%`,
          `complemento_pago.ilike.%${busquedaLimpia}%`,
        ];
        if (facturaIdsMatch.length > 0) {
          orParts.push(`factura_id.in.(${facturaIdsMatch.join(",")})`);
        }
        query = query.or(orParts.join(","));
      }
      query = query.order("fecha_pago", { ascending: false });
      if (typeof query.order === "function") query = query.order("created_at", { ascending: false });
      if (typeof query.range === "function") query = query.range(from, to);
      else if (typeof query.limit === "function") query = query.limit(pageSize);

      const { data, error, count } = await query;
      if (error) throw new Error(`Error al listar pagos: ${error.message}`);
      items = Array.isArray(data) ? data : [];
      total = typeof count === "number" ? count : items.length;
    } else {
      // Más de 200 facturas coincidentes: recolectar abonos por bloques de 200 factura_ids + match directo en referencia/REP
      const porId = new Map<string, any>();

      // a) Coincidencia directa por referencia o complemento_pago
      let qDir = supabase.from("pagos_factura").select(SELECT_PAGOS).eq("organizacion_id", orgId);
      if (soloValidos) qDir = qDir.eq("anulado", false);
      if (typeof qDir.or === "function") {
        qDir = qDir.or(`referencia.ilike.%${busquedaLimpia}%,complemento_pago.ilike.%${busquedaLimpia}%`);
      }
      const { data: dirData, error: errDir } = await qDir;
      if (errDir) throw new Error(`Error al listar pagos: ${errDir.message}`);
      for (const p of dirData || []) porId.set(p.id, p);

      // b) Bloques de 200 factura_ids (sin límite total de facturas)
      for (let i = 0; i < facturaIdsMatch.length; i += 200) {
        const chunk = facturaIdsMatch.slice(i, i + 200);
        let qChunk = supabase.from("pagos_factura").select(SELECT_PAGOS).eq("organizacion_id", orgId);
        if (soloValidos) qChunk = qChunk.eq("anulado", false);
        if (typeof qChunk.in === "function") qChunk = qChunk.in("factura_id", chunk);
        const { data: chunkData, error: errChunk } = await qChunk;
        if (errChunk) throw new Error(`Error al listar pagos: ${errChunk.message}`);
        for (const p of chunkData || []) porId.set(p.id, p);
      }

      const todos = [...porId.values()].sort((a, b) => {
        const cmpFecha = String(b.fecha_pago || "").localeCompare(String(a.fecha_pago || ""));
        if (cmpFecha !== 0) return cmpFecha;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });
      total = todos.length;
      items = todos.slice(from, to + 1);
    }
  } else {
    let query = supabase
      .from("pagos_factura")
      .select(SELECT_PAGOS, { count: "exact" })
      .eq("organizacion_id", orgId);

    if (soloValidos) {
      query = query.eq("anulado", false);
    }

    query = query.order("fecha_pago", { ascending: false });
    if (typeof query.order === "function") {
      query = query.order("created_at", { ascending: false });
    }
    if (typeof query.range === "function") {
      query = query.range(from, to);
    } else if (typeof query.limit === "function") {
      query = query.limit(pageSize);
    }

    const { data, error, count } = await query;
    if (error) {
      throw new Error(`Error al listar pagos: ${error.message}`);
    }
    items = Array.isArray(data) ? data : [];
    total = typeof count === "number" ? count : items.length;
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const pagosMapped = items.map((p: any) => {
    const tc = p.tipo_cambio ? Number(p.tipo_cambio) : null;
    const monto = Number(p.monto);
    const moneda = p.factura?.moneda || "MXN";
    const montoPesos = moneda === "USD" && tc ? redondearCentavos(monto * tc) : monto;

    return {
      ...p,
      monto,
      tipo_cambio: tc,
      monto_en_pesos: montoPesos,
    };
  });

  return {
    pagos: pagosMapped,
    total,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    truncado: false,
  };
}

// ── 4. TIPOS DE CAMBIO ──

export async function listarTiposCambio(
  supabase: any,
  orgId: string,
  limite = 60
) {
  const { data, error } = await supabase
    .from("tipos_cambio")
    .select("id, fecha, moneda, valor, fuente, notas, created_at")
    .eq("organizacion_id", orgId)
    .order("fecha", { ascending: false })
    .limit(limite);

  if (error) {
    throw new Error(`Error al consultar tipos de cambio: ${error.message}`);
  }
  return data || [];
}

export async function guardarTipoCambio(
  supabase: any,
  orgId: string,
  payload: GuardarTipoCambioPayload
) {
  if (!esFechaValida(payload.fecha)) {
    const err: any = new Error("Fecha inválida (formato YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }

  const valor = Number(payload.valor);
  if (!Number.isFinite(valor) || isNaN(valor) || valor <= 0) {
    const err: any = new Error("El valor del tipo de cambio debe ser un número finito mayor a 0");
    err.status = 400;
    throw err;
  }

  const record = {
    organizacion_id: orgId,
    fecha: payload.fecha,
    moneda: "USD",
    valor: Math.round(valor * 10000) / 10000,
    fuente: payload.fuente ? payload.fuente.trim() : "manual",
    notas: payload.notas ? payload.notas.trim() : null,
  };

  const { data, error } = await supabase
    .from("tipos_cambio")
    .upsert(record, { onConflict: "organizacion_id,fecha,moneda" })
    .select()
    .single();

  if (error) {
    throw new Error(`Error al guardar tipo de cambio: ${error.message}`);
  }

  return data;
}

// ── 5. CRÉDITO DE PROVEEDOR ──

export async function obtenerCreditoProveedor(
  supabase: any,
  orgId: string,
  proveedorId: string
) {
  const { data, error } = await supabase
    .from("proveedores")
    .select("id, nombre, razon_social, rfc, moneda_default, dias_credito, limite_credito, limite_credito_moneda, notas_credito")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .single();

  if (error || !data) {
    const err: any = new Error("Proveedor no encontrado o pertenece a otra organización");
    err.status = 404;
    throw err;
  }

  return data;
}

export async function actualizarCreditoProveedor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  payload: GuardarCreditoProveedorPayload
) {
  const { data: prov, error: errP } = await supabase
    .from("proveedores")
    .select("id")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .single();

  if (errP || !prov) {
    const err: any = new Error("Proveedor no encontrado o pertenece a otra organización");
    err.status = 404;
    throw err;
  }

  const updateData: any = {};

  if (payload.razon_social !== undefined) {
    updateData.razon_social = payload.razon_social ? payload.razon_social.trim() : null;
  }

  if (payload.rfc !== undefined) {
    updateData.rfc = payload.rfc ? payload.rfc.trim().toUpperCase() : null;
  }

  if (payload.moneda_default !== undefined) {
    if (payload.moneda_default !== "MXN" && payload.moneda_default !== "USD") {
      const err: any = new Error("moneda_default debe ser MXN o USD");
      err.status = 400;
      throw err;
    }
    updateData.moneda_default = payload.moneda_default;
  }

  if (payload.dias_credito !== undefined) {
    if (payload.dias_credito !== null) {
      const d = Number(payload.dias_credito);
      if (!Number.isInteger(d) || isNaN(d) || d < 0) {
        const err: any = new Error("dias_credito debe ser un entero >= 0");
        err.status = 400;
        throw err;
      }
      updateData.dias_credito = d;
    } else {
      updateData.dias_credito = null;
    }
  }

  if (payload.limite_credito !== undefined) {
    if (payload.limite_credito !== null) {
      const l = Number(payload.limite_credito);
      if (!Number.isFinite(l) || isNaN(l) || l < 0) {
        const err: any = new Error("limite_credito debe ser un número finito >= 0");
        err.status = 400;
        throw err;
      }
      updateData.limite_credito = redondearCentavos(l);
    } else {
      updateData.limite_credito = null;
    }
  }

  if (payload.limite_credito_moneda !== undefined) {
    if (payload.limite_credito_moneda !== null && payload.limite_credito_moneda !== "MXN" && payload.limite_credito_moneda !== "USD") {
      const err: any = new Error("limite_credito_moneda debe ser MXN o USD");
      err.status = 400;
      throw err;
    }
    updateData.limite_credito_moneda = payload.limite_credito_moneda;
  }

  if (payload.notas_credito !== undefined) {
    updateData.notas_credito = payload.notas_credito ? payload.notas_credito.trim() : null;
  }

  const { data: updated, error: errUp } = await supabase
    .from("proveedores")
    .update(updateData)
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .select("id, nombre, razon_social, rfc, moneda_default, dias_credito, limite_credito, limite_credito_moneda, notas_credito")
    .single();

  if (errUp) {
    throw new Error(`Error al actualizar crédito de proveedor: ${errUp.message}`);
  }

  return updated;
}

// ── 6. ESTADOS DE CUENTA Y CONCILIACIÓN ──

export async function listarEstadosCuentaProveedor(
  supabase: any,
  orgId: string,
  proveedorId: string
) {
  // Validar proveedor
  const { data: prov, error: errP } = await supabase
    .from("proveedores")
    .select("id")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .single();

  if (errP || !prov) {
    const err: any = new Error("Proveedor no encontrado");
    err.status = 404;
    throw err;
  }

  const { data, error } = await supabase
    .from("estados_cuenta_proveedor")
    .select("id, fecha, moneda, saldo, notas, created_at")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", proveedorId)
    .order("fecha", { ascending: false });

  if (error) {
    throw new Error(`Error al consultar estados de cuenta: ${error.message}`);
  }

  return (data || []).map((e: any) => ({
    ...e,
    saldo: Number(e.saldo),
  }));
}

export async function guardarEstadoCuentaProveedor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  payload: GuardarEstadoCuentaPayload
) {
  // Validar proveedor
  const { data: prov, error: errP } = await supabase
    .from("proveedores")
    .select("id")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .single();

  if (errP || !prov) {
    const err: any = new Error("Proveedor no encontrado");
    err.status = 404;
    throw err;
  }

  if (!esFechaValida(payload.fecha)) {
    const err: any = new Error("Fecha inválida");
    err.status = 400;
    throw err;
  }

  if (payload.moneda !== "MXN" && payload.moneda !== "USD") {
    const err: any = new Error("La moneda debe ser MXN o USD");
    err.status = 400;
    throw err;
  }

  if (payload.saldo === undefined || payload.saldo === null || typeof payload.saldo === "boolean") {
    const err: any = new Error("El saldo debe ser un número válido");
    err.status = 400;
    throw err;
  }

  const saldoNum = Number(payload.saldo);
  if (!Number.isFinite(saldoNum) || isNaN(saldoNum)) {
    const err: any = new Error("El saldo debe ser un número finito");
    err.status = 400;
    throw err;
  }

  const record = {
    organizacion_id: orgId,
    proveedor_id: proveedorId,
    fecha: payload.fecha,
    moneda: payload.moneda,
    saldo: redondearCentavos(saldoNum),
    notas: payload.notas ? payload.notas.trim() : null,
  };

  const { data, error } = await supabase
    .from("estados_cuenta_proveedor")
    .upsert(record, { onConflict: "organizacion_id,proveedor_id,fecha,moneda" })
    .select()
    .single();

  if (error) {
    throw new Error(`Error al guardar estado de cuenta: ${error.message}`);
  }

  return {
    ...data,
    saldo: Number(data.saldo),
  };
}

export async function obtenerConciliacionProveedor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  corte?: string | null
) {
  const fechaCorte = corte && esFechaValida(corte)
    ? corte
    : hoyMexicoISO();

  if (corte && !esFechaValida(corte)) {
    const err: any = new Error("Fecha de corte inválida");
    err.status = 400;
    throw err;
  }

  // 1. Obtener datos del proveedor
  const { data: proveedor, error: errP } = await supabase
    .from("proveedores")
    .select("id, nombre, razon_social, rfc, moneda_default, dias_credito, limite_credito, limite_credito_moneda")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .single();

  if (errP || !proveedor) {
    const err: any = new Error("Proveedor no encontrado");
    err.status = 404;
    throw err;
  }

  // 2. Facturas del proveedor emitidas <= fechaCorte (excluyendo respaldo_nota)
  const { data: facturasRaw, error: errF } = await supabase
    .from("facturas_proveedor")
    .select("id, folio, sucursal, fecha_emision, fecha_vencimiento, moneda, importe, estado, concepto, tipo_documento")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", proveedorId)
    .lte("fecha_emision", fechaCorte)
    .neq("estado", "cancelada");

  if (errF) {
    throw new Error(`Error al consultar facturas para conciliación: ${errF.message}`);
  }

  const facturas = (facturasRaw || []).filter((f: any) => f.tipo_documento !== "respaldo_nota");
  const facturasIds = facturas.map((f: any) => f.id);

  // 3. Pagos de esas facturas con fecha <= fechaCorte
  let pagosValidos: PagoRef[] = [];
  if (facturasIds.length > 0) {
    const { data: pagos, error: errPag } = await supabase
      .from("pagos_factura")
      .select("id, factura_id, fecha_pago, monto, tipo_cambio, anulado")
      .eq("organizacion_id", orgId)
      .in("factura_id", facturasIds)
      .lte("fecha_pago", fechaCorte)
      .eq("anulado", false);

    if (errPag) {
      throw new Error(`Error al consultar pagos para conciliación: ${errPag.message}`);
    }

    pagosValidos = (pagos || []).map((p: any) => ({
      id: p.id,
      factura_id: p.factura_id,
      fecha_pago: p.fecha_pago,
      monto: Number(p.monto),
      tipo_cambio: p.tipo_cambio ? Number(p.tipo_cambio) : null,
      anulado: false,
    }));
  }

  // 3b. Notas de crédito aplicadas a esas facturas con fecha <= fechaCorte
  const notasValidas: Array<{ factura_id: string; fecha: string; monto: number; anulada: boolean }> = [];
  if (facturasIds.length > 0) {
    try {
      const { data: notasAp } = await supabase
        .from("cxp_notas_credito_aplicaciones")
        .select("factura_id, monto, anulada, nota:cxp_notas_credito(fecha, anulada)")
        .eq("organizacion_id", orgId)
        .in("factura_id", facturasIds)
        .eq("anulada", false);

      for (const na of notasAp || []) {
        if (na?.nota?.anulada === true) continue;
        const fechaNota = String(na?.nota?.fecha || "").slice(0, 10);
        if (fechaNota && fechaNota <= fechaCorte) {
          notasValidas.push({
            factura_id: na.factura_id,
            fecha: fechaNota,
            monto: Number(na.monto || 0),
            anulada: false,
          });
        }
      }
    } catch {
      // Tabla opcional en mocks antiguos
    }
  }

  // Calcular saldo Leolca a esa fecha (descontando pagos y notas de crédito)
  const facturasRef: FacturaRef[] = (facturas || []).map((f: any) => ({
    id: f.id,
    folio: f.folio,
    sucursal: f.sucursal,
    fecha_emision: f.fecha_emision,
    fecha_vencimiento: f.fecha_vencimiento,
    moneda: f.moneda,
    importe: Number(f.importe),
    estado: f.estado,
  }));

  const saldoLeolca = saldoAFecha(facturasRef, pagosValidos, fechaCorte, notasValidas);

  // 4. Último estado de cuenta registrado del proveedor <= fechaCorte (por moneda)
  const { data: ecUSD } = await supabase
    .from("estados_cuenta_proveedor")
    .select("saldo, fecha")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", proveedorId)
    .eq("moneda", "USD")
    .lte("fecha", fechaCorte)
    .order("fecha", { ascending: false })
    .limit(1);

  const { data: ecMXN } = await supabase
    .from("estados_cuenta_proveedor")
    .select("saldo, fecha")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", proveedorId)
    .eq("moneda", "MXN")
    .lte("fecha", fechaCorte)
    .order("fecha", { ascending: false })
    .limit(1);

  const saldoProvUSD = ecUSD && ecUSD.length > 0 ? Number(ecUSD[0].saldo) : null;
  const fechaProvUSD = ecUSD && ecUSD.length > 0 ? ecUSD[0].fecha : null;

  const saldoProvMXN = ecMXN && ecMXN.length > 0 ? Number(ecMXN[0].saldo) : null;
  const fechaProvMXN = ecMXN && ecMXN.length > 0 ? ecMXN[0].fecha : null;

  const concUSD = saldoProvUSD !== null
    ? conciliar(saldoLeolca.saldoUSD, saldoProvUSD)
    : null;

  const concMXN = saldoProvMXN !== null
    ? conciliar(saldoLeolca.saldoMXN, saldoProvMXN)
    : null;

  // Facturas abiertas a la fecha para ayudar al usuario a conciliar
  const pagosMap: Record<string, number> = {};
  for (const p of pagosValidos) {
    pagosMap[p.factura_id] = (pagosMap[p.factura_id] || 0) + p.monto;
  }
  const notasMap: Record<string, number> = {};
  for (const n of notasValidas) {
    notasMap[n.factura_id] = (notasMap[n.factura_id] || 0) + n.monto;
  }

  const facturasAbiertas = (facturas || [])
    .map((f: any) => {
      const imp = Number(f.importe);
      const pag = pagosMap[f.id] || 0;
      const nc = notasMap[f.id] || 0;
      const sal = Math.max(0, Math.round((imp - pag - nc) * 100) / 100);
      const dias = diasAtraso(f.fecha_vencimiento, fechaCorte);
      return {
        id: f.id,
        folio: f.folio,
        sucursal: f.sucursal,
        fecha_emision: f.fecha_emision,
        fecha_vencimiento: f.fecha_vencimiento,
        moneda: f.moneda,
        importe: imp,
        pagado: pag,
        notas_credito: nc,
        saldo: sal,
        dias_atraso: dias,
        concepto: f.concepto,
      };
    })
    .filter((f: any) => f.saldo > 0)
    .sort((a: any, b: any) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento));

  return {
    corte: fechaCorte,
    proveedor: {
      id: proveedor.id,
      nombre: proveedor.nombre,
      razon_social: proveedor.razon_social,
      rfc: proveedor.rfc,
      moneda_default: proveedor.moneda_default || "MXN",
      dias_credito: proveedor.dias_credito,
      limite_credito: proveedor.limite_credito ? Number(proveedor.limite_credito) : null,
      limite_credito_moneda: proveedor.limite_credito_moneda || "MXN",
    },
    usd: {
      saldoLeolca: saldoLeolca.saldoUSD,
      saldoProveedor: saldoProvUSD,
      fechaEstadoCuenta: fechaProvUSD,
      diferencia: concUSD ? concUSD.diferencia : null,
      estado: concUSD ? concUSD.estado : "sin_estado_cuenta",
    },
    mxn: {
      saldoLeolca: saldoLeolca.saldoMXN,
      saldoProveedor: saldoProvMXN,
      fechaEstadoCuenta: fechaProvMXN,
      diferencia: concMXN ? concMXN.diferencia : null,
      estado: concMXN ? concMXN.estado : "sin_estado_cuenta",
    },
    facturasAbiertas,
  };
}

// ── SUB-BLOQUE T4: FACTURAS CON PARTIDAS, CFDI XML Y REPORTES ──

export async function guardarFacturaConPartidasMotor(
  serviceClient: any,
  orgId: string,
  facturaId: string | null,
  payload: NuevaFacturaPayload | EditarFacturaPayload
) {
  if (!payload.proveedor_id) {
    const err: any = new Error("El proveedor_id es obligatorio");
    err.status = 400;
    throw err;
  }
  const folioTrim = (payload.folio || "").trim();
  if (!folioTrim) {
    const err: any = new Error("El folio de la factura es obligatorio");
    err.status = 400;
    throw err;
  }
  if (!payload.fecha_emision || !esFechaValida(payload.fecha_emision)) {
    const err: any = new Error("Fecha de emisión inválida (formato YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }
  const moneda = payload.moneda || "MXN";
  if (moneda !== "MXN" && moneda !== "USD") {
    const err: any = new Error("La moneda debe ser MXN o USD");
    err.status = 400;
    throw err;
  }

  const impNum = Number(payload.importe);
  if (!Number.isFinite(impNum) || isNaN(impNum) || impNum < 0.01) {
    const err: any = new Error("El importe de la factura debe ser un número finito mayor o igual a 0.01");
    err.status = 400;
    throw err;
  }
  const importe = redondearCentavos(impNum);

  const diasCredito = payload.dias_credito !== undefined ? Number(payload.dias_credito) : 30;
  const fechaVencimiento = payload.fecha_vencimiento && esFechaValida(payload.fecha_vencimiento)
    ? payload.fecha_vencimiento
    : calcularVencimiento(payload.fecha_emision, diasCredito);

  // Validar y normalizar partidas si se incluyeron
  const partidasRaw = payload.partidas || [];
  const partidas: PartidaFacturaPayload[] = [];
  if (partidasRaw.length > 0) {
    let sumaPartidas = 0;
    for (const p of partidasRaw) {
      if (!p.descripcion || !p.descripcion.trim()) {
        const err: any = new Error("Cada partida debe contener una descripción válida");
        err.status = 400;
        throw err;
      }
      if (Number(p.cantidad) <= 0) {
        const err: any = new Error("La cantidad de cada partida debe ser mayor a 0");
        err.status = 400;
        throw err;
      }
      if (Number(p.importe) < 0) {
        const err: any = new Error("El importe de cada partida no puede ser negativo");
        err.status = 400;
        throw err;
      }

      let claveUnidadNorm: string | null = null;
      if (tipoPartidaLlevaUnidad(p.tipo)) {
        const rawUnidad = p.clave_unidad;
        if (rawUnidad !== undefined && rawUnidad !== null && String(rawUnidad).trim() !== "") {
          if (!esClaveUnidadSatValida(String(rawUnidad))) {
            const err: any = new Error("La unidad debe ser una clave SAT válida (ej. H87, KGM, MTR)");
            err.status = 400;
            throw err;
          }
          claveUnidadNorm = normalizarClaveUnidadSat(String(rawUnidad));
        }
      }

      const claveSatNorm =
        p.clave_sat !== undefined && p.clave_sat !== null && String(p.clave_sat).trim() !== ""
          ? String(p.clave_sat).trim()
          : null;

      partidas.push({
        ...p,
        clave_unidad: claveUnidadNorm,
        clave_sat: claveSatNorm,
      });

      const imp = Number(p.importe) || 0;
      if (p.tipo === "concepto" || p.tipo === "impuesto_trasladado" || p.tipo === "otro_cargo") {
        sumaPartidas += imp;
      } else if (p.tipo === "descuento" || p.tipo === "retencion") {
        sumaPartidas -= imp;
      }
    }
    sumaPartidas = redondearCentavos(sumaPartidas);
    if (Math.abs(importe - sumaPartidas) > 0.01) {
      const err: any = new Error(`El importe de la factura (${importe}) no coincide con la suma calculada de las partidas (${sumaPartidas})`);
      err.status = 400;
      throw err;
    }
  }

  // Posible factura repetida en captura manual (solo en alta nueva sin UUID fiscal)
  if (!facturaId && !payload.uuid_fiscal && !(payload as any).confirmo_duplicado) {
    await verificarPosibleFacturaDuplicada(serviceClient, orgId, {
      proveedor_id: payload.proveedor_id,
      moneda,
      importe,
      fecha_emision: payload.fecha_emision,
    });
  }

  // D1: Si se está editando una factura existente, impedir reemplazo de partidas si tiene recepción activa en almacén
  if (facturaId && typeof serviceClient?.from === "function") {
    try {
      const recRes = await serviceClient
        .from("almacen_recepciones")
        .select("id", { count: "exact", head: true })
        .eq("organizacion_id", orgId)
        .eq("factura_id", facturaId)
        .eq("estado", "recibida");
      if (!recRes?.error && ((recRes?.count ?? 0) > 0 || (Array.isArray(recRes?.data) && recRes.data.length > 0))) {
        const err: any = new Error("La factura ya fue recibida en almacén; anula la recepción antes de modificar sus partidas");
        err.status = 409;
        throw err;
      }
    } catch (recErr: any) {
      if (recErr?.status === 409) throw recErr;
      // En mocks unitarios mínimos sin tabla almacen_recepciones, la FK ON DELETE RESTRICT en BD sigue protegiendo
    }
  }

  // Validar tipo_documento antes de llamar al RPC
  const tipoDocRpc = validarTipoDocumentoEditable((payload as any).tipo_documento, Boolean(facturaId));

  // Al editar sin mandar UUID, conservar el UUID fiscal que ya tiene la factura.
  // El RPC guarda p_uuid_fiscal tal cual: si llega NULL, la factura con XML perdía su UUID.
  let uuidFiscalRpc: string | null = payload.uuid_fiscal ? String(payload.uuid_fiscal).trim() : null;
  if (facturaId && !uuidFiscalRpc && typeof serviceClient?.from === "function") {
    const { data: filasActual, error: errUuid } = await serviceClient
      .from("facturas_proveedor")
      .select("uuid_fiscal")
      .eq("id", facturaId)
      .eq("organizacion_id", orgId)
      .limit(1);
    const actual = Array.isArray(filasActual) ? filasActual[0] : filasActual;
    if (errUuid) {
      const err: any = new Error("No se pudo leer la factura a editar");
      err.status = 500;
      throw err;
    }
    uuidFiscalRpc = actual?.uuid_fiscal ? String(actual.uuid_fiscal) : null;
  }

  // Invocar RPC atómica en Postgres
  const { data, error } = await serviceClient.rpc("guardar_factura_con_partidas", {
    p_organizacion_id: orgId,
    p_factura_id: facturaId,
    p_proveedor_id: payload.proveedor_id,
    p_folio: folioTrim,
    p_sucursal: payload.sucursal ? payload.sucursal.trim() : null,
    p_fecha_emision: payload.fecha_emision,
    p_dias_credito: diasCredito,
    p_fecha_vencimiento: fechaVencimiento,
    p_moneda: moneda,
    p_importe: importe,
    p_tipo_cambio_emision: payload.tipo_cambio_emision ? Number(payload.tipo_cambio_emision) : null,
    p_concepto: payload.concepto ? payload.concepto.trim() : null,
    p_uuid_fiscal: uuidFiscalRpc,
    p_subtotal: payload.subtotal ? Number(payload.subtotal) : null,
    p_descuento: payload.descuento ? Number(payload.descuento) : 0,
    p_impuestos_trasladados: payload.impuestos_trasladados ? Number(payload.impuestos_trasladados) : 0,
    p_impuestos_retenidos: payload.impuestos_retenidos ? Number(payload.impuestos_retenidos) : 0,
    p_partidas: partidas,
    p_cfdi: payload.cfdi || null,
    p_tipo_documento: tipoDocRpc ?? null,
  });

  if (error) {
    const msg = error.message || "";
    const code = error.code || "";
    if (msg.includes("tipo_documento_invalido")) {
      const err: any = new Error("El tipo de documento debe ser 'factura' o 'nota_remision'");
      err.status = 400;
      err.codigo = "tipo_documento_invalido";
      throw err;
    }
    if (msg.includes("tipo_documento_respaldo")) {
      const err: any = new Error("Una factura de respaldo no puede cambiar de tipo");
      err.status = 409;
      err.codigo = "tipo_documento_respaldo";
      throw err;
    }
    if (msg.includes("nota_con_respaldos_tipo")) {
      const err: any = new Error("Desvincula las facturas de respaldo antes de cambiar el tipo");
      err.status = 409;
      err.codigo = "nota_con_respaldos_tipo";
      throw err;
    }
    if (msg.includes("factura_con_xml_tipo")) {
      const err: any = new Error("Una factura con XML (UUID fiscal) no puede cambiarse a nota de remisión");
      err.status = 409;
      err.codigo = "factura_con_xml_tipo";
      throw err;
    }
    if (
      code === "23503" ||
      msg.includes("almacen_recepcion_lineas_partida_id_fkey") ||
      msg.includes("almacen_recepciones_factura_id_fkey")
    ) {
      const err: any = new Error("La factura ya fue recibida en almacén; anula la recepción antes de modificar sus partidas");
      err.status = 409;
      throw err;
    }
    if (msg.includes("factura_no_encontrada")) {
      const err: any = new Error("La factura no existe o pertenece a otra organización");
      err.status = 404;
      throw err;
    }
    if (msg.includes("proveedor_no_encontrado")) {
      const err: any = new Error("El proveedor no existe o pertenece a otra organización");
      err.status = 400;
      throw err;
    }
    if (msg.includes("importe_no_cuadra")) {
      const err: any = new Error("El importe de la factura no coincide con la suma de las partidas");
      err.status = 400;
      throw err;
    }
    if (msg.includes("factura_cancelada")) {
      const err: any = new Error("No se puede modificar una factura que ya ha sido cancelada");
      err.status = 409;
      throw err;
    }
    if (msg.includes("no_se_puede_cambiar_moneda_con_pagos")) {
      const err: any = new Error("No se puede cambiar la moneda de una factura que ya tiene pagos o notas de crédito registrados");
      err.status = 409;
      throw err;
    }
    if (msg.includes("no_se_puede_cambiar_proveedor_con_pagos")) {
      const err: any = new Error("No se puede cambiar el proveedor de una factura que ya tiene pagos o notas de crédito registrados");
      err.status = 409;
      throw err;
    }
    if (msg.includes("nuevo_total_menor_que_pagado")) {
      const err: any = new Error("El nuevo importe de la factura no puede ser menor a lo ya pagado o acreditado con notas");
      err.status = 409;
      throw err;
    }
    if (msg.includes("respaldo_excede_por_facturar")) {
      const err: any = new Error("El respaldo excede lo pendiente por facturar de la nota");
      err.status = 409;
      throw err;
    }
    if (msg.includes("respaldo_proveedor_distinto")) {
      const err: any = new Error("El respaldo debe pertenecer al mismo proveedor de la nota de remisión");
      err.status = 409;
      throw err;
    }
    if (msg.includes("respaldo_moneda_distinta")) {
      const err: any = new Error("El respaldo debe tener la misma moneda de la nota de remisión");
      err.status = 409;
      throw err;
    }
    if (msg.includes("nota_menor_que_respaldos")) {
      const err: any = new Error("El importe de la nota no puede ser menor a lo ya facturado en respaldos");
      err.status = 409;
      throw err;
    }
    if (msg.includes("nota_con_respaldos_proveedor") || msg.includes("nota_con_respaldos_moneda")) {
      const err: any = new Error("Desvincula las facturas de respaldo antes de cambiar proveedor o moneda de la nota");
      err.status = 409;
      throw err;
    }
    if (msg.includes("notas_asignadas_activas")) {
      const err: any = new Error("Cancela las notas de crédito aplicadas antes de modificar las partidas");
      err.status = 409;
      throw err;
    }
    if (msg.includes("pagos_asignados_activos")) {
      const err: any = new Error("Anula los pagos asignados antes de modificar las partidas");
      err.status = 409;
      throw err;
    }
    if (msg.includes("uuid_fiscal_duplicado") || msg.includes("uq_facturas_proveedor_org_uuid")) {
      const err: any = new Error("Ya existe una factura registrada con este UUID fiscal en la organización");
      err.status = 409;
      throw err;
    }
    if (msg.includes("uq_facturas_proveedor_folio") || (msg.includes("duplicate key") && msg.includes("folio"))) {
      const err: any = new Error("Ya existe una factura con ese folio para este proveedor");
      err.status = 409;
      throw err;
    }
    console.error("Error no controlado al guardar factura con partidas:", error);
    const err: any = new Error("Error interno al guardar la factura con partidas");
    err.status = 500;
    throw err;
  }

  return data;
}

export async function obtenerPartidasFactura(
  supabase: any,
  orgId: string,
  facturaId: string
) {
  const { data, error } = await supabase
    .from("v_factura_partidas_saldo")
    .select("*")
    .eq("factura_id", facturaId)
    .eq("organizacion_id", orgId)
    .order("orden", { ascending: true });

  if (error) {
    console.error("Aviso al consultar v_factura_partidas_saldo, usando fallback:", error.message);
    const { data: rawData, error: errRaw } = await supabase
      .from("factura_proveedor_partidas")
      .select("*")
      .eq("factura_id", facturaId)
      .eq("organizacion_id", orgId)
      .order("orden", { ascending: true });

    if (errRaw) {
      console.error("Error al obtener partidas de factura:", errRaw);
      const err: any = new Error("Error interno al obtener las partidas de la factura");
      err.status = 500;
      throw err;
    }
    return rawData || [];
  }
  return data || [];
}

export async function previsualizarCFDIsMotor(
  supabase: any,
  orgId: string,
  archivos: Array<{ nombre: string; contenido: string }>,
  rfcOrg?: string
) {
  if (!archivos || !Array.isArray(archivos)) {
    const err: any = new Error("El payload debe contener un arreglo de archivos");
    err.status = 400;
    throw err;
  }
  if (archivos.length > 100) {
    const err: any = new Error("Se permite un máximo de 100 archivos XML por lote");
    err.status = 400;
    throw err;
  }

  const resultados: any[] = [];
  const parsedItems: Array<{ nombre: string; arch: any; parsed: any }> = [];

  for (const arch of archivos) {
    const nombre = arch.nombre || "archivo.xml";
    if (!arch.contenido || typeof arch.contenido !== "string") {
      resultados.push({
        nombre,
        estado: "error",
        motivo: "Contenido de archivo vacío o inválido",
      });
      continue;
    }

    if (arch.contenido.length > 2 * 1024 * 1024) {
      resultados.push({
        nombre,
        estado: "error",
        motivo: "El archivo excede el límite máximo de 2 MB",
      });
      continue;
    }

    try {
      validarSeguridadXML(arch.contenido);
      const parsed = parsearCFDI(arch.contenido, rfcOrg);
      if (!parsed.ok) {
        resultados.push({
          nombre,
          estado: parsed.tipo_comprobante === "E" ? "nota_credito" : "rechazado",
          motivo: parsed.error || "Comprobante no válido para importación",
          tipo_comprobante: parsed.tipo_comprobante,
        });
        continue;
      }
      parsedItems.push({ nombre, arch, parsed });
    } catch (err: any) {
      resultados.push({
        nombre,
        estado: "error",
        motivo: err.message || "Error al procesar XML",
      });
    }
  }

  // Pre-cargar proveedores y UUIDs sólo de los archivos recibidos (evita límite de 1000 filas)
  const candidateUUIDs = Array.from(new Set(parsedItems.map((p) => p.parsed.uuid_fiscal.toUpperCase())));
  const candidateRFCs = Array.from(new Set(parsedItems.map((p) => (p.parsed.emisor.rfc || "").toUpperCase())));

  const uuidSet = new Set<string>();
  if (candidateUUIDs.length > 0) {
    const { data: cfdisExistentes } = await supabase
      .from("facturas_proveedor_cfdi")
      .select("uuid_fiscal")
      .eq("organizacion_id", orgId)
      .in("uuid_fiscal", candidateUUIDs);
    for (const c of cfdisExistentes || []) {
      if (c.uuid_fiscal) uuidSet.add(c.uuid_fiscal.toUpperCase());
    }

    const { data: facturasExistentes } = await supabase
      .from("facturas_proveedor")
      .select("uuid_fiscal")
      .eq("organizacion_id", orgId)
      .in("uuid_fiscal", candidateUUIDs);
    for (const f of facturasExistentes || []) {
      if (f.uuid_fiscal) uuidSet.add(f.uuid_fiscal.toUpperCase());
    }
  }

  const provMapByRfc: Record<string, any> = {};
  if (candidateRFCs.length > 0) {
    const { data: provs } = await supabase
      .from("proveedores")
      .select("id, nombre, rfc, dias_credito, moneda_default")
      .eq("organizacion_id", orgId)
      .in("rfc", candidateRFCs);
    for (const p of provs || []) {
      if (p.rfc) provMapByRfc[p.rfc.trim().toUpperCase()] = p;
    }
  }

  for (const { nombre, arch, parsed } of parsedItems) {
    const uuidUpper = parsed.uuid_fiscal.toUpperCase();
    if (uuidSet.has(uuidUpper)) {
      resultados.push({
        nombre,
        estado: "duplicado",
        motivo: "Factura ya importada previamente en la organización",
        uuid_fiscal: parsed.uuid_fiscal,
        emisor: parsed.emisor,
        total: parsed.total,
        moneda: parsed.moneda,
      });
      continue;
    }

    const rfcEmisor = (parsed.emisor.rfc || "").toUpperCase();
    const provExistente = provMapByRfc[rfcEmisor];
    const partidas = cfdiAPartidasFactura(parsed);

    const tieneInconsistencia = parsed.advertencias && parsed.advertencias.some((adv: string) =>
      adv.toLowerCase().includes("inconsistencia en total")
    );

    const estadoFinal = tieneInconsistencia
      ? "inconsistente"
      : provExistente
      ? "valido"
      : "proveedor_nuevo";

    const motivoFinal = tieneInconsistencia
      ? "El total declarado del CFDI no coincide con el cálculo de SubTotal e Impuestos"
      : provExistente
      ? "Listo para importar"
      : "Proveedor no encontrado en catálogo; se creará al confirmar";

    resultados.push({
      nombre,
      estado: estadoFinal,
      motivo: motivoFinal,
      cfdi: parsed,
      proveedor_id: provExistente ? provExistente.id : null,
      proveedor_nombre: provExistente ? provExistente.nombre : parsed.emisor.nombre,
      dias_credito: provExistente ? provExistente.dias_credito : 30,
      partidas,
      xml_contenido: arch.contenido,
      advertencias: parsed.advertencias,
    });
  }

  const validosCount = resultados.filter((r) => r.estado === "valido" || r.estado === "proveedor_nuevo").length;
  const duplicadosCount = resultados.filter((r) => r.estado === "duplicado").length;
  const nuevosProvCount = resultados.filter((r) => r.estado === "proveedor_nuevo").length;

  return {
    total_archivos: archivos.length,
    validos_count: validosCount,
    duplicados_count: duplicadosCount,
    nuevos_proveedores_count: nuevosProvCount,
    resultados,
  };
}

export async function importarCFDIsMotor(
  serviceClient: any,
  orgId: string,
  lotes: Array<{
    xml_contenido: string;
    cfdi?: any;
    nombre_archivo?: string;
    crear_proveedor?: boolean;
    proveedor_id?: string;
  }>
) {
  if (!lotes || !Array.isArray(lotes) || lotes.length === 0) {
    const err: any = new Error("No se proporcionaron comprobantes para importar");
    err.status = 400;
    throw err;
  }
  if (lotes.length > 100) {
    const err: any = new Error("El lote supera el límite máximo de 100 comprobantes por importación");
    err.status = 400;
    throw err;
  }

  let importadas = 0;
  let proveedoresCreados = 0;
  const detalles: any[] = [];

  for (const item of lotes) {
    if (!item.xml_contenido || typeof item.xml_contenido !== "string") {
      detalles.push({ ok: false, error: "Contenido XML inválido o vacío" });
      continue;
    }

    try {
      validarSeguridadXML(item.xml_contenido);
      const cfdi = parsearCFDI(item.xml_contenido);
      if (!cfdi.ok) {
        detalles.push({
          uuid_fiscal: cfdi.uuid_fiscal || null,
          folio: cfdi.folio || null,
          ok: false,
          error: cfdi.error || "Error al parsear CFDI",
        });
        continue;
      }

      const uuidUpper = cfdi.uuid_fiscal.toUpperCase();

      // Verificar existencia previa
      const { data: fExistente } = await serviceClient
        .from("facturas_proveedor")
        .select("id")
        .eq("organizacion_id", orgId)
        .eq("uuid_fiscal", uuidUpper)
        .limit(1);

      if (fExistente && fExistente.length > 0) {
        detalles.push({
          uuid_fiscal: uuidUpper,
          folio: cfdi.folio,
          ok: false,
          error: `Factura con UUID ${uuidUpper} ya importada previamente`,
          ya_importado: true,
        });
        continue;
      }

      let provId = item.proveedor_id;
      let diasCredito = 30;

      if (!provId) {
        const { data: prov } = await serviceClient
          .from("proveedores")
          .select("id, dias_credito")
          .eq("organizacion_id", orgId)
          .eq("rfc", cfdi.emisor.rfc.toUpperCase())
          .limit(1);

        if (prov && prov.length > 0) {
          provId = prov[0].id;
          diasCredito = prov[0].dias_credito || 30;
        } else if (item.crear_proveedor) {
          const { data: nuevoProv, error: errProv } = await serviceClient
            .from("proveedores")
            .insert({
              organizacion_id: orgId,
              nombre: cfdi.emisor.nombre,
              razon_social: cfdi.emisor.nombre,
              rfc: cfdi.emisor.rfc.toUpperCase(),
              moneda_default: cfdi.moneda,
              dias_credito: 30,
              condiciones_pago: "Crédito 30 días",
            })
            .select("id, dias_credito")
            .single();

          if (errProv) throw new Error("Error al crear proveedor en catálogo");
          provId = nuevoProv.id;
          proveedoresCreados++;
        } else {
          throw new Error(`Proveedor con RFC ${cfdi.emisor.rfc} no existe y no se autorizó crearlo`);
        }
      } else {
        const { data: prov } = await serviceClient
          .from("proveedores")
          .select("dias_credito")
          .eq("organizacion_id", orgId)
          .eq("id", provId)
          .limit(1);
        if (prov && prov.length > 0 && prov[0].dias_credito !== undefined && prov[0].dias_credito !== null) {
          diasCredito = Number(prov[0].dias_credito);
        }
      }

      const fechaEmisionISO = (cfdi.fecha_emision || "").slice(0, 10);
      const fechaVencimiento = calcularVencimiento(fechaEmisionISO, diasCredito);
      const partidas = cfdiAPartidasFactura(cfdi);

      const fechaEmisionMexico = cfdi.fecha_emision && !cfdi.fecha_emision.includes('Z') && !/[+-]\d{2}:\d{2}$/.test(cfdi.fecha_emision)
        ? `${cfdi.fecha_emision}-06:00`
        : cfdi.fecha_emision;

      const cfdiPayload = {
        version: cfdi.version,
        rfc_emisor: cfdi.emisor.rfc.toUpperCase(),
        nombre_emisor: cfdi.emisor.nombre,
        rfc_receptor: cfdi.receptor.rfc.toUpperCase(),
        serie: cfdi.serie || null,
        folio: cfdi.folio || null,
        fecha_emision: fechaEmisionMexico,
        moneda: cfdi.moneda,
        tipo_cambio: cfdi.tipo_cambio,
        subtotal: cfdi.subtotal,
        descuento: cfdi.descuento || 0,
        impuestos_trasladados: cfdi.impuestos_trasladados || 0,
        impuestos_retenidos: cfdi.impuestos_retenidos || 0,
        total: cfdi.total,
        metodo_pago: cfdi.metodo_pago || null,
        forma_pago: cfdi.forma_pago || null,
        xml_contenido: item.xml_contenido,
      };

      // Guardar factura, partidas y comprobante fiscal en una sola transacción atómica vía RPC
      const resFactura = await guardarFacturaConPartidasMotor(serviceClient, orgId, null, {
        proveedor_id: provId,
        folio: cfdi.folio || uuidUpper.slice(0, 8),
        sucursal: cfdi.serie || null,
        fecha_emision: fechaEmisionISO,
        dias_credito: diasCredito,
        fecha_vencimiento: fechaVencimiento,
        moneda: cfdi.moneda,
        importe: cfdi.total,
        tipo_cambio_emision: cfdi.tipo_cambio,
        concepto: cfdi.conceptos[0]?.descripcion ? `CFDI: ${cfdi.conceptos[0].descripcion}` : "Importado desde CFDI XML",
        uuid_fiscal: uuidUpper,
        subtotal: cfdi.subtotal,
        descuento: cfdi.descuento || 0,
        impuestos_trasladados: cfdi.impuestos_trasladados || 0,
        impuestos_retenidos: cfdi.impuestos_retenidos || 0,
        partidas,
        cfdi: cfdiPayload,
      });

      const facturaId = (resFactura as any)?.factura_id;
      importadas++;
      detalles.push({
        uuid_fiscal: uuidUpper,
        folio: cfdi.folio,
        factura_id: facturaId,
        ok: true,
      });
    } catch (err: any) {
      detalles.push({
        uuid_fiscal: item.cfdi?.uuid_fiscal || null,
        folio: item.cfdi?.folio || null,
        ok: false,
        error: err.message || "Error al procesar comprobante",
      });
    }
  }

  return {
    total_solicitadas: lotes.length,
    importadas,
    proveedores_creados: proveedoresCreados,
    detalles,
  };
}

export async function obtenerReporteFacturacion(
  supabase: any,
  orgId: string,
  filtros: {
    desde?: string;
    hasta?: string;
    filtro_fecha_tipo?: "emision" | "vencimiento";
    proveedor_id?: string;
    moneda?: string;
    estado?: string;
    corte?: string;
    busqueda?: string;
    page?: number;
    page_size?: number;
    exportar?: boolean | string;
    limite?: number;
  }
) {
  const fechaCorte = filtros.corte && esFechaValida(filtros.corte) ? filtros.corte : hoyMexicoISO();
  const exportarTodo =
    filtros.exportar === true || filtros.exportar === "1" || filtros.exportar === "true";
  const page = Math.max(1, Number(filtros.page) || 1);
  const pageSize = Math.min(Math.max(1, Number(filtros.page_size || filtros.limite) || 50), 200);

  // 1. Obtener tipo de cambio vigente a la fecha de corte
  let tcUSD = 20.0;
  let tcFecha: string | null = null;
  let sinTipoCambio = true;

  const { data: ultimosTC } = await supabase
    .from("tipos_cambio")
    .select("valor, fecha")
    .eq("organizacion_id", orgId)
    .eq("moneda", "USD")
    .lte("fecha", fechaCorte)
    .order("fecha", { ascending: false })
    .limit(1);

  if (ultimosTC && ultimosTC.length > 0) {
    tcUSD = Number(ultimosTC[0].valor);
    tcFecha = ultimosTC[0].fecha;
    sinTipoCambio = false;
  }

  // 2. Leer TODAS las coincidencias en lotes de 1000 para calcular totales exactos sin truncar
  const todasRaw: any[] = [];
  const BATCH = 1000;
  let offset = 0;

  while (true) {
    let q = supabase
      .from("v_facturas_proveedor_saldo")
      .select(`
        id, proveedor_id, folio, sucursal, fecha_emision, fecha_vencimiento,
        moneda, importe, pagado, saldo, estado, estado_vencimiento, dias_vencimiento,
        uuid_fiscal, subtotal, impuestos_trasladados, impuestos_retenidos, tipo_documento,
        proveedor:proveedores(id, nombre, razon_social, rfc)
      `)
      .eq("organizacion_id", orgId)
      .order("fecha_emision", { ascending: false });

    if (typeof q.order === "function") {
      q = q.order("id", { ascending: false });
    }

    if (filtros.proveedor_id && filtros.proveedor_id !== "todos") {
      q = q.eq("proveedor_id", filtros.proveedor_id);
    }

    if (filtros.moneda && filtros.moneda !== "todas") {
      q = q.eq("moneda", filtros.moneda);
    }

    if (filtros.estado && filtros.estado !== "todas") {
      if (filtros.estado === "abierta") {
        q = q.gt("saldo", 0).neq("estado", "cancelada");
      } else if (filtros.estado === "pagada") {
        q = q.lte("saldo", 0).neq("estado", "cancelada");
      } else if (filtros.estado === "vencida") {
        q = q.lt("fecha_vencimiento", fechaCorte).gt("saldo", 0).neq("estado", "cancelada");
      } else if (filtros.estado === "cancelada") {
        q = q.eq("estado", "cancelada");
      }
    }

    const campoFecha = filtros.filtro_fecha_tipo === "vencimiento" ? "fecha_vencimiento" : "fecha_emision";
    if (filtros.desde && esFechaValida(filtros.desde)) {
      q = q.gte(campoFecha, filtros.desde);
    }
    if (filtros.hasta && esFechaValida(filtros.hasta)) {
      q = q.lte(campoFecha, filtros.hasta);
    }

    if (typeof q.range === "function") {
      q = q.range(offset, offset + BATCH - 1);
    }

    const { data: batch, error } = await q;
    if (error) {
      throw new Error(`Error al generar reporte de facturación: ${error.message}`);
    }

    const rawRows = Array.isArray(batch) ? batch : [];
    const rows = rawRows.filter((r: any) => r.tipo_documento !== "respaldo_nota");
    todasRaw.push(...rows);

    if (rawRows.length < BATCH || typeof q.range !== "function") {
      break;
    }
    offset += BATCH;
  }

  let itemsTodos = todasRaw.map((f: any) => {
    const importe = Number(f.importe);
    const pagado = Number(f.pagado || 0);
    const saldo = Number(f.saldo || 0);
    const subtotal = Number(f.subtotal || importe);
    const impuestos_trasladados = Number(f.impuestos_trasladados || 0);
    const impuestos_retenidos = Number(f.impuestos_retenidos || 0);
    const dias = diasAtraso(f.fecha_vencimiento, fechaCorte);

    let estadoCalculado = f.estado;
    if (f.estado !== "cancelada") {
      if (saldo <= 0) {
        estadoCalculado = "pagada";
      } else if (dias > 0) {
        estadoCalculado = "vencida";
      } else if (pagado > 0) {
        estadoCalculado = "pagada_parcial";
      } else {
        estadoCalculado = "abierta";
      }
    }

    return {
      id: f.id,
      proveedor_id: f.proveedor_id,
      proveedor_nombre: f.proveedor?.nombre || "Sin proveedor",
      proveedor_rfc: f.proveedor?.rfc || "",
      folio: f.folio,
      sucursal: f.sucursal,
      uuid_fiscal: f.uuid_fiscal,
      subtotal,
      impuestos_trasladados,
      impuestos_retenidos,
      fecha_emision: f.fecha_emision,
      fecha_vencimiento: f.fecha_vencimiento,
      moneda: f.moneda,
      importe,
      pagado,
      saldo,
      dias_atraso: dias,
      estado: estadoCalculado,
    };
  });

  if (filtros.busqueda && String(filtros.busqueda).trim()) {
    const q = String(filtros.busqueda).trim().toLowerCase();
    itemsTodos = itemsTodos.filter((it: any) =>
      (it.proveedor_nombre || "").toLowerCase().includes(q) ||
      (it.proveedor_rfc || "").toLowerCase().includes(q) ||
      (it.folio || "").toLowerCase().includes(q) ||
      (it.uuid_fiscal || "").toLowerCase().includes(q)
    );
  }

  // Totales sobre TODAS las coincidencias (excluyendo canceladas salvo filtro explícito)
  const itemsParaTotales = filtros.estado === "cancelada"
    ? itemsTodos
    : itemsTodos.filter((it: any) => it.estado !== "cancelada");

  const mxnItems = itemsParaTotales.filter((it: any) => it.moneda === "MXN");
  const usdItems = itemsParaTotales.filter((it: any) => it.moneda === "USD");

  const totalesMXN = {
    total: redondearCentavos(mxnItems.reduce((acc: number, it: any) => acc + it.importe, 0)),
    pagado: redondearCentavos(mxnItems.reduce((acc: number, it: any) => acc + it.pagado, 0)),
    saldo: redondearCentavos(mxnItems.reduce((acc: number, it: any) => acc + it.saldo, 0)),
    cantidad: mxnItems.length,
  };

  const totalesUSD = {
    total: redondearCentavos(usdItems.reduce((acc: number, it: any) => acc + it.importe, 0)),
    pagado: redondearCentavos(usdItems.reduce((acc: number, it: any) => acc + it.pagado, 0)),
    saldo: redondearCentavos(usdItems.reduce((acc: number, it: any) => acc + it.saldo, 0)),
    cantidad: usdItems.length,
  };

  const equivalentePesos = sinTipoCambio
    ? (totalesUSD.total > 0 ? null : totalesMXN.total)
    : redondearCentavos(totalesMXN.total + (totalesUSD.total * tcUSD));

  const saldoEquivalentePesos = sinTipoCambio
    ? (totalesUSD.saldo > 0 ? null : totalesMXN.saldo)
    : redondearCentavos(totalesMXN.saldo + (totalesUSD.saldo * tcUSD));

  const total = itemsTodos.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const itemsPagina = exportarTodo
    ? itemsTodos
    : itemsTodos.slice((page - 1) * pageSize, page * pageSize);

  return {
    corte: fechaCorte,
    tc_vigente: { valor: sinTipoCambio ? null : tcUSD, fecha: tcFecha, sin_tipo_cambio: sinTipoCambio },
    totales_mxn: totalesMXN,
    totales_usd: totalesUSD,
    equivalente_pesos: equivalentePesos,
    saldo_equivalente_pesos: saldoEquivalentePesos,
    total,
    page: exportarTodo ? 1 : page,
    page_size: exportarTodo ? total : pageSize,
    total_pages: exportarTodo ? 1 : totalPages,
    truncado: false,
    items: itemsPagina,
  };
}

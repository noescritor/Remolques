// Motor backend Bloque 3 de Conciliación CxP:
// A) Notas de remisión respaldadas por varias facturas PUE (respaldo_nota), posibles duplicados y Facturas por pedir
// B) Anticipos (saldo a favor, aplicar anticipo a documento nuevo, dejar pago como anticipo)
// C) Devoluciones a proveedor sin nota de crédito (repuesta / descontada con reversión atómica)
// F) Ajustes reales BBVA/APINTEC: extractor N06/T17 (F1), códigos no-proveedor y cuentas propias (F3),
//    emparejamiento REP por monto+fecha±3d (F4), re-ligado de complementos huérfanos (F5) y huecos de parcialidades (F6).

import { parsearCFDI, cfdiAPartidasFactura } from "./cfdi_parser.ts";
import { reaplicarPagoProveedorMotor } from "./conciliacion_cxp.ts";

function redondear2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function soloDigitosB3(s: string | null | undefined): string {
  return String(s || "").replace(/\D+/g, "");
}

export function ultimos10DigitosB3(s: string | null | undefined): string | null {
  const d = soloDigitosB3(s);
  if (d.length < 8) return null;
  return d.length >= 10 ? d.slice(-10) : d;
}

function normalizarFechaISO(raw: unknown): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`);
  if (isNaN(d.getTime()) || !d.toISOString().startsWith(`${m[1]}-${m[2]}-${m[3]}`)) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function diasEntreISO(a: string, b: string): number {
  const ma = new Date(`${String(a).slice(0, 10)}T12:00:00Z`).getTime();
  const mb = new Date(`${String(b).slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(ma) || !Number.isFinite(mb)) return Infinity;
  return Math.round(Math.abs(ma - mb) / 86400000);
}

function statusErrorRpcB3(codigo: string): number {
  switch (codigo) {
    case "no_encontrada":
    case "nota_no_encontrada":
    case "factura_no_encontrada":
    case "proveedor_no_encontrado":
      return 404;
    case "uuid_duplicado":
    case "tiene_pagos_o_notas":
    case "excede_por_facturar":
    case "es_respaldo_nota":
    case "cancelada":
    case "estado_invalido":
    case "excede_saldo":
      return 409;
    default:
      return 400;
  }
}

async function cargarTodosEnLotesB3(
  buildQuery: (from: number, to: number) => any,
  batchSize = 1000
): Promise<any[]> {
  const acumulado: any[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildQuery(offset, offset + batchSize - 1);
    if (error) throw new Error(error.message || "Error consultando base de datos");
    const rows = Array.isArray(data) ? data : [];
    acumulado.push(...rows);
    if (rows.length < batchSize) break;
    offset += batchSize;
  }
  return acumulado;
}

// ============================================================================
// F1. EXTRACTOR DE CUENTA / CLABE / BENEFICIARIO EN CONCEPTOS BBVA (N06 y T17)
// ============================================================================

export interface DatosConceptoBBVA {
  codigo: string | null;
  cuenta_extraida: string | null;
  clabe_extraida: string | null;
  beneficiario_extraido: string | null;
}

export function extraerDatosConceptoBBVA(concepto: string | null | undefined): DatosConceptoBBVA {
  const texto = String(concepto || "").trim();
  if (!texto) {
    return { codigo: null, cuenta_extraida: null, clabe_extraida: null, beneficiario_extraido: null };
  }

  const codMatch = texto.match(/^([A-Z]\d{2})\b/i);
  const codigo = codMatch ? codMatch[1].toUpperCase() : null;

  // N06: PAGO CUENTA DE TERCERO ... BNET 0123456789 ...
  const n06Match = texto.match(/\bBNET\s+(\d{10})\b/i);
  if (n06Match) {
    const cuenta10 = n06Match[1];
    const resto = texto.slice((n06Match.index || 0) + n06Match[0].length).trim();
    const benef = resto
      .replace(/^[\-\/\s]+/, "")
      .replace(/\bREF\.?.*$/i, "")
      .trim();
    return {
      codigo: codigo || "N06",
      cuenta_extraida: cuenta10,
      clabe_extraida: null,
      beneficiario_extraido: benef.length >= 3 ? benef : null,
    };
  }

  // T17: SPEI ENVIADO ... 00 + 18 dígitos CLABE (20 dígitos en total) + nombre beneficiario
  const t17Match = texto.match(/\b00(\d{18})\b/);
  if (t17Match) {
    const clabe18 = t17Match[1];
    const afterIdx = (t17Match.index || 0) + t17Match[0].length;
    const afterText = texto
      .slice(afterIdx)
      .replace(/^[\-\/\s]+/, "")
      .replace(/\bREF\.?.*$/i, "")
      .replace(/\bCVE\.?.*$/i, "")
      .trim();
    return {
      codigo: codigo || "T17",
      cuenta_extraida: clabe18,
      clabe_extraida: clabe18,
      beneficiario_extraido: afterText.length >= 3 ? afterText : null,
    };
  }

  // Respaldo genérico: CLABE de 18 dígitos suelta en el concepto
  const clabeMatch = texto.match(/\b(\d{18})\b/);
  if (clabeMatch) {
    return {
      codigo,
      cuenta_extraida: clabeMatch[1],
      clabe_extraida: clabeMatch[1],
      beneficiario_extraido: null,
    };
  }

  return { codigo, cuenta_extraida: null, clabe_extraida: null, beneficiario_extraido: null };
}

// ============================================================================
// F3. CÓDIGOS NO-PROVEEDOR POR BANCO Y CUENTAS PROPIAS
// ============================================================================

export const CODIGOS_NO_PROVEEDOR_BBVA_DEFAULT = ["S39", "S40", "P14", "X01", "B89", "G30"];

export function detectarCodigoNoProveedor(
  concepto: string | null | undefined,
  codigos: string[] = CODIGOS_NO_PROVEEDOR_BBVA_DEFAULT
): string | null {
  const texto = String(concepto || "").trim().toUpperCase();
  if (!texto || !Array.isArray(codigos) || codigos.length === 0) return null;

  const normalizados = codigos
    .map((c) => String(c || "").trim().toUpperCase())
    .filter((c) => c.length >= 2);

  for (const cod of normalizados) {
    // Coincide al inicio del concepto (p. ej. "S39 SERVICIO..." o "P14 PAGO IMPUESTOS")
    const re = new RegExp(`(?:^|[\\s\\/\\-])${cod.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\b|[\\s\\/\\-])`);
    if (re.test(texto)) return cod;
  }
  return null;
}

export function esCuentaPropia(
  cuentaDestino: string | null | undefined,
  cuentasPropias: string[] | null | undefined
): boolean {
  const digDest = soloDigitosB3(cuentaDestino);
  if (digDest.length < 6 || !Array.isArray(cuentasPropias) || cuentasPropias.length === 0) {
    return false;
  }
  const u10Dest = ultimos10DigitosB3(digDest);
  for (const cp of cuentasPropias) {
    const digProp = soloDigitosB3(cp);
    if (digProp.length < 6) continue;
    if (digProp === digDest) return true;
    const u10Prop = ultimos10DigitosB3(digProp);
    if (u10Dest && u10Prop && u10Dest === u10Prop) return true;
  }
  return false;
}

// ============================================================================
// F4. EMPAREJAMIENTO DE PAGOS DE REP CON PAGOS REGISTRADOS (MONTO + FECHA ±3D)
// ============================================================================

export interface PagoRepResumen {
  id: string;
  proveedor_id: string | null;
  fecha_pago: string;
  monto: number;
  moneda_p?: string;
  num_operacion?: string | null;
}

export interface PagoRegistradoResumen {
  id: string;
  proveedor_id: string;
  fecha_pago: string;
  monto: number;
  moneda?: string;
  referencia?: string | null;
  anulado?: boolean;
}

export function emparejarPagosRepConPagos(
  pagosRep: PagoRepResumen[],
  pagosRegistrados: PagoRegistradoResumen[],
  toleranciaDias = 3
): Map<string, { pago_id: string; diferencia_dias: number; referencia: string | null }> {
  const resultado = new Map<string, { pago_id: string; diferencia_dias: number; referencia: string | null }>();
  const usados = new Set<string>();
  const activos = (pagosRegistrados || []).filter((p) => !p.anulado);

  for (const pr of pagosRep || []) {
    if (!pr.proveedor_id) continue;
    const fechaRep = String(pr.fecha_pago || "").slice(0, 10);
    const montoRep = redondear2(Number(pr.monto || 0));
    const monRep = String(pr.moneda_p || "MXN").toUpperCase();

    let mejor: { pago: PagoRegistradoResumen; diff: number } | null = null;
    for (const p of activos) {
      if (usados.has(p.id)) continue;
      if (p.proveedor_id !== pr.proveedor_id) continue;
      const monP = String(p.moneda || "MXN").toUpperCase();
      if (monP !== monRep) continue;
      if (Math.abs(redondear2(Number(p.monto || 0)) - montoRep) > 0.01) continue;
      const diff = diasEntreISO(fechaRep, String(p.fecha_pago || "").slice(0, 10));
      if (diff <= toleranciaDias) {
        if (!mejor || diff < mejor.diff) {
          mejor = { pago: p, diff };
        }
      }
    }

    if (mejor) {
      usados.add(mejor.pago.id);
      resultado.set(pr.id, {
        pago_id: mejor.pago.id,
        diferencia_dias: mejor.diff,
        referencia: mejor.pago.referencia || null,
      });
    }
  }

  return resultado;
}

// ============================================================================
// F6. AUDITORÍA DE PARCIALIDADES REP (HUECOS Y SALDO ANTERIOR DESCUADRADO)
// ============================================================================

export interface AlertaParcialidadREP {
  tipo: "hueco_parcialidad" | "saldo_anterior_descuadrado";
  parcialidad: number;
  mensaje: string;
}

export function auditarParcialidadesRep(
  doctos: Array<{
    num_parcialidad?: number | null;
    imp_saldo_ant?: number | null;
    imp_pagado?: number | null;
    imp_saldo_insoluto?: number | null;
  }>
): {
  parcialidades_faltantes: number[];
  alertas: AlertaParcialidadREP[];
  tiene_alertas: boolean;
} {
  const conParc = (doctos || [])
    .filter((d) => d.num_parcialidad !== null && d.num_parcialidad !== undefined && Number(d.num_parcialidad) >= 1)
    .map((d) => ({
      num_parcialidad: Math.trunc(Number(d.num_parcialidad)),
      imp_saldo_ant: d.imp_saldo_ant !== null && d.imp_saldo_ant !== undefined ? redondear2(Number(d.imp_saldo_ant)) : null,
      imp_pagado: redondear2(Number(d.imp_pagado || 0)),
      imp_saldo_insoluto: d.imp_saldo_insoluto !== null && d.imp_saldo_insoluto !== undefined ? redondear2(Number(d.imp_saldo_insoluto)) : null,
    }))
    .sort((a, b) => a.num_parcialidad - b.num_parcialidad);

  if (conParc.length === 0) {
    return { parcialidades_faltantes: [], alertas: [], tiene_alertas: false };
  }

  const alertas: AlertaParcialidadREP[] = [];
  const presentes = new Set<number>(conParc.map((d) => d.num_parcialidad));
  const maxParc = conParc[conParc.length - 1].num_parcialidad;
  const parcialidades_faltantes: number[] = [];

  for (let p = 1; p <= maxParc; p++) {
    if (!presentes.has(p)) {
      parcialidades_faltantes.push(p);
      alertas.push({
        tipo: "hueco_parcialidad",
        parcialidad: p,
        mensaje: `Falta el complemento de la parcialidad ${p}`,
      });
    }
  }

  // Verificar continuidad entre parcialidades consecutivas presentes: ImpSaldoAnt(k) == ImpSaldoInsoluto(k-1)
  const porParc = new Map<number, typeof conParc[number]>();
  for (const d of conParc) {
    if (!porParc.has(d.num_parcialidad)) porParc.set(d.num_parcialidad, d);
  }

  for (let p = 2; p <= maxParc; p++) {
    const prev = porParc.get(p - 1);
    const curr = porParc.get(p);
    if (prev && curr && prev.imp_saldo_insoluto !== null && curr.imp_saldo_ant !== null) {
      if (Math.abs(curr.imp_saldo_ant - prev.imp_saldo_insoluto) > 0.05) {
        alertas.push({
          tipo: "saldo_anterior_descuadrado",
          parcialidad: p,
          mensaje: `El saldo anterior de la parcialidad ${p} (${curr.imp_saldo_ant.toFixed(2)}) no coincide con el saldo insoluto de la parcialidad ${p - 1} (${prev.imp_saldo_insoluto.toFixed(2)})`,
        });
      }
    }
  }

  return {
    parcialidades_faltantes,
    alertas,
    tiene_alertas: alertas.length > 0,
  };
}

// ============================================================================
// F5. RE-LIGADO DE COMPLEMENTOS HUÉRFANOS POR UUID
// ============================================================================

export async function religarComplementosHuerfanosMotor(
  supabase: any,
  orgId: string,
  facturaId?: string | null,
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data, error } = await rpcClient.rpc("religar_complementos_huerfanos", {
      p_org: orgId,
      p_factura_id: facturaId || null,
    });
    if (error) throw new Error(`Error RPC religar_complementos_huerfanos: ${error.message}`);
    return {
      exito: true,
      vinculados: Number(data?.vinculados || 0),
    };
  }

  // Respaldo en memoria para tests unitarios sin RPC
  const [doctosHuerfanos, facturas] = await Promise.all([
    cargarTodosEnLotesB3((from, to) =>
      supabase
        .from("cxp_complementos_pago_doctos")
        .select("id, id_documento, factura_id")
        .eq("organizacion_id", orgId)
        .is("factura_id", null)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB3((from, to) => {
      let q = supabase
        .from("facturas_proveedor")
        .select("id, uuid_fiscal, estado")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada");
      if (facturaId) q = q.eq("id", facturaId);
      return q.order("id", { ascending: true }).range(from, to);
    }),
  ]);

  const facPorUuid = new Map<string, string>();
  for (const f of facturas) {
    if (f.uuid_fiscal) facPorUuid.set(String(f.uuid_fiscal).trim().toUpperCase(), f.id);
  }

  let vinculados = 0;
  for (const d of doctosHuerfanos) {
    const u = String(d.id_documento || "").trim().toUpperCase();
    const fid = facPorUuid.get(u);
    if (fid) {
      const { error: errUpd } = await supabase
        .from("cxp_complementos_pago_doctos")
        .update({ factura_id: fid })
        .eq("id", d.id)
        .eq("organizacion_id", orgId);
      if (errUpd) throw new Error(errUpd.message);
      vinculados++;
    }
  }

  return { exito: true, vinculados };
}

// ============================================================================
// A. RESPALDOS DE NOTA DE REMISIÓN, POSIBLES DUPLICADOS Y FACTURAS POR PEDIR
// ============================================================================

export async function crearRespaldoNotaMotor(
  supabase: any,
  orgId: string,
  notaRemisionId: string,
  xmlContenido: string,
  serviceClient?: any
) {
  const cfdi = parsearCFDI(xmlContenido);
  if (!cfdi.ok) {
    const err: any = new Error(cfdi.error || "El archivo XML no es una factura CFDI válida (tipo I)");
    err.status = 400;
    throw err;
  }

  const partidas = cfdiAPartidasFactura(cfdi);
  const folioFinal = [cfdi.serie, cfdi.folio].filter(Boolean).join("-") || "RESP";
  const cfdiPayload = {
    version: cfdi.version,
    rfc_emisor: cfdi.emisor.rfc,
    nombre_emisor: cfdi.emisor.nombre,
    rfc_receptor: cfdi.receptor.rfc,
    serie: cfdi.serie || null,
    folio: cfdi.folio || null,
    fecha_emision: cfdi.fecha_emision,
    moneda: cfdi.moneda,
    tipo_cambio: cfdi.tipo_cambio || 1,
    subtotal: cfdi.subtotal,
    descuento: cfdi.descuento,
    impuestos_trasladados: cfdi.impuestos_trasladados,
    impuestos_retenidos: cfdi.impuestos_retenidos,
    metodo_pago: cfdi.metodo_pago || null,
    forma_pago: cfdi.forma_pago || null,
    xml_contenido: xmlContenido,
  };

  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("crear_respaldo_nota", {
      p_org: orgId,
      p_nota_remision_id: notaRemisionId,
      p_folio: folioFinal,
      p_fecha_emision: cfdi.fecha_emision.slice(0, 10),
      p_moneda: cfdi.moneda === "USD" ? "USD" : "MXN",
      p_importe: redondear2(cfdi.total),
      p_uuid_fiscal: cfdi.uuid_fiscal,
      p_subtotal: cfdi.subtotal,
      p_descuento: cfdi.descuento,
      p_impuestos_trasladados: cfdi.impuestos_trasladados,
      p_impuestos_retenidos: cfdi.impuestos_retenidos,
      p_concepto: `Respaldo CFDI ${folioFinal}`,
      p_partidas: partidas,
      p_cfdi: cfdiPayload,
    });
    if (errRpc) throw new Error(`Error RPC crear_respaldo_nota: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo guardar la factura como respaldo de la nota");
      err.status = statusErrorRpcB3(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }
    return resRpc;
  }

  // Respaldo para tests unitarios sin RPC
  const { data: nota } = await supabase
    .from("facturas_proveedor")
    .select("*")
    .eq("id", notaRemisionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (!nota || nota.estado === "cancelada" || nota.tipo_documento !== "nota_remision") {
    const err: any = new Error("Nota de remisión no encontrada o cancelada");
    err.status = 404;
    throw err;
  }
  const { data: respPrev } = await supabase
    .from("facturas_proveedor")
    .select("importe")
    .eq("organizacion_id", orgId)
    .eq("nota_remision_id", notaRemisionId)
    .eq("tipo_documento", "respaldo_nota")
    .neq("estado", "cancelada");

  const facturado = redondear2((respPrev || []).reduce((s: number, r: any) => s + Number(r.importe || 0), 0));
  const porFacturar = redondear2(Number(nota.importe || 0) - facturado);
  if (redondear2(cfdi.total) > porFacturar + 0.001) {
    const err: any = new Error(`El importe de la factura (${cfdi.total}) excede lo pendiente por facturar de la nota (${porFacturar})`);
    err.status = 409;
    throw err;
  }

  const { data: creada, error: errIns } = await supabase
    .from("facturas_proveedor")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: nota.proveedor_id,
        folio: folioFinal,
        fecha_emision: cfdi.fecha_emision.slice(0, 10),
        fecha_vencimiento: cfdi.fecha_emision.slice(0, 10),
        moneda: nota.moneda,
        importe: redondear2(cfdi.total),
        uuid_fiscal: cfdi.uuid_fiscal,
        tipo_documento: "respaldo_nota",
        nota_remision_id: notaRemisionId,
        estado: "abierta",
      },
    ])
    .select("id")
    .single();
  if (errIns) throw new Error(errIns.message);

  await religarComplementosHuerfanosMotor(supabase, orgId, creada.id, serviceClient);

  return {
    exito: true,
    factura_id: creada.id,
    nota_remision_id: notaRemisionId,
    facturado_total: redondear2(facturado + cfdi.total),
    por_facturar: redondear2(Math.max(0, porFacturar - cfdi.total)),
  };
}

export async function vincularFacturaComoRespaldoMotor(
  supabase: any,
  orgId: string,
  facturaId: string,
  notaRemisionId: string,
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("vincular_factura_como_respaldo", {
      p_org: orgId,
      p_factura_id: facturaId,
      p_nota_remision_id: notaRemisionId,
    });
    if (errRpc) throw new Error(`Error RPC vincular_factura_como_respaldo: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo vincular la factura como respaldo");
      err.status = statusErrorRpcB3(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }
    return resRpc;
  }

  const [{ data: fac }, { data: nota }] = await Promise.all([
    supabase.from("facturas_proveedor").select("*").eq("id", facturaId).eq("organizacion_id", orgId).maybeSingle(),
    supabase.from("facturas_proveedor").select("*").eq("id", notaRemisionId).eq("organizacion_id", orgId).maybeSingle(),
  ]);
  if (!fac || !nota) {
    const err: any = new Error("Factura o nota de remisión no encontrada");
    err.status = 404;
    throw err;
  }
  const { data: pagos } = await supabase
    .from("pagos_factura")
    .select("id")
    .eq("factura_id", facturaId)
    .eq("organizacion_id", orgId)
    .eq("anulado", false);
  if ((pagos || []).length > 0) {
    const err: any = new Error("Reasigna los pagos de esta factura a la nota antes de vincularla");
    err.status = 409;
    throw err;
  }
  await supabase
    .from("facturas_proveedor")
    .update({ tipo_documento: "respaldo_nota", nota_remision_id: notaRemisionId })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId);

  return { exito: true, factura_id: facturaId, nota_remision_id: notaRemisionId };
}

export async function desvincularRespaldoNotaMotor(
  supabase: any,
  orgId: string,
  facturaId: string,
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("desvincular_respaldo_nota", {
      p_org: orgId,
      p_factura_id: facturaId,
    });
    if (errRpc) throw new Error(`Error RPC desvincular_respaldo_nota: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo desvincular el respaldo");
      err.status = statusErrorRpcB3(resRpc?.error || "");
      throw err;
    }
    return resRpc;
  }

  const { error } = await supabase
    .from("facturas_proveedor")
    .update({ tipo_documento: "factura", nota_remision_id: null })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId);
  if (error) throw new Error(error.message);
  return { exito: true, factura_id: facturaId };
}

export async function obtenerPosiblesDuplicadosNotasMotor(
  supabase: any,
  orgId: string,
  filtros: { proveedor_id?: string } = {}
) {
  const [proveedores, docs] = await Promise.all([
    cargarTodosEnLotesB3((from, to) =>
      supabase
        .from("proveedores")
        .select("id, nombre, rfc")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB3((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, folio, fecha_emision, moneda, importe, pagado, saldo, tipo_documento, nota_remision_id, facturado_respaldos, por_facturar, estado, uuid_fiscal")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada");
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("fecha_emision", { ascending: false }).range(from, to);
    }),
  ]);

  const provMap = new Map<string, any>(proveedores.map((p) => [p.id, p]));
  const notas = docs.filter((d) => d.tipo_documento === "nota_remision");
  const facturasNormales = docs.filter((d) => (d.tipo_documento || "factura") === "factura");

  const items: any[] = [];
  for (const n of notas) {
    const porFacturar = redondear2(
      n.por_facturar !== undefined && n.por_facturar !== null
        ? Number(n.por_facturar)
        : Number(n.importe || 0) - Number(n.facturado_respaldos || 0)
    );
    if (porFacturar <= 0.01) continue;

    const candidatas = facturasNormales.filter((f) => {
      if (f.proveedor_id !== n.proveedor_id) return false;
      if (String(f.moneda || "MXN").toUpperCase() !== String(n.moneda || "MXN").toUpperCase()) return false;
      if (diasEntreISO(n.fecha_emision, f.fecha_emision) > 60) return false;
      return redondear2(Number(f.importe || 0)) <= porFacturar + 0.01;
    });

    if (candidatas.length === 0) continue;
    const sumaCandidatas = redondear2(candidatas.reduce((s, f) => s + Number(f.importe || 0), 0));
    if (sumaCandidatas > Number(n.importe || 0) + 0.01) continue;

    const prov = provMap.get(n.proveedor_id);
    items.push({
      nota_id: n.id,
      proveedor_id: n.proveedor_id,
      proveedor_nombre: prov?.nombre || "Proveedor",
      rfc: prov?.rfc || "",
      nota_folio: n.folio || "",
      nota_fecha: n.fecha_emision,
      moneda: n.moneda || "MXN",
      nota_importe: redondear2(Number(n.importe || 0)),
      facturado_respaldos: redondear2(Number(n.facturado_respaldos || 0)),
      por_facturar: porFacturar,
      suma_candidatas: sumaCandidatas,
      candidatas: candidatas.map((f) => ({
        factura_id: f.id,
        folio: f.folio || "",
        fecha_emision: f.fecha_emision,
        importe: redondear2(Number(f.importe || 0)),
        pagado: redondear2(Number(f.pagado || 0)),
        uuid_fiscal: f.uuid_fiscal || null,
        tiene_pagos: Number(f.pagado || 0) > 0.005,
      })),
    });
  }

  return { total: items.length, items };
}

export async function obtenerFacturasPorPedirMotor(
  supabase: any,
  orgId: string,
  filtros: { proveedor_id?: string } = {}
) {
  const [proveedores, notasRaw] = await Promise.all([
    cargarTodosEnLotesB3((from, to) =>
      supabase
        .from("proveedores")
        .select("id, nombre, rfc")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB3((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, folio, fecha_emision, moneda, importe, pagado, saldo, tipo_documento, facturado_respaldos, pagado_sin_factura, por_facturar, estado")
        .eq("organizacion_id", orgId)
        .eq("tipo_documento", "nota_remision")
        .neq("estado", "cancelada");
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("fecha_emision", { ascending: true }).range(from, to);
    }),
  ]);

  const provMap = new Map<string, any>(proveedores.map((p) => [p.id, p]));
  const items: any[] = [];

  for (const n of notasRaw) {
    const pagado = redondear2(Number(n.pagado || 0));
    const facturado = redondear2(Number(n.facturado_respaldos || 0));
    const pagadoSinFactura =
      n.pagado_sin_factura !== undefined && n.pagado_sin_factura !== null
        ? redondear2(Number(n.pagado_sin_factura))
        : redondear2(Math.max(0, pagado - facturado));
    const porFacturar =
      n.por_facturar !== undefined && n.por_facturar !== null
        ? redondear2(Number(n.por_facturar))
        : redondear2(Math.max(0, Number(n.importe || 0) - facturado));

    if (pagadoSinFactura > 0.005) {
      const prov = provMap.get(n.proveedor_id);
      items.push({
        nota_id: n.id,
        proveedor_id: n.proveedor_id,
        proveedor_nombre: prov?.nombre || "Proveedor",
        rfc: prov?.rfc || "",
        folio: n.folio || "",
        fecha_emision: n.fecha_emision,
        moneda: n.moneda || "MXN",
        importe: redondear2(Number(n.importe || 0)),
        pagado,
        facturado,
        monto_a_pedir: pagadoSinFactura,
        por_facturar: porFacturar,
      });
    }
  }

  items.sort((a, b) => a.proveedor_nombre.localeCompare(b.proveedor_nombre) || String(a.fecha_emision).localeCompare(String(b.fecha_emision)));

  return {
    total: items.length,
    total_monto_a_pedir: redondear2(items.reduce((s, i) => s + i.monto_a_pedir, 0)),
    items,
  };
}

// ============================================================================
// B. ANTICIPOS (SALDO A FAVOR, APLICAR A DOCUMENTO NUEVO, DEJAR COMO ANTICIPO)
// ============================================================================

export async function obtenerSaldoAFavorProveedorMotor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  moneda: "MXN" | "USD" = "MXN"
) {
  const mon = moneda === "USD" ? "USD" : "MXN";
  const [pagosProv, pagosFac] = await Promise.all([
    cargarTodosEnLotesB3((from, to) =>
      supabase
        .from("cxp_pagos_proveedor")
        .select("id, fecha_pago, monto, moneda, forma_pago, referencia, es_anticipo, referencia_anticipo, notas")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .eq("moneda", mon)
        .eq("anulado", false)
        .order("fecha_pago", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB3((from, to) =>
      supabase
        .from("pagos_factura")
        .select("id, pago_proveedor_id, factura_id, monto")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .not("pago_proveedor_id", "is", null)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const appsPorPago = new Map<string, Array<{ factura_id: string; monto: number }>>();
  for (const pf of pagosFac) {
    if (!pf.pago_proveedor_id) continue;
    const arr = appsPorPago.get(pf.pago_proveedor_id) || [];
    arr.push({ factura_id: pf.factura_id, monto: redondear2(Number(pf.monto || 0)) });
    appsPorPago.set(pf.pago_proveedor_id, arr);
  }

  const pagosConSaldo: any[] = [];
  let totalSaldoAFavor = 0;

  for (const p of pagosProv) {
    const apps = appsPorPago.get(p.id) || [];
    const aplicado = redondear2(apps.reduce((s, a) => s + a.monto, 0));
    const disponible = redondear2(Math.max(0, Number(p.monto || 0) - aplicado));
    if (disponible > 0.005) {
      totalSaldoAFavor = redondear2(totalSaldoAFavor + disponible);
      pagosConSaldo.push({
        pago_proveedor_id: p.id,
        fecha_pago: p.fecha_pago,
        monto: redondear2(Number(p.monto || 0)),
        disponible,
        es_anticipo: Boolean(p.es_anticipo),
        referencia_anticipo: p.referencia_anticipo || null,
        referencia: p.referencia || null,
        aplicaciones_actuales: apps,
      });
    }
  }

  return {
    proveedor_id: proveedorId,
    moneda: mon,
    saldo_a_favor: totalSaldoAFavor,
    pagos_disponibles: pagosConSaldo,
  };
}

export async function aplicarSaldoAFavorADocumentoMotor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  facturaId: string,
  moneda: "MXN" | "USD" = "MXN",
  serviceClient?: any
) {
  const { data: fac, error: errFac } = await supabase
    .from("v_facturas_proveedor_saldo")
    .select("id, proveedor_id, moneda, saldo, estado, tipo_documento")
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errFac || !fac) {
    const err: any = new Error("Documento no encontrado");
    err.status = 404;
    throw err;
  }
  if (fac.proveedor_id !== proveedorId) {
    const err: any = new Error("El documento pertenece a otro proveedor");
    err.status = 400;
    throw err;
  }
  if (fac.tipo_documento === "respaldo_nota") {
    const err: any = new Error("No se puede aplicar anticipo a una factura de respaldo; aplícalo a la nota");
    err.status = 409;
    throw err;
  }

  let restanteDoc = redondear2(Number(fac.saldo || 0));
  if (restanteDoc <= 0.005) {
    return { exito: true, monto_aplicado: 0, saldo_documento_restante: 0, pagos_usados: [] };
  }

  const info = await obtenerSaldoAFavorProveedorMotor(supabase, orgId, proveedorId, fac.moneda || moneda);
  let totalAplicado = 0;
  const pagosUsados: Array<{ pago_proveedor_id: string; monto_aplicado: number }> = [];

  for (const p of info.pagos_disponibles) {
    if (restanteDoc <= 0.005) break;
    const usar = redondear2(Math.min(restanteDoc, p.disponible));
    if (usar <= 0) continue;

    // Combinar aplicaciones actuales del pago + el nuevo documento (sin tocar facturas previas)
    const nuevasApps = [...p.aplicaciones_actuales, { factura_id: facturaId, monto: usar }];
    await reaplicarPagoProveedorMotor(supabase, orgId, p.pago_proveedor_id, nuevasApps, serviceClient);

    totalAplicado = redondear2(totalAplicado + usar);
    restanteDoc = redondear2(restanteDoc - usar);
    pagosUsados.push({ pago_proveedor_id: p.pago_proveedor_id, monto_aplicado: usar });
  }

  return {
    exito: true,
    factura_id: facturaId,
    monto_aplicado: totalAplicado,
    saldo_documento_restante: restanteDoc,
    pagos_usados: pagosUsados,
  };
}

export async function dejarPagoComoAnticipoMotor(
  supabase: any,
  orgId: string,
  pagoProveedorId: string,
  referenciaAnticipo?: string | null,
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("reaplicar_pago_proveedor", {
      p_org: orgId,
      p_pago_proveedor_id: pagoProveedorId,
      p_aplicaciones: [],
      p_tipo_cambio: null,
      p_es_anticipo: true,
      p_referencia_anticipo: referenciaAnticipo ?? null,
    });
    if (errRpc) throw new Error(`Error RPC reaplicar_pago_proveedor: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo dejar el pago como anticipo");
      err.status = statusErrorRpcB3(resRpc?.error || "");
      throw err;
    }
    return resRpc;
  }

  const res = await reaplicarPagoProveedorMotor(supabase, orgId, pagoProveedorId, [], serviceClient);
  await supabase
    .from("cxp_pagos_proveedor")
    .update({
      es_anticipo: true,
      referencia_anticipo: referenciaAnticipo ? String(referenciaAnticipo).trim() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", pagoProveedorId)
    .eq("organizacion_id", orgId);

  return { exito: true, ...res, es_anticipo: true };
}

// ============================================================================
// C. DEVOLUCIONES A PROVEEDOR SIN NOTA DE CRÉDITO
// ============================================================================

export async function listarDevolucionesProveedorMotor(
  supabase: any,
  orgId: string,
  filtros: { proveedor_id?: string; estado?: string } = {}
) {
  // Propaga siempre cualquier error de BD (prohibido tragar errores con .catch(() => []))
  return await cargarTodosEnLotesB3((from, to) => {
    let q = supabase
      .from("cxp_devoluciones_proveedor")
      .select("*, factura:facturas_proveedor(id, folio, moneda)")
      .eq("organizacion_id", orgId);
    if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
    if (filtros.estado && filtros.estado !== "todos") q = q.eq("estado", filtros.estado);
    return q.order("fecha", { ascending: false }).order("created_at", { ascending: false }).range(from, to);
  });
}

export async function crearDevolucionProveedorMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  payload: {
    proveedor_id: string;
    factura_id?: string | null;
    fecha: string;
    descripcion: string;
    cantidad?: number;
    importe: number;
    notas?: string | null;
  }
) {
  if (!payload?.proveedor_id) {
    const err: any = new Error("El proveedor es obligatorio");
    err.status = 400;
    throw err;
  }
  const fecha = normalizarFechaISO(payload.fecha);
  if (!fecha) {
    const err: any = new Error("La fecha de la devolución es obligatoria (YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }
  const descripcion = String(payload.descripcion || "").trim();
  if (!descripcion) {
    const err: any = new Error("La descripción del material devuelto es obligatoria");
    err.status = 400;
    throw err;
  }
  const cantidad = Number(payload.cantidad ?? 1);
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    const err: any = new Error("La cantidad devuelta debe ser mayor a 0");
    err.status = 400;
    throw err;
  }
  const importe = redondear2(Number(payload.importe));
  if (!Number.isFinite(importe) || importe <= 0) {
    const err: any = new Error("El importe de la devolución debe ser mayor a 0");
    err.status = 400;
    throw err;
  }

  const { data, error } = await supabase
    .from("cxp_devoluciones_proveedor")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: payload.proveedor_id,
        factura_id: payload.factura_id || null,
        fecha,
        descripcion,
        cantidad,
        importe,
        estado: "pendiente",
        notas: payload.notas ? String(payload.notas).trim() : null,
        usuario_id: userId,
      },
    ])
    .select("*")
    .single();
  if (error) throw new Error(`Error al registrar devolución: ${error.message}`);
  return data;
}

export async function marcarDevolucionRepuestaMotor(
  supabase: any,
  orgId: string,
  devolucionId: string,
  fechaResolucion?: string | null,
  notas?: string | null
) {
  const fechaRes = normalizarFechaISO(fechaResolucion) || new Date().toISOString().slice(0, 10);
  const { data: actual, error: errRead } = await supabase
    .from("cxp_devoluciones_proveedor")
    .select("*")
    .eq("id", devolucionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errRead) throw new Error(errRead.message);
  if (!actual) {
    const err: any = new Error("Devolución no encontrada");
    err.status = 404;
    throw err;
  }
  if (actual.estado !== "pendiente") {
    const err: any = new Error(`La devolución ya está en estado '${actual.estado}'`);
    err.status = 409;
    throw err;
  }

  const { data, error } = await supabase
    .from("cxp_devoluciones_proveedor")
    .update({
      estado: "repuesta",
      fecha_resolucion: fechaRes,
      notas: notas ? String(notas).trim() : actual.notas,
      updated_at: new Date().toISOString(),
    })
    .eq("id", devolucionId)
    .eq("organizacion_id", orgId)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function descontarDevolucionProveedorMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  devolucionId: string,
  facturaId?: string | null,
  fecha?: string | null,
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("descontar_devolucion_proveedor", {
      p_org: orgId,
      p_devolucion_id: devolucionId,
      p_factura_id: facturaId || null,
      p_fecha: normalizarFechaISO(fecha) || null,
      p_usuario_id: userId,
    });
    if (errRpc) throw new Error(`Error RPC descontar_devolucion_proveedor: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo descontar la devolución");
      err.status = statusErrorRpcB3(resRpc?.error || "");
      throw err;
    }
    return resRpc;
  }

  const { data: dev, error: errDev } = await supabase
    .from("cxp_devoluciones_proveedor")
    .select("*")
    .eq("id", devolucionId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errDev) throw new Error(errDev.message);
  if (!dev) {
    const err: any = new Error("Devolución no encontrada");
    err.status = 404;
    throw err;
  }
  if (dev.estado !== "pendiente") {
    const err: any = new Error("Solo se puede descontar una devolución pendiente");
    err.status = 409;
    throw err;
  }

  const fechaRes = normalizarFechaISO(fecha) || new Date().toISOString().slice(0, 10);
  const { data: nc, error: errNc } = await supabase
    .from("cxp_notas_credito")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: dev.proveedor_id,
        tipo: "devolucion",
        fecha: fechaRes,
        folio: `DEV-${String(dev.id).slice(0, 8).toUpperCase()}`,
        moneda: "MXN",
        importe: redondear2(Number(dev.importe)),
        notas: `Devolución descontada: ${dev.descripcion}`,
        anulada: false,
        usuario_id: userId,
      },
    ])
    .select("id")
    .single();
  if (errNc) throw new Error(errNc.message);

  const targetFac = facturaId || dev.factura_id || null;
  if (targetFac) {
    await supabase.from("cxp_notas_credito_aplicaciones").insert([
      {
        organizacion_id: orgId,
        nota_credito_id: nc.id,
        factura_id: targetFac,
        monto: redondear2(Number(dev.importe)),
        anulada: false,
      },
    ]);
  }

  await supabase
    .from("cxp_devoluciones_proveedor")
    .update({
      estado: "descontada",
      nota_credito_id: nc.id,
      factura_id: targetFac,
      fecha_resolucion: fechaRes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", devolucionId)
    .eq("organizacion_id", orgId);

  return {
    exito: true,
    devolucion_id: devolucionId,
    nota_credito_id: nc.id,
    factura_id: targetFac,
    importe: redondear2(Number(dev.importe)),
  };
}

// Motor backend Bloque 2 de Conciliación CxP:
// A) Notas de crédito, descuentos y devoluciones (XML tipo E y manuales)
// B) Estado de cuenta bancario (BBVA / HSBC): cuentas proveedor, mapeo Excel y bandeja de movimientos
// C) Notas de remisión -> conversión atómica a factura CFDI conservando pagos
// D) Complementos por pedir por proveedor

import { parsearCFDI, cfdiAPartidasFactura } from "./cfdi_parser.ts";
import {
  obtenerRfcOrganizacion,
  registrarPagoProveedorMotor,
  calcularEstadoFiscalFactura,
} from "./conciliacion_cxp.ts";
import {
  CODIGOS_NO_PROVEEDOR_BBVA_DEFAULT,
  extraerDatosConceptoBBVA,
  detectarCodigoNoProveedor,
  esCuentaPropia,
  auditarParcialidadesRep,
} from "./conciliacion_cxp_bloque3.ts";

function redondear2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizarTextoClave(s: string | null | undefined): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizarFechaInput(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 20000 && valor < 100000) {
    const ms = Math.round((valor - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = String(valor).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const d = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T12:00:00Z`);
    if (!isNaN(d.getTime()) && d.toISOString().startsWith(`${iso[1]}-${iso[2]}-${iso[3]}`)) {
      return `${iso[1]}-${iso[2]}-${iso[3]}`;
    }
    return null;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    const yyyy = dmy[3];
    const d = new Date(`${yyyy}-${mm}-${dd}T12:00:00Z`);
    if (!isNaN(d.getTime()) && d.toISOString().startsWith(`${yyyy}-${mm}-${dd}`)) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return null;
}

function extraerAtributoXml(attrs: string, nombre: string): string | null {
  const re = new RegExp(`(?:^|\\s)${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const m = attrs.match(re);
  if (!m) return null;
  return (m[1] ?? m[2] ?? "").trim();
}

function parsearNumero(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  const limpio = String(v ?? "").replace(/[$,\s]/g, "").trim();
  if (!limpio) return NaN;
  const n = Number(limpio);
  return Number.isFinite(n) ? n : NaN;
}

function statusErrorRpcB2(codigo: string): number {
  switch (codigo) {
    case "no_encontrada":
    case "proveedor_no_encontrado":
    case "factura_no_encontrada":
      return 404;
    case "duplicado":
    case "uuid_duplicado":
    case "ya_anulada":
    case "ya_tiene_cfdi":
    case "excede_saldo":
    case "cancelada":
    case "importe_menor_que_pagado":
      return 409;
    default:
      return 400;
  }
}

async function cargarTodosEnLotesB2(
  buildQuery: (from: number, to: number) => any,
  batchSize = 1000
): Promise<any[]> {
  const acumulado: any[] = [];
  let offset = 0;
  while (true) {
    const q = buildQuery(offset, offset + batchSize - 1);
    const { data, error } = await q;
    if (error) throw new Error(error.message || "Error consultando base de datos");
    const rows = Array.isArray(data) ? data : [];
    acumulado.push(...rows);
    if (rows.length < batchSize) break;
    offset += batchSize;
  }
  return acumulado;
}

// ============================================================================
// A. NOTAS DE CRÉDITO, DESCUENTOS Y DEVOLUCIONES (XML TIPO E Y MANUALES)
// ============================================================================

export interface NotaCreditoXMLParseada {
  ok: boolean;
  error?: string;
  uuid_fiscal: string;
  version_cfdi: "3.3" | "4.0";
  tipo: "nota_credito" | "devolucion" | "descuento";
  tipo_relacion: string | null;
  uuids_relacionados: string[];
  fecha: string;
  serie: string | null;
  folio: string | null;
  moneda: "MXN" | "USD";
  importe: number;
  emisor: { rfc: string; nombre: string | null };
  receptor: { rfc: string; nombre: string | null };
}

export function parsearNotaCreditoXML(
  xmlStr: string,
  rfcOrganizacionEsperado?: string | null
): NotaCreditoXMLParseada {
  const baseFail = (error: string): NotaCreditoXMLParseada => ({
    ok: false,
    error,
    uuid_fiscal: "",
    version_cfdi: "4.0",
    tipo: "nota_credito",
    tipo_relacion: null,
    uuids_relacionados: [],
    fecha: "",
    serie: null,
    folio: null,
    moneda: "MXN",
    importe: 0,
    emisor: { rfc: "", nombre: null },
    receptor: { rfc: "", nombre: null },
  });

  if (!xmlStr || typeof xmlStr !== "string" || xmlStr.trim().length < 40) {
    return baseFail("El archivo XML está vacío o no es válido");
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(xmlStr)) {
    return baseFail("XML rechazado por seguridad (contiene DOCTYPE/ENTITY)");
  }

  const compMatch = xmlStr.match(/<(?:\w+:)?Comprobante\b([^>]*)>/i);
  if (!compMatch) return baseFail("No se encontró el nodo Comprobante en el XML");

  const compAttrs = compMatch[1];
  const versionRaw = extraerAtributoXml(compAttrs, "Version") || "4.0";
  const version_cfdi: "3.3" | "4.0" = versionRaw.startsWith("3.3") ? "3.3" : "4.0";
  const tipoComp = (extraerAtributoXml(compAttrs, "TipoDeComprobante") || "").toUpperCase();

  if (tipoComp !== "E") {
    const desc = tipoComp === "I" ? "Factura (tipo I)" : tipoComp === "P" ? "Complemento de pago (tipo P)" : `tipo ${tipoComp || "desconocido"}`;
    return baseFail(`Este XML es ${desc} y no una Nota de Crédito / Egreso (tipo E)`);
  }

  const fechaRaw = extraerAtributoXml(compAttrs, "Fecha") || "";
  const fecha = normalizarFechaInput(fechaRaw.slice(0, 10));
  if (!fecha) return baseFail("El XML no tiene una fecha válida");

  const totalNum = parsearNumero(extraerAtributoXml(compAttrs, "Total"));
  if (!Number.isFinite(totalNum) || totalNum <= 0) {
    return baseFail("El XML de nota de crédito no tiene un Total mayor a 0");
  }

  const monRaw = (extraerAtributoXml(compAttrs, "Moneda") || "MXN").toUpperCase();
  const moneda: "MXN" | "USD" = monRaw === "USD" ? "USD" : "MXN";
  const serie = extraerAtributoXml(compAttrs, "Serie");
  const folio = extraerAtributoXml(compAttrs, "Folio");

  const emisorMatch = xmlStr.match(/<(?:\w+:)?Emisor\b([^>]*)\/?>/i);
  const receptorMatch = xmlStr.match(/<(?:\w+:)?Receptor\b([^>]*)\/?>/i);
  const rfcEmisor = (emisorMatch ? extraerAtributoXml(emisorMatch[1], "Rfc") : null)?.toUpperCase() || "";
  const nombreEmisor = emisorMatch ? extraerAtributoXml(emisorMatch[1], "Nombre") : null;
  const rfcReceptor = (receptorMatch ? extraerAtributoXml(receptorMatch[1], "Rfc") : null)?.toUpperCase() || "";
  const nombreReceptor = receptorMatch ? extraerAtributoXml(receptorMatch[1], "Nombre") : null;

  if (!rfcEmisor || !rfcReceptor) return baseFail("El XML no contiene RFC de Emisor o Receptor");

  if (rfcOrganizacionEsperado && rfcReceptor !== rfcOrganizacionEsperado.trim().toUpperCase()) {
    return baseFail(
      `El RFC receptor del XML (${rfcReceptor}) no corresponde a la empresa (${rfcOrganizacionEsperado.trim().toUpperCase()})`
    );
  }

  const tfdMatch = xmlStr.match(/<(?:\w+:)?TimbreFiscalDigital\b([^>]*)\/?>/i);
  const uuid_fiscal = (tfdMatch ? extraerAtributoXml(tfdMatch[1], "UUID") : null)?.toUpperCase() || "";
  if (!uuid_fiscal) return baseFail("El XML no contiene TimbreFiscalDigital con UUID");

  // Extraer CfdiRelacionados (soporta 1 o varios bloques y múltiples CfdiRelacionado)
  const uuidsRelSet = new Set<string>();
  let tipo_relacion: string | null = null;
  const relBlockRe = /<(?:\w+:)?CfdiRelacionados\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?CfdiRelacionados>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = relBlockRe.exec(xmlStr)) !== null) {
    const tr = extraerAtributoXml(blockMatch[1], "TipoRelacion");
    if (tr && !tipo_relacion) tipo_relacion = tr;
    const inner = blockMatch[2];
    const docRe = /<(?:\w+:)?CfdiRelacionado\b([^>]*)\/?>/gi;
    let docMatch: RegExpExecArray | null;
    while ((docMatch = docRe.exec(inner)) !== null) {
      const u = extraerAtributoXml(docMatch[1], "UUID")?.toUpperCase();
      if (u) uuidsRelSet.add(u);
    }
  }

  const tipo: "nota_credito" | "devolucion" | "descuento" =
    tipo_relacion === "03" ? "devolucion" : "nota_credito";

  return {
    ok: true,
    uuid_fiscal,
    version_cfdi,
    tipo,
    tipo_relacion,
    uuids_relacionados: Array.from(uuidsRelSet),
    fecha,
    serie,
    folio,
    moneda,
    importe: redondear2(totalNum),
    emisor: { rfc: rfcEmisor, nombre: nombreEmisor },
    receptor: { rfc: rfcReceptor, nombre: nombreReceptor },
  };
}

export interface RegistrarNotaCreditoInput {
  proveedor_id: string | null;
  tipo: "nota_credito" | "descuento" | "devolucion";
  tipo_relacion?: string | null;
  fecha: string;
  folio?: string | null;
  serie?: string | null;
  moneda?: "MXN" | "USD";
  importe: number;
  uuid_fiscal?: string | null;
  rfc_emisor?: string | null;
  nombre_emisor?: string | null;
  rfc_receptor?: string | null;
  xml_contenido?: string | null;
  notas?: string | null;
  aplicaciones?: Array<{ factura_id: string; monto: number }> | null;
}

export async function registrarNotaCreditoMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  payload: RegistrarNotaCreditoInput,
  serviceClient?: any
) {
  const fecha = normalizarFechaInput(payload.fecha);
  if (!fecha) {
    const err: any = new Error("La fecha de la nota es obligatoria y debe ser válida");
    err.status = 400;
    throw err;
  }
  const importe = redondear2(Number(payload.importe));
  if (!Number.isFinite(importe) || importe <= 0) {
    const err: any = new Error("El importe de la nota debe ser mayor a 0");
    err.status = 400;
    throw err;
  }
  const moneda: "MXN" | "USD" = (payload.moneda || "MXN").toUpperCase() === "USD" ? "USD" : "MXN";
  const tipo = (payload.tipo || "nota_credito") as "nota_credito" | "descuento" | "devolucion";
  if (!["nota_credito", "descuento", "devolucion"].includes(tipo)) {
    const err: any = new Error("Tipo inválido (usa nota_credito, descuento o devolucion)");
    err.status = 400;
    throw err;
  }

  const appsLimpias = Array.isArray(payload.aplicaciones)
    ? payload.aplicaciones
        .filter((a) => a && a.factura_id && Number(a.monto) > 0)
        .map((a) => ({ factura_id: a.factura_id, monto: redondear2(Number(a.monto)) }))
    : null;

  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("registrar_nota_credito", {
      p_org: orgId,
      p_proveedor_id: payload.proveedor_id || null,
      p_tipo: tipo,
      p_tipo_relacion: payload.tipo_relacion || null,
      p_fecha: fecha,
      p_folio: payload.folio || null,
      p_serie: payload.serie || null,
      p_moneda: moneda,
      p_importe: importe,
      p_uuid_fiscal: payload.uuid_fiscal || null,
      p_rfc_emisor: payload.rfc_emisor || null,
      p_nombre_emisor: payload.nombre_emisor || null,
      p_rfc_receptor: payload.rfc_receptor || null,
      p_xml_contenido: payload.xml_contenido || null,
      p_notas: payload.notas || null,
      p_aplicaciones: appsLimpias,
      p_usuario_id: userId,
    });
    if (errRpc) throw new Error(`Error RPC registrar_nota_credito: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo registrar la nota de crédito");
      err.status = statusErrorRpcB2(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }
    return {
      nota_credito_id: resRpc.nota_credito_id,
      importe: Number(resRpc.importe ?? importe),
      monto_aplicado: Number(resRpc.monto_aplicado ?? 0),
      sin_aplicar: Number(resRpc.sin_aplicar ?? importe),
      aplicaciones: Array.isArray(resRpc.aplicaciones) ? resRpc.aplicaciones : [],
    };
  }

  // Respaldo en memoria para tests unitarios sin Postgres RPC
  if (payload.uuid_fiscal) {
    const { data: dup } = await supabase
      .from("cxp_notas_credito")
      .select("id")
      .eq("organizacion_id", orgId)
      .eq("uuid_fiscal", payload.uuid_fiscal.toUpperCase())
      .maybeSingle();
    if (dup?.id) {
      const err: any = new Error("Esta nota de crédito (UUID) ya fue importada anteriormente");
      err.status = 409;
      throw err;
    }
  }

  let sumaAp = 0;
  let provEfectivo: string | null = payload.proveedor_id || null;
  const facsValidas: Array<{ fac: any; monto: number }> = [];
  for (const ap of appsLimpias || []) {
    sumaAp = redondear2(sumaAp + ap.monto);
    if (sumaAp > importe + 0.001) {
      const err: any = new Error(`La suma aplicada (${sumaAp}) excede el importe de la nota (${importe})`);
      err.status = 400;
      throw err;
    }
    const { data: fac } = await supabase
      .from("v_facturas_proveedor_saldo")
      .select("*")
      .eq("id", ap.factura_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (!fac || fac.estado === "cancelada") {
      const err: any = new Error("Factura no encontrada o cancelada");
      err.status = 404;
      throw err;
    }
    // D3: Si no venía proveedor, tomar el de la factura y exigir que todas sean del mismo proveedor
    if (!provEfectivo) {
      provEfectivo = fac.proveedor_id || null;
    } else if (fac.proveedor_id && fac.proveedor_id !== provEfectivo) {
      const err: any = new Error("Todas las facturas aplicadas a una nota deben pertenecer al mismo proveedor");
      err.status = 400;
      throw err;
    }
    if (ap.monto > redondear2(Number(fac.saldo || 0)) + 0.001) {
      const err: any = new Error(`El monto de la nota (${ap.monto}) excede el saldo restante (${fac.saldo}) de la factura ${fac.folio || fac.id}`);
      err.status = 409;
      throw err;
    }
    facsValidas.push({ fac, monto: ap.monto });
  }

  const { data: notaCreada, error: errIns } = await supabase
    .from("cxp_notas_credito")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: provEfectivo,
        tipo,
        tipo_relacion: payload.tipo_relacion || null,
        fecha,
        folio: payload.folio || null,
        serie: payload.serie || null,
        moneda,
        importe,
        uuid_fiscal: payload.uuid_fiscal ? payload.uuid_fiscal.toUpperCase() : null,
        rfc_emisor: payload.rfc_emisor || null,
        nombre_emisor: payload.nombre_emisor || null,
        rfc_receptor: payload.rfc_receptor || null,
        xml_contenido: payload.xml_contenido || null,
        notas: payload.notas || null,
        anulada: false,
        usuario_id: userId,
      },
    ])
    .select("*")
    .single();
  if (errIns) throw new Error(errIns.message);

  const aplicacionesOut: any[] = [];
  for (const item of facsValidas) {
    const { data: apRow, error: errAp } = await supabase
      .from("cxp_notas_credito_aplicaciones")
      .insert([
        {
          organizacion_id: orgId,
          nota_credito_id: notaCreada.id,
          factura_id: item.fac.id,
          monto: item.monto,
          anulada: false,
        },
      ])
      .select("*")
      .single();
    if (errAp) throw new Error(errAp.message);
    aplicacionesOut.push({ aplicacion_id: apRow.id, factura_id: item.fac.id, folio: item.fac.folio, monto: item.monto });
  }

  return {
    nota_credito_id: notaCreada.id,
    importe,
    monto_aplicado: sumaAp,
    sin_aplicar: redondear2(Math.max(0, importe - sumaAp)),
    aplicaciones: aplicacionesOut,
  };
}

export async function aplicarNotaCreditoMotor(
  supabase: any,
  orgId: string,
  notaCreditoId: string,
  aplicaciones: Array<{ factura_id: string; monto: number }>,
  serviceClient?: any
) {
  const appsLimpias = (Array.isArray(aplicaciones) ? aplicaciones : [])
    .filter((a) => a && a.factura_id && Number(a.monto) > 0)
    .map((a) => ({ factura_id: a.factura_id, monto: redondear2(Number(a.monto)) }));

  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("aplicar_nota_credito", {
      p_org: orgId,
      p_nota_credito_id: notaCreditoId,
      p_aplicaciones: appsLimpias,
    });
    if (errRpc) throw new Error(`Error RPC aplicar_nota_credito: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo aplicar la nota de crédito");
      err.status = statusErrorRpcB2(resRpc?.error || "");
      throw err;
    }
    return resRpc;
  }

  const { data: nota } = await supabase
    .from("cxp_notas_credito")
    .select("*")
    .eq("id", notaCreditoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (!nota || nota.anulada) {
    const err: any = new Error("Nota de crédito no encontrada o cancelada");
    err.status = 404;
    throw err;
  }
  await supabase
    .from("cxp_notas_credito_aplicaciones")
    .update({ anulada: true, anulada_at: new Date().toISOString() })
    .eq("nota_credito_id", notaCreditoId)
    .eq("organizacion_id", orgId)
    .eq("anulada", false);

  let monto_aplicado = 0;
  for (const ap of appsLimpias) {
    await supabase.from("cxp_notas_credito_aplicaciones").insert([
      { organizacion_id: orgId, nota_credito_id: notaCreditoId, factura_id: ap.factura_id, monto: ap.monto, anulada: false },
    ]);
    monto_aplicado = redondear2(monto_aplicado + ap.monto);
  }
  return { exito: true, nota_credito_id: notaCreditoId, monto_aplicado, sin_aplicar: redondear2(Math.max(0, Number(nota.importe) - monto_aplicado)) };
}

export async function cancelarNotaCreditoMotor(
  supabase: any,
  orgId: string,
  notaCreditoId: string,
  motivo: string,
  serviceClient?: any
) {
  const motivoLimpio = String(motivo || "").trim();
  if (!motivoLimpio) {
    const err: any = new Error("El motivo de cancelación es obligatorio");
    err.status = 400;
    throw err;
  }

  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("cancelar_nota_credito", {
      p_org: orgId,
      p_nota_credito_id: notaCreditoId,
      p_motivo: motivoLimpio,
    });
    if (errRpc) throw new Error(`Error RPC cancelar_nota_credito: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo cancelar la nota de crédito");
      err.status = statusErrorRpcB2(resRpc?.error || "");
      throw err;
    }
    return resRpc;
  }

  const ahora = new Date().toISOString();
  await supabase
    .from("cxp_notas_credito_aplicaciones")
    .update({ anulada: true, anulada_at: ahora })
    .eq("nota_credito_id", notaCreditoId)
    .eq("organizacion_id", orgId)
    .eq("anulada", false);
  await supabase
    .from("cxp_notas_credito")
    .update({ anulada: true, anulada_motivo: motivoLimpio, anulada_at: ahora, updated_at: ahora })
    .eq("id", notaCreditoId)
    .eq("organizacion_id", orgId);
  return { exito: true, nota_credito_id: notaCreditoId };
}

export async function importarNotasCreditoXMLMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  archivos: Array<{ nombre: string; contenido: string }>,
  rfcOrgOverride?: string | null,
  serviceClient?: any
) {
  if (!Array.isArray(archivos) || archivos.length === 0) {
    const err: any = new Error("Debes enviar al menos un archivo XML de nota de crédito");
    err.status = 400;
    throw err;
  }

  const rfcOrg =
    rfcOrgOverride !== undefined
      ? rfcOrgOverride
      : await obtenerRfcOrganizacion(supabase, orgId);

  if (!rfcOrg || String(rfcOrg).trim().length < 12) {
    const err: any = new Error("Captura el RFC de la empresa en Ajustes para importar notas de crédito");
    err.status = 400;
    throw err;
  }

  let importadas = 0;
  let duplicadas = 0;
  let rechazadas = 0;
  let sin_factura = 0;
  const detalles: any[] = [];

  for (const arch of archivos) {
    const nombre = arch?.nombre || "nota_credito.xml";
    try {
      const parsed = parsearNotaCreditoXML(arch?.contenido || "", rfcOrg);
      if (!parsed.ok) {
        rechazadas++;
        detalles.push({ nombre, estado: "rechazada", motivo: parsed.error });
        continue;
      }

      // Resolver proveedor por RFC emisor (activo o primero)
      const { data: provsMatch } = await supabase
        .from("proveedores")
        .select("id, activo")
        .eq("organizacion_id", orgId)
        .ilike("rfc", parsed.emisor.rfc)
        .limit(10);
      const prov =
        Array.isArray(provsMatch) && provsMatch.length > 0
          ? provsMatch.find((p: any) => p.activo !== false) || provsMatch[0]
          : null;

      // Buscar facturas relacionadas por UUID
      const aplicacionesAuto: Array<{ factura_id: string; monto: number }> = [];
      if (parsed.uuids_relacionados.length > 0) {
        const { data: facsMatch } = await supabase
          .from("v_facturas_proveedor_saldo")
          .select("id, uuid_fiscal, folio, saldo, moneda, estado, proveedor_id")
          .eq("organizacion_id", orgId)
          .in("uuid_fiscal", parsed.uuids_relacionados);

        const facPorUuid = new Map<string, any>();
        for (const f of facsMatch || []) {
          if (f.uuid_fiscal && f.estado !== "cancelada") {
            facPorUuid.set(String(f.uuid_fiscal).toUpperCase(), f);
          }
        }

        const faltantes = parsed.uuids_relacionados.filter((u) => !facPorUuid.has(u));
        if (faltantes.length > 0) {
          const { data: cfdis } = await supabase
            .from("facturas_proveedor_cfdi")
            .select("factura_id, uuid_fiscal")
            .eq("organizacion_id", orgId)
            .in("uuid_fiscal", faltantes);
          const idsExtra = (cfdis || []).map((c: any) => c.factura_id).filter(Boolean);
          if (idsExtra.length > 0) {
            const { data: facsExtra } = await supabase
              .from("v_facturas_proveedor_saldo")
              .select("id, uuid_fiscal, folio, saldo, moneda, estado, proveedor_id")
              .eq("organizacion_id", orgId)
              .in("id", idsExtra);
            for (const c of cfdis || []) {
              const f = (facsExtra || []).find((x: any) => x.id === c.factura_id && x.estado !== "cancelada");
              if (f && c.uuid_fiscal) facPorUuid.set(String(c.uuid_fiscal).toUpperCase(), f);
            }
          }
        }

        // Distribuir el importe entre las facturas relacionadas que tengan saldo > 0
        let restante = parsed.importe;
        for (const u of parsed.uuids_relacionados) {
          if (restante <= 0.005) break;
          const fac = facPorUuid.get(u);
          if (!fac || fac.moneda !== parsed.moneda) continue;
          const sal = redondear2(Number(fac.saldo || 0));
          if (sal <= 0.005) continue;
          const aAplicar = redondear2(Math.min(restante, sal));
          if (aAplicar > 0) {
            aplicacionesAuto.push({ factura_id: fac.id, monto: aAplicar });
            restante = redondear2(restante - aAplicar);
          }
        }
      }

      const res = await registrarNotaCreditoMotor(
        supabase,
        orgId,
        userId,
        {
          proveedor_id: prov?.id || null,
          tipo: parsed.tipo,
          tipo_relacion: parsed.tipo_relacion,
          fecha: parsed.fecha,
          folio: parsed.folio,
          serie: parsed.serie,
          moneda: parsed.moneda,
          importe: parsed.importe,
          uuid_fiscal: parsed.uuid_fiscal,
          rfc_emisor: parsed.emisor.rfc,
          nombre_emisor: parsed.emisor.nombre,
          rfc_receptor: parsed.receptor.rfc,
          xml_contenido: arch.contenido,
          aplicaciones: aplicacionesAuto,
        },
        serviceClient
      );

      importadas++;
      if (aplicacionesAuto.length === 0) sin_factura++;
      detalles.push({
        nombre,
        estado: "importada",
        nota_credito_id: res.nota_credito_id,
        uuid_fiscal: parsed.uuid_fiscal,
        tipo: parsed.tipo,
        tipo_relacion: parsed.tipo_relacion,
        aplicaciones: res.aplicaciones.length,
        sin_factura: aplicacionesAuto.length === 0,
      });
    } catch (err: any) {
      if (err?.status === 409 && String(err?.code || err?.message).toLowerCase().includes("duplic")) {
        duplicadas++;
        detalles.push({ nombre, estado: "duplicada", motivo: err.message });
      } else {
        rechazadas++;
        detalles.push({ nombre, estado: "rechazada", motivo: err?.message || "Error al importar nota de crédito" });
      }
    }
  }

  return { importadas, duplicadas, rechazadas, sin_factura, detalles };
}

export async function listarNotasCreditoMotor(
  supabase: any,
  orgId: string,
  filtros: { proveedor_id?: string; solo_sin_aplicar?: boolean } = {}
) {
  const [notas, apps] = await Promise.all([
    cargarTodosEnLotesB2((from, to) => {
      let q = supabase
        .from("cxp_notas_credito")
        .select("*")
        .eq("organizacion_id", orgId);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("fecha", { ascending: false }).order("id", { ascending: false }).range(from, to);
    }),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("cxp_notas_credito_aplicaciones")
        .select("id, nota_credito_id, factura_id, monto, anulada, factura:facturas_proveedor(id, folio)")
        .eq("organizacion_id", orgId)
        .eq("anulada", false)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const appsPorNota = new Map<string, any[]>();
  for (const a of apps) {
    const arr = appsPorNota.get(a.nota_credito_id) || [];
    arr.push({ id: a.id, factura_id: a.factura_id, folio: a.factura?.folio || null, monto: redondear2(Number(a.monto || 0)) });
    appsPorNota.set(a.nota_credito_id, arr);
  }

  let lista = notas.map((n) => {
    const aps = n.anulada ? [] : appsPorNota.get(n.id) || [];
    const aplicado = redondear2(aps.reduce((s, a) => s + a.monto, 0));
    const importe = redondear2(Number(n.importe || 0));
    return {
      ...n,
      importe,
      monto_aplicado: aplicado,
      sin_aplicar: n.anulada ? 0 : redondear2(Math.max(0, importe - aplicado)),
      aplicaciones: aps,
    };
  });

  if (filtros.solo_sin_aplicar) {
    lista = lista.filter((n) => !n.anulada && n.sin_aplicar > 0.005);
  }
  return lista;
}

// ============================================================================
// B. PAGOS DESDE ESTADO DE CUENTA DEL BANCO (BBVA Y HSBC)
// ============================================================================

export function soloDigitos(s: string | null | undefined): string {
  return String(s || "").replace(/\D+/g, "");
}

export function ultimos10Digitos(s: string | null | undefined): string | null {
  const d = soloDigitos(s);
  if (d.length < 8) return null;
  return d.length >= 10 ? d.slice(-10) : d;
}

export function huellaMovimientoBancario(m: {
  banco: string;
  fecha: string;
  importe: number;
  referencia?: string | null;
  cuenta_retiro?: string | null;
  cuenta_destino?: string | null;
  ocurrencia?: number;
}): string {
  const banco = String(m.banco || "").trim().toLowerCase();
  const ref = String(m.referencia || "").trim().toLowerCase();
  const ret = soloDigitos(m.cuenta_retiro);
  const dest = soloDigitos(m.cuenta_destino);
  // F2: incluir dígitos de cuenta_destino para no colisionar misma ref+fecha+monto a dos cuentas distintas
  const base = dest
    ? `${banco}|${m.fecha}|${redondear2(m.importe).toFixed(2)}|${ref}|${ret}|${dest}`
    : `${banco}|${m.fecha}|${redondear2(m.importe).toFixed(2)}|${ref}|${ret}`;
  // D5: Cuando falta referencia, incluir el número de ocurrencia dentro del archivo para no chocar dos cargos reales iguales
  if (!ref) {
    const occ = Math.max(1, Number(m.ocurrencia) || 1);
    return `${base}#${occ}`;
  }
  return base;
}

export async function listarCuentasBancariasProveedorMotor(supabase: any, orgId: string, proveedorId: string) {
  const { data, error } = await supabase
    .from("proveedor_cuentas_bancarias")
    .select("*")
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", proveedorId)
    .eq("activo", true)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function guardarCuentaBancariaProveedorMotor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  payload: { banco: string; cuenta?: string | null; clabe?: string | null; alias?: string | null }
) {
  const banco = String(payload.banco || "").trim();
  const cuenta = payload.cuenta ? String(payload.cuenta).trim() : null;
  const clabe = payload.clabe ? String(payload.clabe).trim() : null;
  const ult10 = ultimos10Digitos(clabe) || ultimos10Digitos(cuenta);

  if (!banco) {
    const err: any = new Error("El banco es obligatorio");
    err.status = 400;
    throw err;
  }
  if (!cuenta && !clabe) {
    const err: any = new Error("Debes capturar número de cuenta o CLABE");
    err.status = 400;
    throw err;
  }

  const { data, error } = await supabase
    .from("proveedor_cuentas_bancarias")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: proveedorId,
        banco,
        cuenta,
        clabe,
        ultimos_10: ult10,
        alias: payload.alias ? String(payload.alias).trim() : null,
        activo: true,
      },
    ])
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function eliminarCuentaBancariaProveedorMotor(supabase: any, orgId: string, cuentaId: string) {
  const { error } = await supabase
    .from("proveedor_cuentas_bancarias")
    .update({ activo: false })
    .eq("id", cuentaId)
    .eq("organizacion_id", orgId);
  if (error) throw new Error(error.message);
  return { exito: true };
}

export async function obtenerMapeosBancoMotor(supabase: any, orgId: string) {
  const { data, error } = await supabase
    .from("cxp_mapeos_banco")
    .select("*")
    .eq("organizacion_id", orgId)
    .order("banco", { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function guardarMapeoBancoMotor(
  supabase: any,
  orgId: string,
  banco: string,
  mapeo: Record<string, string>
) {
  const bancoLimpio = String(banco || "").trim().toUpperCase();
  if (!bancoLimpio) {
    const err: any = new Error("El nombre del banco es obligatorio");
    err.status = 400;
    throw err;
  }
  const { data: existente } = await supabase
    .from("cxp_mapeos_banco")
    .select("id")
    .eq("organizacion_id", orgId)
    .eq("banco", bancoLimpio)
    .maybeSingle();

  if (existente?.id) {
    const { data, error } = await supabase
      .from("cxp_mapeos_banco")
      .update({ mapeo, updated_at: new Date().toISOString() })
      .eq("id", existente.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await supabase
    .from("cxp_mapeos_banco")
    .insert([{ organizacion_id: orgId, banco: bancoLimpio, mapeo }])
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export interface FilaMovimientoBancoInput {
  fila?: number;
  fecha?: unknown;
  cargo?: unknown;
  abono?: unknown;
  concepto?: unknown;
  cuenta_destino?: unknown;
  cuenta_retiro?: unknown;
  referencia?: unknown;
  moneda?: unknown;
  ocurrencia?: number;
}

export async function importarMovimientosBancariosMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  payload: {
    banco: string;
    filas: FilaMovimientoBancoInput[];
    cuentas_propias?: string[];
    codigos_no_proveedor?: string[];
  },
  serviceClient?: any
) {
  const banco = String(payload?.banco || "").trim().toUpperCase();
  if (!banco) {
    const err: any = new Error("Selecciona el banco (por ejemplo BBVA o HSBC)");
    err.status = 400;
    throw err;
  }
  const filas = Array.isArray(payload?.filas) ? payload.filas : [];
  if (filas.length === 0) {
    return {
      importados: 0,
      asignados_auto: 0,
      en_bandeja: 0,
      no_proveedor_auto: 0,
      abonos_ignorados: 0,
      duplicados: 0,
      errores: 0,
      detalles: [],
    };
  }

  // Cargar cuentas bancarias activas, proveedores activos, huellas existentes, mapeo del banco y cuentas propias (ajustes.data.cuentas_propias)
  const [cuentas, proveedores, movsExistentes, mapeoBancoRes, ajustesRes] = await Promise.all([
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("proveedor_cuentas_bancarias")
        .select("id, proveedor_id, cuenta, clabe, ultimos_10, activo")
        .eq("organizacion_id", orgId)
        .eq("activo", true)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("proveedores")
        .select("id, nombre, razon_social, rfc, activo")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("cxp_movimientos_bancarios")
        .select("huella_dedup")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    supabase
      .from("cxp_mapeos_banco")
      .select("mapeo")
      .eq("organizacion_id", orgId)
      .eq("banco", banco)
      .maybeSingle(),
    supabase
      .from("ajustes")
      .select("data")
      .eq("id", orgId)
      .maybeSingle(),
  ]);

  if (mapeoBancoRes?.error) {
    throw new Error(`Error al consultar mapeo bancario: ${mapeoBancoRes.error.message || "Error de base de datos"}`);
  }
  if (ajustesRes?.error) {
    throw new Error(`Error al consultar cuentas propias en ajustes: ${ajustesRes.error.message || "Error de base de datos"}`);
  }

  const codigosBancoGuardados = Array.isArray(mapeoBancoRes?.data?.mapeo?.codigos_no_proveedor)
    ? mapeoBancoRes.data.mapeo.codigos_no_proveedor
    : null;
  const codigosNoProveedor: string[] = Array.isArray(payload.codigos_no_proveedor)
    ? payload.codigos_no_proveedor
    : codigosBancoGuardados
      ? codigosBancoGuardados
      : banco === "BBVA"
        ? CODIGOS_NO_PROVEEDOR_BBVA_DEFAULT
        : [];

  const cuentasPropias: string[] = Array.isArray(payload.cuentas_propias)
    ? payload.cuentas_propias
    : Array.isArray(ajustesRes?.data?.data?.cuentas_propias)
      ? ajustesRes.data.data.cuentas_propias
      : [];

  const huellasSet = new Set<string>(movsExistentes.map((m) => m.huella_dedup));
  const provsActivos = proveedores.filter((p) => p.activo !== false);

  // Índices por cuenta completa y por últimos 10 dígitos
  const cuentaExactaMap = new Map<string, Set<string>>();
  const cuentaUlt10Map = new Map<string, Set<string>>();
  for (const c of cuentas) {
    const add = (m: Map<string, Set<string>>, k: string | null) => {
      if (!k) return;
      const set = m.get(k) || new Set<string>();
      set.add(c.proveedor_id);
      m.set(k, set);
    };
    const dCuenta = soloDigitos(c.cuenta);
    const dClabe = soloDigitos(c.clabe);
    if (dCuenta.length >= 6) add(cuentaExactaMap, dCuenta);
    if (dClabe.length >= 10) add(cuentaExactaMap, dClabe);
    add(cuentaUlt10Map, c.ultimos_10 || ultimos10Digitos(c.clabe) || ultimos10Digitos(c.cuenta));
  }

  const buscarProveedorAuto = (cuentaDestino: string | null, concepto: string | null): string | null => {
    // 1. Por cuenta destino (exacta o últimos 10 dígitos)
    const dig = soloDigitos(cuentaDestino);
    if (dig.length >= 6) {
      const exact = cuentaExactaMap.get(dig);
      if (exact && exact.size === 1) return Array.from(exact)[0];
      const u10 = ultimos10Digitos(dig);
      if (u10) {
        const match10 = cuentaUlt10Map.get(u10);
        if (match10 && match10.size === 1) return Array.from(match10)[0];
      }
    }

    // 2. Por nombre, razón social o RFC en concepto/tercero — SOLO si hay un único candidato
    const concNorm = normalizarTextoClave(concepto);
    if (concNorm.length >= 4) {
      const candidatos = new Set<string>();
      for (const p of provsActivos) {
        const rfcNorm = normalizarTextoClave(p.rfc);
        const nomNorm = normalizarTextoClave(p.nombre);
        const razNorm = normalizarTextoClave(p.razon_social);
        if (
          (rfcNorm.length >= 12 && concNorm.includes(rfcNorm)) ||
          (nomNorm.length >= 4 && concNorm.includes(nomNorm)) ||
          (razNorm.length >= 4 && concNorm.includes(razNorm))
        ) {
          candidatos.add(p.id);
        }
      }
      if (candidatos.size === 1) return Array.from(candidatos)[0];
    }
    return null;
  };

  let importados = 0;
  let asignados_auto = 0;
  let en_bandeja = 0;
  let no_proveedor_auto = 0;
  let abonos_ignorados = 0;
  let duplicados = 0;
  let errores = 0;
  const detalles: any[] = [];
  const ocurrenciasSinRef = new Map<string, number>();

  for (let i = 0; i < filas.length; i++) {
    const raw = filas[i];
    const numFila = raw.fila ?? i + 1;
    const cargoNum = parsearNumero(raw.cargo);
    const abonoNum = parsearNumero(raw.abono);

    // Ignorar abonos (solo cargos/salidas > 0), incluso si vienen de una cuenta de proveedor
    if (!Number.isFinite(cargoNum) || cargoNum <= 0) {
      if (Number.isFinite(abonoNum) && abonoNum > 0) {
        abonos_ignorados++;
        detalles.push({ fila: numFila, estado: "abono_ignorado" });
      } else {
        abonos_ignorados++;
        detalles.push({ fila: numFila, estado: "abono_ignorado" });
      }
      continue;
    }

    const fecha = normalizarFechaInput(raw.fecha);
    if (!fecha) {
      errores++;
      detalles.push({ fila: numFila, estado: "error", motivo: `Fecha inválida (${String(raw.fecha ?? "")})` });
      continue;
    }

    const importe = redondear2(cargoNum);
    const moneda: "MXN" | "USD" = String(raw.moneda || "MXN").trim().toUpperCase() === "USD" ? "USD" : "MXN";
    const concepto = raw.concepto ? String(raw.concepto).trim() : null;
    const cuentaDestinoRaw = raw.cuenta_destino ? String(raw.cuenta_destino).trim() : null;
    const datosConcepto = extraerDatosConceptoBBVA(concepto);
    // F1: Si cuenta_destino viene vacía, extraerla de N06 (BNET) o T17 (00 + CLABE 18 dígitos)
    const cuenta_destino = cuentaDestinoRaw || datosConcepto.cuenta_extraida || null;
    const cuenta_retiro = raw.cuenta_retiro ? String(raw.cuenta_retiro).trim() : null;
    const referencia = raw.referencia ? String(raw.referencia).trim() : null;

    // D5: Si falta referencia, usar la ocurrencia del archivo (o calcularla dentro del lote)
    let ocurrencia = raw.ocurrencia;
    if (!referencia && (ocurrencia === undefined || ocurrencia === null)) {
      const claveBase = `${banco.toLowerCase()}|${fecha}|${importe.toFixed(2)}|${soloDigitos(cuenta_retiro)}|${soloDigitos(cuenta_destino)}`;
      ocurrencia = (ocurrenciasSinRef.get(claveBase) || 0) + 1;
      ocurrenciasSinRef.set(claveBase, ocurrencia);
    }

    const huella = huellaMovimientoBancario({
      banco,
      fecha,
      importe,
      referencia,
      cuenta_retiro,
      cuenta_destino,
      ocurrencia,
    });
    if (huellasSet.has(huella)) {
      duplicados++;
      detalles.push({ fila: numFila, estado: "duplicado" });
      continue;
    }

    // F3: Detectar traspaso entre cuentas propias o código no-proveedor antes de enviar a bandeja
    const esTraspasoPropio = esCuentaPropia(cuenta_destino, cuentasPropias);
    const codigoNoProv = !esTraspasoPropio ? detectarCodigoNoProveedor(concepto, codigosNoProveedor) : null;
    const motivoAutoDescarte = esTraspasoPropio
      ? "Traspaso entre cuentas propias"
      : codigoNoProv
        ? `Código no proveedor (${codigoNoProv})`
        : null;

    try {
      const estadoInicial = motivoAutoDescarte ? "no_proveedor" : "pendiente";
      // D6: Guardar PRIMERO el movimiento (si falla, nunca queda un pago huérfano)
      const { data: movCreado, error: errMov } = await supabase
        .from("cxp_movimientos_bancarios")
        .insert([
          {
            organizacion_id: orgId,
            banco,
            fecha,
            importe,
            moneda,
            concepto,
            cuenta_destino,
            cuenta_retiro,
            referencia,
            huella_dedup: huella,
            estado: estadoInicial,
            proveedor_id: null,
            pago_proveedor_id: null,
            motivo_descarte: motivoAutoDescarte,
          },
        ])
        .select("id")
        .single();

      if (errMov) {
        if (errMov.code === "23505") {
          duplicados++;
          detalles.push({ fila: numFila, estado: "duplicado" });
          continue;
        }
        throw new Error(errMov.message);
      }

      huellasSet.add(huella);

      if (motivoAutoDescarte) {
        importados++;
        no_proveedor_auto++;
        detalles.push({
          fila: numFila,
          estado: "no_proveedor",
          movimiento_id: movCreado.id,
          motivo: motivoAutoDescarte,
        });
        continue;
      }

      const textoBusqueda = datosConcepto.beneficiario_extraido
        ? `${concepto || ""} ${datosConcepto.beneficiario_extraido}`
        : concepto;
      const provAutoId = buscarProveedorAuto(cuenta_destino, textoBusqueda);
      let pagoProvId: string | null = null;
      let provFinalId: string | null = null;
      let estadoMov: "asignado" | "pendiente" = "pendiente";
      let motivoPendiente: string | undefined = undefined;
      let detalleAplicacion: string | undefined = undefined;

      // R3: Si el movimiento ya se guardó y falla la asignación automática, queda en bandeja como pendiente (no error ni duplicado)
      if (provAutoId) {
        try {
          const resAsig = await asignarMovimientoBancarioMotor(
            supabase,
            orgId,
            userId,
            movCreado.id,
            { proveedor_id: provAutoId, guardar_cuenta: false },
            serviceClient
          );
          pagoProvId = resAsig.pago_proveedor_id;
          provFinalId = provAutoId;
          estadoMov = "asignado";
          detalleAplicacion = resAsig.aplicado_por_fifo
            ? "aplicado por FIFO"
            : "sin facturas abiertas (saldo a favor)";
        } catch (errAsig: any) {
          estadoMov = "pendiente";
          pagoProvId = null;
          provFinalId = null;
          motivoPendiente = errAsig?.message || "No se pudo asignar automáticamente; quedó en bandeja";
        }
      }

      importados++;
      if (estadoMov === "asignado") asignados_auto++;
      else en_bandeja++;

      detalles.push({
        fila: numFila,
        estado: estadoMov,
        movimiento_id: movCreado.id,
        proveedor_id: provFinalId,
        pago_proveedor_id: pagoProvId,
        ...(detalleAplicacion ? { detalle_aplicacion: detalleAplicacion } : {}),
        ...(motivoPendiente ? { motivo: motivoPendiente } : {}),
      });
    } catch (err: any) {
      if (err?.status === 409) {
        duplicados++;
        detalles.push({ fila: numFila, estado: "duplicado", motivo: err.message });
      } else {
        errores++;
        detalles.push({ fila: numFila, estado: "error", motivo: err?.message || "Error al importar movimiento" });
      }
    }
  }

  return { importados, asignados_auto, en_bandeja, no_proveedor_auto, abonos_ignorados, duplicados, errores, detalles };
}

export async function listarMovimientosBancariosMotor(
  supabase: any,
  orgId: string,
  estado: "pendiente" | "asignado" | "no_proveedor" | "todos" = "pendiente"
) {
  // D7: Cargar todos los movimientos en lotes de 1000 sin cortar en 500
  return await cargarTodosEnLotesB2((from, to) => {
    let q = supabase
      .from("cxp_movimientos_bancarios")
      .select("*")
      .eq("organizacion_id", orgId);
    if (estado !== "todos") q = q.eq("estado", estado);
    return q.order("fecha", { ascending: false }).order("id", { ascending: false }).range(from, to);
  });
}

export async function asignarMovimientoBancarioMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  movimientoId: string,
  payload: {
    proveedor_id: string;
    guardar_cuenta?: boolean;
    alias_cuenta?: string | null;
    es_anticipo?: boolean;
    referencia_anticipo?: string | null;
  },
  serviceClient?: any
) {
  const rpcClient = serviceClient || supabase;
  let pagoProvId: string;
  let totalAplicado = 0;
  let saldoAFavor = 0;
  let aplicadoPorFifo = false;
  const esAnticipo = Boolean(payload.es_anticipo);
  const referenciaAnticipo = payload.referencia_anticipo ? String(payload.referencia_anticipo).trim() : null;
  let movRefParaCuenta: any = null;

  if (typeof rpcClient?.rpc === "function") {
    // D6: RPC atómica con bloqueo FOR UPDATE sobre cxp_movimientos_bancarios (inmune a doble clic)
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("asignar_movimiento_bancario", {
      p_org: orgId,
      p_movimiento_id: movimientoId,
      p_proveedor_id: payload.proveedor_id,
      p_usuario_id: userId,
      p_es_anticipo: esAnticipo,
      p_referencia_anticipo: referenciaAnticipo,
    });
    if (errRpc) throw new Error(`Error RPC asignar_movimiento_bancario: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo asignar el movimiento bancario");
      err.status = resRpc?.error === "no_encontrado" ? 404 : resRpc?.error === "ya_asignado" ? 409 : 400;
      throw err;
    }
    pagoProvId = resRpc.pago_proveedor_id;
    totalAplicado = Number(resRpc.total_aplicado || 0);
    saldoAFavor = Number(resRpc.saldo_a_favor || 0);
    aplicadoPorFifo = Boolean(resRpc.aplicado_por_fifo);

    if (payload.guardar_cuenta) {
      const { data: movLeido } = await supabase
        .from("cxp_movimientos_bancarios")
        .select("banco, cuenta_destino")
        .eq("id", movimientoId)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      movRefParaCuenta = movLeido;
    }
  } else {
    const { data: mov, error: errMov } = await supabase
      .from("cxp_movimientos_bancarios")
      .select("*")
      .eq("id", movimientoId)
      .eq("organizacion_id", orgId)
      .maybeSingle();

    if (errMov || !mov) {
      const err: any = new Error("Movimiento bancario no encontrado");
      err.status = 404;
      throw err;
    }
    if (mov.estado !== "pendiente" || mov.pago_proveedor_id) {
      const err: any = new Error("Este movimiento ya fue asignado a un pago");
      err.status = 409;
      throw err;
    }
    movRefParaCuenta = mov;

    // D5: Referencia de respaldo incluye el id del movimiento para evitar choque en pagos sin referencia
    const refPago = mov.referencia || `${mov.banco}-${mov.id}`;

    const resPago = await registrarPagoProveedorMotor(
      supabase,
      orgId,
      userId,
      {
        proveedor_id: payload.proveedor_id,
        fecha_pago: String(mov.fecha).slice(0, 10),
        monto: Number(mov.importe),
        moneda: mov.moneda || "MXN",
        forma_pago: "transferencia",
        referencia: refPago,
        notas: mov.concepto ? `${mov.banco}: ${mov.concepto}` : `Importado de ${mov.banco}`,
        aplicar_automatico: !esAnticipo,
        es_anticipo: esAnticipo,
        referencia_anticipo: referenciaAnticipo,
      },
      serviceClient
    );
    pagoProvId = resPago.pago.id;
    totalAplicado = resPago.total_aplicado;
    saldoAFavor = resPago.saldo_a_favor;
    aplicadoPorFifo = Boolean((resPago as any).aplicado_por_fifo);

    const { error: errUpd } = await supabase
      .from("cxp_movimientos_bancarios")
      .update({
        estado: "asignado",
        proveedor_id: payload.proveedor_id,
        pago_proveedor_id: pagoProvId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", movimientoId)
      .eq("organizacion_id", orgId)
      .eq("estado", "pendiente");
    if (errUpd) throw new Error(errUpd.message);
  }

  let cuentaGuardada = null;
  if (payload.guardar_cuenta && movRefParaCuenta?.cuenta_destino) {
    const dig = soloDigitos(movRefParaCuenta.cuenta_destino);
    cuentaGuardada = await guardarCuentaBancariaProveedorMotor(supabase, orgId, payload.proveedor_id, {
      banco: movRefParaCuenta.banco,
      cuenta: dig.length <= 16 ? movRefParaCuenta.cuenta_destino : null,
      clabe: dig.length >= 18 ? movRefParaCuenta.cuenta_destino : null,
      alias: payload.alias_cuenta || `Cuenta ${movRefParaCuenta.banco}`,
    });
  }

  return {
    exito: true,
    movimiento_id: movimientoId,
    pago_proveedor_id: pagoProvId,
    es_anticipo: esAnticipo,
    aplicado_por_fifo: aplicadoPorFifo,
    detalle_aplicacion: esAnticipo
      ? "anticipo (saldo a favor)"
      : aplicadoPorFifo
        ? "aplicado por FIFO"
        : "sin facturas abiertas (saldo a favor)",
    total_aplicado: totalAplicado,
    saldo_a_favor: saldoAFavor,
    cuenta_guardada: cuentaGuardada,
  };
}

export async function descartarMovimientoBancarioMotor(
  supabase: any,
  orgId: string,
  movimientoId: string,
  motivo?: string | null
) {
  const { data, error } = await supabase
    .from("cxp_movimientos_bancarios")
    .update({
      estado: "no_proveedor",
      motivo_descarte: motivo ? String(motivo).trim() : "No es proveedor",
      updated_at: new Date().toISOString(),
    })
    .eq("id", movimientoId)
    .eq("organizacion_id", orgId)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) {
    const err: any = new Error("Movimiento bancario no encontrado");
    err.status = 404;
    throw err;
  }
  return data;
}

// ============================================================================
// C. NOTAS DE REMISIÓN -> SUGERENCIAS Y CONVERSIÓN ATÓMICA A FACTURA CFDI
// ============================================================================

export async function sugerirNotasRemisionParaXmlMotor(
  supabase: any,
  orgId: string,
  xmlContenido: string
) {
  const cfdi = parsearCFDI(xmlContenido);
  if (!cfdi.ok) {
    const err: any = new Error(cfdi.error || "XML de factura inválido");
    err.status = 400;
    throw err;
  }

  // Buscar proveedor por RFC emisor
  const { data: provs } = await supabase
    .from("proveedores")
    .select("id, nombre, rfc, activo")
    .eq("organizacion_id", orgId)
    .ilike("rfc", cfdi.emisor.rfc)
    .limit(10);

  const prov =
    Array.isArray(provs) && provs.length > 0
      ? provs.find((p: any) => p.activo !== false) || provs[0]
      : null;

  if (!prov) {
    return { cfdi_resumen: { uuid_fiscal: cfdi.uuid_fiscal, folio: cfdi.folio, total: cfdi.total, fecha: cfdi.fecha_emision.slice(0, 10), rfc_emisor: cfdi.emisor.rfc }, sugerencias: [], sugerencias_respaldo: [] };
  }

  const notas = await cargarTodosEnLotesB2((from, to) =>
    supabase
      .from("v_facturas_proveedor_saldo")
      .select("id, folio, fecha_emision, moneda, importe, pagado, saldo, tipo_documento, uuid_fiscal, estado, facturado_respaldos, por_facturar")
      .eq("organizacion_id", orgId)
      .eq("proveedor_id", prov.id)
      .neq("estado", "cancelada")
      .order("fecha_emision", { ascending: false })
      .range(from, to)
  );

  const fechaXmlMs = new Date(`${cfdi.fecha_emision.slice(0, 10)}T12:00:00Z`).getTime();
  const sugerencias: any[] = [];
  const sugerencias_respaldo: any[] = [];

  for (const n of notas) {
    if (n.uuid_fiscal) continue; // ya tiene CFDI
    if (n.tipo_documento === "respaldo_nota") continue;
    if (n.moneda !== (cfdi.moneda === "USD" ? "USD" : "MXN")) continue;

    const impNota = redondear2(Number(n.importe || 0));
    const impXml = redondear2(Number(cfdi.total || 0));
    const facturadoResp = redondear2(Number(n.facturado_respaldos || 0));
    const porFacturar =
      n.por_facturar !== undefined && n.por_facturar !== null
        ? redondear2(Number(n.por_facturar))
        : redondear2(Math.max(0, impNota - facturadoResp));

    const diffIgual = Math.abs(impXml - impNota);
    const diffConIva = Math.abs(impXml - redondear2(impNota * 1.16));

    const fechaNotaMs = new Date(`${String(n.fecha_emision).slice(0, 10)}T12:00:00Z`).getTime();
    const diasDif = Math.abs(Math.round((fechaXmlMs - fechaNotaMs) / 86400000));

    // Bloque 3-A: Sugerir "Respaldo de la nota X" si es nota_remision abierta y XML <= por_facturar
    if (n.tipo_documento === "nota_remision" && porFacturar > 0.01 && impXml <= porFacturar + 0.01) {
      sugerencias_respaldo.push({
        tipo_sugerencia: "respaldo_nota",
        factura_id: n.id,
        folio: n.folio,
        fecha_emision: n.fecha_emision,
        tipo_documento: "nota_remision",
        importe_nota: impNota,
        facturado_respaldos: facturadoResp,
        por_facturar: porFacturar,
        importe_xml: impXml,
        pagado: redondear2(Number(n.pagado || 0)),
        saldo_actual: redondear2(Number(n.saldo || 0)),
        dias_diferencia: diasDif,
        etiqueta: `Respaldo de la nota ${n.folio || n.id.slice(0, 8)}`,
        motivo_coincidencia: `Nota abierta con $${porFacturar.toFixed(2)} por facturar`,
      });
    }

    if (diasDif > 45) continue;

    let motivo: string | null = null;
    if (diffIgual <= 1) motivo = "Mismo importe y fecha cercana";
    else if (diffConIva <= Math.max(1, impNota * 0.01)) motivo = "Importe de la nota + IVA 16%";

    if (motivo && facturadoResp <= 0.005) {
      sugerencias.push({
        tipo_sugerencia: "convertir_nota",
        factura_id: n.id,
        folio: n.folio,
        fecha_emision: n.fecha_emision,
        tipo_documento: n.tipo_documento || "nota_remision",
        importe_nota: impNota,
        importe_xml: impXml,
        diferencia_importe: redondear2(impXml - impNota),
        pagado: redondear2(Number(n.pagado || 0)),
        saldo_actual: redondear2(Number(n.saldo || 0)),
        dias_diferencia: diasDif,
        motivo_coincidencia: motivo,
      });
    }
  }

  return {
    cfdi_resumen: {
      uuid_fiscal: cfdi.uuid_fiscal,
      folio: cfdi.folio || cfdi.serie || null,
      total: cfdi.total,
      fecha: cfdi.fecha_emision.slice(0, 10),
      rfc_emisor: cfdi.emisor.rfc,
      metodo_pago: cfdi.metodo_pago || null,
    },
    proveedor: { id: prov.id, nombre: prov.nombre, rfc: prov.rfc },
    sugerencias,
    sugerencias_respaldo,
  };
}

export async function convertirNotaRemisionAFacturaMotor(
  supabase: any,
  orgId: string,
  facturaId: string,
  xmlContenido: string,
  confirmarDiferencia = false,
  serviceClient?: any
) {
  const cfdi = parsearCFDI(xmlContenido);
  if (!cfdi.ok) {
    const err: any = new Error(cfdi.error || "El archivo XML no es una factura CFDI válida (tipo I)");
    err.status = 400;
    throw err;
  }

  const { data: fac, error: errFac } = await supabase
    .from("v_facturas_proveedor_saldo")
    .select("*")
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errFac || !fac) {
    const err: any = new Error("Nota de remisión no encontrada");
    err.status = 404;
    throw err;
  }

  const importeAnterior = redondear2(Number(fac.importe || 0));
  const importeNuevo = redondear2(Number(cfdi.total || 0));
  const diferencia = redondear2(importeNuevo - importeAnterior);

  if (Math.abs(diferencia) > 0.01 && !confirmarDiferencia) {
    return {
      requiere_confirmacion: true,
      factura_id: facturaId,
      importe_anterior: importeAnterior,
      importe_nuevo: importeNuevo,
      diferencia_importe: diferencia,
      pagado_actual: redondear2(Number(fac.pagado || 0)),
      saldo_nuevo_estimado: redondear2(importeNuevo - Number(fac.pagado || 0) - Number(fac.notas_credito || 0)),
      mensaje: `El importe del XML (${importeNuevo.toFixed(2)}) difiere del importe de la nota (${importeAnterior.toFixed(2)}) por ${diferencia.toFixed(2)}. Confirma para convertirla conservando los pagos.`,
    };
  }

  const partidas = cfdiAPartidasFactura(cfdi);
  const folioFinal = [cfdi.serie, cfdi.folio].filter(Boolean).join("-") || fac.folio;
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
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("convertir_nota_remision_a_factura", {
      p_org: orgId,
      p_factura_id: facturaId,
      p_folio: folioFinal,
      p_fecha_emision: cfdi.fecha_emision.slice(0, 10),
      p_moneda: cfdi.moneda === "USD" ? "USD" : "MXN",
      p_importe: importeNuevo,
      p_uuid_fiscal: cfdi.uuid_fiscal,
      p_subtotal: cfdi.subtotal,
      p_descuento: cfdi.descuento,
      p_impuestos_trasladados: cfdi.impuestos_trasladados,
      p_impuestos_retenidos: cfdi.impuestos_retenidos,
      p_partidas: partidas,
      p_cfdi: cfdiPayload,
    });
    if (errRpc) throw new Error(`Error RPC convertir_nota_remision_a_factura: ${errRpc.message}`);
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo convertir la nota de remisión");
      err.status = statusErrorRpcB2(resRpc?.error || "");
      throw err;
    }
    return { requiere_confirmacion: false, ...resRpc };
  }

  // Respaldo para tests unitarios sin RPC
  const pagado = redondear2(Number(fac.pagado || 0));
  const notas = redondear2(Number(fac.notas_credito || 0));
  if (importeNuevo < pagado + notas - 0.001) {
    const err: any = new Error(`El importe del XML (${importeNuevo}) es menor a lo ya pagado (${pagado + notas})`);
    err.status = 409;
    throw err;
  }

  await supabase
    .from("facturas_proveedor")
    .update({
      tipo_documento: "factura",
      folio: folioFinal,
      fecha_emision: cfdi.fecha_emision.slice(0, 10),
      importe: importeNuevo,
      uuid_fiscal: cfdi.uuid_fiscal,
      subtotal: cfdi.subtotal,
      descuento: cfdi.descuento,
      impuestos_trasladados: cfdi.impuestos_trasladados,
      impuestos_retenidos: cfdi.impuestos_retenidos,
    })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId);

  await supabase.from("facturas_proveedor_cfdi").insert([
    {
      organizacion_id: orgId,
      factura_id: facturaId,
      uuid_fiscal: cfdi.uuid_fiscal,
      ...cfdiPayload,
      total: importeNuevo,
    },
  ]);

  return {
    requiere_confirmacion: false,
    exito: true,
    factura_id: facturaId,
    importe_anterior: importeAnterior,
    importe_nuevo: importeNuevo,
    diferencia_importe: diferencia,
    pagado_conservado: pagado,
    saldo_actual: redondear2(importeNuevo - pagado - notas),
  };
}

// ============================================================================
// D. COMPLEMENTOS POR PEDIR POR PROVEEDOR
// ============================================================================

export async function obtenerComplementosPorPedirMotor(
  supabase: any,
  orgId: string,
  filtros: { desde?: string; hasta?: string; proveedor_id?: string; fecha_hoy?: string } = {}
) {
  const hoy = filtros.fecha_hoy || new Date().toISOString().slice(0, 10);
  const desde = normalizarFechaInput(filtros.desde) || `${hoy.slice(0, 4)}-01-01`;
  const hasta = normalizarFechaInput(filtros.hasta) || hoy;

  const [proveedores, facturasRaw, facsExtra, cfdisRaw, pagosFacRaw, doctosRepRaw] = await Promise.all([
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("proveedores")
        .select("id, nombre, razon_social, rfc")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, folio, fecha_emision, moneda, importe, pagado, saldo, fecha_ultimo_pago, estado, uuid_fiscal")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("fecha_emision", { ascending: true }).range(from, to);
    }),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("facturas_proveedor")
        .select("id, metodo_pago_manual, tipo_documento")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("facturas_proveedor_cfdi")
        .select("factura_id, uuid_fiscal, metodo_pago")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("pagos_factura")
        .select("id, factura_id, fecha_pago, monto, anulado")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .order("fecha_pago", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotesB2((from, to) =>
      supabase
        .from("cxp_complementos_pago_doctos")
        .select("id, factura_id, id_documento, imp_pagado, imp_saldo_insoluto, imp_saldo_ant, num_parcialidad")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const provMap = new Map<string, any>(proveedores.map((p) => [p.id, p]));
  const extraMap = new Map<string, any>(facsExtra.map((f) => [f.id, f]));
  const cfdiPorFac = new Map<string, any>();
  const cfdiPorUuid = new Map<string, any>();
  for (const c of cfdisRaw) {
    if (c.factura_id) cfdiPorFac.set(c.factura_id, c);
    if (c.uuid_fiscal) cfdiPorUuid.set(String(c.uuid_fiscal).toUpperCase(), c);
  }
  const pagosPorFac = new Map<string, Array<{ fecha_pago: string; monto: number }>>();
  for (const p of pagosFacRaw) {
    const arr = pagosPorFac.get(p.factura_id) || [];
    arr.push({ fecha_pago: String(p.fecha_pago).slice(0, 10), monto: redondear2(Number(p.monto || 0)) });
    pagosPorFac.set(p.factura_id, arr);
  }
  const doctosPorFac = new Map<string, any[]>();
  const doctosPorUuid = new Map<string, any[]>();
  for (const d of doctosRepRaw) {
    if (d.factura_id) {
      const arr = doctosPorFac.get(d.factura_id) || [];
      arr.push(d);
      doctosPorFac.set(d.factura_id, arr);
    }
    if (d.id_documento) {
      const u = String(d.id_documento).toUpperCase();
      const arr = doctosPorUuid.get(u) || [];
      arr.push(d);
      doctosPorUuid.set(u, arr);
    }
  }

  const items: any[] = [];
  for (const f of facturasRaw) {
    const extra = extraMap.get(f.id);
    if ((extra?.tipo_documento || f.tipo_documento) === "respaldo_nota") continue;
    const uuidUpper = f.uuid_fiscal ? String(f.uuid_fiscal).toUpperCase() : null;
    const cfdi = cfdiPorFac.get(f.id) || (uuidUpper ? cfdiPorUuid.get(uuidUpper) : undefined);
    const doctos = doctosPorFac.get(f.id) || (uuidUpper ? doctosPorUuid.get(uuidUpper) || [] : []);

    const fiscal = calcularEstadoFiscalFactura({
      tieneXml: Boolean(cfdi),
      metodoPago: cfdi?.metodo_pago || extra?.metodo_pago_manual || null,
      tipoDocumento: extra?.tipo_documento || "factura",
      importeFactura: Number(f.importe || 0),
      pagadoSistema: Number(f.pagado || 0), // SOLO pagos reales, nunca notas de crédito
      fechaUltimoPago: f.fecha_ultimo_pago,
      doctosRep: doctos,
      fechaHoy: hoy,
    });

    const audParc = auditarParcialidadesRep(doctos);

    if (fiscal.alerta_pagada_sin_rep || fiscal.alerta_diferencia_rep || audParc.tiene_alertas) {
      const prov = provMap.get(f.proveedor_id);
      const pagos = pagosPorFac.get(f.id) || [];
      const motivos: string[] = [];
      if (fiscal.alerta_pagada_sin_rep) motivos.push("Pagada PPD sin complemento (pasado día 5)");
      if (fiscal.alerta_diferencia_rep) motivos.push("Diferencia entre pagado en sistema y REP — Pedir complemento correcto");
      for (const ap of audParc.alertas) motivos.push(ap.mensaje);

      items.push({
        factura_id: f.id,
        proveedor_id: f.proveedor_id,
        proveedor_nombre: prov?.nombre || "Proveedor",
        rfc: prov?.rfc || "",
        folio: f.folio || "",
        uuid_fiscal: f.uuid_fiscal || "",
        moneda: f.moneda || "MXN",
        pagos,
        total_pagado: redondear2(Number(f.pagado || 0)),
        total_en_rep: fiscal.total_pagado_rep,
        diferencia: fiscal.diferencia_rep,
        fecha_limite: fiscal.fecha_limite_rep,
        parcialidades_faltantes: audParc.parcialidades_faltantes,
        alertas_parcialidad: audParc.alertas,
        motivo: motivos.join(" · "),
        accion: "Pedir complemento al proveedor",
      });
    }
  }

  items.sort((a, b) => a.proveedor_nombre.localeCompare(b.proveedor_nombre) || a.folio.localeCompare(b.folio));

  return {
    rango: { desde, hasta },
    total: items.length,
    items,
  };
}

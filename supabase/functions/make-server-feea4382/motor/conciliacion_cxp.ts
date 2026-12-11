import { validarSeguridadXML } from "./cfdi_parser.ts";
import { auditarParcialidadesRep, emparejarPagosRepConPagos } from "./conciliacion_cxp_bloque3.ts";

// ── UTILIDADES GENERALES ──

export function redondear2(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

export function fechaHoyMexicoISO(ahora: Date = new Date()): string {
  // Zona horaria estándar de México (UTC-6) sin depender de locales de Intl
  const mx = new Date(ahora.getTime() - 6 * 60 * 60 * 1000);
  const y = mx.getUTCFullYear();
  const m = String(mx.getUTCMonth() + 1).padStart(2, "0");
  const d = String(mx.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export type PeriodoRapidoCxp =
  | "1d"
  | "3d"
  | "1s"
  | "15d"
  | "1m"
  | "3m"
  | "6m"
  | "1a"
  | "todo"
  | "rango";

const CLAVES_PERIODO_VALIDAS = new Set<string>([
  "1d",
  "3d",
  "1s",
  "15d",
  "1m",
  "3m",
  "6m",
  "1a",
  "todo",
  "rango",
]);

function sumarDiasISO(fechaISO: string, deltaDias: number): string {
  const [y, m, d] = fechaISO.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDias));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function restarMesesMasUnDiaISO(fechaISO: string, meses: number): string {
  const [y, m, d] = fechaISO.split("-").map(Number);
  const totalMeses = y * 12 + (m - 1) - meses;
  const targetY = Math.floor(totalMeses / 12);
  const targetM = ((totalMeses % 12) + 12) % 12; // 0..11
  const ultimoDiaMes = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
  const diaClamped = Math.min(d, ultimoDiaMes);
  const base = `${targetY}-${String(targetM + 1).padStart(2, "0")}-${String(diaClamped).padStart(2, "0")}`;
  return sumarDiasISO(base, 1);
}

/**
 * Calcula el rango [desde, hasta] (YYYY-MM-DD) para un periodo rápido en America/Mexico_City,
 * contando hacia atrás desde `hoy` e incluyendo `hoy`.
 */
export function rangoDePeriodo(
  clave: PeriodoRapidoCxp | string,
  hoyInput?: string,
  fechaMasAntigua?: string | null
): { desde: string; hasta: string; clave: PeriodoRapidoCxp } {
  const hoy = normalizarFechaInput(hoyInput) || fechaHoyMexicoISO();
  const c = (CLAVES_PERIODO_VALIDAS.has(String(clave || "").toLowerCase())
    ? String(clave).toLowerCase()
    : "1m") as PeriodoRapidoCxp;

  switch (c) {
    case "1d":
      return { desde: hoy, hasta: hoy, clave: c };
    case "3d":
      return { desde: sumarDiasISO(hoy, -2), hasta: hoy, clave: c };
    case "1s":
      return { desde: sumarDiasISO(hoy, -6), hasta: hoy, clave: c };
    case "15d":
      return { desde: sumarDiasISO(hoy, -14), hasta: hoy, clave: c };
    case "1m":
      return { desde: restarMesesMasUnDiaISO(hoy, 1), hasta: hoy, clave: c };
    case "3m":
      return { desde: restarMesesMasUnDiaISO(hoy, 3), hasta: hoy, clave: c };
    case "6m":
      return { desde: restarMesesMasUnDiaISO(hoy, 6), hasta: hoy, clave: c };
    case "1a":
      return { desde: restarMesesMasUnDiaISO(hoy, 12), hasta: hoy, clave: c };
    case "todo": {
      const antigua = normalizarFechaInput(fechaMasAntigua);
      const desdeTodo = antigua && antigua <= hoy ? antigua : hoy;
      return { desde: desdeTodo, hasta: hoy, clave: c };
    }
    case "rango":
    default:
      return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, clave: "rango" };
  }
}

async function obtenerFechaMasAntiguaOrg(
  supabase: any,
  orgId: string
): Promise<string | null> {
  const [facRes, pagoProvRes, pagoFacRes] = await Promise.all([
    supabase
      .from("facturas_proveedor")
      .select("fecha_emision")
      .eq("organizacion_id", orgId)
      .neq("estado", "cancelada")
      .order("fecha_emision", { ascending: true })
      .limit(1),
    supabase
      .from("cxp_pagos_proveedor")
      .select("fecha_pago")
      .eq("organizacion_id", orgId)
      .eq("anulado", false)
      .order("fecha_pago", { ascending: true })
      .limit(1),
    supabase
      .from("pagos_factura")
      .select("fecha_pago")
      .eq("organizacion_id", orgId)
      .eq("anulado", false)
      .order("fecha_pago", { ascending: true })
      .limit(1),
  ]);

  if (facRes.error) throw new Error(`Error consultando fecha mínima de facturas: ${facRes.error.message}`);
  if (pagoProvRes.error) throw new Error(`Error consultando fecha mínima de pagos: ${pagoProvRes.error.message}`);
  if (pagoFacRes.error) throw new Error(`Error consultando fecha mínima de pagos directos: ${pagoFacRes.error.message}`);

  const candidatas = [
    facRes.data?.[0]?.fecha_emision,
    pagoProvRes.data?.[0]?.fecha_pago,
    pagoFacRes.data?.[0]?.fecha_pago,
  ]
    .map((v) => normalizarFechaInput(v))
    .filter((v): v is string => Boolean(v))
    .sort();

  return candidatas[0] || null;
}

export function fechaLimiteRepDia5(fechaPagoISO: string): string {
  const m = String(fechaPagoISO || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  let anio = Number(m[1]);
  let mes = Number(m[2]) + 1;
  if (mes > 12) {
    mes = 1;
    anio += 1;
  }
  return `${anio}-${String(mes).padStart(2, "0")}-05`;
}

export function normalizarFechaInput(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Serial de Excel (base 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD (o ISO con T)
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  // DD/MM/YYYY o DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  return null;
}

export function normalizarTextoClave(raw: unknown): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function getAttr(tagSnippet: string, attrName: string): string | null {
  const regex = new RegExp(`\\b${attrName}\\s*=\\s*["']([^"']*)["']`, "i");
  const match = tagSnippet.match(regex);
  return match ? match[1].trim() : null;
}

function parseNum(val: string | null, def = 0): number {
  if (val === null || val === undefined || val === "") return def;
  const n = Number(String(val).replace(/,/g, ""));
  return Number.isFinite(n) ? n : def;
}

// ── A. PARSER DE COMPLEMENTOS DE PAGO (REP 2.0 y 1.0) ──

export interface DoctoRelacionadoREP {
  id_documento: string;
  serie: string | null;
  folio: string | null;
  moneda_dr: string;
  equivalencia_dr: number;
  num_parcialidad: number | null;
  imp_saldo_ant: number | null;
  imp_pagado: number;
  imp_saldo_insoluto: number | null;
}

export interface NodoPagoREP {
  fecha_pago: string;
  forma_pago_p: string;
  moneda_p: string;
  tipo_cambio_p: number;
  monto: number;
  num_operacion: string | null;
  doctos: DoctoRelacionadoREP[];
}

export interface REPParseado {
  ok: boolean;
  error?: string;
  version_cfdi: "3.3" | "4.0";
  version_pagos: "1.0" | "2.0";
  uuid_fiscal: string;
  fecha_emision: string;
  fecha_timbrado: string | null;
  serie: string | null;
  folio: string | null;
  emisor: { rfc: string; nombre: string };
  receptor: { rfc: string; nombre: string };
  pagos: NodoPagoREP[];
}

export function parsearComplementoPagoXML(
  xmlStr: string,
  rfcOrganizacionEsperado?: string | null
): REPParseado {
  const vacio = (error: string): REPParseado => ({
    ok: false,
    error,
    version_cfdi: "4.0",
    version_pagos: "2.0",
    uuid_fiscal: "",
    fecha_emision: "",
    fecha_timbrado: null,
    serie: null,
    folio: null,
    emisor: { rfc: "", nombre: "" },
    receptor: { rfc: "", nombre: "" },
    pagos: [],
  });

  try {
    validarSeguridadXML(xmlStr);
  } catch (err: any) {
    return vacio(err?.message || "XML inválido o inseguro");
  }

  const compMatch = xmlStr.match(/<(?:\w+:)?Comprobante\b([^>]*)/i);
  if (!compMatch) {
    return vacio("El archivo XML no contiene una etiqueta válida de Comprobante CFDI");
  }

  const compAttrs = compMatch[1];
  const versionRaw = getAttr(compAttrs, "Version") || getAttr(compAttrs, "version") || "";
  if (versionRaw !== "3.3" && versionRaw !== "4.0") {
    return vacio(`Versión de CFDI no soportada (${versionRaw || "desconocida"}). Se requiere 3.3 o 4.0`);
  }
  const version_cfdi = versionRaw as "3.3" | "4.0";

  const tipo = (getAttr(compAttrs, "TipoDeComprobante") || "").toUpperCase();
  if (tipo !== "P") {
    const etiqueta =
      tipo === "I"
        ? "Factura (tipo I). Súbela en el importador de facturas."
        : tipo === "E"
          ? "Nota de crédito / egreso (tipo E). Súbela en el importador de notas de crédito."
          : `tipo '${tipo || "desconocido"}'. Solo se admiten Complementos de Pago (TipoDeComprobante="P").`;
    return vacio(`Este comprobante es ${etiqueta}`);
  }

  const tfdMatch = xmlStr.match(/<(?:\w+:)?TimbreFiscalDigital\b([^>]*)/i);
  const uuid_fiscal = tfdMatch ? (getAttr(tfdMatch[1], "UUID") || "").toUpperCase() : "";
  const fecha_timbrado = tfdMatch ? getAttr(tfdMatch[1], "FechaTimbrado") : null;
  if (!uuid_fiscal) {
    return vacio("No se encontró el UUID fiscal en TimbreFiscalDigital");
  }

  const emisorMatch = xmlStr.match(/<(?:\w+:)?Emisor\b([^>]*)/i);
  const receptorMatch = xmlStr.match(/<(?:\w+:)?Receptor\b([^>]*)/i);
  const rfcEmisor = emisorMatch ? (getAttr(emisorMatch[1], "Rfc") || "").toUpperCase() : "";
  const nombreEmisor = emisorMatch ? getAttr(emisorMatch[1], "Nombre") || "PROVEEDOR" : "PROVEEDOR";
  const rfcReceptor = receptorMatch ? (getAttr(receptorMatch[1], "Rfc") || "").toUpperCase() : "";
  const nombreReceptor = receptorMatch ? getAttr(receptorMatch[1], "Nombre") || "" : "";

  if (!rfcEmisor) {
    return vacio("No se encontró el RFC del Emisor en el complemento de pago");
  }

  if (rfcOrganizacionEsperado && rfcOrganizacionEsperado.trim()) {
    const esperado = rfcOrganizacionEsperado.trim().toUpperCase();
    if (rfcReceptor !== esperado) {
      return vacio(
        `El complemento pertenece al receptor '${rfcReceptor || "sin RFC"}' y no a la organización (${esperado}).`
      );
    }
  }

  // Detectar versión de complemento Pagos (2.0 o 1.0)
  const pagosRootMatch = xmlStr.match(/<(?:[\w-]+:)?Pagos\b([^>]*)/i);
  if (!pagosRootMatch) {
    return vacio("El XML tipo P no contiene el nodo de complemento Pagos (pago20:Pagos o pago10:Pagos)");
  }
  const versionPagosRaw = getAttr(pagosRootMatch[1], "Version") || (version_cfdi === "4.0" ? "2.0" : "1.0");
  if (versionPagosRaw !== "2.0" && versionPagosRaw !== "1.0") {
    return vacio(`Versión de complemento Pagos no soportada (${versionPagosRaw}). Se admite 2.0 y 1.0`);
  }
  const version_pagos = versionPagosRaw as "1.0" | "2.0";

  // Extraer cada bloque <pago20:Pago ...>...</pago20:Pago> (o pago10:Pago)
  const pagoRegex = /<(?:[\w-]+:)?Pago\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?Pago>/gi;
  const pagos: NodoPagoREP[] = [];
  let matchPago: RegExpExecArray | null;

  while ((matchPago = pagoRegex.exec(xmlStr)) !== null) {
    const pAttrs = matchPago[1];
    const pBody = matchPago[2];

    const fecha_pago = getAttr(pAttrs, "FechaPago") || getAttr(compAttrs, "Fecha") || "";
    const forma_pago_p = getAttr(pAttrs, "FormaDePagoP") || "99";
    const moneda_p = (getAttr(pAttrs, "MonedaP") || "MXN").toUpperCase();
    const tipo_cambio_p = parseNum(getAttr(pAttrs, "TipoCambioP"), 1);
    const monto = redondear2(parseNum(getAttr(pAttrs, "Monto"), 0));
    const num_operacion = getAttr(pAttrs, "NumOperacion");

    const doctoRegex = /<(?:[\w-]+:)?DoctoRelacionado\b([^>]*?)(?:\/>|>)/gi;
    const doctos: DoctoRelacionadoREP[] = [];
    let matchDoc: RegExpExecArray | null;

    while ((matchDoc = doctoRegex.exec(pBody)) !== null) {
      const dAttrs = matchDoc[1];
      const id_documento = (getAttr(dAttrs, "IdDocumento") || "").toUpperCase();
      if (!id_documento) continue;

      const eqRaw = getAttr(dAttrs, "EquivalenciaDR") ?? getAttr(dAttrs, "TipoCambioDR");
      const npRaw = getAttr(dAttrs, "NumParcialidad");
      const antRaw = getAttr(dAttrs, "ImpSaldoAnt");
      const pagRaw = getAttr(dAttrs, "ImpPagado");
      const insRaw = getAttr(dAttrs, "ImpSaldoInsoluto");

      doctos.push({
        id_documento,
        serie: getAttr(dAttrs, "Serie"),
        folio: getAttr(dAttrs, "Folio"),
        moneda_dr: (getAttr(dAttrs, "MonedaDR") || moneda_p || "MXN").toUpperCase(),
        equivalencia_dr: parseNum(eqRaw, 1),
        num_parcialidad: npRaw !== null ? Math.trunc(parseNum(npRaw, 1)) : null,
        imp_saldo_ant: antRaw !== null ? redondear2(parseNum(antRaw, 0)) : null,
        imp_pagado: redondear2(parseNum(pagRaw, 0)),
        imp_saldo_insoluto: insRaw !== null ? redondear2(parseNum(insRaw, 0)) : null,
      });
    }

    pagos.push({
      fecha_pago,
      forma_pago_p,
      moneda_p,
      tipo_cambio_p,
      monto,
      num_operacion,
      doctos,
    });
  }

  if (pagos.length === 0) {
    return vacio("El complemento de pago no contiene ningún nodo <Pago>");
  }

  const totalDoctos = pagos.reduce((acc, p) => acc + p.doctos.length, 0);
  if (totalDoctos === 0) {
    return vacio("El complemento de pago no contiene ningún nodo <DoctoRelacionado>");
  }

  return {
    ok: true,
    version_cfdi,
    version_pagos,
    uuid_fiscal,
    fecha_emision: getAttr(compAttrs, "Fecha") || fecha_timbrado || new Date().toISOString(),
    fecha_timbrado,
    serie: getAttr(compAttrs, "Serie"),
    folio: getAttr(compAttrs, "Folio"),
    emisor: { rfc: rfcEmisor, nombre: nombreEmisor },
    receptor: { rfc: rfcReceptor, nombre: nombreReceptor },
    pagos,
  };
}

// ── B. ESTADO FISCAL DE FACTURAS Y ALERTAS ──

export type EstadoFiscalFactura =
  | "pue"
  | "ppd_cerrada"
  | "ppd_parcial"
  | "ppd_sin_complemento"
  | "sin_xml"
  | "nota_sin_cfdi";

export interface EvaluacionFiscalFactura {
  metodo_pago: "PUE" | "PPD" | null;
  estado_fiscal: EstadoFiscalFactura;
  total_pagado_rep: number;
  saldo_insoluto_rep: number | null;
  num_complementos: number;
  alerta_pagada_sin_rep: boolean;
  fecha_limite_rep: string | null;
  diferencia_rep: number;
  alerta_diferencia_rep: boolean;
}

export function calcularEstadoFiscalFactura(params: {
  tieneXml: boolean;
  metodoPago: string | null | undefined;
  tipoDocumento?: "factura" | "nota_remision" | string | null;
  importeFactura: number;
  pagadoSistema: number;
  fechaUltimoPago: string | null | undefined;
  doctosRep: Array<{
    imp_pagado: number;
    imp_saldo_insoluto: number | null;
    num_parcialidad?: number | null;
  }>;
  fechaHoy?: string;
}): EvaluacionFiscalFactura {
  const fechaHoy = params.fechaHoy || fechaHoyMexicoISO();
  const metodoRaw = (params.metodoPago || "").trim().toUpperCase();
  const metodo: "PUE" | "PPD" | null =
    metodoRaw === "PUE" ? "PUE" : metodoRaw === "PPD" ? "PPD" : null;
  const esNotaRemisionSinXml = !params.tieneXml && params.tipoDocumento === "nota_remision";

  const doctos = Array.isArray(params.doctosRep) ? params.doctosRep : [];
  const total_pagado_rep = redondear2(doctos.reduce((acc, d) => acc + Number(d.imp_pagado || 0), 0));

  let saldo_insoluto_rep: number | null = null;
  if (doctos.length > 0) {
    const conSaldo = doctos.filter(
      (d) => d.imp_saldo_insoluto !== null && d.imp_saldo_insoluto !== undefined && Number.isFinite(Number(d.imp_saldo_insoluto))
    );
    if (conSaldo.length > 0) {
      saldo_insoluto_rep = redondear2(
        Math.min(...conSaldo.map((d) => Number(d.imp_saldo_insoluto)))
      );
    }
  }

  let estado_fiscal: EstadoFiscalFactura;
  if (esNotaRemisionSinXml) {
    estado_fiscal = "nota_sin_cfdi";
  } else if (!metodo) {
    estado_fiscal = "sin_xml";
  } else if (metodo === "PUE") {
    estado_fiscal = "pue";
  } else {
    // PPD
    if (doctos.length === 0) {
      estado_fiscal = "ppd_sin_complemento";
    } else if (saldo_insoluto_rep !== null && saldo_insoluto_rep <= 0.01) {
      estado_fiscal = "ppd_cerrada";
    } else {
      estado_fiscal = "ppd_parcial";
    }
  }

  const importe = redondear2(params.importeFactura);
  const pagado = redondear2(params.pagadoSistema);
  const estaPagadaEnSistema = importe > 0 && pagado >= importe - 0.01;

  const fecha_limite_rep =
    params.fechaUltimoPago ? fechaLimiteRepDia5(params.fechaUltimoPago) || null : null;

  const alerta_pagada_sin_rep =
    !esNotaRemisionSinXml &&
    estado_fiscal === "ppd_sin_complemento" &&
    estaPagadaEnSistema &&
    Boolean(fecha_limite_rep) &&
    fechaHoy > (fecha_limite_rep as string);

  const diferencia_rep = redondear2(pagado - total_pagado_rep);
  const alerta_diferencia_rep =
    !esNotaRemisionSinXml &&
    metodo === "PPD" &&
    doctos.length > 0 &&
    Math.abs(diferencia_rep) > 0.05;

  return {
    metodo_pago: metodo,
    estado_fiscal,
    total_pagado_rep,
    saldo_insoluto_rep,
    num_complementos: doctos.length,
    alerta_pagada_sin_rep,
    fecha_limite_rep,
    diferencia_rep,
    alerta_diferencia_rep,
  };
}

// ── C. APLICACIÓN AUTOMÁTICA FIFO DE PAGOS AL PROVEEDOR ──

export interface FacturaAbiertaFIFO {
  id: string;
  folio?: string;
  fecha_vencimiento: string;
  fecha_emision: string;
  saldo: number;
}

export function calcularAplicacionAutomaticaFIFO(
  montoPago: number,
  facturasAbiertas: FacturaAbiertaFIFO[]
): {
  aplicaciones: Array<{ factura_id: string; monto: number }>;
  total_aplicado: number;
  saldo_a_favor: number;
} {
  let restante = redondear2(montoPago);
  if (restante <= 0) {
    return { aplicaciones: [], total_aplicado: 0, saldo_a_favor: 0 };
  }

  const ordenadas = [...facturasAbiertas]
    .filter((f) => Number(f.saldo || 0) > 0.005)
    .sort((a, b) => {
      const cmpV = String(a.fecha_vencimiento || "").localeCompare(String(b.fecha_vencimiento || ""));
      if (cmpV !== 0) return cmpV;
      const cmpE = String(a.fecha_emision || "").localeCompare(String(b.fecha_emision || ""));
      if (cmpE !== 0) return cmpE;
      return String(a.id).localeCompare(String(b.id));
    });

  const aplicaciones: Array<{ factura_id: string; monto: number }> = [];
  let total_aplicado = 0;

  for (const fac of ordenadas) {
    if (restante <= 0.005) break;
    const saldoFac = redondear2(fac.saldo);
    const aAplicar = redondear2(Math.min(restante, saldoFac));
    if (aAplicar > 0) {
      aplicaciones.push({ factura_id: fac.id, monto: aAplicar });
      total_aplicado = redondear2(total_aplicado + aAplicar);
      restante = redondear2(restante - aAplicar);
    }
  }

  return {
    aplicaciones,
    total_aplicado,
    saldo_a_favor: redondear2(Math.max(0, restante)),
  };
}

// ── HELPERS DE CARGA EN LOTES (>1000 FILAS) ──

export async function cargarTodosEnLotes(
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

// ── D. PAGOS AL PROVEEDOR (SIN FACTURA OBLIGATORIA) ──

export interface RegistrarPagoProveedorInput {
  proveedor_id: string;
  fecha_pago: string;
  monto: number;
  moneda?: "MXN" | "USD";
  tipo_cambio?: number | null;
  forma_pago?: string;
  referencia?: string | null;
  notas?: string | null;
  aplicaciones?: Array<{ factura_id: string; monto: number }> | null;
  aplicar_automatico?: boolean;
  es_anticipo?: boolean;
  referencia_anticipo?: string | null;
  recibido_por?: string | null;
}

function statusErrorRpcCxP(codigo: string): number {
  switch (codigo) {
    case "no_encontrado":
    case "proveedor_no_encontrado":
    case "factura_no_encontrada":
      return 404;
    case "duplicado":
    case "ya_anulado":
    case "excede_saldo":
    case "excede_saldo_partida":
    case "cancelada":
    case "es_respaldo_nota":
      return 409;
    case "monto_invalido":
    case "fecha_invalida":
    case "moneda_invalida":
    case "tipo_cambio_requerido":
    case "aplicacion_invalida":
    case "aplicaciones_invalidas":
    case "excede_monto_pago":
    case "proveedor_distinto":
    case "moneda_distinta":
    case "motivo_requerido":
    case "efectivo_requiere_folio":
    case "efectivo_requiere_recibido_por":
      return 400;
    default:
      return 500;
  }
}

export async function registrarPagoProveedorMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  payload: RegistrarPagoProveedorInput,
  serviceClient?: any
) {
  if (!payload?.proveedor_id) {
    const err: any = new Error("El proveedor es obligatorio");
    err.status = 400;
    throw err;
  }

  const fecha_pago = normalizarFechaInput(payload.fecha_pago);
  if (!fecha_pago) {
    const err: any = new Error("La fecha de pago es obligatoria y debe ser válida (YYYY-MM-DD)");
    err.status = 400;
    throw err;
  }

  const monto = redondear2(Number(payload.monto));
  if (!Number.isFinite(monto) || monto <= 0) {
    const err: any = new Error("El monto del pago debe ser mayor a 0");
    err.status = 400;
    throw err;
  }

  const moneda = (payload.moneda || "MXN").toUpperCase() === "USD" ? "USD" : "MXN";
  const forma_pago = String(payload.forma_pago || "transferencia").trim() || "transferencia";
  const referencia = payload.referencia ? String(payload.referencia).trim() : null;
  const notas = payload.notas ? String(payload.notas).trim() : null;
  const es_anticipo = Boolean(payload.es_anticipo);
  const referencia_anticipo = payload.referencia_anticipo ? String(payload.referencia_anticipo).trim() : null;
  const recibido_por = payload.recibido_por ? String(payload.recibido_por).trim() : null;
  const tipo_cambio =
    payload.tipo_cambio !== undefined && payload.tipo_cambio !== null && String(payload.tipo_cambio) !== ""
      ? Number(payload.tipo_cambio)
      : null;

  if (forma_pago.toLowerCase() === "efectivo") {
    if (!referencia) {
      const err: any = new Error("Para pagos en efectivo el folio del recibo es obligatorio");
      err.status = 400;
      throw err;
    }
    if (!recibido_por) {
      const err: any = new Error("Para pagos en efectivo debes indicar quién recibió el dinero");
      err.status = 400;
      throw err;
    }
  }

  if (tipo_cambio !== null && (!Number.isFinite(tipo_cambio) || tipo_cambio <= 0)) {
    const err: any = new Error("El tipo de cambio debe ser mayor a 0");
    err.status = 400;
    throw err;
  }

  if (moneda === "USD" && (tipo_cambio === null || tipo_cambio <= 0)) {
    const err: any = new Error("El tipo de cambio es obligatorio para pagos en dólares");
    err.status = 400;
    throw err;
  }

  // Camino principal (producción y Postgres): RPC SQL transaccional que reusa registrar_pago_factura
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const appsParam = !es_anticipo && Array.isArray(payload.aplicaciones)
      ? payload.aplicaciones
          .filter((a) => a && a.factura_id && Number(a.monto) > 0)
          .map((a) => ({ factura_id: a.factura_id, monto: redondear2(Number(a.monto)) }))
      : null;

    const { data: resRpc, error: errRpc } = await rpcClient.rpc("registrar_pago_proveedor", {
      p_org: orgId,
      p_proveedor_id: payload.proveedor_id,
      p_fecha: fecha_pago,
      p_monto: monto,
      p_moneda: moneda,
      p_tipo_cambio: moneda === "USD" ? tipo_cambio : null,
      p_forma_pago: forma_pago,
      p_referencia: referencia,
      p_notas: notas,
      p_aplicaciones: appsParam,
      p_aplicar_fifo: es_anticipo ? false : Array.isArray(payload.aplicaciones) ? false : payload.aplicar_automatico !== false,
      p_usuario_id: userId,
      p_es_anticipo: es_anticipo,
      p_referencia_anticipo: referencia_anticipo,
      p_recibido_por: recibido_por,
    });

    if (errRpc) {
      throw new Error(`Error RPC registrar_pago_proveedor: ${errRpc.message}`);
    }
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo registrar el pago al proveedor");
      err.status = statusErrorRpcCxP(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }

    const { data: pagoLeido } = await supabase
      .from("cxp_pagos_proveedor")
      .select("*")
      .eq("id", resRpc.pago_proveedor_id)
      .eq("organizacion_id", orgId)
      .maybeSingle();

    return {
      pago: pagoLeido || {
        id: resRpc.pago_proveedor_id,
        organizacion_id: orgId,
        proveedor_id: payload.proveedor_id,
        fecha_pago,
        monto: Number(resRpc.monto ?? monto),
        moneda,
        tipo_cambio: moneda === "USD" ? tipo_cambio : null,
        forma_pago,
        referencia,
        notas,
        es_anticipo,
        referencia_anticipo,
        recibido_por,
        anulado: false,
      },
      aplicaciones: Array.isArray(resRpc.aplicaciones) ? resRpc.aplicaciones : [],
      aplicado_por_fifo: Boolean(resRpc.aplicado_por_fifo),
      total_aplicado: redondear2(Number(resRpc.monto_aplicado || 0)),
      saldo_a_favor: redondear2(Number(resRpc.saldo_a_favor || 0)),
    };
  }

  // Respaldo solo para clientes simulados de pruebas unitarias sin soporte RPC
  // Verificar que el proveedor pertenece a la organización
  const { data: prov, error: errProv } = await supabase
    .from("proveedores")
    .select("id, nombre")
    .eq("id", payload.proveedor_id)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errProv || !prov) {
    const err: any = new Error("Proveedor no encontrado en la organización");
    err.status = 404;
    throw err;
  }

  // Cargar facturas abiertas del proveedor y moneda para validar o repartir FIFO (excluir respaldo_nota)
  const facturasAbiertasRaw = await cargarTodosEnLotes((from, to) =>
    supabase
      .from("v_facturas_proveedor_saldo")
      .select("id, folio, fecha_vencimiento, fecha_emision, moneda, estado, importe, pagado, saldo, tipo_documento")
      .eq("organizacion_id", orgId)
      .eq("proveedor_id", payload.proveedor_id)
      .eq("moneda", moneda)
      .neq("estado", "cancelada")
      .order("fecha_vencimiento", { ascending: true })
      .order("fecha_emision", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  );
  const facturasAbiertas = facturasAbiertasRaw.filter((f: any) => f.tipo_documento !== "respaldo_nota");

  let aplicacionesFinales: Array<{ factura_id: string; monto: number }> = [];
  let total_aplicado = 0;
  let saldo_a_favor = monto;
  let aplicado_por_fifo = false;

  if (!es_anticipo && Array.isArray(payload.aplicaciones)) {
    // Aplicación manual explícita (puede ser [] para dejar 100% como saldo a favor)
    const facMap = new Map<string, any>();
    for (const f of facturasAbiertas) facMap.set(f.id, f);

    const acumuladoPorFactura = new Map<string, number>();
    for (const app of payload.aplicaciones) {
      const m = redondear2(Number(app.monto));
      if (!app.factura_id || !Number.isFinite(m) || m <= 0) continue;
      const fac = facMap.get(app.factura_id);
      if (!fac) {
        const err: any = new Error(`La factura ${app.factura_id} no está abierta o no pertenece a este proveedor/moneda (${moneda})`);
        err.status = 400;
        throw err;
      }
      const prev = acumuladoPorFactura.get(app.factura_id) || 0;
      const nuevo = redondear2(prev + m);
      if (nuevo > redondear2(fac.saldo) + 0.01) {
        const err: any = new Error(`El monto aplicado (${nuevo}) excede el saldo de la factura ${fac.folio || fac.id} (${fac.saldo})`);
        err.status = 400;
        throw err;
      }
      acumuladoPorFactura.set(app.factura_id, nuevo);
    }

    for (const [factura_id, m] of acumuladoPorFactura.entries()) {
      aplicacionesFinales.push({ factura_id, monto: m });
      total_aplicado = redondear2(total_aplicado + m);
    }

    if (total_aplicado > monto + 0.01) {
      const err: any = new Error(`La suma aplicada (${total_aplicado}) excede el monto del pago (${monto})`);
      err.status = 400;
      throw err;
    }
    saldo_a_favor = redondear2(Math.max(0, monto - total_aplicado));
  } else if (!es_anticipo && payload.aplicar_automatico !== false) {
    const fifo = calcularAplicacionAutomaticaFIFO(
      monto,
      facturasAbiertas.map((f) => ({
        id: f.id,
        folio: f.folio,
        fecha_vencimiento: f.fecha_vencimiento,
        fecha_emision: f.fecha_emision,
        saldo: Number(f.saldo || 0),
      }))
    );
    aplicacionesFinales = fifo.aplicaciones;
    total_aplicado = fifo.total_aplicado;
    saldo_a_favor = fifo.saldo_a_favor;
    aplicado_por_fifo = aplicacionesFinales.length > 0;
  }

  // Insertar pago al proveedor
  const { data: pagoCreado, error: errInsert } = await supabase
    .from("cxp_pagos_proveedor")
    .insert([
      {
        organizacion_id: orgId,
        proveedor_id: payload.proveedor_id,
        fecha_pago,
        monto,
        moneda,
        tipo_cambio,
        forma_pago,
        referencia,
        notas,
        es_anticipo,
        referencia_anticipo,
        recibido_por,
        usuario_id: userId,
      },
    ])
    .select("*")
    .single();

  if (errInsert) {
    if (errInsert.code === "23505") {
      const err: any = new Error("Ya existe un pago vigente con el mismo proveedor, fecha, monto y referencia");
      err.status = 409;
      throw err;
    }
    throw new Error(`Error al registrar pago al proveedor: ${errInsert.message}`);
  }

  // Insertar aplicaciones en pagos_factura ligadas por pago_proveedor_id
  const aplicacionesGuardadas: any[] = [];
  if (aplicacionesFinales.length > 0) {
    const filasPagosFactura = aplicacionesFinales.map((ap) => ({
      organizacion_id: orgId,
      factura_id: ap.factura_id,
      pago_proveedor_id: pagoCreado.id,
      fecha_pago,
      monto: ap.monto,
      tipo_cambio,
      metodo_pago: forma_pago,
      referencia,
      notas,
      anulado: false,
    }));

    const { data: appsData, error: errApps } = await supabase
      .from("pagos_factura")
      .insert(filasPagosFactura)
      .select("*");

    if (errApps) {
      // Revertir el pago maestro si falló insertar aplicaciones
      await supabase
        .from("cxp_pagos_proveedor")
        .update({ anulado: true, anulado_motivo: "Error al insertar aplicaciones", anulado_at: new Date().toISOString() })
        .eq("id", pagoCreado.id);
      throw new Error(`Error al aplicar pago a facturas: ${errApps.message}`);
    }
    if (Array.isArray(appsData)) aplicacionesGuardadas.push(...appsData);
  }

  return {
    pago: pagoCreado,
    aplicaciones: aplicacionesGuardadas,
    aplicado_por_fifo,
    total_aplicado,
    saldo_a_favor,
  };
}

export async function reaplicarPagoProveedorMotor(
  supabase: any,
  orgId: string,
  pagoId: string,
  aplicaciones: Array<{ factura_id: string; monto: number }>,
  serviceClient?: any,
  tipoCambio?: number | null
) {
  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const appsParam = (Array.isArray(aplicaciones) ? aplicaciones : [])
      .filter((a) => a && a.factura_id && Number(a.monto) > 0)
      .map((a) => ({ factura_id: a.factura_id, monto: redondear2(Number(a.monto)) }));

    const { data: resRpc, error: errRpc } = await rpcClient.rpc("reaplicar_pago_proveedor", {
      p_org: orgId,
      p_pago_proveedor_id: pagoId,
      p_aplicaciones: appsParam,
      p_tipo_cambio: tipoCambio ?? null,
    });

    if (errRpc) {
      throw new Error(`Error RPC reaplicar_pago_proveedor: ${errRpc.message}`);
    }
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo re-aplicar el pago al proveedor");
      err.status = statusErrorRpcCxP(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }

    const { data: pagoLeido } = await supabase
      .from("cxp_pagos_proveedor")
      .select("*")
      .eq("id", pagoId)
      .eq("organizacion_id", orgId)
      .maybeSingle();

    return {
      pago: pagoLeido || { id: pagoId, monto: Number(resRpc.monto || 0), moneda: resRpc.moneda || "MXN" },
      aplicaciones: Array.isArray(resRpc.aplicaciones) ? resRpc.aplicaciones : [],
      total_aplicado: redondear2(Number(resRpc.monto_aplicado || 0)),
      saldo_a_favor: redondear2(Number(resRpc.saldo_a_favor || 0)),
    };
  }

  const { data: pago, error: errPago } = await supabase
    .from("cxp_pagos_proveedor")
    .select("*")
    .eq("id", pagoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errPago || !pago) {
    const err: any = new Error("Pago al proveedor no encontrado");
    err.status = 404;
    throw err;
  }
  if (pago.anulado) {
    const err: any = new Error("No se puede cambiar la aplicación de un pago anulado");
    err.status = 409;
    throw err;
  }

  // Obtener aplicaciones vigentes actuales de este pago para calcular el saldo disponible real de cada factura
  const { data: appsPrevias } = await supabase
    .from("pagos_factura")
    .select("id, factura_id, monto")
    .eq("organizacion_id", orgId)
    .eq("pago_proveedor_id", pagoId)
    .eq("anulado", false);

  const prevPorFactura = new Map<string, number>();
  for (const ap of appsPrevias || []) {
    prevPorFactura.set(ap.factura_id, redondear2((prevPorFactura.get(ap.factura_id) || 0) + Number(ap.monto || 0)));
  }

  // Cargar facturas no canceladas de este proveedor y moneda
  const facturasProv = await cargarTodosEnLotes((from, to) =>
    supabase
      .from("v_facturas_proveedor_saldo")
      .select("id, folio, moneda, estado, importe, pagado, saldo")
      .eq("organizacion_id", orgId)
      .eq("proveedor_id", pago.proveedor_id)
      .eq("moneda", pago.moneda)
      .neq("estado", "cancelada")
      .order("id", { ascending: true })
      .range(from, to)
  );

  const facMap = new Map<string, any>();
  for (const f of facturasProv) facMap.set(f.id, f);

  const montoPago = redondear2(Number(pago.monto));
  const nuevasPorFactura = new Map<string, number>();
  let totalAplicado = 0;

  for (const ap of aplicaciones || []) {
    const m = redondear2(Number(ap.monto));
    if (!ap.factura_id || !Number.isFinite(m) || m <= 0) continue;
    const fac = facMap.get(ap.factura_id);
    if (!fac) {
      const err: any = new Error(`La factura ${ap.factura_id} no existe, está cancelada o no es del proveedor/moneda (${pago.moneda})`);
      err.status = 400;
      throw err;
    }
    const saldoSinEstePago = redondear2(Number(fac.saldo || 0) + (prevPorFactura.get(ap.factura_id) || 0));
    const acumulado = redondear2((nuevasPorFactura.get(ap.factura_id) || 0) + m);
    if (acumulado > saldoSinEstePago + 0.01) {
      const err: any = new Error(`El monto aplicado (${acumulado}) excede el saldo disponible (${saldoSinEstePago}) de la factura ${fac.folio || fac.id}`);
      err.status = 400;
      throw err;
    }
    nuevasPorFactura.set(ap.factura_id, acumulado);
  }

  for (const m of nuevasPorFactura.values()) {
    totalAplicado = redondear2(totalAplicado + m);
  }
  if (totalAplicado > montoPago + 0.01) {
    const err: any = new Error(`La suma aplicada (${totalAplicado}) excede el monto del pago (${montoPago})`);
    err.status = 400;
    throw err;
  }

  // Anular aplicaciones previas de este pago
  const ahoraIso = new Date().toISOString();
  if ((appsPrevias || []).length > 0) {
    const { error: errAnulPrev } = await supabase
      .from("pagos_factura")
      .update({
        anulado: true,
        anulado_motivo: "Reaplicación manual de pago al proveedor",
        anulado_at: ahoraIso,
      })
      .eq("organizacion_id", orgId)
      .eq("pago_proveedor_id", pagoId)
      .eq("anulado", false);
    if (errAnulPrev) throw new Error(`Error al actualizar aplicaciones previas: ${errAnulPrev.message}`);
  }

  // Insertar nuevas aplicaciones
  const nuevasInsert: any[] = [];
  if (nuevasPorFactura.size > 0) {
    const filas = Array.from(nuevasPorFactura.entries()).map(([factura_id, m]) => ({
      organizacion_id: orgId,
      factura_id,
      pago_proveedor_id: pagoId,
      fecha_pago: pago.fecha_pago,
      monto: m,
      tipo_cambio: pago.tipo_cambio,
      metodo_pago: pago.forma_pago,
      referencia: pago.referencia,
      notas: pago.notas,
      anulado: false,
    }));

    const { data: inserted, error: errIns } = await supabase
      .from("pagos_factura")
      .insert(filas)
      .select("*");
    if (errIns) throw new Error(`Error al guardar nueva aplicación: ${errIns.message}`);
    if (Array.isArray(inserted)) nuevasInsert.push(...inserted);
  }

  return {
    pago,
    aplicaciones: nuevasInsert,
    total_aplicado: totalAplicado,
    saldo_a_favor: redondear2(Math.max(0, montoPago - totalAplicado)),
  };
}

export async function anularPagoProveedorMotor(
  supabase: any,
  orgId: string,
  pagoId: string,
  motivo: string,
  serviceClient?: any
) {
  const motivoLimpio = String(motivo || "").trim();
  if (!motivoLimpio) {
    const err: any = new Error("El motivo de anulación es obligatorio");
    err.status = 400;
    throw err;
  }

  const rpcClient = serviceClient || supabase;
  if (typeof rpcClient?.rpc === "function") {
    const { data: resRpc, error: errRpc } = await rpcClient.rpc("anular_pago_proveedor", {
      p_org: orgId,
      p_pago_proveedor_id: pagoId,
      p_motivo: motivoLimpio,
    });

    if (errRpc) {
      throw new Error(`Error RPC anular_pago_proveedor: ${errRpc.message}`);
    }
    if (!resRpc || !resRpc.exito) {
      const err: any = new Error(resRpc?.mensaje || "No se pudo anular el pago al proveedor");
      err.status = statusErrorRpcCxP(resRpc?.error || "");
      err.code = resRpc?.error;
      throw err;
    }

    const { data: pagoAnulado } = await supabase
      .from("cxp_pagos_proveedor")
      .select("*")
      .eq("id", pagoId)
      .eq("organizacion_id", orgId)
      .maybeSingle();

    return {
      exito: true,
      pago: pagoAnulado || { id: pagoId, anulado: true, anulado_motivo: motivoLimpio },
      aplicaciones_anuladas: Number(resRpc.aplicaciones_anuladas || 0),
    };
  }

  const { data: pago, error: errPago } = await supabase
    .from("cxp_pagos_proveedor")
    .select("*")
    .eq("id", pagoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errPago || !pago) {
    const err: any = new Error("Pago al proveedor no encontrado");
    err.status = 404;
    throw err;
  }
  if (pago.anulado) {
    const err: any = new Error("El pago ya fue anulado previamente");
    err.status = 409;
    throw err;
  }

  const ahoraIso = new Date().toISOString();

  // Anular todas sus aplicaciones en pagos_factura
  const { data: appsAnuladas, error: errApps } = await supabase
    .from("pagos_factura")
    .update({
      anulado: true,
      anulado_motivo: `Pago al proveedor anulado: ${motivoLimpio}`,
      anulado_at: ahoraIso,
    })
    .eq("organizacion_id", orgId)
    .eq("pago_proveedor_id", pagoId)
    .eq("anulado", false)
    .select("id");

  if (errApps) {
    throw new Error(`Error al anular aplicaciones del pago: ${errApps.message}`);
  }

  const { data: pagoAnulado, error: errUpd } = await supabase
    .from("cxp_pagos_proveedor")
    .update({
      anulado: true,
      anulado_motivo: motivoLimpio,
      anulado_at: ahoraIso,
      updated_at: ahoraIso,
    })
    .eq("id", pagoId)
    .eq("organizacion_id", orgId)
    .select("*")
    .single();

  if (errUpd) {
    throw new Error(`Error al anular pago al proveedor: ${errUpd.message}`);
  }

  return {
    exito: true,
    pago: pagoAnulado,
    aplicaciones_anuladas: (appsAnuladas || []).length,
  };
}

// ── E. IMPORTACIÓN DE PAGOS DESDE EXCEL / CSV ──

export interface FilaImportacionPagoInput {
  fila?: number;
  proveedor?: string;
  rfc?: string;
  fecha?: unknown;
  monto?: unknown;
  moneda?: string;
  forma_pago?: string;
  referencia?: string;
  recibido_por?: string | null;
  notas?: string;
  tipo_cambio?: unknown;
}

export interface FilaPrevisualizacionPago {
  fila: number;
  estado: "valido" | "repetido" | "error";
  errores: string[];
  proveedor_id: string | null;
  proveedor_nombre: string | null;
  fecha_pago: string | null;
  monto: number | null;
  moneda: "MXN" | "USD";
  forma_pago: string;
  referencia: string | null;
  recibido_por: string | null;
  notas: string | null;
  tipo_cambio: number | null;
}

function claveDedupPago(proveedorId: string, fecha: string, monto: number, referencia: string | null): string {
  return `${proveedorId}|${fecha}|${redondear2(monto).toFixed(2)}|${String(referencia || "").trim().toLowerCase()}`;
}

export async function previsualizarImportacionPagosMotor(
  supabase: any,
  orgId: string,
  filas: FilaImportacionPagoInput[]
) {
  if (!Array.isArray(filas)) {
    const err: any = new Error("Se requiere un arreglo de filas para previsualizar");
    err.status = 400;
    throw err;
  }

  const proveedores = await cargarTodosEnLotes((from, to) =>
    supabase
      .from("proveedores")
      .select("id, nombre, razon_social, rfc")
      .eq("organizacion_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const provPorRfc = new Map<string, any>();
  const provPorNombre = new Map<string, any>();
  for (const p of proveedores) {
    if (p.rfc) provPorRfc.set(normalizarTextoClave(p.rfc), p);
    if (p.nombre) provPorNombre.set(normalizarTextoClave(p.nombre), p);
    if (p.razon_social) provPorNombre.set(normalizarTextoClave(p.razon_social), p);
  }

  const pagosExistentes = await cargarTodosEnLotes((from, to) =>
    supabase
      .from("cxp_pagos_proveedor")
      .select("proveedor_id, fecha_pago, monto, referencia")
      .eq("organizacion_id", orgId)
      .eq("anulado", false)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const existentesSet = new Set<string>();
  for (const p of pagosExistentes) {
    existentesSet.add(claveDedupPago(p.proveedor_id, String(p.fecha_pago).slice(0, 10), Number(p.monto), p.referencia));
  }

  const vistosEnArchivo = new Set<string>();
  const resultados: FilaPrevisualizacionPago[] = [];

  filas.forEach((raw, idx) => {
    const numFila = raw.fila ?? idx + 1;
    const errores: string[] = [];

    // Resolver proveedor por RFC o nombre
    const rfcBusq = normalizarTextoClave(raw.rfc);
    const nomBusq = normalizarTextoClave(raw.proveedor);
    const prov =
      (rfcBusq && provPorRfc.get(rfcBusq)) ||
      (nomBusq && provPorRfc.get(nomBusq)) ||
      (nomBusq && provPorNombre.get(nomBusq)) ||
      null;

    if (!prov) {
      errores.push(`Proveedor no encontrado (${raw.rfc || raw.proveedor || "vacío"})`);
    }

    const fecha_pago = normalizarFechaInput(raw.fecha);
    if (!fecha_pago) {
      errores.push(`Fecha inválida (${String(raw.fecha ?? "")})`);
    }

    const montoNum =
      typeof raw.monto === "number"
        ? raw.monto
        : Number(String(raw.monto ?? "").replace(/[$,\s]/g, ""));
    const monto = Number.isFinite(montoNum) ? redondear2(montoNum) : NaN;
    if (!Number.isFinite(monto) || monto <= 0) {
      errores.push(`Monto inválido (${String(raw.monto ?? "")}); debe ser mayor a 0`);
    }

    const monedaRaw = String(raw.moneda || "MXN").trim().toUpperCase();
    const moneda: "MXN" | "USD" = monedaRaw === "USD" || monedaRaw === "DLLS" || monedaRaw === "DOLARES" ? "USD" : "MXN";
    if (monedaRaw && !["MXN", "PESOS", "MN", "USD", "DLLS", "DOLARES"].includes(monedaRaw)) {
      errores.push(`Moneda no válida (${raw.moneda}); usa MXN o USD`);
    }

    const forma_pago = String(raw.forma_pago || "transferencia").trim() || "transferencia";
    const referencia = raw.referencia ? String(raw.referencia).trim() : null;
    const recibido_por = raw.recibido_por ? String(raw.recibido_por).trim() : null;
    const notas = raw.notas ? String(raw.notas).trim() : null;

    if (forma_pago.toLowerCase() === "efectivo") {
      if (!referencia) {
        errores.push("Para pagos en efectivo el folio del recibo es obligatorio");
      }
      if (!recibido_por) {
        errores.push("Para pagos en efectivo debes indicar quién recibió el dinero (columna Recibió)");
      }
    }

    const tcNum =
      raw.tipo_cambio !== undefined && raw.tipo_cambio !== null && String(raw.tipo_cambio).trim() !== ""
        ? Number(String(raw.tipo_cambio).replace(/,/g, ""))
        : null;
    const tipo_cambio = tcNum !== null && Number.isFinite(tcNum) && tcNum > 0 ? tcNum : null;
    if (moneda === "USD" && !tipo_cambio) {
      errores.push("El tipo de cambio es obligatorio para pagos en dólares");
    }

    let estado: "valido" | "repetido" | "error" = errores.length > 0 ? "error" : "valido";

    if (estado === "valido" && prov && fecha_pago && Number.isFinite(monto)) {
      const clave = claveDedupPago(prov.id, fecha_pago, monto, referencia);
      if (existentesSet.has(clave) || vistosEnArchivo.has(clave)) {
        estado = "repetido";
        errores.push("Renglón repetido (mismo proveedor, fecha, monto y referencia)");
      } else {
        vistosEnArchivo.add(clave);
      }
    }

    resultados.push({
      fila: numFila,
      estado,
      errores,
      proveedor_id: prov?.id || null,
      proveedor_nombre: prov?.nombre || raw.proveedor || raw.rfc || null,
      fecha_pago,
      monto: Number.isFinite(monto) ? monto : null,
      moneda,
      forma_pago,
      referencia,
      recibido_por,
      notas,
      tipo_cambio,
    });
  });

  return {
    total: resultados.length,
    validos: resultados.filter((r) => r.estado === "valido").length,
    repetidos: resultados.filter((r) => r.estado === "repetido").length,
    errores: resultados.filter((r) => r.estado === "error").length,
    filas: resultados,
  };
}

export async function importarPagosProveedorMotor(
  supabase: any,
  orgId: string,
  userId: string | null,
  filas: FilaImportacionPagoInput[],
  serviceClient?: any
) {
  const prev = await previsualizarImportacionPagosMotor(supabase, orgId, filas);
  let importados = 0;
  let repetidos = prev.repetidos;
  let errores = prev.errores;
  const detalles: Array<{ fila: number; estado: string; pago_id?: string; saldo_a_favor?: number; motivo?: string }> = [];

  // Ordenar válidos por fecha ascendente para que la aplicación FIFO respete cronología
  const ordenadas = [...prev.filas].sort((a, b) => {
    const fa = a.fecha_pago || "";
    const fb = b.fecha_pago || "";
    if (fa !== fb) return fa.localeCompare(fb);
    return a.fila - b.fila;
  });

  for (const f of ordenadas) {
    if (f.estado !== "valido" || !f.proveedor_id || !f.fecha_pago || !f.monto) {
      detalles.push({ fila: f.fila, estado: f.estado, motivo: f.errores.join("; ") });
      continue;
    }

    try {
      const res = await registrarPagoProveedorMotor(supabase, orgId, userId, {
        proveedor_id: f.proveedor_id,
        fecha_pago: f.fecha_pago,
        monto: f.monto,
        moneda: f.moneda,
        tipo_cambio: f.tipo_cambio,
        forma_pago: f.forma_pago,
        referencia: f.referencia,
        recibido_por: f.recibido_por,
        notas: f.notas,
        aplicar_automatico: true,
      }, serviceClient);
      importados++;
      detalles.push({
        fila: f.fila,
        estado: "importado",
        pago_id: res.pago.id,
        saldo_a_favor: res.saldo_a_favor,
      });
    } catch (err: any) {
      if (err?.status === 409) {
        repetidos++;
        detalles.push({ fila: f.fila, estado: "repetido", motivo: err.message });
      } else {
        errores++;
        detalles.push({ fila: f.fila, estado: "error", motivo: err?.message || "Error al guardar pago" });
      }
    }
  }

  return {
    importados,
    repetidos,
    errores,
    detalles,
  };
}

// ── F. IMPORTACIÓN DE COMPLEMENTOS DE PAGO (REP XML TIPO P) ──

export async function obtenerRfcOrganizacion(supabase: any, orgId: string): Promise<string | null> {
  // 1. Intentar desde ajustes.data.rfc
  try {
    const { data: aj } = await supabase
      .from("ajustes")
      .select("data")
      .eq("id", orgId)
      .maybeSingle();
    const rfcAj = aj?.data?.rfc || aj?.data?.rfc_empresa;
    if (typeof rfcAj === "string" && rfcAj.trim().length >= 12) {
      return rfcAj.trim().toUpperCase();
    }
  } catch {
    // Continuar con respaldo
  }

  // 2. Respaldo: RFC receptor registrado en facturas_proveedor_cfdi de la misma org
  try {
    const { data: cfdis } = await supabase
      .from("facturas_proveedor_cfdi")
      .select("rfc_receptor")
      .eq("organizacion_id", orgId)
      .limit(20);
    if (Array.isArray(cfdis) && cfdis.length > 0) {
      const conteo = new Map<string, number>();
      for (const c of cfdis) {
        const r = String(c?.rfc_receptor || "").trim().toUpperCase();
        if (r.length >= 12) conteo.set(r, (conteo.get(r) || 0) + 1);
      }
      let mejor: string | null = null;
      let max = 0;
      for (const [r, n] of conteo.entries()) {
        if (n > max) {
          max = n;
          mejor = r;
        }
      }
      if (mejor) return mejor;
    }
  } catch {
    // Sin respaldo
  }

  return null;
}

export async function importarComplementosPagoMotor(
  supabase: any,
  orgId: string,
  archivos: Array<{ nombre: string; contenido: string }>,
  rfcOrgOverride?: string | null,
  serviceClient?: any
) {
  if (!Array.isArray(archivos) || archivos.length === 0) {
    const err: any = new Error("Debes enviar al menos un archivo XML de complemento de pago");
    err.status = 400;
    throw err;
  }
  if (archivos.length > 100) {
    const err: any = new Error("Se permite un máximo de 100 complementos de pago por lote");
    err.status = 400;
    throw err;
  }

  const rfcOrg =
    rfcOrgOverride !== undefined
      ? rfcOrgOverride
      : await obtenerRfcOrganizacion(supabase, orgId);

  // D3: Si no se puede determinar el RFC de la organización, rechazar la importación
  if (!rfcOrg || String(rfcOrg).trim().length < 12) {
    const err: any = new Error("Captura el RFC de la empresa en Ajustes para importar complementos");
    err.status = 400;
    throw err;
  }

  const rfcOrgLimpio = String(rfcOrg).trim().toUpperCase();
  const rpcClient = serviceClient || supabase;

  let importados = 0;
  let duplicados = 0;
  let rechazados = 0;
  let doctos_amarrados = 0;
  let doctos_sin_factura = 0;

  const detalles: Array<{
    nombre: string;
    estado: "importado" | "duplicado" | "rechazado";
    uuid_fiscal?: string;
    complemento_id?: string;
    doctos_total?: number;
    doctos_amarrados?: number;
    doctos_sin_factura?: number;
    motivo?: string;
  }> = [];

  for (const arch of archivos) {
    const nombre = arch?.nombre || "complemento.xml";
    let uuidActual: string | undefined = undefined;
    let repCreadoIdRollback: string | null = null;

    try {
      const parsed = parsearComplementoPagoXML(arch?.contenido || "", rfcOrgLimpio);

      if (!parsed.ok) {
        rechazados++;
        detalles.push({
          nombre,
          estado: "rechazado",
          motivo: parsed.error || "Complemento inválido",
        });
        continue;
      }

      uuidActual = parsed.uuid_fiscal;

      // Verificar duplicado por UUID en la organización
      const { data: existente } = await supabase
        .from("cxp_complementos_pago")
        .select("id")
        .eq("organizacion_id", orgId)
        .eq("uuid_fiscal", parsed.uuid_fiscal)
        .maybeSingle();

      if (existente?.id) {
        duplicados++;
        detalles.push({
          nombre,
          estado: "duplicado",
          uuid_fiscal: parsed.uuid_fiscal,
          complemento_id: existente.id,
          motivo: "Este complemento de pago (UUID) ya fue importado anteriormente",
        });
        continue;
      }

      // Resolver proveedor por RFC emisor: si comparten RFC, prioriza el activo o el primero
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

      // Buscar todas las facturas por UUID de todos los DoctoRelacionado de este REP
      const uuidsDoctos = Array.from(
        new Set(parsed.pagos.flatMap((p) => p.doctos.map((d) => d.id_documento.toUpperCase())))
      );

      const facturaPorUuid = new Map<string, string>();
      if (uuidsDoctos.length > 0) {
        const { data: facsMatch } = await supabase
          .from("facturas_proveedor")
          .select("id, uuid_fiscal")
          .eq("organizacion_id", orgId)
          .in("uuid_fiscal", uuidsDoctos);

        for (const f of facsMatch || []) {
          if (f.uuid_fiscal) facturaPorUuid.set(String(f.uuid_fiscal).toUpperCase(), f.id);
        }

        const faltantes = uuidsDoctos.filter((u) => !facturaPorUuid.has(u));
        if (faltantes.length > 0) {
          const { data: cfdiMatch } = await supabase
            .from("facturas_proveedor_cfdi")
            .select("factura_id, uuid_fiscal")
            .eq("organizacion_id", orgId)
            .in("uuid_fiscal", faltantes);
          for (const c of cfdiMatch || []) {
            if (c.uuid_fiscal && c.factura_id) {
              facturaPorUuid.set(String(c.uuid_fiscal).toUpperCase(), c.factura_id);
            }
          }
        }
      }

      let docTotalArch = 0;
      let docAmarArch = 0;
      let docSinFacArch = 0;
      const pagosPayload = parsed.pagos.map((p) => ({
        fecha_pago: p.fecha_pago,
        forma_pago_p: p.forma_pago_p,
        moneda_p: p.moneda_p,
        tipo_cambio_p: p.tipo_cambio_p,
        monto: p.monto,
        num_operacion: p.num_operacion,
        doctos: p.doctos.map((d) => {
          const facId = facturaPorUuid.get(d.id_documento.toUpperCase()) || null;
          docTotalArch++;
          if (facId) docAmarArch++;
          else docSinFacArch++;
          return {
            factura_id: facId,
            id_documento: d.id_documento.toUpperCase(),
            serie: d.serie,
            folio: d.folio,
            moneda_dr: d.moneda_dr,
            equivalencia_dr: d.equivalencia_dr,
            num_parcialidad: d.num_parcialidad,
            imp_saldo_ant: d.imp_saldo_ant,
            imp_pagado: d.imp_pagado,
            imp_saldo_insoluto: d.imp_saldo_insoluto,
          };
        }),
      }));

      const cabeceraPayload = {
        proveedor_id: prov?.id || null,
        uuid_fiscal: parsed.uuid_fiscal,
        version_cfdi: parsed.version_cfdi,
        version_pagos: parsed.version_pagos,
        rfc_emisor: parsed.emisor.rfc,
        nombre_emisor: parsed.emisor.nombre,
        rfc_receptor: parsed.receptor.rfc,
        fecha_emision: parsed.fecha_emision,
        fecha_timbrado: parsed.fecha_timbrado,
        serie: parsed.serie,
        folio: parsed.folio,
        xml_contenido: arch.contenido,
      };

      let complementoIdGuardado: string | undefined;

      // D2: Guardado atómico todo-o-nada por archivo vía RPC en Postgres
      if (typeof rpcClient?.rpc === "function") {
        const { data: resRpc, error: errRpc } = await rpcClient.rpc("guardar_complemento_pago_rep", {
          p_org: orgId,
          p_cabecera: cabeceraPayload,
          p_pagos: pagosPayload,
        });
        if (errRpc) {
          throw new Error(`Error al guardar complemento: ${errRpc.message}`);
        }
        if (!resRpc || !resRpc.exito) {
          if (resRpc?.error === "duplicado") {
            duplicados++;
            detalles.push({
              nombre,
              estado: "duplicado",
              uuid_fiscal: parsed.uuid_fiscal,
              motivo: "Complemento duplicado",
            });
            continue;
          }
          throw new Error(resRpc?.mensaje || "Error al guardar complemento");
        }
        complementoIdGuardado = resRpc.complemento_id;
      } else {
        // Respaldo para clientes simulados sin RPC: limpia la cabecera si falla cualquier Pago o DoctoRelacionado
        const { data: repCreado, error: errRep } = await supabase
          .from("cxp_complementos_pago")
          .insert([{ organizacion_id: orgId, ...cabeceraPayload }])
          .select("id")
          .single();

        if (errRep) {
          if (errRep.code === "23505") {
            duplicados++;
            detalles.push({
              nombre,
              estado: "duplicado",
              uuid_fiscal: parsed.uuid_fiscal,
              motivo: "Complemento duplicado",
            });
            continue;
          }
          throw new Error(`Error al guardar complemento: ${errRep.message}`);
        }

        repCreadoIdRollback = repCreado.id;
        complementoIdGuardado = repCreado.id;

        for (const p of pagosPayload) {
          const { data: pagoRep, error: errPR } = await supabase
            .from("cxp_complementos_pago_pagos")
            .insert([
              {
                organizacion_id: orgId,
                complemento_id: repCreado.id,
                fecha_pago: p.fecha_pago,
                forma_pago_p: p.forma_pago_p,
                moneda_p: p.moneda_p,
                tipo_cambio_p: p.tipo_cambio_p,
                monto: p.monto,
                num_operacion: p.num_operacion,
              },
            ])
            .select("id")
            .single();

          if (errPR) {
            throw new Error(`Error al guardar nodo Pago del REP: ${errPR.message}`);
          }

          if (p.doctos.length > 0) {
            const doctosRows = p.doctos.map((d) => ({
              organizacion_id: orgId,
              complemento_id: repCreado.id,
              pago_rep_id: pagoRep.id,
              ...d,
            }));
            const { error: errDocs } = await supabase
              .from("cxp_complementos_pago_doctos")
              .insert(doctosRows);
            if (errDocs) {
              throw new Error(`Error al guardar DoctoRelacionado del REP: ${errDocs.message}`);
            }
          }
        }
        repCreadoIdRollback = null;
      }

      importados++;
      doctos_amarrados += docAmarArch;
      doctos_sin_factura += docSinFacArch;
      detalles.push({
        nombre,
        estado: "importado",
        uuid_fiscal: parsed.uuid_fiscal,
        complemento_id: complementoIdGuardado,
        doctos_total: docTotalArch,
        doctos_amarrados: docAmarArch,
        doctos_sin_factura: docSinFacArch,
      });
    } catch (errArch: any) {
      // Limpieza garantizada si quedó una cabecera parcial en modo sin RPC
      if (repCreadoIdRollback) {
        try {
          await supabase
            .from("cxp_complementos_pago_doctos")
            .delete()
            .eq("complemento_id", repCreadoIdRollback)
            .eq("organizacion_id", orgId);
          await supabase
            .from("cxp_complementos_pago_pagos")
            .delete()
            .eq("complemento_id", repCreadoIdRollback)
            .eq("organizacion_id", orgId);
          await supabase
            .from("cxp_complementos_pago")
            .delete()
            .eq("id", repCreadoIdRollback)
            .eq("organizacion_id", orgId);
        } catch {
          // Ignorar error secundario de limpieza
        }
      }
      rechazados++;
      detalles.push({
        nombre,
        estado: "rechazado",
        uuid_fiscal: uuidActual,
        motivo: errArch?.message || "Error al importar complemento",
      });
    }
  }

  return {
    importados,
    duplicados,
    rechazados,
    doctos_amarrados,
    doctos_sin_factura,
    detalles,
  };
}

// ── G. CONCILIACIÓN DE ENERO A LA FECHA (PROVEEDOR, MES, DETALLE Y ESTADO FISCAL) ──

export interface FiltrosConciliacionGeneral {
  desde?: string;
  hasta?: string;
  periodo?: PeriodoRapidoCxp | string;
  proveedor_id?: string;
  moneda?: "MXN" | "USD" | "todas";
  estado_fiscal?: string;
  busqueda?: string;
  page?: number;
  page_size?: number;
  exportar?: boolean;
  fecha_hoy?: string;
  serviceClient?: any;
}

export async function obtenerConciliacionGeneralMotor(
  supabase: any,
  orgId: string,
  filtros: FiltrosConciliacionGeneral = {}
) {
  const hoy = filtros.fecha_hoy || fechaHoyMexicoISO();
  const anioActual = hoy.slice(0, 4);
  const periodoRaw = filtros.periodo ? String(filtros.periodo).trim().toLowerCase() : "";
  const esPeriodoRapido =
    Boolean(periodoRaw) && periodoRaw !== "rango" && CLAVES_PERIODO_VALIDAS.has(periodoRaw);

  let desde: string;
  let hasta: string;
  let periodoAplicado: PeriodoRapidoCxp = esPeriodoRapido
    ? (periodoRaw as PeriodoRapidoCxp)
    : "rango";

  if (esPeriodoRapido) {
    const fechaMin =
      periodoAplicado === "todo" ? await obtenerFechaMasAntiguaOrg(supabase, orgId) : null;
    const r = rangoDePeriodo(periodoAplicado, hoy, fechaMin);
    desde = r.desde;
    hasta = r.hasta;
  } else {
    desde = normalizarFechaInput(filtros.desde) || `${anioActual}-01-01`;
    hasta = normalizarFechaInput(filtros.hasta) || hoy;
  }

  const monedaFiltro = filtros.moneda === "MXN" || filtros.moneda === "USD" ? filtros.moneda : "todas";
  const estadoFiscalFiltro = (filtros.estado_fiscal || "todos").trim().toLowerCase();
  const busquedaNorm = normalizarTextoClave(filtros.busqueda);
  const exportar = Boolean(filtros.exportar);
  const page = exportar ? 1 : Math.max(1, Number(filtros.page) || 1);
  const pageSize = exportar ? 100000 : Math.min(Math.max(1, Number(filtros.page_size) || 50), 200);
  const clientCompras = filtros.serviceClient || supabase;

  // 1. Cargar proveedores, facturas (en el rango, canceladas y anteriores), CFDIs, pagos al proveedor (en el rango y anteriores), pagos directos, notas de crédito (rango y anteriores), doctos REP, devoluciones pendientes y pedidos (compras_proveedor) en lotes de 1000
  const [
    proveedores,
    facturasRawAll,
    facturasCanceladasRaw,
    cfdisRaw,
    pagosProvRaw,
    pagosFacRaw,
    doctosRepRaw,
    facturasPreviasRawAll,
    pagosProvPreviosRaw,
    pagosFacPreviosRaw,
    notasCreditoRaw,
    notasCreditoPreviasRaw,
    devolucionesPendientesRaw,
    pedidosRaw,
  ] = await Promise.all([
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("proveedores")
        .select("id, nombre, razon_social, rfc, dias_credito")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, folio, fecha_emision, fecha_vencimiento, moneda, importe, pagado, notas_credito, saldo, fecha_ultimo_pago, estado, uuid_fiscal, tipo_documento, nota_remision_id, facturado_respaldos, pagado_sin_factura, por_facturar")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha_emision", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }),
    // Facturas canceladas emitidas en el periodo (no cuentan como compradas; salen aparte)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("facturas_proveedor")
        .select("id, proveedor_id, moneda, estado, tipo_documento")
        .eq("organizacion_id", orgId)
        .eq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("facturas_proveedor_cfdi")
        .select("factura_id, uuid_fiscal, metodo_pago")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_pagos_proveedor")
        .select("id, proveedor_id, fecha_pago, monto, moneda, forma_pago, referencia, es_anticipo, referencia_anticipo, anulado")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .gte("fecha_pago", desde)
        .lte("fecha_pago", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha_pago", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("pagos_factura")
        .select("id, factura_id, pago_proveedor_id, fecha_pago, monto, anulado, factura:facturas_proveedor(proveedor_id, moneda, estado)")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .gte("fecha_pago", desde)
        .lte("fecha_pago", hasta)
        .order("fecha_pago", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("cxp_complementos_pago_doctos")
        .select("id, complemento_id, factura_id, id_documento, imp_pagado, imp_saldo_insoluto, num_parcialidad, imp_saldo_ant")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    // D4: Facturas anteriores al inicio del rango (< desde)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, moneda, importe, estado, tipo_documento")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada")
        .lt("fecha_emision", desde);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // D4: Pagos al proveedor anteriores al inicio del rango (< desde)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_pagos_proveedor")
        .select("id, proveedor_id, monto, moneda, anulado")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .lt("fecha_pago", desde);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // D4: Pagos directos a factura anteriores al inicio del rango (< desde)
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("pagos_factura")
        .select("id, pago_proveedor_id, monto, anulado, factura:facturas_proveedor(proveedor_id, moneda, estado)")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .lt("fecha_pago", desde)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    // Bloque 2-A: Notas de crédito vigentes en el rango
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_notas_credito")
        .select("id, proveedor_id, fecha, importe, moneda, tipo, anulada")
        .eq("organizacion_id", orgId)
        .eq("anulada", false)
        .gte("fecha", desde)
        .lte("fecha", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }),
    // Bloque 2-A: Notas de crédito anteriores al rango (< desde) para saldo inicial
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_notas_credito")
        .select("id, proveedor_id, importe, moneda, anulada")
        .eq("organizacion_id", orgId)
        .eq("anulada", false)
        .lt("fecha", desde);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // Bloque 3-C: Devoluciones sin nota de crédito pendientes (propaga error siempre, nunca .catch(() => []))
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_devoluciones_proveedor")
        .select("id, proveedor_id, importe, estado")
        .eq("organizacion_id", orgId)
        .eq("estado", "pendiente");
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // Pedidos (órdenes de compra) del periodo por fecha de la orden
    cargarTodosEnLotes((from, to) => {
      let q = clientCompras
        .from("compras_proveedor")
        .select("id, folio, proveedor_id, estado, fecha")
        .eq("organizacion_id", orgId)
        .gte("fecha", `${desde}T00:00:00-06:00`)
        .lte("fecha", `${hasta}T23:59:59-06:00`);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("fecha", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }),
  ]);

  // Bloque 3-A: Excluir facturas tipo respaldo_nota de toda deuda, saldo e indicadores fiscales
  const facturasRaw = facturasRawAll.filter((f: any) => f.tipo_documento !== "respaldo_nota");
  const facturasPreviasRaw = facturasPreviasRawAll.filter((f: any) => f.tipo_documento !== "respaldo_nota");

  // También leer metodo_pago_manual de facturas_proveedor para las facturas en el rango
  const metodoManualPorFactura = new Map<string, string | null>();
  if (facturasRaw.length > 0) {
    const facsMetodo = await cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("facturas_proveedor")
        .select("id, metodo_pago_manual")
        .eq("organizacion_id", orgId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (filtros.proveedor_id) q = q.eq("proveedor_id", filtros.proveedor_id);
      return q.order("id", { ascending: true }).range(from, to);
    });
    for (const fm of facsMetodo) {
      if (fm.metodo_pago_manual) metodoManualPorFactura.set(fm.id, fm.metodo_pago_manual);
    }
  }

  // Indexar proveedores
  const provMap = new Map<string, any>();
  for (const p of proveedores) provMap.set(p.id, p);

  // Indexar CFDI por factura_id y por uuid_fiscal
  const cfdiPorFactura = new Map<string, { metodo_pago: string | null }>();
  const cfdiPorUuid = new Map<string, { metodo_pago: string | null }>();
  for (const c of cfdisRaw) {
    if (c.factura_id) cfdiPorFactura.set(c.factura_id, { metodo_pago: c.metodo_pago || null });
    if (c.uuid_fiscal) cfdiPorUuid.set(String(c.uuid_fiscal).toUpperCase(), { metodo_pago: c.metodo_pago || null });
  }

  // Indexar doctos REP por factura_id y por id_documento
  const doctosPorFactura = new Map<string, any[]>();
  const doctosPorUuid = new Map<string, any[]>();
  let reps_sin_factura = 0;
  for (const d of doctosRepRaw) {
    if (d.factura_id) {
      const arr = doctosPorFactura.get(d.factura_id) || [];
      arr.push(d);
      doctosPorFactura.set(d.factura_id, arr);
    } else {
      reps_sin_factura++;
    }
    if (d.id_documento) {
      const u = String(d.id_documento).toUpperCase();
      const arrU = doctosPorUuid.get(u) || [];
      arrU.push(d);
      doctosPorUuid.set(u, arrU);
    }
  }

  // Evaluar estado fiscal de cada factura
  const devPendPorProv = new Map<string, { count: number; importe: number }>();
  for (const d of devolucionesPendientesRaw) {
    const cur = devPendPorProv.get(d.proveedor_id) || { count: 0, importe: 0 };
    cur.count++;
    cur.importe = redondear2(cur.importe + Number(d.importe || 0));
    devPendPorProv.set(d.proveedor_id, cur);
  }

  const resumen_fiscal = {
    total_facturas: 0,
    pue: 0,
    ppd_cerrada: 0,
    ppd_parcial: 0,
    ppd_sin_complemento: 0,
    sin_xml: 0,
    nota_sin_cfdi: 0,
    alertas_pagada_sin_rep: 0,
    alertas_diferencia_rep: 0,
    reps_sin_factura,
    devoluciones_pendientes: devolucionesPendientesRaw.length,
    devoluciones_pendientes_importe: redondear2(
      devolucionesPendientesRaw.reduce((s: number, d: any) => s + Number(d.importe || 0), 0)
    ),
  };

  const facturasEvaluadas = facturasRaw.map((f) => {
    const uuidUpper = f.uuid_fiscal ? String(f.uuid_fiscal).toUpperCase() : null;
    const cfdiInfo = cfdiPorFactura.get(f.id) || (uuidUpper ? cfdiPorUuid.get(uuidUpper) : undefined);
    const tieneXml = Boolean(cfdiInfo);
    const metodoPago = cfdiInfo?.metodo_pago || metodoManualPorFactura.get(f.id) || null;
    const doctos =
      doctosPorFactura.get(f.id) ||
      (uuidUpper ? doctosPorUuid.get(uuidUpper) || [] : []);

    const fiscal = calcularEstadoFiscalFactura({
      tieneXml,
      metodoPago,
      tipoDocumento: f.tipo_documento || "factura",
      importeFactura: Number(f.importe || 0),
      pagadoSistema: Number(f.pagado || 0), // SOLO pagos reales, nunca notas de crédito
      fechaUltimoPago: f.fecha_ultimo_pago,
      doctosRep: doctos,
      fechaHoy: hoy,
    });

    resumen_fiscal.total_facturas++;
    resumen_fiscal[fiscal.estado_fiscal]++;
    if (fiscal.alerta_pagada_sin_rep) resumen_fiscal.alertas_pagada_sin_rep++;
    if (fiscal.alerta_diferencia_rep) resumen_fiscal.alertas_diferencia_rep++;

    const prov = provMap.get(f.proveedor_id);
    return {
      ...f,
      proveedor_nombre: prov?.nombre || "Proveedor",
      rfc: prov?.rfc || "",
      tipo_documento: f.tipo_documento || "factura",
      importe: redondear2(Number(f.importe || 0)),
      pagado: redondear2(Number(f.pagado || 0)),
      notas_credito: redondear2(Number(f.notas_credito || 0)),
      saldo: redondear2(Number(f.saldo || 0)),
      tiene_xml: tieneXml,
      ...fiscal,
    };
  });

  // Aplicar filtro de estado_fiscal sobre facturas si aplica
  const facturasFiltradas =
    estadoFiscalFiltro === "todos"
      ? facturasEvaluadas
      : facturasEvaluadas.filter((f) => {
          if (estadoFiscalFiltro === "alerta_sin_rep") return f.alerta_pagada_sin_rep;
          if (estadoFiscalFiltro === "alerta_diferencia") return f.alerta_diferencia_rep;
          return f.estado_fiscal === estadoFiscalFiltro;
        });

  // Calcular aplicaciones de cada pago_proveedor_id para obtener saldo a favor
  const aplicadoPorPagoProv = new Map<string, number>();
  const pagosDirectosSinMaestro: Array<{ proveedor_id: string; moneda: string; fecha_pago: string; monto: number }> = [];

  for (const pf of pagosFacRaw) {
    if (pf.pago_proveedor_id) {
      aplicadoPorPagoProv.set(
        pf.pago_proveedor_id,
        redondear2((aplicadoPorPagoProv.get(pf.pago_proveedor_id) || 0) + Number(pf.monto || 0))
      );
    } else if (pf.factura && pf.factura.estado !== "cancelada") {
      const provId = pf.factura.proveedor_id;
      const mon = pf.factura.moneda || "MXN";
      if (filtros.proveedor_id && provId !== filtros.proveedor_id) continue;
      if (monedaFiltro !== "todas" && mon !== monedaFiltro) continue;
      pagosDirectosSinMaestro.push({
        proveedor_id: provId,
        moneda: mon,
        fecha_pago: String(pf.fecha_pago).slice(0, 10),
        monto: redondear2(Number(pf.monto || 0)),
      });
    }
  }

  // Agrupar por proveedor + moneda (MXN y USD siempre separados)
  const porProvMoneda = new Map<string, any>();
  const asegurarBucket = (provId: string, moneda: string) => {
    const key = `${provId}|${moneda}`;
    let b = porProvMoneda.get(key);
    if (!b) {
      const p = provMap.get(provId);
      b = {
        proveedor_id: provId,
        proveedor_nombre: p?.nombre || "Proveedor",
        razon_social: p?.razon_social || null,
        rfc: p?.rfc || null,
        dias_credito: p?.dias_credito ?? 0,
        moneda,
        num_facturas: 0,
        facturas_pagadas: 0,
        facturas_con_abono: 0,
        facturas_sin_pagar: 0,
        facturas_canceladas: 0,
        num_pagos: 0,
        num_notas_credito: 0,
        num_pedidos: 0,
        pedidos_pendientes: 0,
        pedidos_recibidos: 0,
        pedidos_cancelados: 0,
        saldo_inicial: 0,
        total_facturado: 0,
        total_pagado: 0,
        total_notas_credito: 0,
        saldo: 0,
        debe_al_corte: 0,
        saldo_a_favor: 0,
        anticipos_count: 0,
        devoluciones_pendientes: devPendPorProv.get(provId)?.count || 0,
        devoluciones_pendientes_importe: devPendPorProv.get(provId)?.importe || 0,
        pue: 0,
        ppd_cerrada: 0,
        ppd_parcial: 0,
        ppd_sin_complemento: 0,
        sin_xml: 0,
        nota_sin_cfdi: 0,
        alertas_pagada_sin_rep: 0,
        alertas_diferencia_rep: 0,
      };
      porProvMoneda.set(key, b);
    }
    return b;
  };

  // Acumuladores por mes + moneda (L7: usa el mismo filtro de búsqueda que la tabla de proveedores)
  const coincideBusquedaBucket = (b: { proveedor_nombre: string; razon_social: string; rfc: string }) => {
    if (!busquedaNorm) return true;
    return (
      normalizarTextoClave(b.proveedor_nombre).includes(busquedaNorm) ||
      normalizarTextoClave(b.razon_social).includes(busquedaNorm) ||
      normalizarTextoClave(b.rfc).includes(busquedaNorm)
    );
  };
  const porMesMoneda = new Map<string, { mes: string; moneda: string; facturado: number; pagado: number; notas_credito: number }>();
  const asegurarMes = (fecha: string, moneda: string) => {
    const mes = String(fecha || "").slice(0, 7);
    const key = `${mes}|${moneda}`;
    let b = porMesMoneda.get(key);
    if (!b) {
      b = { mes, moneda, facturado: 0, pagado: 0, notas_credito: 0 };
      porMesMoneda.set(key, b);
    }
    return b;
  };

  // D4 + Bloque 2-A: Calcular saldo inicial al inicio del rango (< desde) por proveedor y moneda
  for (const fp of facturasPreviasRaw) {
    const mon = fp.moneda === "USD" ? "USD" : "MXN";
    const b = asegurarBucket(fp.proveedor_id, mon);
    b.saldo_inicial = redondear2(b.saldo_inicial + Number(fp.importe || 0));
  }
  for (const pp of pagosProvPreviosRaw) {
    const mon = pp.moneda === "USD" ? "USD" : "MXN";
    const b = asegurarBucket(pp.proveedor_id, mon);
    b.saldo_inicial = redondear2(b.saldo_inicial - Number(pp.monto || 0));
  }
  for (const pf of pagosFacPreviosRaw) {
    if (!pf.pago_proveedor_id && pf.factura && pf.factura.estado !== "cancelada") {
      const provId = pf.factura.proveedor_id;
      const mon = pf.factura.moneda === "USD" ? "USD" : "MXN";
      if (filtros.proveedor_id && provId !== filtros.proveedor_id) continue;
      if (monedaFiltro !== "todas" && mon !== monedaFiltro) continue;
      const b = asegurarBucket(provId, mon);
      b.saldo_inicial = redondear2(b.saldo_inicial - Number(pf.monto || 0));
    }
  }
  for (const ncp of notasCreditoPreviasRaw) {
    if (!ncp.proveedor_id) continue;
    const mon = ncp.moneda === "USD" ? "USD" : "MXN";
    const b = asegurarBucket(ncp.proveedor_id, mon);
    b.saldo_inicial = redondear2(b.saldo_inicial - Number(ncp.importe || 0));
  }

  for (const f of facturasFiltradas) {
    const b = asegurarBucket(f.proveedor_id, f.moneda);
    b.num_facturas++;
    b.total_facturado = redondear2(b.total_facturado + f.importe);
    if (f.saldo <= 0.01) {
      b.facturas_pagadas++;
    } else if (redondear2(f.pagado + f.notas_credito) > 0.01) {
      b.facturas_con_abono++;
    } else {
      b.facturas_sin_pagar++;
    }
    b[f.estado_fiscal]++;
    if (f.alerta_pagada_sin_rep) b.alertas_pagada_sin_rep++;
    if (f.alerta_diferencia_rep) b.alertas_diferencia_rep++;

    if (coincideBusquedaBucket(b)) {
      const bm = asegurarMes(f.fecha_emision, f.moneda);
      bm.facturado = redondear2(bm.facturado + f.importe);
    }
  }

  // Contar facturas canceladas del periodo aparte (nunca cuentan como compradas)
  for (const fc of facturasCanceladasRaw) {
    if (!fc.proveedor_id || fc.tipo_documento === "respaldo_nota") continue;
    const mon = fc.moneda === "USD" ? "USD" : "MXN";
    const b = asegurarBucket(fc.proveedor_id, mon);
    b.facturas_canceladas++;
  }

  // Sumar pagos de cxp_pagos_proveedor (y su saldo a favor)
  for (const pp of pagosProvRaw) {
    const monto = redondear2(Number(pp.monto || 0));
    const aplicado = aplicadoPorPagoProv.get(pp.id) || 0;
    const saldoFavor = redondear2(Math.max(0, monto - aplicado));

    const b = asegurarBucket(pp.proveedor_id, pp.moneda);
    b.num_pagos++;
    b.total_pagado = redondear2(b.total_pagado + monto);
    b.saldo_a_favor = redondear2(b.saldo_a_favor + saldoFavor);
    if (pp.es_anticipo) b.anticipos_count = (b.anticipos_count || 0) + 1;

    if (coincideBusquedaBucket(b)) {
      const bm = asegurarMes(pp.fecha_pago, pp.moneda);
      bm.pagado = redondear2(bm.pagado + monto);
    }
  }

  // Sumar pagos directos antiguos (pagos_factura con pago_proveedor_id IS NULL)
  for (const pd of pagosDirectosSinMaestro) {
    const b = asegurarBucket(pd.proveedor_id, pd.moneda);
    b.num_pagos++;
    b.total_pagado = redondear2(b.total_pagado + pd.monto);

    if (coincideBusquedaBucket(b)) {
      const bm = asegurarMes(pd.fecha_pago, pd.moneda);
      bm.pagado = redondear2(bm.pagado + pd.monto);
    }
  }

  // Sumar notas de crédito vigentes en el rango
  for (const nc of notasCreditoRaw) {
    if (!nc.proveedor_id) continue;
    const monto = redondear2(Number(nc.importe || 0));
    const mon = nc.moneda === "USD" ? "USD" : "MXN";
    const b = asegurarBucket(nc.proveedor_id, mon);
    b.num_notas_credito++;
    b.total_notas_credito = redondear2(b.total_notas_credito + monto);

    if (coincideBusquedaBucket(b)) {
      const bm = asegurarMes(nc.fecha, mon);
      bm.notas_credito = redondear2(bm.notas_credito + monto);
    }
  }

  // Contar pedidos (órdenes de compra) del periodo por proveedor (sin duplicar entre MXN/USD)
  const pedidosPorProv = new Map<string, { total: number; pendientes: number; recibidos: number; cancelados: number }>();
  for (const ped of pedidosRaw) {
    if (!ped.proveedor_id) continue;
    const cur = pedidosPorProv.get(ped.proveedor_id) || { total: 0, pendientes: 0, recibidos: 0, cancelados: 0 };
    cur.total++;
    const est = String(ped.estado || "").toLowerCase();
    if (est === "recibida") cur.recibidos++;
    else if (est === "cancelada") cur.cancelados++;
    else cur.pendientes++;
    pedidosPorProv.set(ped.proveedor_id, cur);
  }
  for (const [provId, pedStats] of pedidosPorProv.entries()) {
    const monObjetivo =
      monedaFiltro !== "todas"
        ? monedaFiltro
        : porProvMoneda.has(`${provId}|MXN`)
          ? "MXN"
          : porProvMoneda.has(`${provId}|USD`)
            ? "USD"
            : "MXN";
    const b = asegurarBucket(provId, monObjetivo);
    b.num_pedidos = pedStats.total;
    b.pedidos_pendientes = pedStats.pendientes;
    b.pedidos_recibidos = pedStats.recibidos;
    b.pedidos_cancelados = pedStats.cancelados;
  }

  // Finalizar saldo = saldo_inicial + facturado - pagado - notas_credito y filtrar por búsqueda de proveedor
  let listaProveedores = Array.from(porProvMoneda.values())
    .map((b) => {
      const saldoCalc = redondear2(b.saldo_inicial + b.total_facturado - b.total_pagado - b.total_notas_credito);
      return {
        ...b,
        saldo_inicial: redondear2(b.saldo_inicial),
        total_notas_credito: redondear2(b.total_notas_credito),
        saldo: saldoCalc,
        debe_al_corte: saldoCalc,
      };
    })
    .filter(
      (b) =>
        b.num_facturas > 0 ||
        b.facturas_canceladas > 0 ||
        b.num_pagos > 0 ||
        b.total_pagado > 0 ||
        b.total_notas_credito > 0 ||
        b.num_pedidos > 0 ||
        Math.abs(b.saldo_inicial) > 0.005
    );

  if (estadoFiscalFiltro !== "todos") {
    listaProveedores = listaProveedores.filter((b) => b.num_facturas > 0);
  }

  if (busquedaNorm) {
    listaProveedores = listaProveedores.filter(
      (b) =>
        normalizarTextoClave(b.proveedor_nombre).includes(busquedaNorm) ||
        normalizarTextoClave(b.razon_social).includes(busquedaNorm) ||
        normalizarTextoClave(b.rfc).includes(busquedaNorm)
    );
  }

  listaProveedores.sort((a, b) => {
    if (b.saldo !== a.saldo) return b.saldo - a.saldo;
    return a.proveedor_nombre.localeCompare(b.proveedor_nombre);
  });

  // Totales generales separados por MXN y USD (sobre toda la lista filtrada, nunca truncados por paginación)
  const totalesBase = () => ({
    num_facturas: 0,
    facturas_pagadas: 0,
    facturas_con_abono: 0,
    facturas_sin_pagar: 0,
    facturas_canceladas: 0,
    num_pagos: 0,
    num_notas_credito: 0,
    num_pedidos: 0,
    pedidos_pendientes: 0,
    pedidos_recibidos: 0,
    pedidos_cancelados: 0,
    saldo_inicial: 0,
    total_facturado: 0,
    total_pagado: 0,
    total_notas_credito: 0,
    saldo: 0,
    debe_al_corte: 0,
    saldo_a_favor: 0,
  });

  const totales_generales: Record<"MXN" | "USD", ReturnType<typeof totalesBase>> = {
    MXN: totalesBase(),
    USD: totalesBase(),
  };

  for (const p of listaProveedores) {
    const m = p.moneda === "USD" ? "USD" : "MXN";
    totales_generales[m].num_facturas += p.num_facturas;
    totales_generales[m].facturas_pagadas += p.facturas_pagadas || 0;
    totales_generales[m].facturas_con_abono += p.facturas_con_abono || 0;
    totales_generales[m].facturas_sin_pagar += p.facturas_sin_pagar || 0;
    totales_generales[m].facturas_canceladas += p.facturas_canceladas || 0;
    totales_generales[m].num_pagos += p.num_pagos || 0;
    totales_generales[m].num_notas_credito += p.num_notas_credito || 0;
    totales_generales[m].num_pedidos += p.num_pedidos || 0;
    totales_generales[m].pedidos_pendientes += p.pedidos_pendientes || 0;
    totales_generales[m].pedidos_recibidos += p.pedidos_recibidos || 0;
    totales_generales[m].pedidos_cancelados += p.pedidos_cancelados || 0;
    totales_generales[m].saldo_inicial = redondear2(totales_generales[m].saldo_inicial + p.saldo_inicial);
    totales_generales[m].total_facturado = redondear2(totales_generales[m].total_facturado + p.total_facturado);
    totales_generales[m].total_pagado = redondear2(totales_generales[m].total_pagado + p.total_pagado);
    totales_generales[m].total_notas_credito = redondear2(totales_generales[m].total_notas_credito + p.total_notas_credito);
    totales_generales[m].saldo = redondear2(totales_generales[m].saldo + p.saldo);
    totales_generales[m].debe_al_corte = totales_generales[m].saldo;
    totales_generales[m].saldo_a_favor = redondear2(totales_generales[m].saldo_a_favor + p.saldo_a_favor);
  }

  // Serie mensual con saldo acumulado arrancando desde el saldo inicial del rango, separado por moneda
  const por_mes: Array<{
    mes: string;
    moneda: string;
    saldo_inicial: number;
    facturado: number;
    pagado: number;
    notas_credito: number;
    saldo_mes: number;
    saldo_acumulado: number;
  }> = [];

  for (const moneda of ["MXN", "USD"] as const) {
    const filasMon = Array.from(porMesMoneda.values())
      .filter((x) => x.moneda === moneda)
      .sort((a, b) => a.mes.localeCompare(b.mes));
    let acum = totales_generales[moneda].saldo_inicial;
    for (const fm of filasMon) {
      const saldoInicialMes = acum;
      const saldoMes = redondear2(fm.facturado - fm.pagado - fm.notas_credito);
      acum = redondear2(acum + saldoMes);
      por_mes.push({
        mes: fm.mes,
        moneda,
        saldo_inicial: saldoInicialMes,
        facturado: fm.facturado,
        pagado: fm.pagado,
        notas_credito: fm.notas_credito,
        saldo_mes: saldoMes,
        saldo_acumulado: acum,
      });
    }
  }

  // Paginar lista de proveedores (en modo exportar=1 regresa todas sin recorte)
  const totalProveedores = listaProveedores.length;
  const totalPages = exportar ? 1 : Math.max(1, Math.ceil(totalProveedores / pageSize));
  const inicio = (page - 1) * pageSize;
  const proveedoresPaginados = exportar ? listaProveedores : listaProveedores.slice(inicio, inicio + pageSize);

  return {
    rango: { desde, hasta, periodo: periodoAplicado },
    exportar,
    resumen_fiscal,
    totales_generales,
    por_mes,
    proveedores: proveedoresPaginados,
    facturas_rango: facturasFiltradas.map((f) => ({
      id: f.id,
      proveedor_id: f.proveedor_id,
      proveedor_nombre: f.proveedor_nombre,
      rfc: f.rfc,
      moneda: f.moneda,
      folio: f.folio,
      fecha_emision: f.fecha_emision,
      importe: f.importe,
      pagado: f.pagado,
      notas_credito: f.notas_credito,
      saldo: f.saldo,
      tipo_documento: f.tipo_documento,
      estado_fiscal: f.estado_fiscal,
    })),
    total_proveedores: totalProveedores,
    page,
    page_size: pageSize,
    total_pages: totalPages,
  };
}

export async function obtenerDetalleConciliacionProveedorMotor(
  supabase: any,
  orgId: string,
  proveedorId: string,
  filtros: FiltrosConciliacionGeneral = {}
) {
  const hoy = filtros.fecha_hoy || fechaHoyMexicoISO();
  const anioActual = hoy.slice(0, 4);
  const periodoRaw = filtros.periodo ? String(filtros.periodo).trim().toLowerCase() : "";
  const esPeriodoRapido =
    Boolean(periodoRaw) && periodoRaw !== "rango" && CLAVES_PERIODO_VALIDAS.has(periodoRaw);

  let desde: string;
  let hasta: string;
  const periodoAplicado: PeriodoRapidoCxp = esPeriodoRapido
    ? (periodoRaw as PeriodoRapidoCxp)
    : "rango";

  if (esPeriodoRapido) {
    const fechaMin =
      periodoAplicado === "todo" ? await obtenerFechaMasAntiguaOrg(supabase, orgId) : null;
    const r = rangoDePeriodo(periodoAplicado, hoy, fechaMin);
    desde = r.desde;
    hasta = r.hasta;
  } else {
    desde = normalizarFechaInput(filtros.desde) || `${anioActual}-01-01`;
    hasta = normalizarFechaInput(filtros.hasta) || hoy;
  }

  const monedaFiltro = filtros.moneda === "MXN" || filtros.moneda === "USD" ? filtros.moneda : "todas";
  const estadoFiscalFiltro = (filtros.estado_fiscal || "todos").trim().toLowerCase();
  const exportar = Boolean(filtros.exportar);
  const page = exportar ? 1 : Math.max(1, Number(filtros.page) || 1);
  const pageSize = exportar ? 100000 : Math.min(Math.max(1, Number(filtros.page_size) || 50), 200);
  const clientCompras = filtros.serviceClient || supabase;

  const { data: proveedor, error: errProv } = await supabase
    .from("proveedores")
    .select("id, nombre, razon_social, rfc, moneda_default, dias_credito")
    .eq("id", proveedorId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errProv || !proveedor) {
    const err: any = new Error("Proveedor no encontrado");
    err.status = 404;
    err.codigo = "proveedor_no_encontrado";
    throw err;
  }

  const [
    facturasRawAll,
    facturasCanceladasRaw,
    facsMetodoRaw,
    cfdisRaw,
    pagosProvRaw,
    pagosFacRaw,
    repsRaw,
    pagosRepRaw,
    doctosRepRaw,
    facturasPreviasRawAll,
    pagosProvPreviosRaw,
    notasCreditoRaw,
    notasCreditoPreviasRaw,
    devolucionesRaw,
    pedidosRaw,
  ] = await Promise.all([
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, proveedor_id, folio, fecha_emision, fecha_vencimiento, moneda, importe, pagado, notas_credito, saldo, fecha_ultimo_pago, estado, uuid_fiscal, tipo_documento, nota_remision_id, facturado_respaldos, pagado_sin_factura, por_facturar")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha_emision", { ascending: false }).order("id", { ascending: false }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("facturas_proveedor")
        .select("id, folio, fecha_emision, moneda, importe, estado, tipo_documento")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .eq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha_emision", { ascending: false }).order("id", { ascending: false }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("facturas_proveedor")
        .select("id, metodo_pago_manual, tipo_documento, nota_remision_id")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .neq("estado", "cancelada")
        .gte("fecha_emision", desde)
        .lte("fecha_emision", hasta)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("facturas_proveedor_cfdi")
        .select("factura_id, uuid_fiscal, metodo_pago")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_pagos_proveedor")
        .select("*")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .gte("fecha_pago", desde)
        .lte("fecha_pago", hasta);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha_pago", { ascending: false }).order("created_at", { ascending: false }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("pagos_factura")
        .select("id, factura_id, pago_proveedor_id, fecha_pago, monto, metodo_pago, referencia, notas, recibido_por, anulado, factura:facturas_proveedor(id, folio, proveedor_id, moneda, estado)")
        .eq("organizacion_id", orgId)
        .eq("anulado", false)
        .order("fecha_pago", { ascending: false })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_complementos_pago")
        .select("id, proveedor_id, uuid_fiscal, version_cfdi, version_pagos, rfc_emisor, nombre_emisor, fecha_emision, serie, folio")
        .eq("organizacion_id", orgId);
      if (proveedor.rfc) {
        q = q.or(`proveedor_id.eq.${proveedorId},rfc_emisor.ilike.${proveedor.rfc}`);
      } else {
        q = q.eq("proveedor_id", proveedorId);
      }
      return q.order("fecha_emision", { ascending: false }).range(from, to);
    }),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("cxp_complementos_pago_pagos")
        .select("id, complemento_id, fecha_pago, forma_pago_p, moneda_p, monto, num_operacion")
        .eq("organizacion_id", orgId)
        .order("fecha_pago", { ascending: false })
        .range(from, to)
    ),
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("cxp_complementos_pago_doctos")
        .select("id, complemento_id, pago_rep_id, factura_id, id_documento, serie, folio, moneda_dr, equivalencia_dr, num_parcialidad, imp_saldo_ant, imp_pagado, imp_saldo_insoluto")
        .eq("organizacion_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    // D4: Facturas anteriores al inicio del rango (< desde)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("v_facturas_proveedor_saldo")
        .select("id, moneda, importe, estado, tipo_documento")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .neq("estado", "cancelada")
        .lt("fecha_emision", desde);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // D4: Pagos al proveedor anteriores al inicio del rango (< desde)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_pagos_proveedor")
        .select("id, monto, moneda, anulado")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .eq("anulado", false)
        .lt("fecha_pago", desde);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // Bloque 2-A: Notas de crédito del proveedor en el rango
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_notas_credito")
        .select("*")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .gte("fecha", desde)
        .lte("fecha", hasta);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("fecha", { ascending: false }).range(from, to);
    }),
    // Bloque 2-A: Notas de crédito anteriores (< desde)
    cargarTodosEnLotes((from, to) => {
      let q = supabase
        .from("cxp_notas_credito")
        .select("id, importe, moneda, anulada")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .eq("anulada", false)
        .lt("fecha", desde);
      if (monedaFiltro !== "todas") q = q.eq("moneda", monedaFiltro);
      return q.order("id", { ascending: true }).range(from, to);
    }),
    // Bloque 3-C: Devoluciones sin nota de crédito del proveedor (propaga errores siempre)
    cargarTodosEnLotes((from, to) =>
      supabase
        .from("cxp_devoluciones_proveedor")
        .select("*")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .order("fecha", { ascending: false })
        .order("created_at", { ascending: false })
        .range(from, to)
    ),
    // Pedidos (órdenes de compra) del proveedor en el periodo
    cargarTodosEnLotes((from, to) =>
      clientCompras
        .from("compras_proveedor")
        .select("id, folio, proveedor_id, estado, fecha")
        .eq("organizacion_id", orgId)
        .eq("proveedor_id", proveedorId)
        .gte("fecha", `${desde}T00:00:00-06:00`)
        .lte("fecha", `${hasta}T23:59:59-06:00`)
        .order("fecha", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    ),
  ]);

  // Cargar partidas de pedidos y facturas ligadas a esos pedidos (si hay pedidos en el periodo)
  const pedidoIds = pedidosRaw.map((p: any) => p.id).filter(Boolean);
  const partidasPorPedido = new Map<string, any[]>();
  const facturasPorPedido = new Map<string, any[]>();
  if (pedidoIds.length > 0) {
    const [partidasRaw, facturasCompraRaw] = await Promise.all([
      cargarTodosEnLotes((from, to) =>
        clientCompras
          .from("compra_items")
          .select("id, compra_id, material_id, cantidad, costo_unitario, material:productos(id, nombre, unidad)")
          .in("compra_id", pedidoIds)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      cargarTodosEnLotes((from, to) =>
        supabase
          .from("facturas_proveedor")
          .select("id, compra_id, folio, fecha_emision, importe, moneda, estado")
          .eq("organizacion_id", orgId)
          .in("compra_id", pedidoIds)
          .order("fecha_emision", { ascending: true })
          .range(from, to)
      ),
    ]);
    for (const it of partidasRaw) {
      const arr = partidasPorPedido.get(it.compra_id) || [];
      const cant = Number(it.cantidad || 0);
      const cu = Number(it.costo_unitario || 0);
      arr.push({
        id: it.id,
        material_id: it.material_id,
        material_nombre: it.material?.nombre || "Material",
        unidad: it.material?.unidad || "",
        cantidad: cant,
        costo_unitario: redondear2(cu),
        subtotal: redondear2(cant * cu),
      });
      partidasPorPedido.set(it.compra_id, arr);
    }
    for (const fc of facturasCompraRaw) {
      if (!fc.compra_id) continue;
      const arr = facturasPorPedido.get(fc.compra_id) || [];
      arr.push({
        id: fc.id,
        folio: fc.folio,
        fecha_emision: fc.fecha_emision,
        importe: redondear2(Number(fc.importe || 0)),
        moneda: fc.moneda || "MXN",
        estado: fc.estado,
      });
      facturasPorPedido.set(fc.compra_id, arr);
    }
  }

  const pedidos = pedidosRaw.map((ped: any) => {
    const partidas = partidasPorPedido.get(ped.id) || [];
    const totalEstimado = redondear2(partidas.reduce((s, it) => s + Number(it.subtotal || 0), 0));
    return {
      id: ped.id,
      folio: ped.folio,
      fecha: String(ped.fecha || "").slice(0, 10),
      estado: ped.estado || "Pendiente",
      num_partidas: partidas.length,
      total_estimado: totalEstimado,
      partidas,
      facturas_ligadas: facturasPorPedido.get(ped.id) || [],
    };
  });

  // Bloque 3-A: Separar respaldos de notas de remisión (no cuentan en deuda/saldo; se muestran bajo su nota)
  const facturasRespaldo = facturasRawAll.filter((f: any) => f.tipo_documento === "respaldo_nota");
  const respaldosPorNota = new Map<string, any[]>();
  for (const r of facturasRespaldo) {
    if (!r.nota_remision_id) continue;
    const arr = respaldosPorNota.get(r.nota_remision_id) || [];
    arr.push({
      id: r.id,
      folio: r.folio,
      fecha_emision: r.fecha_emision,
      moneda: r.moneda || "MXN",
      importe: redondear2(Number(r.importe || 0)),
      uuid_fiscal: r.uuid_fiscal || null,
      nota_remision_id: r.nota_remision_id,
    });
    respaldosPorNota.set(r.nota_remision_id, arr);
  }
  const facturasRaw = facturasRawAll.filter((f: any) => f.tipo_documento !== "respaldo_nota");
  const facturasPreviasRaw = facturasPreviasRawAll.filter((f: any) => f.tipo_documento !== "respaldo_nota");

  const metodoManualMap = new Map<string, string | null>();
  for (const fm of facsMetodoRaw) metodoManualMap.set(fm.id, fm.metodo_pago_manual || null);

  const cfdiPorFac = new Map<string, any>();
  const cfdiPorUuid = new Map<string, any>();
  for (const c of cfdisRaw) {
    if (c.factura_id) cfdiPorFac.set(c.factura_id, c);
    if (c.uuid_fiscal) cfdiPorUuid.set(String(c.uuid_fiscal).toUpperCase(), c);
  }

  const doctosPorFac = new Map<string, any[]>();
  const doctosPorUuid = new Map<string, any[]>();
  const doctosPorComp = new Map<string, any[]>();
  for (const d of doctosRepRaw) {
    const cArr = doctosPorComp.get(d.complemento_id) || [];
    cArr.push(d);
    doctosPorComp.set(d.complemento_id, cArr);

    if (d.factura_id) {
      const fArr = doctosPorFac.get(d.factura_id) || [];
      fArr.push(d);
      doctosPorFac.set(d.factura_id, fArr);
    }
    if (d.id_documento) {
      const u = String(d.id_documento).toUpperCase();
      const uArr = doctosPorUuid.get(u) || [];
      uArr.push(d);
      doctosPorUuid.set(u, uArr);
    }
  }

  const facturasAll = facturasRaw.map((f) => {
    const u = f.uuid_fiscal ? String(f.uuid_fiscal).toUpperCase() : null;
    const cfdi = cfdiPorFac.get(f.id) || (u ? cfdiPorUuid.get(u) : undefined);
    const doctos = doctosPorFac.get(f.id) || (u ? doctosPorUuid.get(u) || [] : []);
    const tipoDoc = f.tipo_documento || "factura";
    const fiscal = calcularEstadoFiscalFactura({
      tieneXml: Boolean(cfdi),
      metodoPago: cfdi?.metodo_pago || metodoManualMap.get(f.id) || null,
      tipoDocumento: tipoDoc,
      importeFactura: Number(f.importe || 0),
      pagadoSistema: Number(f.pagado || 0),
      fechaUltimoPago: f.fecha_ultimo_pago,
      doctosRep: doctos,
      fechaHoy: hoy,
    });
    const respaldos = respaldosPorNota.get(f.id) || [];
    const facturadoResp =
      f.facturado_respaldos !== undefined && f.facturado_respaldos !== null
        ? redondear2(Number(f.facturado_respaldos))
        : redondear2(respaldos.reduce((s, r) => s + r.importe, 0));
    const pagadoSinFactura =
      tipoDoc === "nota_remision"
        ? redondear2(Math.max(0, Number(f.pagado || 0) - facturadoResp))
        : 0;
    const porFacturar =
      tipoDoc === "nota_remision"
        ? redondear2(Math.max(0, Number(f.importe || 0) - facturadoResp))
        : 0;
    const auditoriaParcialidades = auditarParcialidadesRep(doctos);
    const importeNum = redondear2(Number(f.importe || 0));
    const pagadoNum = redondear2(Number(f.pagado || 0));
    const notasNum = redondear2(Number(f.notas_credito || 0));
    const saldoNum = redondear2(Number(f.saldo || 0));
    const estaVencida = Boolean(saldoNum > 0.01 && f.fecha_vencimiento && String(f.fecha_vencimiento).slice(0, 10) < hoy);
    const tieneAbono = redondear2(pagadoNum + notasNum) > 0.01;
    const estado_pago: "pagada" | "vencida" | "con_abono" | "sin_pagar" =
      saldoNum <= 0.01
        ? "pagada"
        : estaVencida
          ? "vencida"
          : tieneAbono
            ? "con_abono"
            : "sin_pagar";
    const estado_pago_texto =
      estado_pago === "pagada"
        ? "Pagada"
        : estado_pago === "vencida"
          ? tieneAbono
            ? "Vencida (con abono)"
            : "Vencida"
          : estado_pago === "con_abono"
            ? "Con abono"
            : "Sin pagar";
    return {
      ...f,
      tipo_documento: tipoDoc,
      importe: importeNum,
      pagado: pagadoNum,
      notas_credito: notasNum,
      saldo: saldoNum,
      estado_pago,
      estado_pago_texto,
      tiene_abono: tieneAbono,
      facturado_respaldos: facturadoResp,
      pagado_sin_factura: pagadoSinFactura,
      por_facturar: porFacturar,
      respaldos,
      tiene_xml: Boolean(cfdi),
      metodo_pago_manual: metodoManualMap.get(f.id) || null,
      ...fiscal,
      auditoria_parcialidades: auditoriaParcialidades,
      doctos_rep: doctos,
    };
  });

  const facturasFiltradas =
    estadoFiscalFiltro === "todos"
      ? facturasAll
      : facturasAll.filter((f) => {
          if (estadoFiscalFiltro === "alerta_sin_rep") return f.alerta_pagada_sin_rep;
          if (estadoFiscalFiltro === "alerta_diferencia") return f.alerta_diferencia_rep;
          return f.estado_fiscal === estadoFiscalFiltro;
        });

  const totalFacturas = facturasFiltradas.length;
  const totalPages = exportar ? 1 : Math.max(1, Math.ceil(totalFacturas / pageSize));
  const inicio = (page - 1) * pageSize;
  const facturasPaginadas = exportar ? facturasFiltradas : facturasFiltradas.slice(inicio, inicio + pageSize);

  // Aplicaciones agrupadas por pago_proveedor_id
  const appsPorPagoProv = new Map<string, any[]>();
  const pagosDirectos: any[] = [];
  for (const pf of pagosFacRaw) {
    if (pf.pago_proveedor_id) {
      const arr = appsPorPagoProv.get(pf.pago_proveedor_id) || [];
      arr.push({
        id: pf.id,
        factura_id: pf.factura_id,
        folio: pf.factura?.folio || null,
        monto: redondear2(Number(pf.monto || 0)),
      });
      appsPorPagoProv.set(pf.pago_proveedor_id, arr);
    } else if (pf.factura?.proveedor_id === proveedorId && pf.factura?.estado !== "cancelada") {
      const fecha = String(pf.fecha_pago).slice(0, 10);
      if (fecha >= desde && fecha <= hasta && (monedaFiltro === "todas" || pf.factura?.moneda === monedaFiltro)) {
        pagosDirectos.push({
          id: pf.id,
          tipo: "directo_factura",
          fecha_pago: fecha,
          monto: redondear2(Number(pf.monto || 0)),
          moneda: pf.factura?.moneda || "MXN",
          forma_pago: pf.metodo_pago,
          referencia: pf.referencia,
          recibido_por: pf.recibido_por || null,
          notas: pf.notas,
          anulado: false,
          total_aplicado: redondear2(Number(pf.monto || 0)),
          saldo_a_favor: 0,
          aplicaciones: [{ id: pf.id, factura_id: pf.factura_id, folio: pf.factura?.folio || null, monto: redondear2(Number(pf.monto || 0)) }],
        });
      }
    }
  }

  const pagosProveedor = pagosProvRaw.map((p) => {
    const apps = appsPorPagoProv.get(p.id) || [];
    const total_aplicado = p.anulado ? 0 : redondear2(apps.reduce((s, a) => s + a.monto, 0));
    const monto = redondear2(Number(p.monto || 0));
    return {
      ...p,
      tipo: "pago_proveedor",
      monto,
      total_aplicado,
      saldo_a_favor: p.anulado ? 0 : redondear2(Math.max(0, monto - total_aplicado)),
      aplicaciones: apps,
    };
  });

  // F4: Emparejar pagos de los REP contra pagos registrados por proveedor + monto + fecha (±3d)
  const repIdsProv = new Set(repsRaw.map((r: any) => r.id));
  const pagosRepDeEsteProv = pagosRepRaw
    .filter((pr: any) => repIdsProv.has(pr.complemento_id))
    .map((pr: any) => ({
      id: pr.id,
      complemento_id: pr.complemento_id,
      proveedor_id: proveedorId,
      fecha_pago: pr.fecha_pago,
      monto: redondear2(Number(pr.monto || 0)),
      moneda_p: pr.moneda_p || "MXN",
      num_operacion: pr.num_operacion || null,
    }));

  const emparejamientosRep = emparejarPagosRepConPagos(
    pagosRepDeEsteProv,
    pagosProveedor.map((p: any) => ({
      id: p.id,
      proveedor_id: proveedorId,
      fecha_pago: p.fecha_pago,
      monto: p.monto,
      moneda: p.moneda,
      referencia: p.referencia,
      anulado: p.anulado,
    }))
  );

  const pagosRepPorComp = new Map<string, any[]>();
  for (const pr of pagosRepDeEsteProv) {
    const arr = pagosRepPorComp.get(pr.complemento_id) || [];
    arr.push({
      ...pr,
      pago_emparejado: emparejamientosRep.get(pr.id) || null,
    });
    pagosRepPorComp.set(pr.complemento_id, arr);
  }

  const complementos = repsRaw.map((r) => {
    const doctos = (doctosPorComp.get(r.id) || []).map((d) => ({
      ...d,
      sin_factura_en_sistema: !d.factura_id,
      etiqueta_estado: d.factura_id ? "Amarrado a factura" : "Complemento de factura que no está en el sistema",
    }));
    return {
      ...r,
      pagos_rep: pagosRepPorComp.get(r.id) || [],
      doctos,
      doctos_sin_factura: doctos.filter((d) => d.sin_factura_en_sistema).length,
    };
  });

  // D4 + Bloque 2-A: Resumen por moneda con saldo inicial (< desde), facturado, pagado, notas de crédito y saldo final
  const resumen: Record<"MXN" | "USD", { saldo_inicial: number; total_facturado: number; total_pagado: number; total_notas_credito: number; saldo_final: number }> = {
    MXN: { saldo_inicial: 0, total_facturado: 0, total_pagado: 0, total_notas_credito: 0, saldo_final: 0 },
    USD: { saldo_inicial: 0, total_facturado: 0, total_pagado: 0, total_notas_credito: 0, saldo_final: 0 },
  };
  for (const fp of facturasPreviasRaw) {
    const m = fp.moneda === "USD" ? "USD" : "MXN";
    resumen[m].saldo_inicial = redondear2(resumen[m].saldo_inicial + Number(fp.importe || 0));
  }
  for (const pp of pagosProvPreviosRaw) {
    const m = pp.moneda === "USD" ? "USD" : "MXN";
    resumen[m].saldo_inicial = redondear2(resumen[m].saldo_inicial - Number(pp.monto || 0));
  }
  for (const pf of pagosFacRaw) {
    if (!pf.pago_proveedor_id && pf.factura?.proveedor_id === proveedorId && pf.factura?.estado !== "cancelada") {
      const fecha = String(pf.fecha_pago).slice(0, 10);
      const m = pf.factura?.moneda === "USD" ? "USD" : "MXN";
      if (fecha < desde && (monedaFiltro === "todas" || m === monedaFiltro)) {
        resumen[m].saldo_inicial = redondear2(resumen[m].saldo_inicial - Number(pf.monto || 0));
      }
    }
  }
  for (const ncp of notasCreditoPreviasRaw) {
    const m = ncp.moneda === "USD" ? "USD" : "MXN";
    resumen[m].saldo_inicial = redondear2(resumen[m].saldo_inicial - Number(ncp.importe || 0));
  }
  for (const f of facturasAll) {
    const m = f.moneda === "USD" ? "USD" : "MXN";
    resumen[m].total_facturado = redondear2(resumen[m].total_facturado + f.importe);
  }
  for (const p of pagosProveedor) {
    if (p.anulado) continue;
    const m = p.moneda === "USD" ? "USD" : "MXN";
    resumen[m].total_pagado = redondear2(resumen[m].total_pagado + p.monto);
  }
  for (const pd of pagosDirectos) {
    const m = pd.moneda === "USD" ? "USD" : "MXN";
    resumen[m].total_pagado = redondear2(resumen[m].total_pagado + pd.monto);
  }
  for (const nc of notasCreditoRaw) {
    if (nc.anulada) continue;
    const m = nc.moneda === "USD" ? "USD" : "MXN";
    resumen[m].total_notas_credito = redondear2(resumen[m].total_notas_credito + Number(nc.importe || 0));
  }
  for (const m of ["MXN", "USD"] as const) {
    resumen[m].saldo_final = redondear2(
      resumen[m].saldo_inicial + resumen[m].total_facturado - resumen[m].total_pagado - resumen[m].total_notas_credito
    );
  }

  const anticipos = pagosProveedor.filter((p) => !p.anulado && (p.es_anticipo || p.saldo_a_favor > 0.005));
  const saldo_a_favor_total = redondear2(
    pagosProveedor.filter((p) => !p.anulado).reduce((s, p) => s + Number(p.saldo_a_favor || 0), 0)
  );

  // Resumen completo de conteos por moneda (mismas cifras que la tabla general)
  const pagosActivosTodos = [...pagosProveedor.filter((p) => !p.anulado), ...pagosDirectos];
  const notasActivasTodas = notasCreditoRaw.filter((nc: any) => !nc.anulada);
  const canceladasValidas = facturasCanceladasRaw.filter((fc: any) => fc.tipo_documento !== "respaldo_nota");
  const resumen_conteo: Record<"MXN" | "USD", any> = {
    MXN: null,
    USD: null,
  };
  const movimientos: Record<"MXN" | "USD", Array<{
    tipo: "saldo_inicial" | "factura" | "pago" | "nota_credito";
    fecha: string;
    referencia: string;
    concepto: string;
    cargo: number;
    abono: number;
    saldo_acumulado: number;
  }>> = {
    MXN: [],
    USD: [],
  };

  for (const m of ["MXN", "USD"] as const) {
    const facsM = facturasAll.filter((f) => (f.moneda === "USD" ? "USD" : "MXN") === m);
    const pagosM = pagosActivosTodos.filter((p) => (p.moneda === "USD" ? "USD" : "MXN") === m);
    const notasM = notasActivasTodas.filter((nc: any) => (nc.moneda === "USD" ? "USD" : "MXN") === m);
    const cancM = canceladasValidas.filter((fc: any) => (fc.moneda === "USD" ? "USD" : "MXN") === m);
    const saldoFavorM = redondear2(
      pagosProveedor
        .filter((p) => !p.anulado && (p.moneda === "USD" ? "USD" : "MXN") === m)
        .reduce((s, p) => s + Number(p.saldo_a_favor || 0), 0)
    );

    resumen_conteo[m] = {
      num_facturas: facsM.length,
      facturas_pagadas: facsM.filter((f) => f.saldo <= 0.01).length,
      facturas_con_abono: facsM.filter((f) => f.saldo > 0.01 && f.tiene_abono).length,
      facturas_sin_pagar: facsM.filter((f) => f.saldo > 0.01 && !f.tiene_abono).length,
      facturas_canceladas: cancM.length,
      num_pagos: pagosM.length,
      num_notas_credito: notasM.length,
      num_pedidos: m === "MXN" ? pedidos.length : 0,
      pedidos_pendientes: m === "MXN" ? pedidos.filter((p: any) => String(p.estado).toLowerCase() === "pendiente").length : 0,
      pedidos_recibidos: m === "MXN" ? pedidos.filter((p: any) => String(p.estado).toLowerCase() === "recibida").length : 0,
      pedidos_cancelados: m === "MXN" ? pedidos.filter((p: any) => String(p.estado).toLowerCase() === "cancelada").length : 0,
      saldo_inicial: resumen[m].saldo_inicial,
      total_facturado: resumen[m].total_facturado,
      total_pagado: resumen[m].total_pagado,
      total_notas_credito: resumen[m].total_notas_credito,
      debe_al_corte: resumen[m].saldo_final,
      saldo_a_favor: saldoFavorM,
    };

    // Movimientos en orden cronológico: saldo inicial + facturas (+) + notas (-) + pagos (-)
    const eventos: Array<{
      ordenTipo: number;
      tipo: "factura" | "pago" | "nota_credito";
      fecha: string;
      referencia: string;
      concepto: string;
      cargo: number;
      abono: number;
    }> = [];

    for (const f of facsM) {
      eventos.push({
        ordenTipo: 1,
        tipo: "factura",
        fecha: String(f.fecha_emision || "").slice(0, 10),
        referencia: f.folio || f.id,
        concepto: f.tipo_documento === "nota_remision" ? `Nota de remisión ${f.folio || ""}`.trim() : `Factura ${f.folio || ""}`.trim(),
        cargo: f.importe,
        abono: 0,
      });
    }
    for (const nc of notasM) {
      eventos.push({
        ordenTipo: 2,
        tipo: "nota_credito",
        fecha: String(nc.fecha || "").slice(0, 10),
        referencia: nc.folio || nc.uuid_fiscal?.slice(0, 8) || "NC",
        concepto: nc.motivo ? `Nota de crédito: ${nc.motivo}` : "Nota de crédito",
        cargo: 0,
        abono: redondear2(Number(nc.importe || 0)),
      });
    }
    for (const p of pagosM) {
      eventos.push({
        ordenTipo: 3,
        tipo: "pago",
        fecha: String(p.fecha_pago || "").slice(0, 10),
        referencia: p.referencia || p.forma_pago || "Pago",
        concepto: p.es_anticipo
          ? `Anticipo (${p.forma_pago || "pago"})`
          : `Pago (${p.forma_pago || "pago"})${p.recibido_por ? ` · Recibió: ${p.recibido_por}` : ""}`,
        cargo: 0,
        abono: redondear2(Number(p.monto || 0)),
      });
    }

    eventos.sort((a, b) => {
      const cmpF = a.fecha.localeCompare(b.fecha);
      if (cmpF !== 0) return cmpF;
      if (a.ordenTipo !== b.ordenTipo) return a.ordenTipo - b.ordenTipo;
      return a.referencia.localeCompare(b.referencia);
    });

    if (eventos.length > 0 || Math.abs(resumen[m].saldo_inicial) > 0.005) {
      let acum = resumen[m].saldo_inicial;
      movimientos[m].push({
        tipo: "saldo_inicial",
        fecha: desde,
        referencia: "—",
        concepto: "Saldo inicial al inicio del periodo",
        cargo: 0,
        abono: 0,
        saldo_acumulado: acum,
      });
      for (const ev of eventos) {
        acum = redondear2(acum + ev.cargo - ev.abono);
        movimientos[m].push({
          tipo: ev.tipo,
          fecha: ev.fecha,
          referencia: ev.referencia,
          concepto: ev.concepto,
          cargo: ev.cargo,
          abono: ev.abono,
          saldo_acumulado: acum,
        });
      }
    }
  }

  return {
    proveedor,
    rango: { desde, hasta, periodo: periodoAplicado },
    exportar,
    resumen,
    resumen_conteo,
    saldo_a_favor_total,
    anticipos,
    facturas: facturasPaginadas,
    facturas_todas: facturasAll,
    facturas_respaldo: facturasRespaldo,
    facturas_canceladas: canceladasValidas.length,
    total_facturas: totalFacturas,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    pagos: [...pagosProveedor, ...pagosDirectos].sort((a, b) =>
      String(b.fecha_pago).localeCompare(String(a.fecha_pago))
    ),
    pedidos,
    notas_credito: notasCreditoRaw,
    devoluciones: devolucionesRaw,
    movimientos,
    complementos,
  };
}

export async function marcarMetodoPagoFacturaMotor(
  supabase: any,
  orgId: string,
  facturaId: string,
  metodo: "PUE" | "PPD" | null
) {
  if (metodo !== null && metodo !== "PUE" && metodo !== "PPD") {
    const err: any = new Error("El método de pago debe ser PUE, PPD o null");
    err.status = 400;
    throw err;
  }

  const { data, error } = await supabase
    .from("facturas_proveedor")
    .update({ metodo_pago_manual: metodo, updated_at: new Date().toISOString() })
    .eq("id", facturaId)
    .eq("organizacion_id", orgId)
    .select("id, folio, metodo_pago_manual")
    .maybeSingle();

  if (error) throw new Error(`Error al actualizar método de pago: ${error.message}`);
  if (!data) {
    const err: any = new Error("Factura no encontrada");
    err.status = 404;
    throw err;
  }
  return data;
}

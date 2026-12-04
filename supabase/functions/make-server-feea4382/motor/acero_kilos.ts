import { UNIDADES_PESO, clasificarUnidadCfdi } from "./acero_cfdi.ts";
import {
  cargarTodosEnLotes,
  fechaHoyMexicoISO,
  rangoDePeriodo,
  redondear2,
} from "./conciliacion_cxp.ts";

/** Unidades SAT de servicio cuyos conceptos entran a "otros cargos" (flete, maniobras) en compras de acero. */
export const UNIDADES_SERVICIO_ACERO = new Set(["E48", "ACT"]);

export type MotivoPorRevisarAcero = "unidad_no_peso" | "sin_kilos_solo_cargos";

export class AceroKilosError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "AceroKilosError";
    this.status = status;
    this.codigo = codigo;
  }
}

export const FACTOR_LIBRA_A_KG = 0.45359237;

export function redondear4(n: number): number {
  return Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;
}

/**
 * Convierte una cantidad con clave SAT de peso (UNIDADES_PESO) a kilogramos.
 * Devuelve null si la unidad no es de peso.
 */
export function convertirCantidadAKilos(
  cantidad: number,
  claveUnidad?: string | null
): number | null {
  const cant = Number(cantidad || 0);
  if (!Number.isFinite(cant) || cant <= 0) return null;
  const clasif = clasificarUnidadCfdi(claveUnidad);
  if (clasif.tipo !== "peso") return null;
  const u = String(claveUnidad || "").trim().toUpperCase();
  if (!UNIDADES_PESO.has(u)) return null;
  if (u === "KGM") return cant;
  if (u === "TNE") return cant * 1000;
  if (u === "GRM") return cant / 1000;
  if (u === "LBR") return cant * FACTOR_LIBRA_A_KG;
  return null;
}

function normalizarMesInput(raw?: string | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  if (anio < 2000 || anio > 2100 || mes < 1 || mes > 12) return null;
  return `${m[1]}-${m[2]}`;
}

function ultimoDiaDelMesISO(mesYYYYMM: string): string {
  const [y, m] = mesYYYYMM.split("-").map(Number);
  const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${mesYYYYMM}-${String(ultimo).padStart(2, "0")}`;
}

export interface MetricasMonedaAcero {
  kilos: number;
  importe_acero: number;
  otros_cargos: number;
  total_con_cargos: number;
  precio_sin_cargos: number | null;
  precio_con_cargos: number | null;
}

function crearMetricasMonedaVacias(): MetricasMonedaAcero {
  return {
    kilos: 0,
    importe_acero: 0,
    otros_cargos: 0,
    total_con_cargos: 0,
    precio_sin_cargos: null,
    precio_con_cargos: null,
  };
}

function finalizarMetricasMoneda(m: MetricasMonedaAcero): MetricasMonedaAcero {
  const kilos = redondear4(m.kilos);
  const importe_acero = redondear2(m.importe_acero);
  const otros_cargos = redondear2(m.otros_cargos);
  const total_con_cargos = redondear2(importe_acero + otros_cargos);
  return {
    kilos,
    importe_acero,
    otros_cargos,
    total_con_cargos,
    precio_sin_cargos: kilos > 0 ? redondear2(importe_acero / kilos) : null,
    precio_con_cargos: kilos > 0 ? redondear2(total_con_cargos / kilos) : null,
  };
}

function acumularMetricas(destino: MetricasMonedaAcero, origen: MetricasMonedaAcero) {
  destino.kilos = redondear4(destino.kilos + origen.kilos);
  destino.importe_acero = redondear2(destino.importe_acero + origen.importe_acero);
  destino.otros_cargos = redondear2(destino.otros_cargos + origen.otros_cargos);
}

export interface FiltrosKilosAcero {
  desde?: string;
  hasta?: string;
  fecha_hoy?: string;
  serviceClient?: any;
}

export async function obtenerReporteKilosAceroMotor(
  supabase: any,
  orgId: string,
  filtros: FiltrosKilosAcero = {}
) {
  if (!orgId) {
    throw new AceroKilosError(403, "sin_organizacion", "Organización no identificada.");
  }

  const hoy = filtros.fecha_hoy || fechaHoyMexicoISO();
  const rangoDef = rangoDePeriodo("1a", hoy);

  const desdeMes = filtros.desde ? normalizarMesInput(filtros.desde) : rangoDef.desde.slice(0, 7);
  const hastaMes = filtros.hasta ? normalizarMesInput(filtros.hasta) : rangoDef.hasta.slice(0, 7);

  if (!desdeMes || !hastaMes) {
    throw new AceroKilosError(
      400,
      "rango_invalido",
      "Los parámetros desde y hasta deben tener formato YYYY-MM (por ejemplo 2026-01)."
    );
  }
  if (desdeMes > hastaMes) {
    throw new AceroKilosError(
      400,
      "rango_invertido",
      "El mes inicial (desde) no puede ser posterior al mes final (hasta)."
    );
  }

  const fechaDesde = `${desdeMes}-01`;
  const fechaHasta = ultimoDiaDelMesISO(hastaMes);
  // La tabla proveedores tiene RLS activa sin políticas SELECT para authenticated; se lee con serviceClient filtrando siempre por organizacion_id.
  const clientProv = filtros.serviceClient || supabase;

  // 1. Cargar proveedores marcados como es_acero = true en lotes de 1,000
  const proveedoresAcero = await cargarTodosEnLotes((from, to) =>
    clientProv
      .from("proveedores")
      .select("id, nombre, razon_social, rfc, es_acero")
      .eq("organizacion_id", orgId)
      .eq("es_acero", true)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const provMap = new Map<string, any>();
  for (const p of proveedoresAcero) {
    if (p.es_acero === true) provMap.set(p.id, p);
  }
  const provIds = Array.from(provMap.keys());

  if (provIds.length === 0) {
    return {
      rango: { desde_mes: desdeMes, hasta_mes: hastaMes, fecha_desde: fechaDesde, fecha_hasta: fechaHasta },
      proveedores_acero_count: 0,
      totales: {
        kilos_totales: 0,
        num_facturas: 0,
        num_por_revisar: 0,
        por_moneda: { MXN: crearMetricasMonedaVacias(), USD: crearMetricasMonedaVacias() },
      },
      meses: [],
      por_revisar: [],
    };
  }

  // 2. Cargar facturas no canceladas de esos proveedores en el rango (regla conciliación: excluir respaldo_nota)
  const facturasRaw: any[] = [];
  const CHUNK_IDS = 200;
  for (let i = 0; i < provIds.length; i += CHUNK_IDS) {
    const chunk = provIds.slice(i, i + CHUNK_IDS);
    const lote = await cargarTodosEnLotes((from, to) =>
      supabase
        .from("facturas_proveedor")
        .select("id, proveedor_id, folio, fecha_emision, moneda, importe, estado, tipo_documento, nota_remision_id")
        .eq("organizacion_id", orgId)
        .in("proveedor_id", chunk)
        .neq("estado", "cancelada")
        .gte("fecha_emision", fechaDesde)
        .lte("fecha_emision", fechaHasta)
        .order("fecha_emision", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );
    facturasRaw.push(...lote);
  }

  // Excluir respaldos de notas de remisión (misma regla que conciliación bloque 3 para no contar 2 veces)
  const facturas = facturasRaw.filter(
    (f: any) => f.estado !== "cancelada" && f.tipo_documento !== "respaldo_nota"
  );

  // 3. Cargar todas las partidas de esas facturas en bloques de 1,000
  const facturaIds = facturas.map((f: any) => f.id);
  const partidasPorFactura = new Map<string, any[]>();
  for (let i = 0; i < facturaIds.length; i += CHUNK_IDS) {
    const chunk = facturaIds.slice(i, i + CHUNK_IDS);
    const lotePartidas = await cargarTodosEnLotes((from, to) =>
      supabase
        .from("factura_proveedor_partidas")
        .select("id, factura_id, tipo, descripcion, cantidad, precio_unitario, importe, clave_unidad, orden")
        .eq("organizacion_id", orgId)
        .in("factura_id", chunk)
        .order("orden", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );
    for (const part of lotePartidas) {
      const arr = partidasPorFactura.get(part.factura_id) || [];
      arr.push(part);
      partidasPorFactura.set(part.factura_id, arr);
    }
  }

  // 4. Procesar cada factura y agrupar por mes y proveedor (monedas MXN y USD separadas)
  const mesesMap = new Map<
    string,
    {
      mes: string;
      num_facturas: number;
      num_por_revisar: number;
      por_moneda: { MXN: MetricasMonedaAcero; USD: MetricasMonedaAcero };
      proveedoresMap: Map<
        string,
        {
          proveedor_id: string;
          proveedor_nombre: string;
          rfc: string | null;
          num_facturas: number;
          por_moneda: { MXN: MetricasMonedaAcero; USD: MetricasMonedaAcero };
        }
      >;
      facturas: any[];
    }
  >();

  const asegurarMes = (mes: string) => {
    let m = mesesMap.get(mes);
    if (!m) {
      m = {
        mes,
        num_facturas: 0,
        num_por_revisar: 0,
        por_moneda: { MXN: crearMetricasMonedaVacias(), USD: crearMetricasMonedaVacias() },
        proveedoresMap: new Map(),
        facturas: [],
      };
      mesesMap.set(mes, m);
    }
    return m;
  };

  const porRevisar: any[] = [];
  const totMoneda = { MXN: crearMetricasMonedaVacias(), USD: crearMetricasMonedaVacias() };
  let totalFacturasContadas = 0;

  for (const fac of facturas) {
    const prov = provMap.get(fac.proveedor_id);
    if (!prov) continue;
    const mes = String(fac.fecha_emision || "").slice(0, 7);
    if (!mes) continue;
    const mon: "MXN" | "USD" = fac.moneda === "USD" ? "USD" : "MXN";
    const parts = partidasPorFactura.get(fac.id) || [];

    let kilosFac = 0;
    let importeAceroFac = 0;
    let otrosCargosFac = 0;
    let descuentosFac = 0;
    const conceptosServicio: any[] = [];
    const conceptosNoPesoRevision: any[] = [];

    for (const part of parts) {
      const tipo = String(part.tipo || "").toLowerCase();
      const importe = redondear2(Number(part.importe || 0));

      if (tipo === "impuesto_trasladado" || tipo === "retencion") {
        continue; // Siempre sin IVA ni retenciones
      }
      if (tipo === "descuento") {
        descuentosFac = redondear2(descuentosFac + importe);
        continue;
      }
      if (tipo === "otro_cargo") {
        otrosCargosFac = redondear2(otrosCargosFac + importe);
        continue;
      }
      if (tipo === "concepto") {
        const claveNorm = String(part.clave_unidad || "").trim().toUpperCase();
        // 1) Unidad de peso (KGM, TNE, GRM, LBR) -> kilos e importe del acero
        const kilosPartida = convertirCantidadAKilos(Number(part.cantidad || 0), claveNorm);
        if (kilosPartida !== null) {
          kilosFac = redondear4(kilosFac + kilosPartida);
          importeAceroFac = redondear2(importeAceroFac + importe);
        } else if (UNIDADES_SERVICIO_ACERO.has(claveNorm)) {
          // 2) Unidad de servicio (E48, ACT) -> otros cargos (evaluado antes que UNIDADES_PIEZA)
          otrosCargosFac = redondear2(otrosCargosFac + importe);
          conceptosServicio.push({
            descripcion: part.descripcion,
            cantidad: Number(part.cantidad || 0),
            clave_unidad: claveNorm,
            importe,
          });
        } else {
          // 3) Cualquier otra unidad o sin unidad (H87, MTR, MTK, LTR, XBX, SET, KT, etc.) -> por revisar (NO entra a otros cargos ni al precio/kg)
          conceptosNoPesoRevision.push({
            descripcion: part.descripcion,
            cantidad: Number(part.cantidad || 0),
            clave_unidad: claveNorm || null,
            importe,
          });
        }
      }
    }

    const mesBucket = asegurarMes(mes);

    // Si la factura NO tiene ninguna partida en unidad de peso, va a "Por revisar" y sus importes NO entran al precio/kg
    if (kilosFac <= 0) {
      const soloCargos =
        conceptosNoPesoRevision.length === 0 && (conceptosServicio.length > 0 || otrosCargosFac > 0);
      if (conceptosNoPesoRevision.length > 0 || soloCargos || parts.length === 0) {
        const motivo: MotivoPorRevisarAcero = soloCargos ? "sin_kilos_solo_cargos" : "unidad_no_peso";
        mesBucket.num_por_revisar++;
        porRevisar.push({
          id: fac.id,
          folio: fac.folio,
          proveedor_id: fac.proveedor_id,
          proveedor_nombre: prov.nombre,
          fecha_emision: String(fac.fecha_emision || "").slice(0, 10),
          mes,
          moneda: mon,
          importe_factura: redondear2(Number(fac.importe || 0)),
          motivo,
          partidas_sin_peso: soloCargos ? conceptosServicio : conceptosNoPesoRevision,
        });
      }
      continue;
    }

    // Si la factura SÍ tiene acero en peso pero también trae conceptos en unidad no-peso/no-servicio, reportar en "Por revisar" sin meterlas al precio/kg
    if (conceptosNoPesoRevision.length > 0) {
      mesBucket.num_por_revisar++;
      porRevisar.push({
        id: fac.id,
        folio: fac.folio,
        proveedor_id: fac.proveedor_id,
        proveedor_nombre: prov.nombre,
        fecha_emision: String(fac.fecha_emision || "").slice(0, 10),
        mes,
        moneda: mon,
        importe_factura: redondear2(Number(fac.importe || 0)),
        motivo: "unidad_no_peso" as MotivoPorRevisarAcero,
        partidas_sin_peso: conceptosNoPesoRevision,
      });
    }

    // Restar descuentos en otros cargos
    const otrosNetos = redondear2(otrosCargosFac - descuentosFac);
    const metricasFac = finalizarMetricasMoneda({
      kilos: kilosFac,
      importe_acero: importeAceroFac,
      otros_cargos: otrosNetos,
      total_con_cargos: 0,
      precio_sin_cargos: null,
      precio_con_cargos: null,
    });

    totalFacturasContadas++;
    mesBucket.num_facturas++;
    acumularMetricas(mesBucket.por_moneda[mon], metricasFac);
    acumularMetricas(totMoneda[mon], metricasFac);

    let provMes = mesBucket.proveedoresMap.get(fac.proveedor_id);
    if (!provMes) {
      provMes = {
        proveedor_id: fac.proveedor_id,
        proveedor_nombre: prov.nombre,
        rfc: prov.rfc || null,
        num_facturas: 0,
        por_moneda: { MXN: crearMetricasMonedaVacias(), USD: crearMetricasMonedaVacias() },
      };
      mesBucket.proveedoresMap.set(fac.proveedor_id, provMes);
    }
    provMes.num_facturas++;
    acumularMetricas(provMes.por_moneda[mon], metricasFac);

    mesBucket.facturas.push({
      id: fac.id,
      folio: fac.folio,
      proveedor_id: fac.proveedor_id,
      proveedor_nombre: prov.nombre,
      fecha_emision: String(fac.fecha_emision || "").slice(0, 10),
      moneda: mon,
      tipo_documento: fac.tipo_documento || "factura",
      kilos: metricasFac.kilos,
      importe_acero: metricasFac.importe_acero,
      otros_cargos: metricasFac.otros_cargos,
      total_con_cargos: metricasFac.total_con_cargos,
      precio_sin_cargos: metricasFac.precio_sin_cargos,
      precio_con_cargos: metricasFac.precio_con_cargos,
    });
  }

  const meses = Array.from(mesesMap.values())
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map((m) => {
      const mxn = finalizarMetricasMoneda(m.por_moneda.MXN);
      const usd = finalizarMetricasMoneda(m.por_moneda.USD);
      const proveedoresMes = Array.from(m.proveedoresMap.values())
        .map((pm) => {
          const pMxn = finalizarMetricasMoneda(pm.por_moneda.MXN);
          const pUsd = finalizarMetricasMoneda(pm.por_moneda.USD);
          return {
            proveedor_id: pm.proveedor_id,
            proveedor_nombre: pm.proveedor_nombre,
            rfc: pm.rfc,
            num_facturas: pm.num_facturas,
            kilos_totales: redondear4(pMxn.kilos + pUsd.kilos),
            por_moneda: { MXN: pMxn, USD: pUsd },
          };
        })
        .sort((a, b) => b.kilos_totales - a.kilos_totales);

      return {
        mes: m.mes,
        kilos_totales: redondear4(mxn.kilos + usd.kilos),
        num_facturas: m.num_facturas,
        num_por_revisar: m.num_por_revisar,
        por_moneda: { MXN: mxn, USD: usd },
        proveedores: proveedoresMes,
        facturas: m.facturas,
      };
    });

  const totMxnFinal = finalizarMetricasMoneda(totMoneda.MXN);
  const totUsdFinal = finalizarMetricasMoneda(totMoneda.USD);

  return {
    rango: {
      desde_mes: desdeMes,
      hasta_mes: hastaMes,
      fecha_desde: fechaDesde,
      fecha_hasta: fechaHasta,
    },
    proveedores_acero_count: provIds.length,
    totales: {
      kilos_totales: redondear4(totMxnFinal.kilos + totUsdFinal.kilos),
      num_facturas: totalFacturasContadas,
      num_por_revisar: porRevisar.length,
      por_moneda: { MXN: totMxnFinal, USD: totUsdFinal },
    },
    meses,
    por_revisar: porRevisar,
  };
}

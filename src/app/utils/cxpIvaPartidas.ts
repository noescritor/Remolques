/**
 * Cálculo puro de IVA automático para partidas de facturas CxP.
 * Sin dependencias de React ni navegador (probable directo en Deno).
 */

export const TASAS_IVA_CXP = [0.16, 0.08, 0] as const;
export type TasaIvaCxp = (typeof TASAS_IVA_CXP)[number];
export type ModoIvaPartida = 'auto' | 'manual';

export interface PartidaIvaInput {
  tipo: string;
  descripcion?: string;
  cantidad?: number;
  precio_unitario?: number;
  importe: number;
  tasa_o_cuota?: number | null;
  _ivaModo?: ModoIvaPartida;
}

export function redondearCentavosIva(valor: number): number {
  const n = Number(valor);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Math.sign(n) * 1e-12) * 100) / 100;
}

/**
 * Base gravable para IVA automático:
 * (Σ importes de concepto − Σ importes de descuento), acotada a >= 0.
 */
export function calcularBaseIvaPartidas(partidas: ReadonlyArray<PartidaIvaInput>): number {
  let conceptos = 0;
  let descuentos = 0;
  for (const p of partidas || []) {
    const imp = Number(p?.importe) || 0;
    if (p?.tipo === 'concepto') {
      conceptos += imp;
    } else if (p?.tipo === 'descuento') {
      descuentos += imp;
    }
  }
  const base = redondearCentavosIva(conceptos - descuentos);
  return base > 0 ? base : 0;
}

/**
 * Calcula el importe de IVA redondeado a centavos:
 * round((Σ conceptos − Σ descuentos) × tasa, 2).
 */
export function calcularIvaAutomatico(
  partidas: ReadonlyArray<PartidaIvaInput>,
  tasa: number = 0.16,
): number {
  const t = Number(tasa);
  if (!Number.isFinite(t) || t <= 0) return 0;
  const base = calcularBaseIvaPartidas(partidas);
  if (base <= 0) return 0;
  return redondearCentavosIva(base * t);
}

/**
 * Etiqueta estándar de descripción para un renglón de IVA según tasa.
 */
export function descripcionIvaPorTasa(tasa: number): string {
  const pct = Math.round(Number(tasa || 0) * 100);
  return `IVA ${pct}%`;
}

/**
 * Al abrir una factura guardada en edición:
 * - Si viene de XML (tiene uuid_fiscal), SIEMPRE abre en 'manual' (nunca se recalcula).
 * - Si no viene de XML, abre en 'auto' solo si su importe coincide (±0.01) con el cálculo automático.
 */
export function determinarModoIvaAlAbrir(
  partidaIva: PartidaIvaInput,
  todasLasPartidas: ReadonlyArray<PartidaIvaInput>,
  tieneUuidFiscal: boolean,
): ModoIvaPartida {
  if (tieneUuidFiscal) return 'manual';
  if (partidaIva.tipo !== 'impuesto_trasladado') return 'manual';
  const tasa = partidaIva.tasa_o_cuota;
  if (tasa === null || tasa === undefined || !Number.isFinite(Number(tasa))) {
    return 'manual';
  }
  const tasaNum = Number(tasa);
  const esTasaSoportada = TASAS_IVA_CXP.some((t) => Math.abs(t - tasaNum) < 1e-6);
  if (!esTasaSoportada) return 'manual';

  const esperado = calcularIvaAutomatico(todasLasPartidas, tasaNum);
  const actual = Number(partidaIva.importe) || 0;
  return Math.abs(actual - esperado) <= 0.01 + 1e-9 ? 'auto' : 'manual';
}

/**
 * Recalcula los renglones de IVA que están en modo 'auto' y devuelve una nueva lista.
 * No modifica renglones en modo 'manual'.
 */
export function recalcularIvasAutomaticos<T extends PartidaIvaInput>(partidas: ReadonlyArray<T>): T[] {
  const base = calcularBaseIvaPartidas(partidas);
  return partidas.map((p) => {
    if (p.tipo !== 'impuesto_trasladado' || p._ivaModo !== 'auto') {
      return p;
    }
    const tasa = Number(p.tasa_o_cuota ?? 0.16);
    const nuevoImporte = Number.isFinite(tasa) && tasa > 0 ? redondearCentavosIva(base * tasa) : 0;
    return {
      ...p,
      cantidad: 1,
      precio_unitario: nuevoImporte,
      importe: nuevoImporte,
    };
  });
}

export const TAMANO_LOTE_IMPORTACION_PAGOS = 50;

export interface RespuestaLotePagos {
  importados: number;
  repetidos: number;
  errores: number;
  detalles?: any[];
}

export interface ResultadoImportacionEnLotes extends RespuestaLotePagos {
  total_filas: number;
  lotes_enviados: number;
}

/** Normaliza encabezados de Excel: sin acentos, minúsculas y espacios colapsados. */
export function normalizarEncabezadoExcel(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * L7: Busca primero coincidencia EXACTA de encabezado normalizado y solo si no
 * hay ninguna, recurre a coincidencia por subcadena (`includes`).
 */
export function buscarValorColumnaExcel(obj: Record<string, any>, candidatas: string[]): any {
  const entradas = Object.entries(obj || {}).map(([k, v]) => ({
    kn: normalizarEncabezadoExcel(k),
    v,
  }));
  const candsNorm = candidatas.map((c) => normalizarEncabezadoExcel(c)).filter(Boolean);

  for (const c of candsNorm) {
    const exacta = entradas.find((e) => e.kn === c);
    if (exacta) return exacta.v;
  }
  for (const e of entradas) {
    if (candsNorm.some((c) => e.kn.includes(c))) return e.v;
  }
  return '';
}

export interface FilaExcelPagoMapeada {
  fila: number;
  proveedor: string;
  rfc: string;
  fecha: any;
  monto: any;
  moneda: string;
  tipo_cambio: any;
  forma_pago: string;
  referencia: string;
  recibido_por: string;
  notas: string;
}

/** Mapea las filas crudas de XLSX a la estructura esperada por el backend de importación de pagos. */
export function mapearFilasExcelPagos(rows: Record<string, any>[]): FilaExcelPagoMapeada[] {
  return (rows || []).map((r, idx) => ({
    fila: idx + 2,
    proveedor: String(buscarValorColumnaExcel(r, ['proveedor', 'razon social', 'nombre']) || '').trim(),
    rfc: String(buscarValorColumnaExcel(r, ['rfc']) || '').trim(),
    fecha: buscarValorColumnaExcel(r, ['fecha']),
    monto: buscarValorColumnaExcel(r, ['monto', 'importe', 'pago']),
    moneda: String(buscarValorColumnaExcel(r, ['moneda']) || 'MXN').trim(),
    tipo_cambio: buscarValorColumnaExcel(r, ['tipo de cambio', 'tipo_cambio', 'tc']),
    forma_pago: String(buscarValorColumnaExcel(r, ['forma', 'metodo']) || 'transferencia').trim(),
    referencia: String(buscarValorColumnaExcel(r, ['referencia', 'folio', 'operacion']) || '').trim(),
    recibido_por: String(buscarValorColumnaExcel(r, ['recibio', 'recibido_por', 'recibido por']) || '').trim(),
    notas: String(buscarValorColumnaExcel(r, ['nota', 'observacion', 'concepto']) || '').trim(),
  }));
}

function claveFechaOrdenable(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '9999-99-99';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 100000) {
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '9999-99-99';
}

/**
 * L8: Ordena filas por fecha ascendente (y luego por folio/referencia) sin mutar el arreglo original.
 */
export function ordenarFilasPorFechaYFolio<T extends Record<string, any>>(filas: T[]): T[] {
  return [...(filas || [])].sort((a, b) => {
    const fa = claveFechaOrdenable(a?.fecha ?? a?.fecha_pago ?? a?.fecha_emision);
    const fb = claveFechaOrdenable(b?.fecha ?? b?.fecha_pago ?? b?.fecha_emision);
    if (fa !== fb) return fa.localeCompare(fb);
    const folA = String(a?.folio ?? a?.referencia ?? '').trim();
    const folB = String(b?.folio ?? b?.referencia ?? '').trim();
    if (folA !== folB) return folA.localeCompare(folB);
    return Number(a?.fila || 0) - Number(b?.fila || 0);
  });
}

export async function importarPagosEnLotes<T>(
  filas: T[],
  enviarLote: (lote: T[], indiceLote: number, totalLotes: number) => Promise<RespuestaLotePagos>,
  opciones: {
    tamanoLote?: number;
    onProgreso?: (procesados: number, total: number) => void;
  } = {}
): Promise<ResultadoImportacionEnLotes> {
  const tamanoLote = Math.max(1, opciones.tamanoLote ?? TAMANO_LOTE_IMPORTACION_PAGOS);
  const total = Array.isArray(filas) ? filas.length : 0;

  if (total === 0) {
    return { importados: 0, repetidos: 0, errores: 0, detalles: [], total_filas: 0, lotes_enviados: 0 };
  }

  // L8: ordenar por fecha (y luego por folio/referencia) antes de partir en lotes
  const filasOrdenadas = ordenarFilasPorFechaYFolio(filas as unknown as Record<string, any>[]) as unknown as T[];

  const totalLotes = Math.ceil(total / tamanoLote);
  let importados = 0;
  let repetidos = 0;
  let errores = 0;
  const detalles: any[] = [];
  let procesados = 0;

  opciones.onProgreso?.(0, total);

  for (let i = 0; i < total; i += tamanoLote) {
    const lote = filasOrdenadas.slice(i, i + tamanoLote);
    const indiceLote = Math.floor(i / tamanoLote) + 1;
    const res = await enviarLote(lote, indiceLote, totalLotes);
    importados += Number(res?.importados || 0);
    repetidos += Number(res?.repetidos || 0);
    errores += Number(res?.errores || 0);
    if (Array.isArray(res?.detalles)) {
      detalles.push(...res.detalles);
    }
    procesados = Math.min(total, i + lote.length);
    opciones.onProgreso?.(procesados, total);
  }

  return {
    importados,
    repetidos,
    errores,
    detalles,
    total_filas: total,
    lotes_enviados: totalLotes,
  };
}

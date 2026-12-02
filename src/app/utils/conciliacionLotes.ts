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

  const totalLotes = Math.ceil(total / tamanoLote);
  let importados = 0;
  let repetidos = 0;
  let errores = 0;
  const detalles: any[] = [];
  let procesados = 0;

  opciones.onProgreso?.(0, total);

  for (let i = 0; i < total; i += tamanoLote) {
    const lote = filas.slice(i, i + tamanoLote);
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

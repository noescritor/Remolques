/**
 * Helpers puros compartidos por las pantallas de CxP (CxpCfdiModal, CxpFacturasTab, CuentasPorPagarMain)
 * para garantizar que el frontend interprete exactamente las respuestas reales del servidor.
 */

export interface DetalleCfdiServidor {
  ok?: boolean;
  error?: string;
  ya_importado?: boolean;
  uuid_fiscal?: string;
  folio?: string;
  factura_id?: string;
}

export interface FilaResultadoCfdi {
  archivo: string;
  folio: string | null;
  uuid_fiscal: string | null;
  tipo: 'importada' | 'repetida' | 'error';
  motivo: string;
}

export interface ResumenResultadoCfdi {
  importadas: number;
  proveedores_creados: number;
  errores: number;
  repetidas: number;
  debeCerrarModal: boolean;
  filas: FilaResultadoCfdi[];
}

/**
 * D1: Interpreta la forma REAL que devuelve importarCFDIsMotor:
 * `{ importadas, proveedores_creados, detalles: [{ ok, error, ya_importado, uuid_fiscal, folio, factura_id }] }`
 * y mapea el nombre del archivo por posición con el arreglo `candidatos` enviado.
 */
export function interpretarResultadoImportacionCfdi(
  data: {
    importadas?: number;
    proveedores_creados?: number;
    detalles?: DetalleCfdiServidor[];
  },
  candidatos: Array<{ nombre?: string; nombre_archivo?: string; cfdi?: { folio?: string; uuid?: string } }> = []
): ResumenResultadoCfdi {
  const importadas = Number(data?.importadas || 0);
  const proveedores_creados = Number(data?.proveedores_creados || 0);
  const detalles = Array.isArray(data?.detalles) ? data.detalles : [];

  const filas: FilaResultadoCfdi[] = detalles.map((d, idx) => {
    const cand = candidatos[idx];
    const archivo =
      cand?.nombre ||
      cand?.nombre_archivo ||
      d.folio ||
      cand?.cfdi?.folio ||
      d.uuid_fiscal ||
      cand?.cfdi?.uuid ||
      `Archivo #${idx + 1}`;

    let tipo: 'importada' | 'repetida' | 'error';
    let motivo: string;

    if (d.ok === true) {
      tipo = 'importada';
      motivo = 'Registrada correctamente';
    } else if (d.ya_importado === true) {
      tipo = 'repetida';
      motivo = d.error || 'Ya fue importada anteriormente';
    } else {
      tipo = 'error';
      motivo = d.error || 'Error al importar comprobante';
    }

    return {
      archivo,
      folio: d.folio || cand?.cfdi?.folio || null,
      uuid_fiscal: d.uuid_fiscal || cand?.cfdi?.uuid || null,
      tipo,
      motivo,
    };
  });

  const errores = filas.filter((f) => f.tipo === 'error').length;
  const repetidas = filas.filter((f) => f.tipo === 'repetida').length;
  const debeCerrarModal = importadas > 0 && errores === 0 && repetidas === 0;

  return {
    importadas,
    proveedores_creados,
    errores,
    repetidas,
    debeCerrarModal,
    filas,
  };
}

/**
 * D2: Al confirmar una posible factura repetida, reenvía exactamente el mismo
 * payloadEnvio (conservando subtotal, impuestos_trasladados, impuestos_retenidos,
 * descuento y partidas) agregando únicamente `confirmo_duplicado: true`.
 */
export function construirPayloadConfirmarDuplicado<T extends Record<string, any>>(
  payloadEnvio: T
): T & { confirmo_duplicado: true } {
  return {
    ...payloadEnvio,
    confirmo_duplicado: true,
  };
}

export interface FiltrosFacturasEstado {
  proveedorFiltro: string;
  estadoFiltro: string;
  monedaFiltro: string;
  soloVencidas: boolean;
  busqueda: string;
  orden: 'recientes' | 'vencimiento';
  page: number;
}

/**
 * D5: Limpia únicamente los filtros activos que ocultarían la factura recién creada,
 * y fuerza orden='recientes' + page=1 para que siempre se vea de inmediato.
 */
export function calcularFiltrosTrasCrearFactura(
  actuales: FiltrosFacturasEstado,
  facturaPayload: { proveedor_id?: string; moneda?: string }
): FiltrosFacturasEstado {
  const siguiente: FiltrosFacturasEstado = {
    ...actuales,
    orden: 'recientes',
    page: 1,
    busqueda: '',
    soloVencidas: false,
  };

  if (
    siguiente.proveedorFiltro &&
    siguiente.proveedorFiltro !== 'todos' &&
    siguiente.proveedorFiltro !== facturaPayload.proveedor_id
  ) {
    siguiente.proveedorFiltro = 'todos';
  }

  if (
    siguiente.monedaFiltro &&
    siguiente.monedaFiltro !== 'todas' &&
    siguiente.monedaFiltro !== facturaPayload.moneda
  ) {
    siguiente.monedaFiltro = 'todas';
  }

  if (
    siguiente.estadoFiltro &&
    siguiente.estadoFiltro !== 'todas' &&
    siguiente.estadoFiltro !== 'abierta'
  ) {
    siguiente.estadoFiltro = 'todas';
  }

  return siguiente;
}

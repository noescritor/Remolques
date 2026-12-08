// Helpers puros para armar las hojas de Excel del Bloque 2 de Conciliación CxP:
// 1. Estado de cuenta por proveedor (comparable 1-a-1 con el estado de cuenta del proveedor)
// 2. Hoja "Facturas" del Excel general
// 3. Hoja "Complementos por pedir"

function r2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export interface MovimientoEstadoCuentaInput {
  tipo: 'factura' | 'pago' | 'nota_credito';
  no_factura: string;
  fecha: string;
  importe: number;
  pagado: number;
  notas_credito: number;
  saldo_por_pagar: number;
}

export function construirFilasEstadoCuentaExcel(params: {
  saldo_inicial: number;
  fecha_desde: string;
  facturas: Array<{ folio?: string | null; fecha_emision: string; importe: number; pagado: number; notas_credito?: number; saldo: number; tipo_documento?: string }>;
  pagos: Array<{ fecha_pago: string; monto: number; referencia?: string | null; anulado?: boolean }>;
  notas_credito: Array<{ fecha: string; folio?: string | null; importe: number; tipo?: string; anulada?: boolean }>;
}) {
  const saldoInicial = r2(params.saldo_inicial);
  const movimientos: MovimientoEstadoCuentaInput[] = [];

  for (const f of params.facturas || []) {
    if (f.tipo_documento === 'respaldo_nota') continue;
    movimientos.push({
      tipo: 'factura',
      no_factura: f.folio || 'Sin folio',
      fecha: String(f.fecha_emision || '').slice(0, 10),
      importe: r2(f.importe),
      pagado: r2(f.pagado),
      notas_credito: r2(f.notas_credito || 0),
      saldo_por_pagar: r2(f.saldo),
    });
  }

  for (const p of params.pagos || []) {
    if (p.anulado) continue;
    movimientos.push({
      tipo: 'pago',
      no_factura: p.referencia ? `PAGO ${p.referencia}` : 'PAGO',
      fecha: String(p.fecha_pago || '').slice(0, 10),
      importe: 0,
      pagado: r2(p.monto),
      notas_credito: 0,
      saldo_por_pagar: 0,
    });
  }

  for (const nc of params.notas_credito || []) {
    if (nc.anulada) continue;
    const pref = nc.tipo === 'devolucion' ? 'DEV' : nc.tipo === 'descuento' ? 'DESC' : 'NC';
    movimientos.push({
      tipo: 'nota_credito',
      no_factura: nc.folio ? `${pref} ${nc.folio}` : pref,
      fecha: String(nc.fecha || '').slice(0, 10),
      importe: 0,
      pagado: 0,
      notas_credito: r2(nc.importe),
      saldo_por_pagar: 0,
    });
  }

  // Orden cronológico (factura antes de pago/nota en la misma fecha)
  const ordenTipo: Record<string, number> = { factura: 0, nota_credito: 1, pago: 2 };
  movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha) || ordenTipo[a.tipo] - ordenTipo[b.tipo]);

  const filas: Array<Record<string, string | number>> = [];
  let acumulado = saldoInicial;

  filas.push({
    'No. de factura': 'SALDO INICIAL',
    Fecha: params.fecha_desde,
    Importe: 0,
    Pagado: 0,
    'Notas de crédito': 0,
    'Saldo por pagar': saldoInicial,
    'Saldo acumulado': acumulado,
  });

  let totalImporte = 0;
  let totalPagado = 0;
  let totalNotas = 0;

  for (const m of movimientos) {
    if (m.tipo === 'factura') {
      totalImporte = r2(totalImporte + m.importe);
      acumulado = r2(acumulado + m.importe);
    } else if (m.tipo === 'pago') {
      totalPagado = r2(totalPagado + m.pagado);
      acumulado = r2(acumulado - m.pagado);
    } else {
      totalNotas = r2(totalNotas + m.notas_credito);
      acumulado = r2(acumulado - m.notas_credito);
    }

    filas.push({
      'No. de factura': m.no_factura,
      Fecha: m.fecha,
      Importe: m.importe,
      Pagado: m.tipo === 'factura' ? m.pagado : m.pagado,
      'Notas de crédito': m.notas_credito,
      'Saldo por pagar': m.tipo === 'factura' ? m.saldo_por_pagar : 0,
      'Saldo acumulado': acumulado,
    });
  }

  filas.push({
    'No. de factura': 'TOTALES',
    Fecha: '',
    Importe: totalImporte,
    Pagado: totalPagado,
    'Notas de crédito': totalNotas,
    'Saldo por pagar': acumulado,
    'Saldo acumulado': acumulado,
  });

  return filas;
}

export function construirFilasFacturasGeneralExcel(
  facturas: Array<{
    proveedor_nombre?: string;
    rfc?: string;
    moneda?: string;
    folio?: string | null;
    fecha_emision: string;
    importe: number;
    pagado: number;
    notas_credito?: number;
    saldo: number;
    tipo_documento?: string;
  }>
) {
  return (facturas || [])
    .filter((f) => f.tipo_documento !== 'respaldo_nota')
    .sort((a, b) => {
      const fa = String(a.fecha_emision || '').slice(0, 10);
      const fb = String(b.fecha_emision || '').slice(0, 10);
      if (fa !== fb) return fa.localeCompare(fb);
      return String(a.folio || '').localeCompare(String(b.folio || ''));
    })
    .map((f) => ({
      Proveedor: f.proveedor_nombre || 'Proveedor',
      RFC: f.rfc || '',
      Moneda: f.moneda || 'MXN',
      'No. de factura': f.folio || 'Sin folio',
      Fecha: String(f.fecha_emision || '').slice(0, 10),
      Importe: r2(f.importe),
      Pagado: r2(f.pagado),
      'Notas de crédito': r2(f.notas_credito || 0),
      'Saldo por pagar': r2(f.saldo),
    }));
}

export function construirFilasFacturasPorPedirExcel(
  items: Array<{
    proveedor_nombre: string;
    rfc: string;
    folio: string;
    fecha_emision: string;
    moneda?: string;
    importe: number;
    pagado: number;
    facturado: number;
    monto_a_pedir: number;
    por_facturar?: number;
  }>
) {
  return (items || []).map((it) => ({
    Proveedor: it.proveedor_nombre,
    RFC: it.rfc || '',
    'Nota de remisión': it.folio || 'Sin folio',
    Fecha: String(it.fecha_emision || '').slice(0, 10),
    Moneda: it.moneda || 'MXN',
    'Importe nota': r2(it.importe),
    Pagado: r2(it.pagado),
    Facturado: r2(it.facturado),
    'Monto a pedir en factura': r2(it.monto_a_pedir),
    'Por facturar total': r2(it.por_facturar ?? Math.max(0, it.importe - it.facturado)),
  }));
}

export function construirFilasDevolucionesPendientesExcel(
  devoluciones: Array<{
    fecha: string;
    descripcion: string;
    cantidad: number;
    importe: number;
    estado: string;
    notas?: string | null;
  }>
) {
  return (devoluciones || [])
    .filter((d) => d.estado === 'pendiente')
    .map((d) => ({
      Fecha: String(d.fecha || '').slice(0, 10),
      Descripción: d.descripcion,
      Cantidad: Number(d.cantidad || 1),
      Importe: r2(d.importe),
      Estado: 'Pendiente',
      Notas: d.notas || '',
    }));
}

export function construirFilasComplementosPorPedirExcel(
  items: Array<{
    proveedor_nombre: string;
    rfc: string;
    folio: string;
    uuid_fiscal: string;
    pagos: Array<{ fecha_pago: string; monto: number }>;
    total_pagado: number;
    total_en_rep: number;
    diferencia: number;
    fecha_limite: string | null;
    motivo: string;
  }>
) {
  return (items || []).map((it) => ({
    Proveedor: it.proveedor_nombre,
    RFC: it.rfc,
    'No. de factura': it.folio,
    UUID: it.uuid_fiscal,
    Pagos: (it.pagos || []).map((p) => `${p.fecha_pago}: $${r2(p.monto).toFixed(2)}`).join(' | '),
    'Total pagado': r2(it.total_pagado),
    'Total en REP': r2(it.total_en_rep),
    Diferencia: r2(it.diferencia),
    'Fecha límite': it.fecha_limite || '',
    Motivo: it.motivo,
    Acción: 'Pedir complemento al proveedor',
  }));
}

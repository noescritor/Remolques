/**
 * Filas de los reportes de CxP, calculadas UNA sola vez y usadas por el PDF y por el
 * Excel, para que ambos muestren exactamente los mismos números.
 *
 *  - Reporte de facturación (CSV y Excel).
 *  - Reporte general por proveedor (PDF y Excel).
 *  - Estado de cuenta del proveedor (PDF y Excel).
 *
 * Funciones puras: sin React, sin red, sin `xlsx`.
 */
import type { ColumnaExcel, HojaExcel, ValorCelda } from './excelTipado.ts';
import { formatearMonedaDe } from './cuentasPorPagar.ts';

export type MonedaCxp = 'MXN' | 'USD';

function n(v: unknown): number {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
}

/** Redondeo a centavos sin arrastrar error de coma flotante. */
export function r2(v: unknown): number {
  return Math.round((n(v) + Number.EPSILON) * 100) / 100;
}

/** Suma en centavos enteros (para totales exactos). */
export function sumaCentavos(valores: unknown[]): number {
  let c = 0;
  for (const v of valores) c += Math.round(n(v) * 100);
  return c / 100;
}

function txt(v: unknown): string {
  return v === null || v === undefined ? '' : String(v);
}

// ───────────────────────── 1. REPORTE DE FACTURACIÓN ─────────────────────────

export interface FilaFacturacion {
  proveedor: string;
  rfc: string;
  folio: string;
  uuid: string;
  emision: string;
  vencimiento: string;
  moneda: string;
  subtotal: number;
  trasladados: number;
  retenidos: number;
  total: number;
  pagado: number;
  saldo: number;
  dias_atraso: number | null;
  estado: string;
}

export const COLUMNAS_FACTURACION: ColumnaExcel[] = [
  { encabezado: 'Proveedor', tipo: 'texto', ancho: 34 },
  { encabezado: 'RFC', tipo: 'texto', ancho: 16 },
  { encabezado: 'Folio / Serie', tipo: 'texto', ancho: 16 },
  { encabezado: 'UUID Fiscal', tipo: 'texto', ancho: 38 },
  { encabezado: 'Fecha Emisión', tipo: 'fecha', ancho: 14 },
  { encabezado: 'Fecha Vencimiento', tipo: 'fecha', ancho: 18 },
  { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
  { encabezado: 'Subtotal', tipo: 'moneda', ancho: 16 },
  { encabezado: 'Impuestos Trasladados', tipo: 'moneda', ancho: 22 },
  { encabezado: 'Impuestos Retenidos', tipo: 'moneda', ancho: 20 },
  { encabezado: 'Total Facturado', tipo: 'moneda', ancho: 17 },
  { encabezado: 'Monto Pagado', tipo: 'moneda', ancho: 16 },
  { encabezado: 'Saldo Pendiente', tipo: 'moneda', ancho: 17 },
  { encabezado: 'Días Atraso', tipo: 'entero', ancho: 12 },
  { encabezado: 'Estado', tipo: 'texto', ancho: 14 },
];

/** Una fila por factura, con los mismos campos y reglas que el CSV de siempre. */
export function construirFilasFacturacion(items: any[]): FilaFacturacion[] {
  return (items || []).map((it) => {
    const subtotalBruto = it.subtotal !== undefined && it.subtotal !== null ? it.subtotal : it.importe;
    const dias = it.dias_atraso;
    return {
      proveedor: txt(it.proveedor_nombre),
      rfc: txt(it.proveedor_rfc),
      folio: `${it.sucursal ? it.sucursal + ' ' : ''}${txt(it.folio)}`,
      uuid: it.uuid_fiscal || 'Sin UUID',
      emision: txt(it.fecha_emision),
      vencimiento: txt(it.fecha_vencimiento),
      moneda: txt(it.moneda),
      subtotal: n(subtotalBruto),
      trasladados: n(it.impuestos_trasladados),
      retenidos: n(it.impuestos_retenidos),
      total: n(it.importe),
      pagado: n(it.pagado),
      saldo: n(it.saldo),
      dias_atraso: dias === null || dias === undefined || dias === '' || !Number.isFinite(Number(dias)) ? null : Number(dias),
      estado: txt(it.estado),
    };
  });
}

function celdaMoneda(v: number, moneda: string): ValorCelda {
  return { v: r2(v), moneda };
}

/** Filas del Excel: mismas filas y columnas que el CSV, con números y fechas reales. */
export function filasExcelFacturacion(filas: FilaFacturacion[]): ValorCelda[][] {
  return filas.map((f) => [
    f.proveedor,
    f.rfc,
    f.folio,
    f.uuid,
    f.emision,
    f.vencimiento,
    f.moneda,
    celdaMoneda(f.subtotal, f.moneda),
    celdaMoneda(f.trasladados, f.moneda),
    celdaMoneda(f.retenidos, f.moneda),
    celdaMoneda(f.total, f.moneda),
    celdaMoneda(f.pagado, f.moneda),
    celdaMoneda(f.saldo, f.moneda),
    f.dias_atraso,
    f.estado,
  ]);
}

export function hojaExcelFacturacion(items: any[]): HojaExcel {
  return {
    nombre: 'Facturación',
    columnas: COLUMNAS_FACTURACION,
    filas: filasExcelFacturacion(construirFilasFacturacion(items)),
  };
}

function csvCelda(val: unknown): string {
  if (val === null || val === undefined) return '""';
  return `"${String(val).replace(/"/g, '""')}"`;
}

/** CSV completo (con BOM UTF-8). Mismo contenido que el CSV original del reporte. */
export function construirCsvFacturacion(filas: FilaFacturacion[]): string {
  const encabezados = COLUMNAS_FACTURACION.map((c) => c.encabezado);
  const filasCsv = filas.map((f) =>
    [
      csvCelda(f.proveedor),
      csvCelda(f.rfc),
      csvCelda(f.folio),
      csvCelda(f.uuid),
      csvCelda(f.emision),
      csvCelda(f.vencimiento),
      csvCelda(f.moneda),
      csvCelda(f.subtotal.toFixed(2)),
      csvCelda(f.trasladados.toFixed(2)),
      csvCelda(f.retenidos.toFixed(2)),
      csvCelda(f.total.toFixed(2)),
      csvCelda(f.pagado.toFixed(2)),
      csvCelda(f.saldo.toFixed(2)),
      csvCelda(f.dias_atraso),
      csvCelda(f.estado),
    ].join(','),
  );
  return '﻿' + [encabezados.join(','), ...filasCsv].join('\r\n');
}

export function nombreArchivoFacturacion(
  ext: 'csv' | 'xlsx',
  desde: string,
  hasta: string,
  hoy: string,
): string {
  const periodo = desde || hasta ? `_${desde || 'inicio'}_a_${hasta || hoy}` : '';
  return `reporte_facturacion_proveedores${periodo}_${hoy}.${ext}`;
}

// ───────────────────────── 2. REPORTE GENERAL POR PROVEEDOR ─────────────────

export interface FiltrosReporteCxp {
  moneda?: string;
}

export function resumenPedidosTexto(p: any): string {
  const total = Number(p?.num_pedidos || 0);
  if (total === 0) return '0';
  const partes: string[] = [];
  if (p.pedidos_pendientes) partes.push(`${p.pedidos_pendientes}P`);
  if (p.pedidos_recibidos) partes.push(`${p.pedidos_recibidos}R`);
  if (p.pedidos_cancelados) partes.push(`${p.pedidos_cancelados}C`);
  return partes.length > 0 ? `${total} (${partes.join('/')})` : String(total);
}

export interface FilaGeneralCxp {
  proveedor_id: string;
  proveedor: string;
  rfc: string;
  num_facturas: number;
  total_facturado: number;
  facturas_pagadas: number;
  facturas_con_abono: number;
  facturas_sin_pagar: number;
  facturas_canceladas: number;
  num_pagos: number;
  total_pagado: number;
  num_notas_credito: number;
  total_notas_credito: number;
  pedidos: string;
  saldo_inicial: number;
  debe_al_corte: number;
  saldo_a_favor: number;
}

export interface SeccionGeneralCxp {
  moneda: MonedaCxp;
  filas: FilaGeneralCxp[];
  totales: FilaGeneralCxp;
}

function filaGeneral(p: any, nombre?: string): FilaGeneralCxp {
  return {
    proveedor_id: txt(p?.proveedor_id),
    proveedor: nombre ?? txt(p?.proveedor_nombre),
    rfc: txt(p?.rfc),
    num_facturas: n(p?.num_facturas),
    total_facturado: n(p?.total_facturado),
    facturas_pagadas: n(p?.facturas_pagadas),
    facturas_con_abono: n(p?.facturas_con_abono),
    facturas_sin_pagar: n(p?.facturas_sin_pagar),
    facturas_canceladas: n(p?.facturas_canceladas),
    num_pagos: n(p?.num_pagos),
    total_pagado: n(p?.total_pagado),
    num_notas_credito: n(p?.num_notas_credito),
    total_notas_credito: n(p?.total_notas_credito),
    pedidos: resumenPedidosTexto(p),
    saldo_inicial: n(p?.saldo_inicial),
    debe_al_corte: n(p?.debe_al_corte ?? p?.saldo ?? 0),
    saldo_a_favor: n(p?.saldo_a_favor),
  };
}

/** Monedas que muestra el reporte general (misma regla que el PDF). */
export function monedasReporteGeneral(data: any, filtros: FiltrosReporteCxp): MonedaCxp[] {
  const proveedoresAll: any[] = Array.isArray(data?.proveedores) ? data.proveedores : [];
  const monedas = (['MXN', 'USD'] as const).filter((m) => {
    if (filtros?.moneda === 'MXN' || filtros?.moneda === 'USD') return filtros.moneda === m;
    const t = data?.totales_generales?.[m];
    const tieneFilas = proveedoresAll.some((p) => (p.moneda === 'USD' ? 'USD' : 'MXN') === m);
    return (
      tieneFilas ||
      (t &&
        (t.num_facturas > 0 ||
          t.num_pagos > 0 ||
          t.num_pedidos > 0 ||
          Math.abs(t.saldo_inicial || 0) > 0.005 ||
          Math.abs(t.saldo || 0) > 0.005))
    );
  });
  return monedas.length > 0 ? [...monedas] : ['MXN'];
}

/** Secciones por moneda del reporte general: las usa el PDF y el Excel. */
export function construirSeccionesGeneral(data: any, filtros: FiltrosReporteCxp): SeccionGeneralCxp[] {
  const proveedoresAll: any[] = Array.isArray(data?.proveedores) ? data.proveedores : [];
  return monedasReporteGeneral(data, filtros).map((mon) => {
    const filas = proveedoresAll
      .filter((p) => (p.moneda === 'USD' ? 'USD' : 'MXN') === mon)
      .map((p) => filaGeneral(p));
    const totales = filaGeneral(data?.totales_generales?.[mon] || {}, `TOTAL ${mon}`);
    return { moneda: mon, filas, totales };
  });
}

export function columnasGeneral(): ColumnaExcel[] {
  return [
    { encabezado: 'Proveedor', tipo: 'texto', ancho: 34 },
    { encabezado: 'RFC', tipo: 'texto', ancho: 16 },
    { encabezado: 'Facturas compradas', tipo: 'entero', ancho: 18 },
    { encabezado: 'Total facturado', tipo: 'moneda', ancho: 17 },
    { encabezado: 'Pagadas', tipo: 'entero', ancho: 10 },
    { encabezado: 'Con abono', tipo: 'entero', ancho: 11 },
    { encabezado: 'Sin pagar', tipo: 'entero', ancho: 11 },
    { encabezado: 'Canceladas', tipo: 'entero', ancho: 12 },
    { encabezado: 'Pagos del periodo (#)', tipo: 'entero', ancho: 20 },
    { encabezado: 'Pagos del periodo', tipo: 'moneda', ancho: 18 },
    { encabezado: 'Notas de crédito (#)', tipo: 'entero', ancho: 19 },
    { encabezado: 'Notas de crédito', tipo: 'moneda', ancho: 17 },
    { encabezado: 'Pedidos', tipo: 'texto', ancho: 14 },
    { encabezado: 'Saldo inicial', tipo: 'moneda', ancho: 16 },
    { encabezado: 'Debe al corte', tipo: 'moneda', ancho: 17 },
    { encabezado: 'Saldo a favor', tipo: 'moneda', ancho: 16 },
  ];
}

export function filaExcelGeneral(f: FilaGeneralCxp, moneda: MonedaCxp, esTotal = false): ValorCelda[] {
  return [
    f.proveedor,
    esTotal ? '' : f.rfc,
    f.num_facturas,
    celdaMoneda(f.total_facturado, moneda),
    f.facturas_pagadas,
    f.facturas_con_abono,
    f.facturas_sin_pagar,
    f.facturas_canceladas,
    f.num_pagos,
    celdaMoneda(f.total_pagado, moneda),
    f.num_notas_credito,
    celdaMoneda(f.total_notas_credito, moneda),
    f.pedidos,
    celdaMoneda(f.saldo_inicial, moneda),
    celdaMoneda(f.debe_al_corte, moneda),
    celdaMoneda(f.saldo_a_favor, moneda),
  ];
}

export interface MetaReporte {
  empresa?: string | null;
  rfc?: string | null;
  titulo: string;
  periodo: string;
  filtros: string;
  generadoPor: string;
  generadoEn: string;
}

function hojaParametros(meta: MetaReporte): HojaExcel {
  const filas: ValorCelda[][] = [
    ['Empresa', meta.empresa || 'Empresa'],
    ['RFC', meta.rfc || ''],
    ['Reporte', meta.titulo],
    ['Periodo', meta.periodo],
    ['Filtros', meta.filtros],
    ['Generado', meta.generadoEn],
    ['Por', meta.generadoPor || 'Usuario'],
  ];
  return {
    nombre: 'Datos del reporte',
    columnas: [
      { encabezado: 'Concepto', tipo: 'texto', ancho: 16 },
      { encabezado: 'Valor', tipo: 'texto', ancho: 70 },
    ],
    filas,
  };
}

/** Hojas del Excel general: una por moneda (con renglón TOTAL) y una de datos del reporte. */
export function construirHojasGeneralExcel(data: any, filtros: FiltrosReporteCxp, meta: MetaReporte): HojaExcel[] {
  const hojas: HojaExcel[] = construirSeccionesGeneral(data, filtros).map((s) => ({
    nombre: `Proveedores ${s.moneda}`,
    columnas: columnasGeneral(),
    filas: [
      ...s.filas.map((f) => filaExcelGeneral(f, s.moneda)),
      filaExcelGeneral(s.totales, s.moneda, true),
    ],
  }));
  hojas.push(hojaParametros(meta));
  return hojas;
}

// ───────────────────────── 3. ESTADO DE CUENTA DEL PROVEEDOR ─────────────────

export interface ResumenMonedaProveedor {
  moneda: MonedaCxp;
  num_facturas: number;
  total_facturado: number;
  facturas_pagadas: number;
  facturas_con_abono: number;
  facturas_sin_pagar: number;
  facturas_canceladas: number;
  num_pagos: number;
  total_pagado: number;
  num_notas_credito: number;
  total_notas_credito: number;
  debe_al_corte: number;
  saldo_inicial: number;
  saldo_a_favor: number;
}

export interface FacturaProveedorFila {
  id: string;
  folio: string;
  uuid_fiscal: string;
  emision: string;
  vencimiento: string;
  moneda: MonedaCxp;
  importe: number;
  pagado: number;
  saldo: number;
  estado: string;
}

export interface PagoProveedorFila {
  id: string;
  fecha: string;
  monto: number;
  moneda: MonedaCxp;
  metodo: string;
  referencia: string;
  recibio: string;
  aplicado: string;
}

export interface PedidoProveedorFila {
  id: string;
  folio: string;
  fecha: string;
  estado: string;
  partidas: string;
  facturas: string;
}

export interface NotaProveedorFila {
  id: string;
  fecha: string;
  folio: string;
  motivo: string;
  importe: number;
  moneda: MonedaCxp;
}

export interface DevolucionProveedorFila {
  id: string;
  fecha: string;
  estado: string;
  descripcion: string;
  importe: number;
  moneda: MonedaCxp;
}

export interface MovimientoProveedorFila {
  fecha: string;
  referencia: string;
  concepto: string;
  cargo: number;
  abono: number;
  saldo: number;
}

export interface MovimientosMoneda {
  moneda: MonedaCxp;
  filas: MovimientoProveedorFila[];
  debe_al_corte: number;
}

export interface DatosProveedorCxp {
  proveedor: { nombre: string; rfc: string; dias_credito: number };
  monedas: MonedaCxp[];
  resumen: ResumenMonedaProveedor[];
  facturas: FacturaProveedorFila[];
  pagos: PagoProveedorFila[];
  pedidos: PedidoProveedorFila[];
  notas: NotaProveedorFila[];
  devoluciones: DevolucionProveedorFila[];
  movimientos: MovimientosMoneda[];
}

function monedaDe(v: unknown): MonedaCxp {
  return String(v || 'MXN').toUpperCase() === 'USD' ? 'USD' : 'MXN';
}

/** Monedas que muestra el estado de cuenta del proveedor (misma regla que el PDF). */
export function monedasProveedor(detalle: any): MonedaCxp[] {
  const activas = (['MXN', 'USD'] as const).filter((m) => {
    const r = detalle?.resumen?.[m];
    const rc = detalle?.resumen_conteo?.[m];
    return (
      (r &&
        (Math.abs(r.saldo_inicial || 0) > 0.005 ||
          r.total_facturado > 0 ||
          r.total_pagado > 0 ||
          r.total_notas_credito > 0 ||
          Math.abs(r.saldo_final || 0) > 0.005)) ||
      (rc && (rc.num_facturas > 0 || rc.num_pagos > 0 || rc.num_pedidos > 0))
    );
  });
  return activas.length > 0 ? [...activas] : ['MXN'];
}

export function construirDatosProveedor(detalle: any): DatosProveedorCxp {
  const prov = detalle?.proveedor || {};
  const facturas: any[] = Array.isArray(detalle?.facturas) ? detalle.facturas : [];
  const pagos: any[] = Array.isArray(detalle?.pagos) ? detalle.pagos : [];
  const pedidos: any[] = Array.isArray(detalle?.pedidos) ? detalle.pedidos : [];
  const notas: any[] = Array.isArray(detalle?.notas_credito) ? detalle.notas_credito : [];
  const devoluciones: any[] = Array.isArray(detalle?.devoluciones) ? detalle.devoluciones : [];
  const monedas = monedasProveedor(detalle);

  return {
    proveedor: { nombre: txt(prov.nombre), rfc: txt(prov.rfc), dias_credito: n(prov.dias_credito) },
    monedas,
    resumen: monedas.map((mon) => {
      const rc = detalle?.resumen_conteo?.[mon] || {};
      const r = detalle?.resumen?.[mon] || {};
      return {
        moneda: mon,
        num_facturas: n(rc.num_facturas),
        total_facturado: n(r.total_facturado),
        facturas_pagadas: n(rc.facturas_pagadas),
        facturas_con_abono: n(rc.facturas_con_abono),
        facturas_sin_pagar: n(rc.facturas_sin_pagar),
        facturas_canceladas: n(rc.facturas_canceladas),
        num_pagos: n(rc.num_pagos),
        total_pagado: n(r.total_pagado),
        num_notas_credito: n(rc.num_notas_credito),
        total_notas_credito: n(r.total_notas_credito),
        debe_al_corte: n(r.saldo_final ?? rc.debe_al_corte ?? 0),
        saldo_inicial: n(r.saldo_inicial),
        saldo_a_favor: n(rc.saldo_a_favor),
      };
    }),
    facturas: facturas.map((f) => ({
      id: txt(f.id),
      folio: f.folio || '',
      uuid_fiscal: f.uuid_fiscal ? String(f.uuid_fiscal) : '',
      emision: txt(f.fecha_emision),
      vencimiento: txt(f.fecha_vencimiento),
      moneda: monedaDe(f.moneda),
      importe: n(f.importe),
      pagado: n(f.pagado),
      saldo: n(f.saldo),
      estado: f.estado_pago_texto || (f.saldo <= 0.01 ? 'Pagada' : 'Pendiente'),
    })),
    pagos: pagos.map((p) => ({
      id: txt(p.id),
      fecha: txt(p.fecha_pago),
      monto: n(p.monto),
      moneda: monedaDe(p.moneda),
      metodo: `${p.forma_pago || '—'}${p.anulado ? ' (Anulado)' : ''}`,
      referencia: p.referencia || '—',
      recibio: p.recibido_por || '—',
      aplicado:
        Array.isArray(p.aplicaciones) && p.aplicaciones.length > 0
          ? p.aplicaciones
              .map((a: any) => `${a.folio || a.factura_id?.slice(0, 6)} (${formatearMonedaDe(a.monto, p.moneda || 'MXN')})`)
              .join(', ')
          : p.es_anticipo
            ? 'Anticipo (saldo a favor)'
            : 'Sin aplicación',
    })),
    pedidos: pedidos.map((ped) => ({
      id: txt(ped.id),
      folio: txt(ped.folio),
      fecha: txt(ped.fecha),
      estado: txt(ped.estado),
      partidas:
        (ped.partidas || []).length > 0
          ? ped.partidas
              .slice(0, 6)
              .map((it: any) => `${it.cantidad} ${it.unidad || ''} ${it.material_nombre}`.trim())
              .join('; ') + (ped.partidas.length > 6 ? ` (+${ped.partidas.length - 6} más)` : '')
          : 'Sin partidas',
      facturas:
        (ped.facturas_ligadas || []).length > 0
          ? ped.facturas_ligadas.map((fl: any) => fl.folio || fl.id?.slice(0, 6)).join(', ')
          : 'Sin factura ligada',
    })),
    notas: notas.map((nc) => ({
      id: txt(nc.id),
      fecha: txt(nc.fecha),
      folio: `${nc.folio || nc.tipo || 'NC'}${nc.anulada ? ' (Anulada)' : ''}`,
      motivo: nc.motivo || nc.uuid_fiscal || '—',
      importe: n(nc.importe),
      moneda: monedaDe(nc.moneda),
    })),
    devoluciones: devoluciones.map((dv) => ({
      id: txt(dv.id),
      fecha: txt(dv.fecha),
      estado: dv.estado || '—',
      descripcion: dv.descripcion || dv.motivo || '—',
      importe: n(dv.importe),
      moneda: monedaDe(dv.moneda),
    })),
    movimientos: monedas.map((mon) => {
      const movs: any[] = Array.isArray(detalle?.movimientos?.[mon]) ? detalle.movimientos[mon] : [];
      return {
        moneda: mon,
        filas: movs.map((mv) => ({
          fecha: txt(mv.fecha),
          referencia: mv.referencia || '—',
          concepto: txt(mv.concepto),
          cargo: n(mv.cargo),
          abono: n(mv.abono),
          saldo: n(mv.saldo_acumulado),
        })),
        debe_al_corte: n(detalle?.resumen?.[mon]?.saldo_final ?? 0),
      };
    }),
  };
}

export function construirHojasProveedorExcel(detalle: any, meta: MetaReporte): HojaExcel[] {
  const d = construirDatosProveedor(detalle);
  const hojas: HojaExcel[] = [];

  hojas.push({
    nombre: 'Resumen',
    columnas: [
      { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
      { encabezado: 'Facturas compradas', tipo: 'entero', ancho: 19 },
      { encabezado: 'Total facturado', tipo: 'moneda', ancho: 17 },
      { encabezado: 'Pagadas', tipo: 'entero', ancho: 10 },
      { encabezado: 'Con abono', tipo: 'entero', ancho: 11 },
      { encabezado: 'Sin pagar', tipo: 'entero', ancho: 11 },
      { encabezado: 'Canceladas', tipo: 'entero', ancho: 12 },
      { encabezado: 'Pagos del periodo (#)', tipo: 'entero', ancho: 21 },
      { encabezado: 'Pagos del periodo', tipo: 'moneda', ancho: 18 },
      { encabezado: 'Notas de crédito (#)', tipo: 'entero', ancho: 20 },
      { encabezado: 'Notas de crédito', tipo: 'moneda', ancho: 17 },
      { encabezado: 'Saldo inicial', tipo: 'moneda', ancho: 16 },
      { encabezado: 'Debe al corte', tipo: 'moneda', ancho: 17 },
      { encabezado: 'Saldo a favor', tipo: 'moneda', ancho: 16 },
    ],
    filas: d.resumen.map((r) => [
      r.moneda,
      r.num_facturas,
      celdaMoneda(r.total_facturado, r.moneda),
      r.facturas_pagadas,
      r.facturas_con_abono,
      r.facturas_sin_pagar,
      r.facturas_canceladas,
      r.num_pagos,
      celdaMoneda(r.total_pagado, r.moneda),
      r.num_notas_credito,
      celdaMoneda(r.total_notas_credito, r.moneda),
      celdaMoneda(r.saldo_inicial, r.moneda),
      celdaMoneda(r.debe_al_corte, r.moneda),
      celdaMoneda(r.saldo_a_favor, r.moneda),
    ]),
  });

  hojas.push({
    nombre: 'Facturas',
    columnas: [
      { encabezado: 'Folio', tipo: 'texto', ancho: 16 },
      { encabezado: 'UUID', tipo: 'texto', ancho: 38 },
      { encabezado: 'Emisión', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Vence', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
      { encabezado: 'Importe', tipo: 'moneda', ancho: 16 },
      { encabezado: 'Pagado', tipo: 'moneda', ancho: 16 },
      { encabezado: 'Saldo', tipo: 'moneda', ancho: 16 },
      { encabezado: 'Estado', tipo: 'texto', ancho: 16 },
    ],
    filas: d.facturas.map((f) => [
      f.folio || '—',
      f.uuid_fiscal || 'Sin UUID',
      f.emision,
      f.vencimiento,
      f.moneda,
      celdaMoneda(f.importe, f.moneda),
      celdaMoneda(f.pagado, f.moneda),
      celdaMoneda(f.saldo, f.moneda),
      f.estado,
    ]),
  });

  hojas.push({
    nombre: 'Pagos',
    columnas: [
      { encabezado: 'Fecha', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Monto', tipo: 'moneda', ancho: 16 },
      { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
      { encabezado: 'Método', tipo: 'texto', ancho: 18 },
      { encabezado: 'Referencia', tipo: 'texto', ancho: 20 },
      { encabezado: 'Recibió', tipo: 'texto', ancho: 20 },
      { encabezado: 'Aplicado a facturas', tipo: 'texto', ancho: 50 },
    ],
    filas: d.pagos.map((p) => [
      p.fecha,
      celdaMoneda(p.monto, p.moneda),
      p.moneda,
      p.metodo,
      p.referencia,
      p.recibio,
      p.aplicado,
    ]),
  });

  hojas.push({
    nombre: 'Pedidos',
    columnas: [
      { encabezado: 'Folio', tipo: 'texto', ancho: 16 },
      { encabezado: 'Fecha', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Estado', tipo: 'texto', ancho: 14 },
      { encabezado: 'Partidas', tipo: 'texto', ancho: 60 },
      { encabezado: 'Facturas ligadas', tipo: 'texto', ancho: 30 },
    ],
    filas: d.pedidos.map((p) => [p.folio, p.fecha, p.estado, p.partidas, p.facturas]),
  });

  hojas.push({
    nombre: 'Notas de crédito',
    columnas: [
      { encabezado: 'Fecha', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Folio / Tipo', tipo: 'texto', ancho: 20 },
      { encabezado: 'Motivo / UUID', tipo: 'texto', ancho: 50 },
      { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
      { encabezado: 'Importe', tipo: 'moneda', ancho: 16 },
    ],
    filas: d.notas.map((x) => [x.fecha, x.folio, x.motivo, x.moneda, celdaMoneda(x.importe, x.moneda)]),
  });

  hojas.push({
    nombre: 'Devoluciones',
    columnas: [
      { encabezado: 'Fecha', tipo: 'fecha', ancho: 13 },
      { encabezado: 'Estado', tipo: 'texto', ancho: 16 },
      { encabezado: 'Descripción', tipo: 'texto', ancho: 50 },
      { encabezado: 'Moneda', tipo: 'texto', ancho: 9 },
      { encabezado: 'Importe', tipo: 'moneda', ancho: 16 },
    ],
    filas: d.devoluciones.map((x) => [x.fecha, x.estado, x.descripcion, x.moneda, celdaMoneda(x.importe, x.moneda)]),
  });

  for (const m of d.movimientos) {
    hojas.push({
      nombre: `Movimientos ${m.moneda}`,
      columnas: [
        { encabezado: 'Fecha', tipo: 'fecha', ancho: 13 },
        { encabezado: 'Referencia', tipo: 'texto', ancho: 20 },
        { encabezado: 'Concepto', tipo: 'texto', ancho: 50 },
        { encabezado: 'Cargo (+)', tipo: 'moneda', ancho: 16 },
        { encabezado: 'Abono (-)', tipo: 'moneda', ancho: 16 },
        { encabezado: 'Saldo', tipo: 'moneda', ancho: 16 },
      ],
      filas: [
        ...m.filas.map((x) => [
          x.fecha,
          x.referencia,
          x.concepto,
          x.cargo > 0 ? celdaMoneda(x.cargo, m.moneda) : null,
          x.abono > 0 ? celdaMoneda(x.abono, m.moneda) : null,
          celdaMoneda(x.saldo, m.moneda),
        ] as ValorCelda[]),
        ['', '', `DEBE AL CORTE (${m.moneda})`, null, null, celdaMoneda(m.debe_al_corte, m.moneda)] as ValorCelda[],
      ],
    });
  }

  hojas.push(hojaParametros(meta));
  return hojas;
}

export function nombreArchivoExcelGeneral(desde: string, hasta: string, hoy: string): string {
  return `CxP_proveedores_${desde}_${hasta}_${hoy}.xlsx`;
}

export function nombreArchivoExcelProveedor(slug: string, desde: string, hasta: string, hoy: string): string {
  return `CxP_${slug}_${desde}_${hasta}_${hoy}.xlsx`;
}

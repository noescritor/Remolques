import React from 'react';
import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import { formatearMonedaDe } from '../../utils/cuentasPorPagar';
import {
  PeriodoRapidoCxp,
  etiquetaPeriodoConFechas,
  formatearFechaCortaCxp,
  sanitizarNombreArchivoPdf,
} from '../../utils/periodosCxp';
import { construirDatosProveedor, construirSeccionesGeneral } from '../../utils/cxpReporteFilas';

export interface EmpresaPdfInfo {
  nombre?: string | null;
  rfc?: string | null;
}

export interface FiltrosPdfInfo {
  periodo: PeriodoRapidoCxp;
  desde: string;
  hasta: string;
  moneda?: string;
  estado_fiscal?: string;
  busqueda?: string;
  proveedor_nombre?: string;
}

const styles = StyleSheet.create({
  pageLandscape: {
    paddingTop: 24,
    paddingBottom: 34,
    paddingHorizontal: 22,
    fontSize: 7.5,
    fontFamily: 'Helvetica',
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  pagePortrait: {
    paddingTop: 26,
    paddingBottom: 36,
    paddingHorizontal: 24,
    fontSize: 8,
    fontFamily: 'Helvetica',
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  header: {
    borderBottomWidth: 1.5,
    borderBottomColor: '#1f2937',
    paddingBottom: 8,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: {
    width: '62%',
  },
  headerRight: {
    width: '36%',
    textAlign: 'right',
  },
  companyName: {
    fontSize: 11,
    fontFamily: 'Helvetica-Bold',
    color: '#111827',
    marginBottom: 2,
  },
  title: {
    fontSize: 10,
    fontFamily: 'Helvetica-Bold',
    color: '#1d4ed8',
    marginTop: 2,
  },
  metaText: {
    fontSize: 7.5,
    color: '#374151',
    marginTop: 1.5,
  },
  sectionTitle: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: '#111827',
    backgroundColor: '#f3f4f6',
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginTop: 10,
    marginBottom: 4,
    borderLeftWidth: 3,
    borderLeftColor: '#1d4ed8',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1f2937',
    color: '#ffffff',
    fontFamily: 'Helvetica-Bold',
    fontSize: 7,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 3.5,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  tableRowAlt: {
    backgroundColor: '#f9fafb',
  },
  tableTotal: {
    flexDirection: 'row',
    backgroundColor: '#e5e7eb',
    borderTopWidth: 1,
    borderTopColor: '#1f2937',
    fontFamily: 'Helvetica-Bold',
    fontSize: 7.5,
    paddingVertical: 4.5,
    paddingHorizontal: 4,
  },
  cellLeft: { textAlign: 'left', paddingRight: 3 },
  cellRight: { textAlign: 'right', paddingLeft: 3 },
  cellCenter: { textAlign: 'center', paddingHorizontal: 2 },
  muted: { color: '#6b7280', fontSize: 6.5 },
  bold: { fontFamily: 'Helvetica-Bold' },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  summaryCard: {
    width: '23.5%',
    borderWidth: 0.75,
    borderColor: '#d1d5db',
    borderRadius: 3,
    padding: 5,
    backgroundColor: '#f9fafb',
  },
  summaryLabel: {
    fontSize: 6.5,
    color: '#4b5563',
    marginBottom: 2,
  },
  summaryValue: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    color: '#111827',
  },
  emptyMsg: {
    fontSize: 7.5,
    color: '#6b7280',
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  footer: {
    position: 'absolute',
    bottom: 14,
    left: 22,
    right: 22,
    borderTopWidth: 0.5,
    borderTopColor: '#d1d5db',
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7,
    color: '#6b7280',
  },
});

export function describirFiltros(filtros: FiltrosPdfInfo): string {
  const partes: string[] = [];
  if (filtros.moneda && filtros.moneda !== 'todas') partes.push(`Moneda: ${filtros.moneda}`);
  if (filtros.estado_fiscal && filtros.estado_fiscal !== 'todos') {
    partes.push(`Estado fiscal: ${filtros.estado_fiscal}`);
  }
  if (filtros.busqueda && filtros.busqueda.trim()) partes.push(`Búsqueda: "${filtros.busqueda.trim()}"`);
  if (filtros.proveedor_nombre) partes.push(`Proveedor: ${filtros.proveedor_nombre}`);
  return partes.length > 0 ? partes.join(' · ') : 'Sin filtros adicionales';
}

// ── 1. PDF GENERAL (todos los proveedores, separado por moneda) ──

export interface CxpReporteGeneralPDFProps {
  data: any;
  empresa: EmpresaPdfInfo;
  filtros: FiltrosPdfInfo;
  generadoPor: string;
  generadoEn: string;
}

export function CxpReporteGeneralPDF({
  data,
  empresa,
  filtros,
  generadoPor,
  generadoEn,
}: CxpReporteGeneralPDFProps) {
  const proveedoresAll: any[] = Array.isArray(data?.proveedores) ? data.proveedores : [];
  // Mismas filas que el Excel general (utils/cxpReporteFilas.ts)
  const secciones = construirSeccionesGeneral(data, filtros);
  const periodoTexto = etiquetaPeriodoConFechas(filtros.periodo, filtros.desde, filtros.hasta);

  return (
    <Document title={`Reporte CxP Proveedores ${filtros.desde} a ${filtros.hasta}`}>
      <Page size="LETTER" orientation="landscape" style={styles.pageLandscape}>
        {/* Encabezado repetido en cada página */}
        <View style={styles.header} fixed>
          <View style={styles.headerLeft}>
            <Text style={styles.companyName}>
              {empresa?.nombre || 'Empresa'}
            </Text>
            {empresa?.rfc ? <Text style={styles.metaText}>RFC: {empresa.rfc}</Text> : null}
            <Text style={styles.title}>Reporte de Cuentas por Pagar por Proveedor</Text>
            <Text style={styles.metaText}>Periodo: {periodoTexto}</Text>
            <Text style={styles.metaText}>Filtros: {describirFiltros(filtros)}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.metaText}>Generado: {generadoEn}</Text>
            <Text style={styles.metaText}>Por: {generadoPor || 'Usuario'}</Text>
            <Text style={styles.metaText}>
              Proveedores: {proveedoresAll.length}
            </Text>
            <Text style={styles.muted}>Monedas separadas (sin conversión)</Text>
          </View>
        </View>

        {secciones.map(({ moneda: mon, filas, totales: tot }) => {
          return (
            <View key={mon} wrap>
              <Text style={styles.sectionTitle}>
                Moneda {mon} ({filas.length} {filas.length === 1 ? 'proveedor' : 'proveedores'})
              </Text>

              {/* Encabezado de tabla repetido en saltos de página */}
              <View style={styles.tableHeader} fixed>
                <Text style={[styles.cellLeft, { width: '17%' }]}>Proveedor</Text>
                <Text style={[styles.cellRight, { width: '10%' }]}>Compradas</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>Pag.</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>Abon.</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>S/Pag</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>Canc.</Text>
                <Text style={[styles.cellRight, { width: '11%' }]}>Pagos periodo</Text>
                <Text style={[styles.cellRight, { width: '8.5%' }]}>Notas créd.</Text>
                <Text style={[styles.cellCenter, { width: '6.5%' }]}>Pedidos</Text>
                <Text style={[styles.cellRight, { width: '9.5%' }]}>Saldo inicial</Text>
                <Text style={[styles.cellRight, { width: '10.5%' }]}>Debe al corte</Text>
                <Text style={[styles.cellRight, { width: '9%' }]}>Saldo favor</Text>
              </View>

              {filas.length === 0 ? (
                <Text style={styles.emptyMsg}>Sin movimientos en {mon} para el periodo seleccionado.</Text>
              ) : (
                filas.map((p, idx) => (
                  <View
                    key={`${p.proveedor_id}-${mon}`}
                    style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                    wrap={false}
                  >
                    <View style={[styles.cellLeft, { width: '17%' }]}>
                      <Text style={styles.bold}>{p.proveedor}</Text>
                      {p.rfc ? <Text style={styles.muted}>{p.rfc}</Text> : null}
                    </View>
                    <View style={[styles.cellRight, { width: '10%' }]}>
                      <Text>{p.num_facturas || 0} fac.</Text>
                      <Text style={styles.muted}>{formatearMonedaDe(p.total_facturado || 0, mon)}</Text>
                    </View>
                    <Text style={[styles.cellCenter, { width: '4.5%' }]}>{p.facturas_pagadas ?? 0}</Text>
                    <Text style={[styles.cellCenter, { width: '4.5%' }]}>{p.facturas_con_abono ?? 0}</Text>
                    <Text style={[styles.cellCenter, { width: '4.5%' }]}>{p.facturas_sin_pagar ?? 0}</Text>
                    <Text style={[styles.cellCenter, { width: '4.5%' }]}>{p.facturas_canceladas ?? 0}</Text>
                    <View style={[styles.cellRight, { width: '11%' }]}>
                      <Text>{p.num_pagos ?? 0} pag.</Text>
                      <Text style={styles.muted}>{formatearMonedaDe(p.total_pagado || 0, mon)}</Text>
                    </View>
                    <View style={[styles.cellRight, { width: '8.5%' }]}>
                      <Text>{p.num_notas_credito ?? 0}</Text>
                      <Text style={styles.muted}>
                        {(p.total_notas_credito || 0) > 0 ? formatearMonedaDe(p.total_notas_credito, mon) : '—'}
                      </Text>
                    </View>
                    <Text style={[styles.cellCenter, { width: '6.5%' }]}>{p.pedidos}</Text>
                    <Text style={[styles.cellRight, { width: '9.5%' }]}>
                      {formatearMonedaDe(p.saldo_inicial || 0, mon)}
                    </Text>
                    <Text style={[styles.cellRight, styles.bold, { width: '10.5%' }]}>
                      {formatearMonedaDe(p.debe_al_corte, mon)}
                    </Text>
                    <Text style={[styles.cellRight, { width: '9%' }]}>
                      {(p.saldo_a_favor || 0) > 0 ? formatearMonedaDe(p.saldo_a_favor, mon) : '—'}
                    </Text>
                  </View>
                ))
              )}

              {/* Fila de totales */}
              <View style={styles.tableTotal} wrap={false}>
                <Text style={[styles.cellLeft, { width: '17%' }]}>TOTAL {mon}</Text>
                <View style={[styles.cellRight, { width: '10%' }]}>
                  <Text>{tot.num_facturas || 0} fac.</Text>
                  <Text>{formatearMonedaDe(tot.total_facturado || 0, mon)}</Text>
                </View>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>{tot.facturas_pagadas ?? 0}</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>{tot.facturas_con_abono ?? 0}</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>{tot.facturas_sin_pagar ?? 0}</Text>
                <Text style={[styles.cellCenter, { width: '4.5%' }]}>{tot.facturas_canceladas ?? 0}</Text>
                <View style={[styles.cellRight, { width: '11%' }]}>
                  <Text>{tot.num_pagos ?? 0} pag.</Text>
                  <Text>{formatearMonedaDe(tot.total_pagado || 0, mon)}</Text>
                </View>
                <View style={[styles.cellRight, { width: '8.5%' }]}>
                  <Text>{tot.num_notas_credito ?? 0}</Text>
                  <Text>{formatearMonedaDe(tot.total_notas_credito || 0, mon)}</Text>
                </View>
                <Text style={[styles.cellCenter, { width: '6.5%' }]}>{tot.pedidos}</Text>
                <Text style={[styles.cellRight, { width: '9.5%' }]}>
                  {formatearMonedaDe(tot.saldo_inicial || 0, mon)}
                </Text>
                <Text style={[styles.cellRight, { width: '10.5%' }]}>
                  {formatearMonedaDe(tot.debe_al_corte, mon)}
                </Text>
                <Text style={[styles.cellRight, { width: '9%' }]}>
                  {formatearMonedaDe(tot.saldo_a_favor || 0, mon)}
                </Text>
              </View>
            </View>
          );
        })}

        {/* Pie de página con numeración */}
        <View style={styles.footer} fixed>
          <Text>
            {empresa?.nombre || 'Empresa'} · Reporte de Cuentas por Pagar ({periodoTexto})
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

// ── 2. PDF DEL PROVEEDOR (detalle completo + movimientos hasta Debe al corte) ──

export interface CxpReporteProveedorPDFProps {
  detalle: any;
  empresa: EmpresaPdfInfo;
  filtros: FiltrosPdfInfo;
  generadoPor: string;
  generadoEn: string;
}

export function CxpReporteProveedorPDF({
  detalle,
  empresa,
  filtros,
  generadoPor,
  generadoEn,
}: CxpReporteProveedorPDFProps) {
  const prov = detalle?.proveedor || {};
  // Mismas filas que el Excel del proveedor (utils/cxpReporteFilas.ts)
  const datos = construirDatosProveedor(detalle);
  const { facturas, pagos, pedidos, notas, devoluciones } = datos;
  const periodoTexto = etiquetaPeriodoConFechas(filtros.periodo, filtros.desde, filtros.hasta);

  return (
    <Document title={`CxP ${prov.nombre || 'Proveedor'} ${filtros.desde} a ${filtros.hasta}`}>
      <Page size="LETTER" orientation="portrait" style={styles.pagePortrait}>
        {/* Encabezado */}
        <View style={styles.header} fixed>
          <View style={styles.headerLeft}>
            <Text style={styles.companyName}>{empresa?.nombre || 'Empresa'}</Text>
            {empresa?.rfc ? <Text style={styles.metaText}>RFC: {empresa.rfc}</Text> : null}
            <Text style={styles.title}>Estado de Cuenta de Proveedor</Text>
            <Text style={styles.metaText}>
              Proveedor: {prov.nombre || 'Proveedor'}
              {prov.rfc ? ` · RFC: ${prov.rfc}` : ''}
              {` · Crédito: ${prov.dias_credito ?? 0} días`}
            </Text>
            <Text style={styles.metaText}>Periodo: {periodoTexto}</Text>
            <Text style={styles.metaText}>Filtros: {describirFiltros(filtros)}</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.metaText}>Generado: {generadoEn}</Text>
            <Text style={styles.metaText}>Por: {generadoPor || 'Usuario'}</Text>
            {detalle?.facturas_canceladas > 0 ? (
              <Text style={styles.muted}>Canceladas en periodo: {detalle.facturas_canceladas}</Text>
            ) : null}
          </View>
        </View>

        {/* Resumen de cifras por moneda */}
        {datos.resumen.map((r) => {
          const mon = r.moneda;
          return (
            <View key={`res-${mon}`} wrap={false}>
              <Text style={styles.sectionTitle}>Resumen {mon}</Text>
              <View style={styles.summaryGrid}>
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>Facturas compradas</Text>
                  <Text style={styles.summaryValue}>{r.num_facturas}</Text>
                  <Text style={styles.muted}>
                    {formatearMonedaDe(r.total_facturado || 0, mon)}
                  </Text>
                </View>
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>Pag. / Abono / Sin pagar</Text>
                  <Text style={styles.summaryValue}>
                    {r.facturas_pagadas} / {r.facturas_con_abono} / {r.facturas_sin_pagar}
                  </Text>
                  <Text style={styles.muted}>Canceladas: {r.facturas_canceladas}</Text>
                </View>
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>Pagos en periodo ({r.num_pagos})</Text>
                  <Text style={styles.summaryValue}>{formatearMonedaDe(r.total_pagado || 0, mon)}</Text>
                  <Text style={styles.muted}>
                    Notas ({r.num_notas_credito}): {formatearMonedaDe(r.total_notas_credito || 0, mon)}
                  </Text>
                </View>
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryLabel}>Debe al corte</Text>
                  <Text style={styles.summaryValue}>
                    {formatearMonedaDe(r.debe_al_corte, mon)}
                  </Text>
                  <Text style={styles.muted}>
                    Inicial: {formatearMonedaDe(r.saldo_inicial || 0, mon)} · Favor: {formatearMonedaDe(r.saldo_a_favor || 0, mon)}
                  </Text>
                </View>
              </View>
            </View>
          );
        })}

        {/* Facturas del periodo */}
        <View wrap>
          <Text style={styles.sectionTitle}>Facturas del periodo ({facturas.length})</Text>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.cellLeft, { width: '13%' }]}>Folio</Text>
            <Text style={[styles.cellLeft, { width: '21%' }]}>UUID</Text>
            <Text style={[styles.cellCenter, { width: '11%' }]}>Emisión</Text>
            <Text style={[styles.cellCenter, { width: '11%' }]}>Vence</Text>
            <Text style={[styles.cellRight, { width: '11%' }]}>Importe</Text>
            <Text style={[styles.cellRight, { width: '11%' }]}>Pagado</Text>
            <Text style={[styles.cellRight, { width: '11%' }]}>Saldo</Text>
            <Text style={[styles.cellCenter, { width: '11%' }]}>Estado</Text>
          </View>
          {facturas.length === 0 ? (
            <Text style={styles.emptyMsg}>Sin facturas emitidas en el periodo.</Text>
          ) : (
            facturas.map((f, idx) => (
              <View
                key={f.id}
                style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                wrap={false}
              >
                <Text style={[styles.cellLeft, styles.bold, { width: '13%' }]}>{f.folio || '—'}</Text>
                <Text style={[styles.cellLeft, styles.muted, { width: '21%' }]}>
                  {f.uuid_fiscal ? String(f.uuid_fiscal).slice(0, 22) : 'Sin UUID'}
                </Text>
                <Text style={[styles.cellCenter, { width: '11%' }]}>
                  {formatearFechaCortaCxp(f.emision)}
                </Text>
                <Text style={[styles.cellCenter, { width: '11%' }]}>
                  {formatearFechaCortaCxp(f.vencimiento)}
                </Text>
                <Text style={[styles.cellRight, { width: '11%' }]}>
                  {formatearMonedaDe(f.importe || 0, f.moneda || 'MXN')}
                </Text>
                <Text style={[styles.cellRight, { width: '11%' }]}>
                  {formatearMonedaDe(f.pagado || 0, f.moneda || 'MXN')}
                </Text>
                <Text style={[styles.cellRight, styles.bold, { width: '11%' }]}>
                  {formatearMonedaDe(f.saldo || 0, f.moneda || 'MXN')}
                </Text>
                <Text style={[styles.cellCenter, { width: '11%' }]}>
                  {f.estado}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Pagos del periodo */}
        <View wrap>
          <Text style={styles.sectionTitle}>Pagos del periodo ({pagos.length})</Text>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.cellCenter, { width: '12%' }]}>Fecha</Text>
            <Text style={[styles.cellRight, { width: '14%' }]}>Monto</Text>
            <Text style={[styles.cellCenter, { width: '13%' }]}>Método</Text>
            <Text style={[styles.cellLeft, { width: '16%' }]}>Referencia</Text>
            <Text style={[styles.cellLeft, { width: '15%' }]}>Recibió</Text>
            <Text style={[styles.cellLeft, { width: '30%' }]}>Aplicado a facturas</Text>
          </View>
          {pagos.length === 0 ? (
            <Text style={styles.emptyMsg}>Sin pagos registrados en el periodo.</Text>
          ) : (
            pagos.map((p, idx) => (
              <View
                key={p.id}
                style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                wrap={false}
              >
                <Text style={[styles.cellCenter, { width: '12%' }]}>
                  {formatearFechaCortaCxp(p.fecha)}
                </Text>
                <Text style={[styles.cellRight, styles.bold, { width: '14%' }]}>
                  {formatearMonedaDe(p.monto || 0, p.moneda || 'MXN')}
                </Text>
                <Text style={[styles.cellCenter, { width: '13%' }]}>{p.metodo}</Text>
                <Text style={[styles.cellLeft, { width: '16%' }]}>{p.referencia}</Text>
                <Text style={[styles.cellLeft, { width: '15%' }]}>{p.recibio}</Text>
                <Text style={[styles.cellLeft, styles.muted, { width: '30%' }]}>{p.aplicado}</Text>
              </View>
            ))
          )}
        </View>

        {/* Pedidos (órdenes de compra) del periodo */}
        <View wrap>
          <Text style={styles.sectionTitle}>Pedidos (órdenes de compra) del periodo ({pedidos.length})</Text>
          <View style={styles.tableHeader} fixed>
            <Text style={[styles.cellLeft, { width: '14%' }]}>Folio</Text>
            <Text style={[styles.cellCenter, { width: '12%' }]}>Fecha</Text>
            <Text style={[styles.cellCenter, { width: '12%' }]}>Estado</Text>
            <Text style={[styles.cellLeft, { width: '37%' }]}>Partidas</Text>
            <Text style={[styles.cellLeft, { width: '25%' }]}>Facturas ligadas</Text>
          </View>
          {pedidos.length === 0 ? (
            <Text style={styles.emptyMsg}>Sin pedidos registrados en el periodo.</Text>
          ) : (
            pedidos.map((ped, idx) => (
              <View
                key={ped.id}
                style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                wrap={false}
              >
                <Text style={[styles.cellLeft, styles.bold, { width: '14%' }]}>{ped.folio}</Text>
                <Text style={[styles.cellCenter, { width: '12%' }]}>
                  {formatearFechaCortaCxp(ped.fecha)}
                </Text>
                <Text style={[styles.cellCenter, { width: '12%' }]}>{ped.estado}</Text>
                <Text style={[styles.cellLeft, styles.muted, { width: '37%' }]}>{ped.partidas}</Text>
                <Text style={[styles.cellLeft, styles.muted, { width: '25%' }]}>{ped.facturas}</Text>
              </View>
            ))
          )}
        </View>

        {/* Notas de crédito y devoluciones */}
        <View wrap>
          <Text style={styles.sectionTitle}>
            Notas de crédito ({notas.length}) y Devoluciones ({devoluciones.length})
          </Text>
          {notas.length === 0 && devoluciones.length === 0 ? (
            <Text style={styles.emptyMsg}>Sin notas de crédito ni devoluciones en el periodo.</Text>
          ) : (
            <>
              {notas.length > 0 && (
                <View wrap>
                  <View style={styles.tableHeader} fixed>
                    <Text style={[styles.cellCenter, { width: '14%' }]}>Fecha</Text>
                    <Text style={[styles.cellLeft, { width: '16%' }]}>Folio / Tipo</Text>
                    <Text style={[styles.cellLeft, { width: '48%' }]}>Motivo / UUID</Text>
                    <Text style={[styles.cellRight, { width: '22%' }]}>Importe</Text>
                  </View>
                  {notas.map((nc, idx) => (
                    <View
                      key={nc.id}
                      style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                      wrap={false}
                    >
                      <Text style={[styles.cellCenter, { width: '14%' }]}>
                        {formatearFechaCortaCxp(nc.fecha)}
                      </Text>
                      <Text style={[styles.cellLeft, { width: '16%' }]}>
                        {nc.folio}
                      </Text>
                      <Text style={[styles.cellLeft, styles.muted, { width: '48%' }]}>
                        {nc.motivo}
                      </Text>
                      <Text style={[styles.cellRight, styles.bold, { width: '22%' }]}>
                        {formatearMonedaDe(nc.importe || 0, nc.moneda || 'MXN')}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
              {devoluciones.length > 0 && (
                <View wrap>
                  <View style={[styles.tableHeader, { marginTop: 4 }]} fixed>
                    <Text style={[styles.cellCenter, { width: '14%' }]}>Fecha</Text>
                    <Text style={[styles.cellCenter, { width: '18%' }]}>Estado</Text>
                    <Text style={[styles.cellLeft, { width: '46%' }]}>Descripción devolución</Text>
                    <Text style={[styles.cellRight, { width: '22%' }]}>Importe</Text>
                  </View>
                  {devoluciones.map((dv, idx) => (
                    <View
                      key={dv.id}
                      style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                      wrap={false}
                    >
                      <Text style={[styles.cellCenter, { width: '14%' }]}>
                        {formatearFechaCortaCxp(dv.fecha)}
                      </Text>
                      <Text style={[styles.cellCenter, { width: '18%' }]}>{dv.estado}</Text>
                      <Text style={[styles.cellLeft, styles.muted, { width: '46%' }]}>
                        {dv.descripcion}
                      </Text>
                      <Text style={[styles.cellRight, styles.bold, { width: '22%' }]}>
                        {formatearMonedaDe(dv.importe || 0, dv.moneda || 'MXN')}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </View>

        {/* Movimientos cronológicos por moneda, terminando en Debe al corte */}
        {datos.movimientos.map(({ moneda: mon, filas: movs, debe_al_corte: saldoCorte }) => {
          return (
            <View key={`movs-${mon}`} wrap>
              <Text style={styles.sectionTitle} minPresenceAhead={50}>Movimientos en orden de fecha ({mon})</Text>
              <View style={styles.tableHeader} fixed={movs.length > 15}>
                <Text style={[styles.cellCenter, { width: '13%' }]}>Fecha</Text>
                <Text style={[styles.cellLeft, { width: '17%' }]}>Referencia</Text>
                <Text style={[styles.cellLeft, { width: '34%' }]}>Concepto</Text>
                <Text style={[styles.cellRight, { width: '12%' }]}>Cargo (+)</Text>
                <Text style={[styles.cellRight, { width: '12%' }]}>Abono (-)</Text>
                <Text style={[styles.cellRight, { width: '12%' }]}>Saldo</Text>
              </View>
              {movs.length === 0 ? (
                <Text style={styles.emptyMsg}>Sin movimientos en {mon}.</Text>
              ) : (
                movs.map((mv, idx) => (
                  <View
                    key={`${mon}-${idx}`}
                    style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
                    wrap={false}
                  >
                    <Text style={[styles.cellCenter, { width: '13%' }]}>
                      {formatearFechaCortaCxp(mv.fecha)}
                    </Text>
                    <Text style={[styles.cellLeft, { width: '17%' }]}>{mv.referencia}</Text>
                    <Text style={[styles.cellLeft, { width: '34%' }]}>{mv.concepto}</Text>
                    <Text style={[styles.cellRight, { width: '12%' }]}>
                      {mv.cargo > 0 ? formatearMonedaDe(mv.cargo, mon) : '—'}
                    </Text>
                    <Text style={[styles.cellRight, { width: '12%' }]}>
                      {mv.abono > 0 ? formatearMonedaDe(mv.abono, mon) : '—'}
                    </Text>
                    <Text style={[styles.cellRight, styles.bold, { width: '12%' }]}>
                      {formatearMonedaDe(mv.saldo, mon)}
                    </Text>
                  </View>
                ))
              )}
              <View style={styles.tableTotal} wrap={false}>
                <Text style={[styles.cellLeft, { width: '88%' }]}>DEBE AL CORTE ({mon})</Text>
                <Text style={[styles.cellRight, { width: '12%' }]}>
                  {formatearMonedaDe(saldoCorte, mon)}
                </Text>
              </View>
            </View>
          );
        })}

        {/* Pie de página */}
        <View style={styles.footer} fixed>
          <Text>
            {empresa?.nombre || 'Empresa'} · {prov.nombre || 'Proveedor'} ({periodoTexto})
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

// ── Helpers de descarga (nunca descargan un PDF vacío) ──

function dispararDescargaBlob(blob: Blob, nombreArchivo: string) {
  if (!blob || blob.size === 0) {
    throw new Error('El PDF generado está vacío. Intenta nuevamente.');
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

export async function descargarPdfGeneralCxp(props: CxpReporteGeneralPDFProps): Promise<string> {
  const blob = await pdf(<CxpReporteGeneralPDF {...props} />).toBlob();
  const nombre = `CxP_proveedores_${props.filtros.desde}_${props.filtros.hasta}.pdf`;
  dispararDescargaBlob(blob, nombre);
  return nombre;
}

export async function descargarPdfProveedorCxp(props: CxpReporteProveedorPDFProps): Promise<string> {
  const blob = await pdf(<CxpReporteProveedorPDF {...props} />).toBlob();
  const slug = sanitizarNombreArchivoPdf(props.detalle?.proveedor?.nombre || 'proveedor');
  const nombre = `CxP_${slug}_${props.filtros.desde}_${props.filtros.hasta}.pdf`;
  dispararDescargaBlob(blob, nombre);
  return nombre;
}

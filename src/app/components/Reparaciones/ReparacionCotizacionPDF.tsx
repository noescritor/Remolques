import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatearMoneda } from '../../utils/calculations';
import {
  calcularCotizacionReparacion,
  ETIQUETA_ESTADO_COTIZACION_REP,
  redondear2,
  redondear4,
} from '../../utils/reparacionesCalc';
import type { ReparacionCotizacionDto, ReparacionDetalleDto } from './reparacionesApi';

const styles = StyleSheet.create({
  page: {
    padding: 28,
    fontSize: 8.5,
    fontFamily: 'Helvetica',
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 2,
    borderBottomColor: '#b91c1c',
    paddingBottom: 10,
    marginBottom: 12,
  },
  companyName: {
    fontSize: 15,
    fontFamily: 'Helvetica-Bold',
    color: '#b91c1c',
    marginBottom: 2,
  },
  companySub: {
    fontSize: 8,
    color: '#4b5563',
    marginBottom: 1,
  },
  docTitle: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: '#111827',
    textAlign: 'right',
    marginBottom: 3,
  },
  metaRight: {
    fontSize: 8,
    color: '#374151',
    textAlign: 'right',
    marginBottom: 1,
  },
  box: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 4,
    padding: 8,
    marginBottom: 10,
    backgroundColor: '#f9fafb',
  },
  boxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  label: {
    fontFamily: 'Helvetica-Bold',
    color: '#374151',
  },
  sectionTitle: {
    fontSize: 9,
    fontFamily: 'Helvetica-Bold',
    backgroundColor: '#1f2937',
    color: '#ffffff',
    paddingVertical: 4,
    paddingHorizontal: 6,
    marginTop: 6,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#e5e7eb',
    borderBottomWidth: 1,
    borderBottomColor: '#9ca3af',
    paddingVertical: 4,
    paddingHorizontal: 5,
    fontFamily: 'Helvetica-Bold',
    fontSize: 8,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 3.5,
    paddingHorizontal: 5,
  },
  right: {
    textAlign: 'right',
  },
  totalesWrap: {
    marginTop: 12,
    alignSelf: 'flex-end',
    width: '48%',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 4,
    padding: 8,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  grandTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1.5,
    borderTopColor: '#b91c1c',
    paddingTop: 5,
    marginTop: 4,
    fontSize: 10.5,
    fontFamily: 'Helvetica-Bold',
  },
  notasBox: {
    marginTop: 10,
    padding: 6,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 3,
  },
  footer: {
    position: 'absolute',
    bottom: 18,
    left: 28,
    right: 28,
    borderTopWidth: 0.5,
    borderTopColor: '#d1d5db',
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7.5,
    color: '#6b7280',
  },
});

interface ReparacionCotizacionPDFProps {
  detalle: ReparacionDetalleDto;
  cotizacion: ReparacionCotizacionDto;
}

export function ReparacionCotizacionPDF({ detalle, cotizacion }: ReparacionCotizacionPDFProps) {
  const { reparacion, cliente, equipos } = detalle;
  const totales = calcularCotizacionReparacion(
    cotizacion.mano_obra,
    cotizacion.conceptos,
    cotizacion.utilidad_pct,
    cotizacion.iva_pct,
  );

  const unidadesTexto = Array.from(
    new Map(
      equipos
        .filter((e) => e.equipo)
        .map((e) => [
          e.equipo!.id,
          `${e.equipo!.tipo}${e.equipo!.placas ? ` · Placas ${e.equipo!.placas}` : ''}${e.equipo!.niv ? ` · NIV ${e.equipo!.niv}` : ''}`,
        ]),
    ).values(),
  );

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        {/* Membrete Armadora Leolca */}
        <View style={styles.header}>
          <View>
            <Text style={styles.companyName}>ARMADORA LEOLCA S.A. DE C.V.</Text>
            <Text style={styles.companySub}>RFC: ALE1808225X5</Text>
            <Text style={styles.companySub}>DOMICILIO CONOCIDO, S/N, SAN MIGUEL</Text>
            <Text style={styles.companySub}>TELÉFONO: 5545838087</Text>
          </View>
          <View>
            <Text style={styles.docTitle}>COTIZACIÓN POR REPARACIÓN</Text>
            <Text style={styles.metaRight}>Folio: {reparacion.folio} · Versión #{cotizacion.numero}</Text>
            <Text style={styles.metaRight}>Entrada: {reparacion.fecha_entrada}</Text>
            {cotizacion.valida_hasta && (
              <Text style={styles.metaRight}>Válida hasta: {cotizacion.valida_hasta}</Text>
            )}
            <Text style={styles.metaRight}>
              Estado: {ETIQUETA_ESTADO_COTIZACION_REP[cotizacion.estado] || cotizacion.estado}
            </Text>
          </View>
        </View>

        {/* Datos del cliente y unidades */}
        <View style={styles.box}>
          <View style={styles.boxRow}>
            <Text>
              <Text style={styles.label}>Cliente: </Text>
              {cliente?.nombre_razon_social || 'Cliente sin nombre'}
            </Text>
            {reparacion.telefono && (
              <Text>
                <Text style={styles.label}>Tel: </Text>
                {reparacion.telefono}
              </Text>
            )}
          </View>
          {reparacion.contacto && (
            <View style={styles.boxRow}>
              <Text>
                <Text style={styles.label}>Contacto: </Text>
                {reparacion.contacto}
              </Text>
            </View>
          )}
          <View style={styles.boxRow}>
            <Text>
              <Text style={styles.label}>Unidades: </Text>
              {unidadesTexto.length > 0 ? unidadesTexto.join(' | ') : 'Sin unidad especificada'}
            </Text>
          </View>
          <View style={styles.boxRow}>
            <Text>
              <Text style={styles.label}>Trabajos: </Text>
              {equipos.map((e) => e.trabajo).join(' · ') || '—'}
            </Text>
          </View>
        </View>

        {/* Mano de obra por trabajador */}
        <Text style={styles.sectionTitle}>MANO DE OBRA</Text>
        <View style={styles.tableHeader}>
          <Text style={{ width: '32%' }}>Trabajador</Text>
          <Text style={{ width: '28%' }}>Descripción</Text>
          <Text style={[{ width: '12%' }, styles.right]}>Horas</Text>
          <Text style={[{ width: '14%' }, styles.right]}>Tarifa/hr</Text>
          <Text style={[{ width: '14%' }, styles.right]}>Importe</Text>
        </View>
        {cotizacion.mano_obra.length === 0 ? (
          <View style={styles.tableRow}>
            <Text style={{ color: '#6b7280' }}>Sin mano de obra capturada</Text>
          </View>
        ) : (
          cotizacion.mano_obra.map((m, i) => {
            const hrs = redondear2(Number(m.horas));
            const tar = redondear2(Number(m.tarifa_hora));
            const imp = redondear2(hrs * tar);
            return (
              <View key={i} style={styles.tableRow}>
                <Text style={{ width: '32%' }}>{m.trabajador || '—'}</Text>
                <Text style={{ width: '28%' }}>{m.descripcion || '—'}</Text>
                <Text style={[{ width: '12%' }, styles.right]}>{hrs.toFixed(2)}</Text>
                <Text style={[{ width: '14%' }, styles.right]}>{formatearMoneda(tar)}</Text>
                <Text style={[{ width: '14%' }, styles.right]}>{formatearMoneda(imp)}</Text>
              </View>
            );
          })
        )}

        {/* Materiales y servicios */}
        <Text style={styles.sectionTitle}>MATERIALES Y SERVICIOS</Text>
        <View style={styles.tableHeader}>
          <Text style={{ width: '10%' }}>Cant.</Text>
          <Text style={{ width: '12%' }}>Tipo</Text>
          <Text style={{ width: '48%' }}>Descripción</Text>
          <Text style={[{ width: '15%' }, styles.right]}>P. Unitario</Text>
          <Text style={[{ width: '15%' }, styles.right]}>Importe</Text>
        </View>
        {cotizacion.conceptos.length === 0 ? (
          <View style={styles.tableRow}>
            <Text style={{ color: '#6b7280' }}>Sin materiales ni servicios capturados</Text>
          </View>
        ) : (
          cotizacion.conceptos.map((c, i) => {
            const cant = redondear4(Number(c.cantidad));
            const pu = redondear2(Number(c.precio_unitario));
            const imp = redondear2(cant * pu);
            return (
              <View key={i} style={styles.tableRow}>
                <Text style={{ width: '10%' }}>{cant}</Text>
                <Text style={{ width: '12%' }}>{String(c.tipo || 'pza').toUpperCase()}</Text>
                <Text style={{ width: '48%' }}>{c.descripcion || '—'}</Text>
                <Text style={[{ width: '15%' }, styles.right]}>{formatearMoneda(pu)}</Text>
                <Text style={[{ width: '15%' }, styles.right]}>{formatearMoneda(imp)}</Text>
              </View>
            );
          })
        )}

        {/* Totales */}
        <View style={styles.totalesWrap}>
          <View style={styles.totalLine}>
            <Text>Mano de obra:</Text>
            <Text>{formatearMoneda(totales.subtotal_mano_obra)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Materiales:</Text>
            <Text>{formatearMoneda(totales.subtotal_materiales)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Servicios:</Text>
            <Text>{formatearMoneda(totales.subtotal_servicios)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Utilidad ({cotizacion.utilidad_pct}%):</Text>
            <Text>{formatearMoneda(totales.utilidad)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text style={styles.label}>Subtotal:</Text>
            <Text style={styles.label}>{formatearMoneda(totales.subtotal)}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>IVA ({cotizacion.iva_pct}%):</Text>
            <Text>{formatearMoneda(totales.iva)}</Text>
          </View>
          <View style={styles.grandTotal}>
            <Text>TOTAL:</Text>
            <Text>{formatearMoneda(totales.total)}</Text>
          </View>
        </View>

        {cotizacion.notas && (
          <View style={styles.notasBox}>
            <Text style={styles.label}>Notas:</Text>
            <Text>{cotizacion.notas}</Text>
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>Armadora Leolca S.A. de C.V. · Cotización de Reparación {reparacion.folio}</Text>
          <Text>Precios en MXN</Text>
        </View>
      </Page>
    </Document>
  );
}

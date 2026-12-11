import React from 'react';
import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import {
  EncabezadoPdf,
  PiePdf,
  TablaPdf,
  pdfBase,
  COLOR,
  FUENTE,
} from '../pdf/pdfTema';
import { DatosPdfSolicitud } from '../../utils/solicitudesProveedorUtils';

const styles = StyleSheet.create({
  colNum: { width: '5%', textAlign: 'center' },
  colClave: { width: '12%', fontFamily: FUENTE.mono, fontSize: 7 },
  colDesc: { width: '31%' },
  colCant: { width: '9%', textAlign: 'right', fontFamily: FUENTE.mono },
  colUnidad: { width: '8%', textAlign: 'center', fontFamily: FUENTE.mono },
  colNota: { width: '13%', color: COLOR.textoSec },
  colPrecio: { width: '11%', textAlign: 'right' },
  colDias: { width: '11%', textAlign: 'center' },
  celdaVacia: {
    borderBottomWidth: 0.5,
    borderBottomColor: COLOR.bordeFuerte,
    height: 12,
    marginHorizontal: 3,
  },
  cajaCondiciones: {
    marginTop: 18,
    padding: 10,
    borderWidth: 0.75,
    borderColor: COLOR.bordeFuerte,
    borderRadius: 4,
    backgroundColor: COLOR.superficie,
  },
  lineaCampo: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 8,
  },
  lineaEscritura: {
    flexGrow: 1,
    borderBottomWidth: 0.75,
    borderBottomColor: COLOR.bordeFuerte,
    marginLeft: 8,
    height: 12,
  },
});

export function SolicitudProveedorPDFDocument({ datos }: { datos: DatosPdfSolicitud }) {
  const encabezadoTabla = (
    <View style={pdfBase.thFila}>
      <Text style={[pdfBase.etiqueta, styles.colNum]}>#</Text>
      <Text style={[pdfBase.etiqueta, styles.colClave]}>CLAVE</Text>
      <Text style={[pdfBase.etiqueta, styles.colDesc]}>DESCRIPCIÓN</Text>
      <Text style={[pdfBase.etiqueta, styles.colCant]}>CANT.</Text>
      <Text style={[pdfBase.etiqueta, styles.colUnidad]}>UNIDAD</Text>
      <Text style={[pdfBase.etiqueta, styles.colNota]}>NOTA</Text>
      <Text style={[pdfBase.etiqueta, styles.colPrecio]}>PRECIO UNITARIO</Text>
      <Text style={[pdfBase.etiqueta, styles.colDias]}>DÍAS DE ENTREGA</Text>
    </View>
  );

  const filas = datos.partidas.map((p) => (
    <View
      key={p.numero}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 5,
        paddingHorizontal: 4,
        borderBottomWidth: 0.5,
        borderBottomColor: COLOR.borde,
      }}
      wrap={false}
    >
      <Text style={[styles.colNum, { fontFamily: FUENTE.mono, fontSize: 7 }]}>{p.numero}</Text>
      <Text style={styles.colClave}>{p.clave || '—'}</Text>
      <Text style={styles.colDesc}>{p.descripcion}</Text>
      <Text style={styles.colCant}>{p.cantidad}</Text>
      <Text style={styles.colUnidad}>{p.unidad || 'pza'}</Text>
      <Text style={styles.colNota}>{p.nota || ''}</Text>
      <View style={styles.colPrecio}>
        <View style={styles.celdaVacia} />
      </View>
      <View style={styles.colDias}>
        <View style={styles.celdaVacia} />
      </View>
    </View>
  ));

  return (
    <Document title={`Solicitud de cotización ${datos.folio}`}>
      <Page size="LETTER" style={pdfBase.paginaVertical}>
        <EncabezadoPdf
          conLogo
          titulo="Solicitud de cotización"
          subtitulo={`Proveedor: ${datos.proveedor_nombre}`}
          lineas={datos.proveedor_contacto ? [`Atención: ${datos.proveedor_contacto}`] : []}
          meta={[
            { etiqueta: 'Folio', valor: datos.folio },
            { etiqueta: 'Fecha', valor: datos.fecha },
            { etiqueta: 'Fecha límite', valor: datos.fecha_limite || '—' },
          ]}
        />

        <TablaPdf
          encabezado={encabezadoTabla}
          filas={filas}
          vacio={
            <View style={{ padding: 12 }}>
              <Text style={pdfBase.sec}>Sin partidas solicitadas.</Text>
            </View>
          }
        />

        <View style={styles.cajaCondiciones} wrap={false}>
          <Text style={[pdfBase.negrita, { fontSize: 8.5 }]}>
            {datos.fecha_limite
              ? `Favor de enviar su cotización antes del ${datos.fecha_limite}`
              : 'Favor de enviar su cotización a la brevedad posible'}
          </Text>

          <View style={styles.lineaCampo}>
            <Text style={pdfBase.etiqueta}>CONDICIONES DE PAGO:</Text>
            <View style={styles.lineaEscritura} />
          </View>

          <View style={styles.lineaCampo}>
            <Text style={pdfBase.etiqueta}>VIGENCIA DE LA COTIZACIÓN:</Text>
            <View style={styles.lineaEscritura} />
          </View>

          <View style={styles.lineaCampo}>
            <Text style={pdfBase.etiqueta}>OBSERVACIONES / MONEDA (MXN O USD):</Text>
            <View style={styles.lineaEscritura} />
          </View>
        </View>

        <PiePdf texto={`Armadora Leolca · Solicitud ${datos.folio}`} />
      </Page>
    </Document>
  );
}

export async function descargarPdfSolicitudProveedor(datos: DatosPdfSolicitud): Promise<void> {
  const blob = await pdf(<SolicitudProveedorPDFDocument datos={datos} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${datos.folio}_${datos.proveedor_nombre.replace(/[^a-zA-Z0-9_-]+/g, '_')}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

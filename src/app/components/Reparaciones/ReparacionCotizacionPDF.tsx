import type React from 'react';
import { Document, Page, Text, View } from '@react-pdf/renderer';
import { formatearMoneda } from '../../utils/calculations';
import {
  calcularCotizacionReparacion,
  ETIQUETA_ESTADO_COTIZACION_REP,
  redondear2,
  redondear4,
} from '../../utils/reparacionesCalc';
import type { ReparacionCotizacionDto, ReparacionDetalleDto } from './reparacionesApi';
import {
  pdfBase as st,
  ACENTO,
  COLOR,
  EncabezadoPdf,
  PiePdf,
  SeccionPdf,
  TablaPdf,
  PastillaPdf,
  acentoEstado,
} from '../pdf/pdfTema';

// Estilos: tema PDF compartido (Moodboard Kit 3.0, variante Light) — components/pdf/pdfTema.tsx

interface ReparacionCotizacionPDFProps {
  detalle: ReparacionDetalleDto;
  cotizacion: ReparacionCotizacionDto;
}

const WMO = { trab: '30%', desc: '30%', hrs: '10%', tar: '15%', imp: '15%' };
const WMAT = { cant: '9%', tipo: '11%', desc: '47%', pu: '16.5%', imp: '16.5%' };

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', marginBottom: 3 }}>
      <Text style={[st.etiqueta, { width: 62, paddingTop: 1 }]}>{etiqueta.toUpperCase()}</Text>
      <Text style={{ flexGrow: 1, flexShrink: 1 }}>{children}</Text>
    </View>
  );
}

function LineaTotal({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2.5 }}>
      <Text style={fuerte ? { fontWeight: 700 } : { color: COLOR.textoSec }}>{etiqueta}</Text>
      <Text style={[st.mono, fuerte ? { fontWeight: 500 } : {}]}>{valor}</Text>
    </View>
  );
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

  const estadoTexto = ETIQUETA_ESTADO_COTIZACION_REP[cotizacion.estado] || cotizacion.estado;
  const meta = [
    { etiqueta: 'Folio', valor: String(reparacion.folio) },
    { etiqueta: 'Versión', valor: `#${cotizacion.numero}` },
    { etiqueta: 'Entrada', valor: String(reparacion.fecha_entrada) },
    ...(cotizacion.valida_hasta ? [{ etiqueta: 'Válida hasta', valor: String(cotizacion.valida_hasta) }] : []),
  ];

  const filasMO =
    cotizacion.mano_obra.length === 0
      ? []
      : cotizacion.mano_obra.map((m, i) => {
          const hrs = redondear2(Number(m.horas));
          const tar = redondear2(Number(m.tarifa_hora));
          const imp = redondear2(hrs * tar);
          return (
            <View key={i} style={st.tdFila} wrap={false}>
              <Text style={[st.izq, { width: WMO.trab }]}>{m.trabajador || '—'}</Text>
              <Text style={[st.izq, { width: WMO.desc }]}>{m.descripcion || '—'}</Text>
              <Text style={[st.num, st.der, { width: WMO.hrs }]}>{hrs.toFixed(2)}</Text>
              <Text style={[st.num, st.der, { width: WMO.tar }]}>{formatearMoneda(tar)}</Text>
              <Text style={[st.num, st.der, { width: WMO.imp }]}>{formatearMoneda(imp)}</Text>
            </View>
          );
        });

  const filasMat =
    cotizacion.conceptos.length === 0
      ? []
      : cotizacion.conceptos.map((c, i) => {
          const cant = redondear4(Number(c.cantidad));
          const pu = redondear2(Number(c.precio_unitario));
          const imp = redondear2(cant * pu);
          return (
            <View key={i} style={st.tdFila} wrap={false}>
              <Text style={[st.mono, st.izq, { width: WMAT.cant }]}>{cant}</Text>
              <Text style={[st.etiqueta, st.izq, { width: WMAT.tipo, color: COLOR.textoSec }]}>
                {String(c.tipo || 'pza').toUpperCase()}
              </Text>
              <Text style={[st.izq, { width: WMAT.desc }]}>{c.descripcion || '—'}</Text>
              <Text style={[st.num, st.der, { width: WMAT.pu }]}>{formatearMoneda(pu)}</Text>
              <Text style={[st.num, st.der, { width: WMAT.imp }]}>{formatearMoneda(imp)}</Text>
            </View>
          );
        });

  return (
    <Document title={`Cotización de reparación ${reparacion.folio}`}>
      <Page size="LETTER" style={st.paginaVertical}>
        <EncabezadoPdf
          titulo="Cotización por reparación"
          subtitulo="Armadora Leolca S.A. de C.V."
          lineas={['RFC: ALE1808225X5', 'Domicilio conocido, S/N, San Miguel', 'Teléfono: 5545838087']}
          meta={meta}
        />

        {/* Datos del cliente y unidades */}
        <View
          style={{
            padding: 9,
            marginBottom: 4,
            borderWidth: 0.75,
            borderColor: COLOR.borde,
            borderRadius: 4,
            backgroundColor: COLOR.superficie,
          }}
          wrap={false}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ flexGrow: 1, flexShrink: 1 }}>
              <Dato etiqueta="Cliente">{cliente?.nombre_razon_social || 'Cliente sin nombre'}</Dato>
            </View>
            {reparacion.telefono ? (
              <View style={{ width: '32%' }}>
                <Dato etiqueta="Tel">{reparacion.telefono}</Dato>
              </View>
            ) : null}
          </View>
          {reparacion.contacto ? <Dato etiqueta="Contacto">{reparacion.contacto}</Dato> : null}
          <Dato etiqueta="Unidades">
            {unidadesTexto.length > 0 ? unidadesTexto.join(' | ') : 'Sin unidad especificada'}
          </Dato>
          <Dato etiqueta="Trabajos">{equipos.map((e) => e.trabajo).join(' · ') || '—'}</Dato>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[st.etiqueta, { width: 62 }]}>ESTADO</Text>
            <PastillaPdf texto={estadoTexto} acento={acentoEstado(estadoTexto)} />
          </View>
        </View>

        {/* Mano de obra por trabajador */}
        <TablaPdf
          titulo={<SeccionPdf titulo="Mano de obra" />}
          encabezado={
            <View style={st.thFila}>
              <Text style={[st.th, st.izq, { width: WMO.trab }]}>Trabajador</Text>
              <Text style={[st.th, st.izq, { width: WMO.desc }]}>Descripción</Text>
              <Text style={[st.th, st.der, { width: WMO.hrs }]}>Horas</Text>
              <Text style={[st.th, st.der, { width: WMO.tar }]}>Tarifa/hr</Text>
              <Text style={[st.th, st.der, { width: WMO.imp }]}>Importe</Text>
            </View>
          }
          filas={filasMO}
          vacio={<Text style={st.vacio}>Sin mano de obra capturada</Text>}
        />

        {/* Materiales y servicios */}
        <TablaPdf
          titulo={<SeccionPdf titulo="Materiales y servicios" />}
          encabezado={
            <View style={st.thFila}>
              <Text style={[st.th, st.izq, { width: WMAT.cant }]}>Cant.</Text>
              <Text style={[st.th, st.izq, { width: WMAT.tipo }]}>Tipo</Text>
              <Text style={[st.th, st.izq, { width: WMAT.desc }]}>Descripción</Text>
              <Text style={[st.th, st.der, { width: WMAT.pu }]}>P. Unitario</Text>
              <Text style={[st.th, st.der, { width: WMAT.imp }]}>Importe</Text>
            </View>
          }
          filas={filasMat}
          vacio={<Text style={st.vacio}>Sin materiales ni servicios capturados</Text>}
        />

        {/* Totales */}
        <View
          wrap={false}
          style={{
            marginTop: 14,
            alignSelf: 'flex-end',
            width: '48%',
            padding: 9,
            borderWidth: 0.75,
            borderColor: COLOR.borde,
            borderRadius: 4,
          }}
        >
          <LineaTotal etiqueta="Mano de obra" valor={formatearMoneda(totales.subtotal_mano_obra)} />
          <LineaTotal etiqueta="Materiales" valor={formatearMoneda(totales.subtotal_materiales)} />
          <LineaTotal etiqueta="Servicios" valor={formatearMoneda(totales.subtotal_servicios)} />
          <LineaTotal etiqueta={`Utilidad (${cotizacion.utilidad_pct}%)`} valor={formatearMoneda(totales.utilidad)} />
          <View style={{ borderTopWidth: 0.5, borderTopColor: COLOR.borde, marginTop: 2 }} />
          <LineaTotal etiqueta="Subtotal" valor={formatearMoneda(totales.subtotal)} fuerte />
          <LineaTotal etiqueta={`IVA (${cotizacion.iva_pct}%)`} valor={formatearMoneda(totales.iva)} />
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 5,
              paddingVertical: 5,
              paddingHorizontal: 6,
              borderTopWidth: 1,
              borderTopColor: COLOR.regla,
              backgroundColor: ACENTO.violeta.tinte,
            }}
          >
            <Text style={[st.etiqueta, { color: ACENTO.violeta.ink, fontWeight: 500 }]}>TOTAL</Text>
            <Text style={[st.mono, { fontSize: 11, fontWeight: 500 }]}>{formatearMoneda(totales.total)}</Text>
          </View>
        </View>

        {cotizacion.notas ? (
          <View wrap={false} style={{ marginTop: 12 }}>
            <SeccionPdf titulo="Notas" />
            <Text style={{ lineHeight: 1.4, color: COLOR.textoSec }}>{cotizacion.notas}</Text>
          </View>
        ) : null}

        <PiePdf texto={`Armadora Leolca S.A. de C.V. · Cotización de reparación ${reparacion.folio} · Precios en MXN`} />
      </Page>
    </Document>
  );
}

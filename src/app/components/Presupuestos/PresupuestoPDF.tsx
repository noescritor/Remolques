import { Document, Page, Text, View } from '@react-pdf/renderer';
import { Presupuesto, Cliente } from '../../types';
import {
  pdfBase as st,
  ACENTO,
  COLOR,
  EncabezadoPdf,
  PiePdf,
  SeccionPdf,
  TablaPdf,
  TarjetaCifraPdf,
  type Acento,
} from '../pdf/pdfTema';

// Estilos: tema PDF compartido (Moodboard Kit 3.0, variante Light) — components/pdf/pdfTema.tsx

interface Props {
  presupuesto: Presupuesto;
  cliente?: Cliente;
}

const dinero = (n: number) =>
  `$${(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const W = { pzas: '9%', mat: '38%', cu: '25%', imp: '28%' };

interface GrupoBloque {
  clave: string;
  titulo: string;
  acento: Acento;
}

// Misma distribución de las dos columnas que tenía el formato anterior
const COLUMNA_IZQ: GrupoBloque[] = [
  { clave: 'acero', titulo: 'Acero', acento: 'azul' },
  { clave: 'tornilleria', titulo: 'Tornillería', acento: 'azul' },
  { clave: 'piramide', titulo: 'Pirámide', acento: 'azul' },
  { clave: 'truckzone', titulo: 'Truckzone', acento: 'azul' },
  { clave: 'luz', titulo: 'Luz', acento: 'violeta' },
  { clave: 'aire', titulo: 'Aire', acento: 'violeta' },
  { clave: 'pintura', titulo: 'Pintura', acento: 'violeta' },
];
const COLUMNA_DER: GrupoBloque[] = [
  { clave: 'piso', titulo: 'Piso', acento: 'verde' },
  { clave: 'otros', titulo: 'Otros', acento: 'verde' },
  { clave: 'extras', titulo: 'Extras', acento: 'violeta' },
  { clave: 'rines', titulo: 'Rines y Llantas', acento: 'violeta' },
  { clave: 'manoobra', titulo: 'Mano de Obra', acento: 'verde' },
  { clave: 'adicionales', titulo: 'Adicionales', acento: 'neutro' },
  { clave: 'indirectos', titulo: 'Gastos Indirectos', acento: 'neutro' },
];

function Bloque({ g, secRaw }: { g: GrupoBloque; secRaw: any }) {
  const sec = secRaw || { items: [], total: 0 };
  const items = (sec.items || []).filter(
    (i: any) => i && ((i.material && i.material.trim() !== '') || (i.importe && i.importe > 0)),
  );
  const a = ACENTO[g.acento];

  const titulo = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 4,
        paddingHorizontal: 5,
        backgroundColor: a.tinte,
        borderBottomWidth: 0.75,
        borderBottomColor: a.fondo,
        borderLeftWidth: 2.5,
        borderLeftColor: a.base,
      }}
    >
      <Text style={[st.etiqueta, { color: a.ink, fontWeight: 500 }]}>{g.titulo.toUpperCase()}</Text>
    </View>
  );

  const encabezado = (
    <View style={st.thFila}>
      <Text style={[st.th, st.izq, { width: W.pzas }]}>Pzas</Text>
      <Text style={[st.th, st.izq, { width: W.mat }]}>Material</Text>
      <Text style={[st.th, st.der, { width: W.cu }]}>$ C/U</Text>
      <Text style={[st.th, st.der, { width: W.imp }]}>Importe</Text>
    </View>
  );

  const filas = items.map((item: any, idx: number) => (
    <View key={idx} style={st.tdFila} wrap={false}>
      <Text style={[st.mono, st.izq, { width: W.pzas }]}>{item.pzas}</Text>
      <Text style={[st.izq, { width: W.mat }]}>{item.material}</Text>
      <Text style={[st.num, st.der, { width: W.cu, color: COLOR.textoSec }]}>
        {item.cu > 0 ? dinero(item.cu) : item.sin_precio ? 'SIN PRECIO' : ''}
      </Text>
      <Text style={[st.num, st.der, { width: W.imp }]}>{item.importe > 0 ? dinero(item.importe) : ''}</Text>
    </View>
  ));

  const total = (
    <View style={st.totalFila}>
      <Text style={[st.th, st.der, { width: '72%', color: COLOR.texto }]}>Total</Text>
      <Text style={[st.num, st.der, { width: '28%', fontWeight: 500 }]}>{dinero(sec.total || 0)}</Text>
    </View>
  );

  return (
    <View style={{ marginBottom: 6 }}>
      <TablaPdf titulo={titulo} encabezado={encabezado} filas={filas} total={total} />
    </View>
  );
}

export function PresupuestoPDF({ presupuesto, cliente }: Props) {
  const d = (presupuesto.datos || {}) as any;
  const nombreCliente = cliente ? cliente.nombre_comercial || cliente.razon_social : 'A QUIEN CORRESPONDA';
  const esCostoEstimado = !!(d?.meta?.confianza && d.meta.confianza !== 'completa');
  const folioPrincipal = presupuesto.nomenclatura_id || presupuesto.folio;

  return (
    <Document title={`Presupuesto ${presupuesto.folio}`}>
      <Page size="LETTER" style={st.paginaVertical}>
        <EncabezadoPdf
          titulo="Presupuesto"
          subtitulo={`Cliente: ${nombreCliente}`}
          meta={[
            { etiqueta: 'Folio', valor: String(folioPrincipal) },
            { etiqueta: 'No. folio', valor: String(presupuesto.folio) },
            { etiqueta: 'Fecha', valor: new Date(presupuesto.fecha).toLocaleDateString() },
          ]}
        />

        {presupuesto.concepto ? (
          <View
            style={{
              padding: 8,
              marginBottom: 6,
              borderWidth: 0.75,
              borderColor: COLOR.borde,
              borderLeftWidth: 2.5,
              borderLeftColor: ACENTO.violeta.base,
              backgroundColor: ACENTO.violeta.tinte,
              borderRadius: 3,
            }}
          >
            <Text style={[st.etiqueta, { color: ACENTO.violeta.ink, marginBottom: 3 }]}>CONCEPTO</Text>
            <Text style={{ lineHeight: 1.4 }}>{presupuesto.concepto}</Text>
          </View>
        ) : null}

        <View wrap={false}>
          <SeccionPdf titulo="Totales" />
          <View style={st.tarjetas}>
            <TarjetaCifraPdf
              etiqueta={esCostoEstimado ? 'Total (costo estimado)' : 'Total (costo)'}
              valor={dinero(presupuesto.total_costo || 0)}
              acento="violeta"
            />
            <TarjetaCifraPdf
              etiqueta="Precio de venta"
              valor={dinero(presupuesto.precio_venta || 0)}
              acento="verde"
              ultima
            />
          </View>
        </View>


        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
          <View style={{ width: '48.5%' }}>
            {COLUMNA_IZQ.map((g) => (
              <Bloque key={g.clave} g={g} secRaw={d[g.clave]} />
            ))}
          </View>
          <View style={{ width: '48.5%' }}>
            {COLUMNA_DER.map((g) => (
              <Bloque key={g.clave} g={g} secRaw={d[g.clave]} />
            ))}
          </View>
        </View>

        <PiePdf texto={`Armadora Leolca · Presupuesto ${presupuesto.folio}`} />
      </Page>
    </Document>
  );
}

/**
 * Tema PDF compartido — Moodboard Kit 3.0, variante Light (papel blanco).
 *
 * Todos los reportes PDF del sistema deben salir de aquí:
 *  - tipografías DM Sans (texto) y DM Mono (cifras, fechas, folios y etiquetas en MAYÚSCULAS);
 *  - tokens de color de la variante Light (texto 0.88, nunca negro puro);
 *  - acentos del kit: tinte claro de fondo + versión "ink" para texto sobre blanco;
 *  - piezas comunes: encabezado, pie con numeración, título de sección, tarjeta de cifra,
 *    pastilla de estado y estilos de tabla.
 *
 * Reglas: sin gradientes, sin sombras, sin emojis. DM Mono solo en MAYÚSCULAS cuando es texto.
 */
import React from 'react';
import { Font, StyleSheet, Text, View, Svg, G, Path } from '@react-pdf/renderer';
import { LOGO_LEOLCA_PATH, LOGO_LEOLCA_PROPORCION, LOGO_LEOLCA_TRANSFORM, LOGO_LEOLCA_VIEWBOX } from './logoLeolca';

import dmSans400 from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff?url';
import dmSans500 from '@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff?url';
import dmSans700 from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff?url';
import dmMono400 from '@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff?url';
import dmMono500 from '@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff?url';

// ── Tipografías ──
let fuentesRegistradas = false;
export function registrarFuentesPdf() {
  if (fuentesRegistradas) return;
  Font.register({
    family: 'DM Sans',
    fonts: [
      { src: dmSans400, fontWeight: 400 },
      { src: dmSans500, fontWeight: 500 },
      { src: dmSans700, fontWeight: 700 },
    ],
  });
  Font.register({
    family: 'DM Mono',
    fonts: [
      { src: dmMono400, fontWeight: 400 },
      { src: dmMono500, fontWeight: 500 },
    ],
  });
  // Sin cortar palabras con guiones automáticos
  Font.registerHyphenationCallback((palabra) => [palabra]);
  fuentesRegistradas = true;
}
registrarFuentesPdf();

export const FUENTE = {
  sans: 'DM Sans',
  mono: 'DM Mono',
} as const;

// ── Colores (variante Light; equivalentes sólidos sobre blanco) ──
export const COLOR = {
  papel: '#FFFFFF',
  superficie: '#FAFAFA',
  elevado: '#F0F0F0',

  texto: '#1F1F1F', // rgba(0,0,0,0.88)
  textoSec: '#666666', // 0.60
  textoTer: '#999999', // 0.40
  textoMuted: '#BFBFBF', // 0.25

  borde: '#EBEBEB', // 0.08
  bordeSuave: '#F0F0F0', // 0.06
  bordeFuerte: '#DBDBDB', // 0.14
  regla: '#1F1F1F',
} as const;

export type Acento = 'violeta' | 'azul' | 'verde' | 'amarillo' | 'rojo' | 'purpura' | 'neutro';

/** base = accent del kit; ink = accent × 0.55 (texto/ícono sobre blanco); tinte = 8%; fondo = 30% (celdas impresas). */
export const ACENTO: Record<Acento, { base: string; ink: string; tinte: string; fondo: string }> = {
  violeta: { base: '#A191FF', ink: '#59508C', tinte: '#F7F6FF', fondo: '#E3DEFF' },
  azul: { base: '#91CAFF', ink: '#506F8C', tinte: '#F6FBFF', fondo: '#DEEFFF' },
  verde: { base: '#91FFB0', ink: '#508C61', tinte: '#F6FFF9', fondo: '#DEFFE9' },
  amarillo: { base: '#FFD391', ink: '#8C7450', tinte: '#FFFBF6', fondo: '#FFF2DE' },
  rojo: { base: '#FF919F', ink: '#8C5057', tinte: '#FFF6F7', fondo: '#FFDEE2' },
  purpura: { base: '#DC91FF', ink: '#79508C', tinte: '#FCF6FF', fondo: '#F5DEFF' },
  neutro: { base: '#BFBFBF', ink: '#666666', tinte: '#FAFAFA', fondo: '#F0F0F0' },
};

// ── Estilos base ──
export const pdfBase = StyleSheet.create({
  paginaHorizontal: {
    paddingTop: 26,
    paddingBottom: 38,
    paddingHorizontal: 26,
    fontFamily: FUENTE.sans,
    fontSize: 7.5,
    color: COLOR.texto,
    backgroundColor: COLOR.papel,
    lineHeight: 1.3,
  },
  paginaVertical: {
    paddingTop: 30,
    paddingBottom: 40,
    paddingHorizontal: 30,
    fontFamily: FUENTE.sans,
    fontSize: 8,
    color: COLOR.texto,
    backgroundColor: COLOR.papel,
    lineHeight: 1.3,
  },

  // Etiqueta DM Mono en mayúsculas (equivalente a text-label)
  etiqueta: {
    fontFamily: FUENTE.mono,
    fontSize: 6.5,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLOR.textoTer,
  },
  mono: { fontFamily: FUENTE.mono },
  negrita: { fontWeight: 700 },
  medio: { fontWeight: 500 },
  muted: { color: COLOR.textoTer, fontSize: 6.5 },
  sec: { color: COLOR.textoSec },

  // Encabezado
  encabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: 0.75,
    borderBottomColor: COLOR.bordeFuerte,
  },
  encabezadoIzq: { flexGrow: 1, flexShrink: 1, paddingRight: 16 },
  encabezadoDer: { alignItems: 'flex-end', flexShrink: 0 },
  marca: { flexDirection: 'row', alignItems: 'center', marginBottom: 9 },
  marcaBarra: { width: 14, height: 3, backgroundColor: ACENTO.violeta.base, marginRight: 6, borderRadius: 1 },
  titulo: { fontSize: 15, fontWeight: 700, color: COLOR.texto, letterSpacing: -0.2 },
  subtitulo: { fontSize: 8, color: COLOR.textoSec, marginTop: 3 },
  metaFila: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2.5 },
  metaValor: { fontFamily: FUENTE.mono, fontSize: 7, color: COLOR.texto, marginLeft: 5 },

  // Sección
  seccion: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 5,
    paddingBottom: 4,
    borderBottomWidth: 0.75,
    borderBottomColor: COLOR.regla,
  },
  seccionTitulo: { fontSize: 9.5, fontWeight: 700, color: COLOR.texto },

  // Tabla
  thFila: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingVertical: 4,
    paddingHorizontal: 4,
    backgroundColor: COLOR.superficie,
    borderBottomWidth: 0.75,
    borderBottomColor: COLOR.bordeFuerte,
  },
  th: {
    fontFamily: FUENTE.mono,
    fontSize: 6,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: COLOR.textoSec,
  },
  tdFila: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: COLOR.borde,
  },
  totalFila: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderTopWidth: 1,
    borderTopColor: COLOR.regla,
    backgroundColor: COLOR.superficie,
  },
  num: { fontFamily: FUENTE.mono, textAlign: 'right' },
  izq: { textAlign: 'left', paddingRight: 4 },
  der: { textAlign: 'right', paddingLeft: 4 },
  centro: { textAlign: 'center', paddingHorizontal: 2 },
  vacio: {
    paddingVertical: 10,
    textAlign: 'center',
    color: COLOR.textoTer,
    fontSize: 7.5,
    borderWidth: 0.75,
    borderStyle: 'dashed',
    borderColor: COLOR.bordeFuerte,
    borderRadius: 4,
    marginTop: 4,
  },

  // Tarjetas de cifra
  tarjetas: { flexDirection: 'row', marginBottom: 4 },
  tarjeta: {
    flexGrow: 1,
    flexBasis: 0,
    paddingVertical: 7,
    paddingHorizontal: 9,
    borderWidth: 0.75,
    borderColor: COLOR.borde,
    borderRadius: 4,
    backgroundColor: COLOR.papel,
  },
  tarjetaValor: { fontFamily: FUENTE.mono, fontSize: 12, fontWeight: 500, color: COLOR.texto, marginTop: 3 },
  tarjetaSub: { fontSize: 6.5, color: COLOR.textoTer, marginTop: 2 },

  // Pie
  pie: {
    position: 'absolute',
    bottom: 16,
    left: 26,
    right: 26,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 5,
    borderTopWidth: 0.5,
    borderTopColor: COLOR.borde,
  },
  pieTexto: { fontSize: 6.5, color: COLOR.textoTer },
});

// ── Piezas comunes ──

/** Logo de Leolca en vector. `alto` en puntos; el ancho sale de la proporción. */
export function LogoLeolcaPdf({ alto = 22, color = COLOR.texto }: { alto?: number; color?: string }) {
  return (
    <Svg viewBox={LOGO_LEOLCA_VIEWBOX} style={{ width: alto * LOGO_LEOLCA_PROPORCION, height: alto }}>
      <G transform={LOGO_LEOLCA_TRANSFORM}>
        <Path d={LOGO_LEOLCA_PATH} fill={color} />
      </G>
    </Svg>
  );
}

export interface MetaEncabezado {
  etiqueta: string;
  valor: string;
}

export function EncabezadoPdf({
  empresa,
  titulo,
  subtitulo,
  lineas = [],
  meta = [],
  conLogo = true,
}: {
  empresa?: string | null;
  /** Logo de Leolca arriba a la izquierda (por defecto). Sin logo muestra el nombre de la empresa. */
  conLogo?: boolean;
  titulo: string;
  subtitulo?: string | null;
  /** Renglones extra bajo el subtítulo (texto normal, gris). */
  lineas?: Array<string | null | undefined>;
  /** Pares etiqueta/valor alineados a la derecha. */
  meta?: MetaEncabezado[];
}) {
  return (
    <View style={pdfBase.encabezado} fixed>
      <View style={pdfBase.encabezadoIzq}>
        <View style={pdfBase.marca}>
          {conLogo ? (
            <LogoLeolcaPdf alto={20} />
          ) : (
            <>
              <View style={pdfBase.marcaBarra} />
              <Text style={pdfBase.etiqueta}>{(empresa || 'Armadora Leolca').toUpperCase()}</Text>
            </>
          )}
        </View>
        <Text style={pdfBase.titulo}>{titulo}</Text>
        {subtitulo ? <Text style={pdfBase.subtitulo}>{subtitulo}</Text> : null}
        {lineas.filter(Boolean).map((l, i) => (
          <Text key={i} style={[pdfBase.subtitulo, { marginTop: 1.5, fontSize: 7 }]}>
            {l}
          </Text>
        ))}
      </View>
      <View style={pdfBase.encabezadoDer}>
        {meta.map((m) => (
          <View key={m.etiqueta} style={pdfBase.metaFila}>
            <Text style={pdfBase.etiqueta}>{m.etiqueta.toUpperCase()}</Text>
            <Text style={pdfBase.metaValor}>{m.valor}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function PiePdf({ texto }: { texto: string }) {
  return (
    <View style={pdfBase.pie} fixed>
      <Text style={pdfBase.pieTexto}>{texto}</Text>
      <Text
        style={[pdfBase.etiqueta, { fontSize: 6 }]}
        render={({ pageNumber, totalPages }) => `PÁGINA ${pageNumber} DE ${totalPages}`}
      />
    </View>
  );
}

export function SeccionPdf({
  titulo,
  detalle,
  minPresenceAhead,
}: {
  titulo: string;
  detalle?: string | null;
  minPresenceAhead?: number;
}) {
  return (
    <View style={pdfBase.seccion} minPresenceAhead={minPresenceAhead ?? 40} wrap={false}>
      <Text style={pdfBase.seccionTitulo}>{titulo}</Text>
      {detalle ? <Text style={pdfBase.etiqueta}>{detalle.toUpperCase()}</Text> : null}
    </View>
  );
}

/**
 * Tabla con saltos de página limpios: el título y el encabezado nunca quedan solos al
 * final de una hoja (viajan con la primera fila) y el total nunca queda solo al inicio
 * de la siguiente (viaja con la última fila).
 */
export function TablaPdf({
  titulo,
  encabezado,
  filas,
  total,
  vacio,
}: {
  titulo?: React.ReactNode;
  encabezado: React.ReactNode;
  filas: React.ReactNode[];
  total?: React.ReactNode;
  vacio?: React.ReactNode;
}) {
  if (filas.length === 0) {
    return (
      <View wrap={false}>
        {titulo}
        {encabezado}
        {vacio}
        {total}
      </View>
    );
  }
  if (filas.length === 1) {
    return (
      <View wrap={false}>
        {titulo}
        {encabezado}
        {filas[0]}
        {total}
      </View>
    );
  }
  const medio = filas.slice(1, -1);
  return (
    <View>
      <View wrap={false}>
        {titulo}
        {encabezado}
        {filas[0]}
      </View>
      {medio}
      <View wrap={false}>
        {filas[filas.length - 1]}
        {total}
      </View>
    </View>
  );
}

export function TarjetaCifraPdf({
  etiqueta,
  valor,
  sub,
  acento,
  ultima = false,
}: {
  etiqueta: string;
  valor: string;
  sub?: string | null;
  acento?: Acento;
  ultima?: boolean;
}) {
  const a = acento ? ACENTO[acento] : null;
  return (
    <View
      style={[
        pdfBase.tarjeta,
        ultima ? {} : { marginRight: 6 },
        a ? { backgroundColor: a.tinte, borderColor: a.fondo } : {},
      ]}
    >
      <Text style={[pdfBase.etiqueta, a ? { color: a.ink } : {}]}>{etiqueta.toUpperCase()}</Text>
      <Text style={pdfBase.tarjetaValor}>{valor}</Text>
      {sub ? <Text style={pdfBase.tarjetaSub}>{sub}</Text> : null}
    </View>
  );
}

export function PastillaPdf({ texto, acento }: { texto: string; acento: Acento }) {
  const a = ACENTO[acento];
  return (
    <View
      style={{
        alignSelf: 'center',
        backgroundColor: a.fondo,
        borderRadius: 6,
        paddingVertical: 1.5,
        paddingHorizontal: 5,
      }}
    >
      <Text style={{ fontFamily: FUENTE.mono, fontSize: 5.8, letterSpacing: 0.4, color: a.ink }}>
        {texto.toUpperCase()}
      </Text>
    </View>
  );
}

/** Acento para un estado de factura/pago en texto libre. */
export function acentoEstado(estado?: string | null): Acento {
  const e = String(estado || '').toLowerCase();
  if (!e) return 'neutro';
  if (e.includes('cancel')) return 'rojo';
  if (e.includes('vencid')) return 'rojo';
  if (e.includes('parcial') || e.includes('abono')) return 'amarillo';
  if (e.includes('pendiente') || e.includes('sin pagar') || e.includes('por pagar')) return 'amarillo';
  if (e.includes('pagad') || e.includes('liquid') || e.includes('complet') || e.includes('recib')) return 'verde';
  if (e.includes('enviad') || e.includes('confirm') || e.includes('autoriz')) return 'azul';
  return 'neutro';
}

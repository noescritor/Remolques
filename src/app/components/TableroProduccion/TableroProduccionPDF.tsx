import React from 'react';
import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import { pdfBase as st, EncabezadoPdf, PiePdf, SeccionPdf, TarjetaCifraPdf, ACENTO, COLOR, FUENTE, Acento } from '../pdf/pdfTema';
import {
  construirModeloPdfTablero,
  nombreArchivoPdfTablero,
  FasePdfInput,
  FilaPdfInput,
  FilaPdfRender,
  TonoCeldaPdf,
} from '../../utils/tableroPdfUtils';

export interface TableroPdfProps {
  lineaClave: string;
  lineaNombre: string;
  fechaIso: string;
  empresaNombre?: string | null;
  fases: FasePdfInput[];
  filas: FilaPdfInput[];
}

// Estilos: tema PDF compartido (Moodboard Kit 3.0, variante Light) — components/pdf/pdfTema.tsx
const styles = StyleSheet.create({
  table: {
    width: '100%',
    borderWidth: 0.75,
    borderColor: COLOR.bordeFuerte,
    borderRadius: 3,
  },
  theadRow: {
    flexDirection: 'row',
    backgroundColor: COLOR.superficie,
    borderBottomWidth: 0.75,
    borderBottomColor: COLOR.bordeFuerte,
    alignItems: 'stretch',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: COLOR.borde,
    alignItems: 'stretch',
    minHeight: 17,
  },
  thText: {
    fontFamily: FUENTE.mono,
    fontSize: 5.4,
    letterSpacing: 0.3,
    color: COLOR.textoSec,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  cellBase: {
    paddingVertical: 3,
    paddingHorizontal: 2.5,
    borderRightWidth: 0.5,
    borderRightColor: COLOR.borde,
    justifyContent: 'center',
  },
  colEquipo: { width: '13%' },
  colFecha: { width: '6.5%' },
  colMaterial: { width: '12%', borderRightWidth: 0 },
  equipoText: { fontSize: 6.8, fontWeight: 500, color: COLOR.texto },
  fechaText: { fontFamily: FUENTE.mono, fontSize: 6, color: COLOR.textoSec, textAlign: 'center' },
  materialText: { fontSize: 6, color: ACENTO.rojo.ink },
  faseCellText: { fontFamily: FUENTE.mono, fontSize: 5.8, textAlign: 'center', letterSpacing: 0.2 },
  emptyBox: { padding: 16, textAlign: 'center', color: COLOR.textoTer, fontSize: 8 },
  leyenda: { flexDirection: 'row', alignItems: 'center', marginTop: 6, marginBottom: 2 },
  leyendaItem: { flexDirection: 'row', alignItems: 'center', marginRight: 12 },
  leyendaMuestra: { width: 12, height: 7, borderRadius: 1.5, marginRight: 4 },
});

const TONO_ACENTO: Record<TonoCeldaPdf, Acento | null> = {
  terminada: 'verde',
  en_proceso: 'violeta',
  pausada: 'amarillo',
  incompleta: 'rojo',
  na: 'neutro',
  pendiente: null,
};

function estiloTono(tono: TonoCeldaPdf): { backgroundColor?: string; color: string; fontWeight?: number } {
  const acento = TONO_ACENTO[tono];
  if (!acento) return { color: COLOR.textoMuted };
  const a = ACENTO[acento];
  if (acento === 'neutro') return { backgroundColor: COLOR.superficie, color: COLOR.textoTer };
  return { backgroundColor: a.fondo, color: a.ink, fontWeight: 500 };
}

const LEYENDA: Array<{ tono: TonoCeldaPdf; texto: string }> = [
  { tono: 'terminada', texto: 'Terminada (fecha de término)' },
  { tono: 'en_proceso', texto: 'En proceso' },
  { tono: 'pausada', texto: 'En pausa' },
  { tono: 'incompleta', texto: 'Incompleta' },
  { tono: 'na', texto: 'No aplica' },
];

function LeyendaPdf() {
  return (
    <View style={styles.leyenda} wrap={false}>
      {LEYENDA.map((l) => {
        const t = estiloTono(l.tono);
        return (
          <View key={l.tono} style={styles.leyendaItem}>
            <View style={[styles.leyendaMuestra, { backgroundColor: t.backgroundColor || COLOR.papel, borderWidth: 0.5, borderColor: COLOR.bordeFuerte }]} />
            <Text style={st.etiqueta}>{l.texto.toUpperCase()}</Text>
          </View>
        );
      })}
    </View>
  );
}

function TablaBloquePDF({
  fases,
  filas,
  incluirMaterial = true,
}: {
  fases: FasePdfInput[];
  filas: FilaPdfRender[];
  incluirMaterial?: boolean;
}) {
  const anchoFasesTotal = incluirMaterial ? 62 : 74;
  const anchoCadaFase = fases.length > 0 ? `${(anchoFasesTotal / fases.length).toFixed(3)}%` : '0%';

  return (
    <View style={styles.table}>
      {/* Cabecera repetida automáticamente en cada página */}
      <View style={styles.theadRow} fixed>
        <View style={[styles.cellBase, styles.colEquipo]}>
          <Text style={[styles.thText, { textAlign: 'left' }]}>EQUIPO / CLIENTE</Text>
        </View>
        <View style={[styles.cellBase, styles.colFecha]}>
          <Text style={styles.thText}>INICIO</Text>
        </View>
        <View style={[styles.cellBase, styles.colFecha]}>
          <Text style={styles.thText}>COMPROMISO</Text>
        </View>
        {fases.map((f) => (
          <View key={f.id} style={[styles.cellBase, { width: anchoCadaFase }]}>
            <Text style={styles.thText}>{f.nombre.toUpperCase()}</Text>
          </View>
        ))}
        {incluirMaterial && (
          <View style={[styles.cellBase, styles.colMaterial]}>
            <Text style={[styles.thText, { textAlign: 'left' }]}>MATERIAL FALTANTE</Text>
          </View>
        )}
      </View>

      {filas.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text>No hay equipos en producción en esta línea.</Text>
        </View>
      ) : (
        filas.map((fila) => (
          <View key={fila.orden_id} style={styles.row} wrap={false}>
            <View style={[styles.cellBase, styles.colEquipo]}>
              <Text style={styles.equipoText}>{fila.etiqueta}</Text>
            </View>
            <View style={[styles.cellBase, styles.colFecha]}>
              <Text style={styles.fechaText}>{fila.fecha_inicio.toUpperCase()}</Text>
            </View>
            <View style={[styles.cellBase, styles.colFecha]}>
              <Text style={styles.fechaText}>{fila.fecha_compromiso.toUpperCase()}</Text>
            </View>
            {fila.celdas.map((c) => {
              const tone = estiloTono(c.tono);
              return (
                <View
                  key={c.fase_id}
                  style={[
                    styles.cellBase,
                    { width: anchoCadaFase },
                    tone.backgroundColor ? { backgroundColor: tone.backgroundColor } : {},
                  ]}
                >
                  <Text
                    style={[
                      styles.faseCellText,
                      { color: tone.color },
                      tone.fontWeight ? { fontWeight: tone.fontWeight } : {},
                    ]}
                  >
                    {c.texto.toUpperCase()}
                  </Text>
                </View>
              );
            })}
            {incluirMaterial && (
              <View style={[styles.cellBase, styles.colMaterial]}>
                <Text style={fila.material_faltante ? styles.materialText : [styles.materialText, { color: COLOR.textoMuted }]}>
                  {fila.material_faltante || '—'}
                </Text>
              </View>
            )}
          </View>
        ))
      )}
    </View>
  );
}

function contarTono(filas: FilaPdfRender[], tono: TonoCeldaPdf): number {
  return filas.filter((f) => f.celdas.some((c) => c.tono === tono)).length;
}

export function TableroProduccionPDFDocument(props: TableroPdfProps) {
  const modelo = construirModeloPdfTablero({
    lineaClave: props.lineaClave,
    lineaNombre: props.lineaNombre,
    fechaIso: props.fechaIso,
    fases: props.fases,
    filas: props.filas,
  });
  const filas = modelo.filas_principales;
  const conFaltante = filas.filter((f) => f.material_faltante).length;

  return (
    <Document title={modelo.titulo}>
      <Page size="LETTER" orientation="landscape" style={[st.paginaHorizontal, { paddingHorizontal: 20 }]}>
        <EncabezadoPdf
          empresa={props.empresaNombre || 'Armadora Leolca'}
          titulo={`Plan de producción · ${modelo.linea_nombre}`}
          subtitulo="Equipos en producción y avance por fase"
          meta={[
            { etiqueta: 'Fecha', valor: modelo.fecha_legible.toUpperCase() },
            { etiqueta: 'Línea', valor: modelo.linea_nombre.toUpperCase() },
          ]}
        />

        <View style={st.tarjetas} wrap={false}>
          <TarjetaCifraPdf etiqueta="En producción" valor={String(modelo.total_equipos)} sub="equipos" acento="violeta" />
          <TarjetaCifraPdf etiqueta="Con fase en proceso" valor={String(contarTono(filas, 'en_proceso'))} sub="equipos" />
          <TarjetaCifraPdf etiqueta="En pausa o incompletos" valor={String(filas.filter((f) => f.celdas.some((c) => c.tono === 'pausada' || c.tono === 'incompleta')).length)} sub="equipos" />
          <TarjetaCifraPdf etiqueta="Con material faltante" valor={String(conFaltante)} sub="equipos" acento={conFaltante > 0 ? 'rojo' : undefined} ultima />
        </View>
        <LeyendaPdf />

        <View style={{ marginTop: 6 }}>
          <TablaBloquePDF fases={modelo.fases_principales} filas={filas} incluirMaterial />
        </View>

        {/* Bloque Ensamble de tina (Góndola) */}
        {modelo.mostrar_bloque_tina && (
          <View break={filas.length > 14}>
            <SeccionPdf titulo={`Ensamble de tina · ${modelo.linea_nombre}`} detalle={`${modelo.filas_tina.length} equipos`} />
            <TablaBloquePDF fases={modelo.fases_tina} filas={modelo.filas_tina} incluirMaterial={false} />
          </View>
        )}

        <PiePdf texto={`${props.empresaNombre || 'Armadora Leolca'} · Tablero de producción · Generado el ${modelo.fecha_legible}`} />
      </Page>
    </Document>
  );
}

export async function generarBlobPdfTablero(props: TableroPdfProps): Promise<{ blob: Blob; filename: string }> {
  const filename = nombreArchivoPdfTablero(props.lineaClave, props.fechaIso);
  const blob = await pdf(<TableroProduccionPDFDocument {...props} />).toBlob();
  return { blob, filename };
}

export async function descargarOCompartirPdfTablero(
  props: TableroPdfProps,
  modo: 'descargar' | 'compartir'
): Promise<'compartido' | 'descargado'> {
  const { blob, filename } = await generarBlobPdfTablero(props);

  if (modo === 'compartir' && typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    const file = new File([blob], filename, { type: 'application/pdf' });
    const nav = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
      share?: (data: { files?: File[]; title?: string; text?: string }) => Promise<void>;
    };
    if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
      await nav.share({
        files: [file],
        title: `Plan de producción — ${props.lineaNombre}`,
        text: `Tablero de producción de ${props.lineaNombre} (${props.fechaIso})`,
      });
      return 'compartido';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'descargado';
}

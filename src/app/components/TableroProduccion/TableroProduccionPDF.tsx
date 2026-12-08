import React from 'react';
import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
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

const styles = StyleSheet.create({
  page: {
    paddingTop: 22,
    paddingBottom: 28,
    paddingHorizontal: 18,
    fontSize: 6.5,
    fontFamily: 'Helvetica',
    color: '#111827',
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderBottomWidth: 1.5,
    borderBottomColor: '#1e3a5f',
    paddingBottom: 6,
    marginBottom: 8,
  },
  title: {
    fontSize: 12,
    fontFamily: 'Helvetica-Bold',
    color: '#1e3a5f',
    letterSpacing: 0.4,
  },
  subtitle: {
    fontSize: 7.5,
    color: '#4b5563',
    marginTop: 2,
  },
  metaRight: {
    textAlign: 'right',
    fontSize: 7.5,
    color: '#374151',
  },
  sectionTitle: {
    fontSize: 8.5,
    fontFamily: 'Helvetica-Bold',
    color: '#1e3a5f',
    marginTop: 10,
    marginBottom: 4,
    paddingVertical: 2,
    paddingHorizontal: 4,
    backgroundColor: '#e5eef7',
  },
  table: {
    width: '100%',
    borderWidth: 0.6,
    borderColor: '#cbd5e1',
  },
  theadRow: {
    flexDirection: 'row',
    backgroundColor: '#1e3a5f',
    color: '#ffffff',
    borderBottomWidth: 0.8,
    borderBottomColor: '#0f172a',
    alignItems: 'stretch',
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#cbd5e1',
    alignItems: 'stretch',
    minHeight: 16,
  },
  rowAlt: {
    backgroundColor: '#f8fafc',
  },
  thText: {
    fontSize: 5.8,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
    textAlign: 'center',
  },
  cellBase: {
    paddingVertical: 3,
    paddingHorizontal: 2.5,
    borderRightWidth: 0.5,
    borderRightColor: '#cbd5e1',
    justifyContent: 'center',
  },
  colEquipo: {
    width: '13%',
    textAlign: 'left',
  },
  colFecha: {
    width: '6.5%',
    textAlign: 'center',
  },
  colMaterial: {
    width: '12%',
    textAlign: 'left',
    borderRightWidth: 0,
  },
  equipoText: {
    fontSize: 6.4,
    fontFamily: 'Helvetica-Bold',
    color: '#111827',
  },
  fechaText: {
    fontSize: 6,
    color: '#374151',
    textAlign: 'center',
  },
  materialText: {
    fontSize: 5.8,
    color: '#991b1b',
  },
  faseCellText: {
    fontSize: 5.6,
    textAlign: 'center',
  },
  footer: {
    position: 'absolute',
    bottom: 10,
    left: 18,
    right: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 6.5,
    color: '#6b7280',
  },
  emptyBox: {
    padding: 16,
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 8,
  },
});

function estiloTono(tono: TonoCeldaPdf): { backgroundColor?: string; color: string; fontFamily?: string } {
  switch (tono) {
    case 'terminada':
      return { backgroundColor: '#dcfce7', color: '#166534', fontFamily: 'Helvetica-Bold' };
    case 'en_proceso':
      return { backgroundColor: '#dbeafe', color: '#1d4ed8', fontFamily: 'Helvetica-Bold' };
    case 'pausada':
      return { backgroundColor: '#fef3c7', color: '#92400e', fontFamily: 'Helvetica-Bold' };
    case 'incompleta':
      return { backgroundColor: '#fee2e2', color: '#991b1b', fontFamily: 'Helvetica-Bold' };
    case 'na':
      return { backgroundColor: '#f3f4f6', color: '#6b7280' };
    default:
      return { color: '#9ca3af' };
  }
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
          <Text style={styles.thText}>COMPROM.</Text>
        </View>
        {fases.map((f) => (
          <View key={f.id} style={[styles.cellBase, { width: anchoCadaFase }]}>
            <Text style={styles.thText}>{f.nombre}</Text>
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
        filas.map((fila, idx) => (
          <View
            key={fila.orden_id}
            style={[styles.row, idx % 2 === 1 ? styles.rowAlt : {}]}
            wrap={false}
          >
            <View style={[styles.cellBase, styles.colEquipo]}>
              <Text style={styles.equipoText}>{fila.etiqueta}</Text>
            </View>
            <View style={[styles.cellBase, styles.colFecha]}>
              <Text style={styles.fechaText}>{fila.fecha_inicio}</Text>
            </View>
            <View style={[styles.cellBase, styles.colFecha]}>
              <Text style={styles.fechaText}>{fila.fecha_compromiso}</Text>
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
                      tone.fontFamily ? { fontFamily: tone.fontFamily } : {},
                    ]}
                  >
                    {c.texto}
                  </Text>
                </View>
              );
            })}
            {incluirMaterial && (
              <View style={[styles.cellBase, styles.colMaterial]}>
                <Text style={styles.materialText}>{fila.material_faltante || '—'}</Text>
              </View>
            )}
          </View>
        ))
      )}
    </View>
  );
}

export function TableroProduccionPDFDocument(props: TableroPdfProps) {
  const modelo = construirModeloPdfTablero({
    lineaClave: props.lineaClave,
    lineaNombre: props.lineaNombre,
    fechaIso: props.fechaIso,
    fases: props.fases,
    filas: props.filas,
  });

  return (
    <Document title={modelo.titulo}>
      <Page size="LETTER" orientation="landscape" style={styles.page}>
        {/* Encabezado fijo en cada página */}
        <View style={styles.header} fixed>
          <View>
            <Text style={styles.title}>{modelo.titulo}</Text>
            <Text style={styles.subtitle}>
              {props.empresaNombre || 'Armadora Leolca'} · Equipos en producción: {modelo.total_equipos}
            </Text>
          </View>
          <View style={styles.metaRight}>
            <Text style={{ fontFamily: 'Helvetica-Bold' }}>Fecha: {modelo.fecha_legible}</Text>
            <Text>Línea: {modelo.linea_nombre}</Text>
          </View>
        </View>

        {/* Bloque principal */}
        <TablaBloquePDF
          fases={modelo.fases_principales}
          filas={modelo.filas_principales}
          incluirMaterial
        />

        {/* Bloque Ensamble de tina (Góndola) */}
        {modelo.mostrar_bloque_tina && (
          <View break={modelo.filas_principales.length > 14}>
            <Text style={styles.sectionTitle}>ENSAMBLE DE TINA — {modelo.linea_nombre.toUpperCase()}</Text>
            <TablaBloquePDF
              fases={modelo.fases_tina}
              filas={modelo.filas_tina}
              incluirMaterial={false}
            />
          </View>
        )}

        <View style={styles.footer} fixed>
          <Text>Generado el {modelo.fecha_legible} · Tablero de producción</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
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

/**
 * Funciones puras para el armado de datos del PDF del Tablero de Producción.
 * Sin dependencias de React ni de navegador (probables directo en Deno).
 */

export interface FasePdfInput {
  id: string;
  orden: number;
  nombre: string;
  grupo: 'principal' | 'tina' | string;
}

export interface CeldaPdfInput {
  estado: 'pendiente' | 'en_proceso' | 'incompleta' | 'pausada' | 'terminada' | string;
  no_aplica?: boolean;
  fecha_propuesta?: string | null;
  fecha_fin?: string | null;
  nota?: string | null;
}

export interface FilaPdfInput {
  orden_id: string;
  etiqueta: string;
  cliente_nombre: string;
  fecha_inicio?: string | null;
  fecha_compromiso?: string | null;
  material_faltante?: string | null;
  celdas: Record<string, CeldaPdfInput>;
}

export type TonoCeldaPdf =
  | 'terminada'
  | 'en_proceso'
  | 'pausada'
  | 'incompleta'
  | 'na'
  | 'pendiente';

export interface CeldaPdfRender {
  fase_id: string;
  texto: string;
  tono: TonoCeldaPdf;
}

export interface FilaPdfRender {
  orden_id: string;
  etiqueta: string;
  fecha_inicio: string;
  fecha_compromiso: string;
  material_faltante: string;
  celdas: CeldaPdfRender[];
}

export interface ModeloPdfTablero {
  titulo: string;
  linea_clave: string;
  linea_nombre: string;
  fecha_iso: string;
  fecha_legible: string;
  total_equipos: number;
  fases_principales: FasePdfInput[];
  filas_principales: FilaPdfRender[];
  mostrar_bloque_tina: boolean;
  fases_tina: FasePdfInput[];
  filas_tina: FilaPdfRender[];
}

const MESES_CORTOS = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const TITULOS_POR_LINEA: Record<string, string> = {
  plataforma: 'PLAN DE PRODUCCIÓN DE PLATAFORMAS',
  gondola: 'PLAN DE PRODUCCIÓN DE GÓNDOLAS',
  dolly: 'PLAN DE PRODUCCIÓN DE DOLLYS',
  traila: 'PLAN DE PRODUCCIÓN DE TRAILAS',
};

export function tituloPlanProduccion(lineaClave: string, lineaNombre?: string | null): string {
  const clave = String(lineaClave || '').trim().toLowerCase();
  if (TITULOS_POR_LINEA[clave]) return TITULOS_POR_LINEA[clave];
  const nombre = String(lineaNombre || clave || 'PRODUCCIÓN').trim().toUpperCase();
  return `PLAN DE PRODUCCIÓN DE ${nombre}`;
}

function extraerFechaMexicoIso(iso?: string | null): { anio: string; mesIdx: number; dia: string } | null {
  if (!iso) return null;
  const s = String(iso).trim();
  if (!s) return null;

  // Fecha sola YYYY-MM-DD: dejar igual sin conversión de zona horaria
  const soloFecha = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (soloFecha) {
    const mesIdx = Number(soloFecha[2]) - 1;
    if (mesIdx < 0 || mesIdx > 11) return null;
    return { anio: soloFecha[1], mesIdx, dia: soloFecha[3] };
  }

  // Timestamp con hora: convertir a America/Mexico_City antes de extraer día
  const dt = new Date(s);
  if (!Number.isNaN(dt.getTime())) {
    const mx = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(dt);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(mx);
    if (m) {
      const mesIdx = Number(m[2]) - 1;
      if (mesIdx >= 0 && mesIdx <= 11) {
        return { anio: m[1], mesIdx, dia: m[3] };
      }
    }
  }
  return null;
}

export function formatearFechaPdf(iso?: string | null): string {
  const p = extraerFechaMexicoIso(iso);
  if (!p) return '—';
  return `${p.dia}-${MESES_CORTOS[p.mesIdx]}`;
}

export function formatearFechaCompletaPdf(iso?: string | null): string {
  const p = extraerFechaMexicoIso(iso);
  if (!p) return iso ? String(iso).trim() : '—';
  return `${p.dia}/${MESES_CORTOS[p.mesIdx]}/${p.anio}`;
}

export function formatearCeldaFasePdf(celda?: CeldaPdfInput | null): { texto: string; tono: TonoCeldaPdf } {
  if (!celda) {
    return { texto: 'N/A', tono: 'na' };
  }
  switch (celda.estado) {
    case 'terminada': {
      if (celda.no_aplica === true) {
        return { texto: 'N/A', tono: 'na' };
      }
      const f = formatearFechaPdf(celda.fecha_fin);
      return { texto: f !== '—' ? f : 'LISTO', tono: 'terminada' };
    }
    case 'en_proceso':
      return { texto: 'PROCESO', tono: 'en_proceso' };
    case 'pausada':
      return { texto: 'PAUSA', tono: 'pausada' };
    case 'incompleta':
      return { texto: 'INCOMPLETO', tono: 'incompleta' };
    case 'pendiente':
      return { texto: '', tono: 'pendiente' };
    default:
      return { texto: 'N/A', tono: 'na' };
  }
}

export function nombreArchivoPdfTablero(lineaClave: string, fechaIso: string): string {
  const clave = String(lineaClave || 'tablero')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-');
  const fecha = String(fechaIso || '').trim().slice(0, 10).replace(/[^0-9-]/g, '') || 'hoy';
  return `plan-produccion-${clave}-${fecha}.pdf`;
}

function mapearFilasGrupo(filas: FilaPdfInput[], fasesGrupo: FasePdfInput[]): FilaPdfRender[] {
  return filas.map((fila) => ({
    orden_id: fila.orden_id,
    etiqueta: (fila.etiqueta || fila.cliente_nombre || 'Sin etiqueta').trim(),
    fecha_inicio: formatearFechaPdf(fila.fecha_inicio),
    fecha_compromiso: formatearFechaPdf(fila.fecha_compromiso),
    material_faltante: (fila.material_faltante || '').trim(),
    celdas: fasesGrupo.map((f) => {
      const cell = fila.celdas ? fila.celdas[f.id] : undefined;
      const fmt = formatearCeldaFasePdf(cell);
      return {
        fase_id: f.id,
        texto: fmt.texto,
        tono: fmt.tono,
      };
    }),
  }));
}

export function construirModeloPdfTablero(input: {
  lineaClave: string;
  lineaNombre?: string | null;
  fechaIso: string;
  fases: FasePdfInput[];
  filas: FilaPdfInput[];
}): ModeloPdfTablero {
  const fasesOrdenadas = [...(input.fases || [])].sort((a, b) => (a.orden || 0) - (b.orden || 0));
  const fasesPrincipales = fasesOrdenadas.filter((f) => f.grupo !== 'tina');
  const fasesTina = fasesOrdenadas.filter((f) => f.grupo === 'tina');
  const filas = input.filas || [];

  return {
    titulo: tituloPlanProduccion(input.lineaClave, input.lineaNombre),
    linea_clave: input.lineaClave,
    linea_nombre: input.lineaNombre || input.lineaClave,
    fecha_iso: input.fechaIso,
    fecha_legible: formatearFechaCompletaPdf(input.fechaIso),
    total_equipos: filas.length,
    fases_principales: fasesPrincipales,
    filas_principales: mapearFilasGrupo(filas, fasesPrincipales),
    mostrar_bloque_tina: fasesTina.length > 0,
    fases_tina: fasesTina,
    filas_tina: fasesTina.length > 0 ? mapearFilasGrupo(filas, fasesTina) : [],
  };
}

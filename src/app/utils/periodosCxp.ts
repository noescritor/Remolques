export type PeriodoRapidoCxp =
  | '1d'
  | '3d'
  | '1s'
  | '15d'
  | '1m'
  | '3m'
  | '6m'
  | '1a'
  | 'todo'
  | 'rango';

export interface OpcionPeriodoCxp {
  clave: PeriodoRapidoCxp;
  etiqueta: string;
  etiquetaCorta: string;
}

export const PERIODOS_RAPIDOS_CXP: OpcionPeriodoCxp[] = [
  { clave: '1d', etiqueta: 'Hoy (1 día)', etiquetaCorta: 'Hoy' },
  { clave: '3d', etiqueta: '3 días', etiquetaCorta: '3 días' },
  { clave: '1s', etiqueta: '1 semana', etiquetaCorta: '1 semana' },
  { clave: '15d', etiqueta: '15 días', etiquetaCorta: '15 días' },
  { clave: '1m', etiqueta: '1 mes', etiquetaCorta: '1 mes' },
  { clave: '3m', etiqueta: '3 meses', etiquetaCorta: '3 meses' },
  { clave: '6m', etiqueta: '6 meses', etiquetaCorta: '6 meses' },
  { clave: '1a', etiqueta: '1 año', etiquetaCorta: '1 año' },
  { clave: 'todo', etiqueta: 'Todo', etiquetaCorta: 'Todo' },
  { clave: 'rango', etiqueta: 'Rango…', etiquetaCorta: 'Rango…' },
];

const CLAVES_VALIDAS = new Set<string>(PERIODOS_RAPIDOS_CXP.map((p) => p.clave));

export function esPeriodoRapidoValido(val: string | null | undefined): val is PeriodoRapidoCxp {
  return Boolean(val && CLAVES_VALIDAS.has(val.toLowerCase()));
}

export function fechaHoyMexicoISO(ahora: Date = new Date()): string {
  const mx = new Date(ahora.getTime() - 6 * 60 * 60 * 1000);
  const y = mx.getUTCFullYear();
  const m = String(mx.getUTCMonth() + 1).padStart(2, '0');
  const d = String(mx.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sumarDiasISO(fechaISO: string, deltaDias: number): string {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDias));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function restarMesesMasUnDiaISO(fechaISO: string, meses: number): string {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const totalMeses = y * 12 + (m - 1) - meses;
  const targetY = Math.floor(totalMeses / 12);
  const targetM = ((totalMeses % 12) + 12) % 12;
  const ultimoDiaMes = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
  const diaClamped = Math.min(d, ultimoDiaMes);
  const base = `${targetY}-${String(targetM + 1).padStart(2, '0')}-${String(diaClamped).padStart(2, '0')}`;
  return sumarDiasISO(base, 1);
}

/**
 * Función pura que devuelve { desde, hasta } (YYYY-MM-DD) para un periodo rápido,
 * contando hacia atrás desde `hoy` (America/Mexico_City), incluyendo `hoy`.
 */
export function rangoDePeriodo(
  clave: PeriodoRapidoCxp | string,
  hoyInput?: string,
  fechaMasAntigua?: string | null
): { desde: string; hasta: string; clave: PeriodoRapidoCxp } {
  const hoy = hoyInput && /^\d{4}-\d{2}-\d{2}$/.test(hoyInput) ? hoyInput : fechaHoyMexicoISO();
  const c = (esPeriodoRapidoValido(clave) ? clave.toLowerCase() : '1m') as PeriodoRapidoCxp;

  switch (c) {
    case '1d':
      return { desde: hoy, hasta: hoy, clave: c };
    case '3d':
      return { desde: sumarDiasISO(hoy, -2), hasta: hoy, clave: c };
    case '1s':
      return { desde: sumarDiasISO(hoy, -6), hasta: hoy, clave: c };
    case '15d':
      return { desde: sumarDiasISO(hoy, -14), hasta: hoy, clave: c };
    case '1m':
      return { desde: restarMesesMasUnDiaISO(hoy, 1), hasta: hoy, clave: c };
    case '3m':
      return { desde: restarMesesMasUnDiaISO(hoy, 3), hasta: hoy, clave: c };
    case '6m':
      return { desde: restarMesesMasUnDiaISO(hoy, 6), hasta: hoy, clave: c };
    case '1a':
      return { desde: restarMesesMasUnDiaISO(hoy, 12), hasta: hoy, clave: c };
    case 'todo': {
      const antigua = fechaMasAntigua && /^\d{4}-\d{2}-\d{2}$/.test(fechaMasAntigua) ? fechaMasAntigua : null;
      return { desde: antigua && antigua <= hoy ? antigua : hoy, hasta: hoy, clave: c };
    }
    case 'rango':
    default:
      return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, clave: 'rango' };
  }
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatearFechaCortaCxp(fechaISO: string | null | undefined): string {
  if (!fechaISO) return '—';
  const m = String(fechaISO).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(fechaISO);
  const mesIdx = Number(m[2]) - 1;
  return `${m[3]}-${MESES_CORTOS[mesIdx] || m[2]}-${m[1]}`;
}

export function etiquetaPeriodoConFechas(
  clave: PeriodoRapidoCxp,
  desde: string,
  hasta: string
): string {
  const opt = PERIODOS_RAPIDOS_CXP.find((p) => p.clave === clave);
  const nombre = clave === 'rango' ? 'Rango' : opt?.etiqueta || 'Periodo';
  return `${nombre}: ${formatearFechaCortaCxp(desde)} a ${formatearFechaCortaCxp(hasta)}`;
}

export function sanitizarNombreArchivoPdf(nombre: string): string {
  return String(nombre || 'proveedor')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'proveedor';
}

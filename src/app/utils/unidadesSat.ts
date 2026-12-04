// Catálogo compartido de unidades SAT (c_ClaveUnidad, CFDI 4.0 / UN/ECE Rec. 20)
// Usado tanto en el formulario/detalle de Cuentas por Pagar como en la validación del API.

export interface UnidadSat {
  clave: string;
  nombre: string;
  nombreSatOficial: string;
}

export const UNIDAD_SAT_DEFAULT = 'H87';

export const UNIDADES_SAT: readonly UnidadSat[] = [
  { clave: 'H87', nombre: 'Pieza', nombreSatOficial: 'Pieza' },
  { clave: 'KGM', nombre: 'Kilogramo', nombreSatOficial: 'Kilogramo' },
  { clave: 'TNE', nombre: 'Tonelada', nombreSatOficial: 'Tonelada (tonelada métrica)' },
  { clave: 'MTR', nombre: 'Metro', nombreSatOficial: 'Metro' },
  { clave: 'MTK', nombre: 'Metro cuadrado', nombreSatOficial: 'Metro cuadrado' },
  { clave: 'MTQ', nombre: 'Metro cúbico', nombreSatOficial: 'Metro cúbico' },
  { clave: 'LTR', nombre: 'Litro', nombreSatOficial: 'Litro' },
  { clave: 'SET', nombre: 'Juego / Conjunto', nombreSatOficial: 'Conjunto' },
  { clave: 'PR', nombre: 'Par', nombreSatOficial: 'Par' },
  { clave: 'KT', nombre: 'Kit', nombreSatOficial: 'Kit' },
  { clave: 'XBX', nombre: 'Caja', nombreSatOficial: 'Caja' },
  { clave: 'E48', nombre: 'Unidad de servicio', nombreSatOficial: 'Unidad de servicio' },
  { clave: 'ACT', nombre: 'Actividad', nombreSatOficial: 'Actividad' },
] as const;

const MAPA_UNIDADES_SAT = new Map<string, UnidadSat>(
  UNIDADES_SAT.map((u) => [u.clave, u])
);

const REGEX_CLAVE_UNIDAD_SAT = /^[A-Z0-9]{1,3}$/;

/**
 * Normaliza una clave de unidad (trim + mayúsculas). Devuelve null si viene vacía.
 */
export function normalizarClaveUnidadSat(clave: string | null | undefined): string | null {
  if (clave === null || clave === undefined) return null;
  const limpia = String(clave).trim().toUpperCase();
  return limpia === '' ? null : limpia;
}

/**
 * Valida que la clave sea una clave SAT sintácticamente válida (1 a 3 caracteres alfanuméricos).
 */
export function esClaveUnidadSatValida(clave: string | null | undefined): boolean {
  const norm = normalizarClaveUnidadSat(clave);
  if (!norm) return false;
  return REGEX_CLAVE_UNIDAD_SAT.test(norm);
}

/**
 * Indica si la clave pertenece al catálogo base seleccionable.
 */
export function esUnidadSatConocida(clave: string | null | undefined): boolean {
  const norm = normalizarClaveUnidadSat(clave);
  return norm !== null && MAPA_UNIDADES_SAT.has(norm);
}

/**
 * Devuelve el nombre legible de la unidad para una clave SAT.
 * - Si está en el catálogo -> nombre (ej. "Kilogramo", "Litro").
 * - Si es desconocida (ej. "LBR" desde un XML) -> "Otra: LBR".
 * - Si viene vacía/null -> null.
 */
export function nombreUnidadSat(clave: string | null | undefined): string | null {
  const norm = normalizarClaveUnidadSat(clave);
  if (!norm) return null;
  const encontrada = MAPA_UNIDADES_SAT.get(norm);
  if (encontrada) return encontrada.nombre;
  return `Otra: ${norm}`;
}

/**
 * Etiqueta corta para mostrar junto a la cantidad en tablas/detalles (ej. "160 Litro", "40 Kilogramo").
 * Si no hay clave, devuelve "—".
 */
export function etiquetaUnidadSat(clave: string | null | undefined): string {
  return nombreUnidadSat(clave) ?? '—';
}

/**
 * Tipos de partida que NO llevan unidad (impuestos, retenciones y descuentos).
 */
export function tipoPartidaLlevaUnidad(tipo: string | null | undefined): boolean {
  return tipo !== 'impuesto_trasladado' && tipo !== 'retencion' && tipo !== 'descuento';
}

/** Unidades SAT de peso que cuentan kilos en el reporte de acero. */
export const UNIDADES_PESO_ACERO: ReadonlySet<string> = new Set(['KGM', 'GRM', 'TNE', 'LBR']);

/** Unidades SAT de servicio cuyos conceptos entran a otros cargos (flete, maniobras) en compras de acero. */
export const UNIDADES_SERVICIO_ACERO: ReadonlySet<string> = new Set(['E48', 'ACT']);

/**
 * Indica si un concepto de un proveedor de acero quedaría en "Por revisar"
 * (ni unidad de peso ni unidad de servicio).
 */
export function esUnidadConceptoAceroPorRevisar(clave: string | null | undefined): boolean {
  const norm = normalizarClaveUnidadSat(clave);
  if (!norm) return true;
  return !UNIDADES_PESO_ACERO.has(norm) && !UNIDADES_SERVICIO_ACERO.has(norm);
}

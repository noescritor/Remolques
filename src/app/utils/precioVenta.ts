/**
 * Utilidades puras del precio de venta automático (costo x (1 + margen), sin IVA)
 * y de la captura de costos pendientes. Sin dependencias de React ni de red.
 * El cálculo oficial vive en la base (trigger); aquí solo se muestra la misma cuenta.
 */

export const MARGEN_VENTA_DEFAULT = 0.35;

export interface ProductoPendienteCosto {
  id: string;
  nombre: string;
  unidad?: string | null;
  costo?: number | string | null;
  categoria_id?: string | null;
  tipo_item?: string | null;
}

export function redondear2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Margen vigente a partir del parámetro {general}; 0.35 si falta o es inválido. */
export function margenVigente(param: unknown): number {
  const g = (param as any)?.general;
  if (typeof g !== 'number' || !Number.isFinite(g) || g < 0 || g > 10) return MARGEN_VENTA_DEFAULT;
  return g;
}

/** Precio de venta = ROUND(costo x (1 + margen), 2); null si el costo no es mayor a 0. */
export function calcularPrecioVenta(costo: unknown, margen: number = MARGEN_VENTA_DEFAULT): number | null {
  const c = Number(costo);
  if (costo === null || costo === undefined || costo === '' || !Number.isFinite(c) || c <= 0) return null;
  return redondear2(c * (1 + margen));
}

/** Texto junto al precio: "costo × 1.35". */
export function textoFormulaPrecio(margen: number = MARGEN_VENTA_DEFAULT): string {
  return `costo × ${Number((1 + margen).toFixed(4))}`;
}

/** Fracción (0.35) <-> porcentaje de pantalla (35) sin errores de coma flotante. */
export function fraccionAPorcentaje(f: number): number {
  return Math.round(f * 10000) / 100;
}
export function porcentajeAFraccion(p: number): number {
  return Math.round(p * 100) / 10000;
}

export function esSinCosto(p: Pick<ProductoPendienteCosto, 'costo'> | null | undefined): boolean {
  if (!p) return true;
  if (p.costo === null || p.costo === undefined || p.costo === '') return true;
  const n = Number(p.costo);
  return !Number.isFinite(n) || n <= 0;
}

/** Valida el texto capturado de un costo: número finito mayor a 0, hasta 2 decimales. */
export interface ResultadoCosto { ok: boolean; valor: number; error: string }

export function validarCostoCaptura(texto: string): ResultadoCosto {
  const limpio = String(texto ?? '').trim().replace(/^\$/, '').replace(/,/g, '');
  if (limpio === '') return { ok: false, valor: 0, error: 'Escribe un costo' };
  if (!/^\d+(\.\d+)?$/.test(limpio)) return { ok: false, valor: 0, error: 'El costo debe ser un número' };
  const n = Number(limpio);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, valor: 0, error: 'El costo debe ser mayor a 0' };
  if (n > 9999999999) return { ok: false, valor: 0, error: 'El costo es demasiado grande' };
  return { ok: true, valor: redondear2(n), error: '' };
}

function normalizar(t: string): string {
  return (t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Filtra por nombre, id, unidad o nombre de categoría. */
export function filtrarPendientes(
  productos: ProductoPendienteCosto[],
  busqueda: string,
  nombreCategoria: (id: string | null | undefined) => string = () => '',
): ProductoPendienteCosto[] {
  const q = normalizar(busqueda).trim();
  if (!q) return productos;
  return productos.filter((p) =>
    normalizar(p.nombre).includes(q) ||
    normalizar(p.id).includes(q) ||
    normalizar(p.unidad || '').includes(q) ||
    normalizar(nombreCategoria(p.categoria_id)).includes(q),
  );
}

export const ENCABEZADOS_PENDIENTES = ['id', 'nombre', 'unidad', 'costo'] as const;

/** Filas para "Descargar Excel": id, nombre, unidad y costo vacío. */
export function construirFilasPendientesExcel(productos: ProductoPendienteCosto[]) {
  return productos.map((p) => ({ id: p.id, nombre: p.nombre, unidad: p.unidad ?? '', costo: '' as '' }));
}

export interface FilaSubidaAnalizada {
  fila: number;
  id: string;
  nombre: string;
  costo: number | null;
  estado: 'actualiza' | 'error';
  error?: string;
}

/**
 * Analiza las filas leídas de un Excel subido contra la lista de pendientes.
 * Las filas con costo vacío se omiten (no son error: el encargado aún no lo captura).
 * Error: id vacío, id que no está en pendientes, id repetido o costo inválido.
 */
export function analizarSubidaCostos(
  filas: Array<Record<string, unknown>>,
  pendientes: ProductoPendienteCosto[],
): { filas: FilaSubidaAnalizada[]; actualizan: number; errores: number; omitidas: number } {
  const porId = new Map(pendientes.map((p) => [String(p.id), p]));
  const vistos = new Set<string>();
  const out: FilaSubidaAnalizada[] = [];
  let omitidas = 0;

  filas.forEach((f, i) => {
    const numFila = i + 2; // fila 1 = encabezado
    const crudoCosto = f['costo'] ?? f['Costo'] ?? f['COSTO'];
    const id = String(f['id'] ?? f['ID'] ?? f['Id'] ?? '').trim();
    const vacioCosto = crudoCosto === undefined || crudoCosto === null || String(crudoCosto).trim() === '';
    if (!id && vacioCosto) {
      omitidas += 1;
      return;
    }
    if (vacioCosto) {
      omitidas += 1;
      return;
    }
    const nombre = String(f['nombre'] ?? f['Nombre'] ?? '').trim();
    if (!id) {
      out.push({ fila: numFila, id, nombre, costo: null, estado: 'error', error: 'Falta el id' });
      return;
    }
    const prod = porId.get(id);
    if (!prod) {
      out.push({ fila: numFila, id, nombre, costo: null, estado: 'error', error: 'El id no está en pendientes de costo' });
      return;
    }
    if (vistos.has(id)) {
      out.push({ fila: numFila, id, nombre: prod.nombre, costo: null, estado: 'error', error: 'Id repetido en el archivo' });
      return;
    }
    vistos.add(id);
    const v: ResultadoCosto = typeof crudoCosto === 'number'
      ? (Number.isFinite(crudoCosto) && crudoCosto > 0
          ? { ok: true, valor: redondear2(crudoCosto), error: '' }
          : { ok: false, valor: 0, error: 'El costo debe ser mayor a 0' })
      : validarCostoCaptura(String(crudoCosto));
    if (!v.ok) {
      out.push({ fila: numFila, id, nombre: prod.nombre, costo: null, estado: 'error', error: v.error });
      return;
    }
    out.push({ fila: numFila, id, nombre: prod.nombre, costo: v.valor, estado: 'actualiza' });
  });

  return {
    filas: out,
    actualizan: out.filter((x) => x.estado === 'actualiza').length,
    errores: out.filter((x) => x.estado === 'error').length,
    omitidas,
  };
}

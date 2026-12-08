/**
 * Escritor de .xlsx con celdas tipadas: números como números, fechas como fechas
 * (serial de Excel + formato), moneda con formato, encabezado congelado y anchos.
 *
 * El módulo no importa `xlsx`: recibe la librería como parámetro (inyección) para
 * poder probarse en Deno sin tocar el empaquetado. SheetJS Community no escribe
 * paneles congelados, así que se parchea el XML de cada hoja con su propio escritor
 * de zip (XLSX.CFB), sin dependencias nuevas.
 */

export type TipoColumna = 'texto' | 'entero' | 'moneda' | 'fecha';

export interface ColumnaExcel {
  encabezado: string;
  tipo: TipoColumna;
  ancho?: number;
}

/** Valor de celda. `{ v, moneda }` fija el formato de moneda de esa celda (MXN o USD). */
export type ValorCelda = string | number | null | undefined | { v: number | null; moneda: string };

export interface HojaExcel {
  nombre: string;
  columnas: ColumnaExcel[];
  filas: ValorCelda[][];
}

export const FORMATO_MXN = '"$"#,##0.00';
export const FORMATO_USD = '"US$"#,##0.00';
export const FORMATO_FECHA = 'yyyy-mm-dd';
export const FORMATO_ENTERO = '0';

const MS_DIA = 86400000;
const ORIGEN_EXCEL = Date.UTC(1899, 11, 30);

/** 'YYYY-MM-DD' (o ISO con hora) -> número de serie de Excel; null si no es fecha real. */
export function fechaASerialExcel(iso: unknown): number | null {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mes = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mes - 1, d);
  const f = new Date(ms);
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return Math.round((ms - ORIGEN_EXCEL) / MS_DIA);
}

export function formatoMoneda(moneda: string | null | undefined): string {
  return String(moneda).toUpperCase() === 'USD' ? FORMATO_USD : FORMATO_MXN;
}

/** Nombre de hoja válido para Excel (máx. 31, sin []:*?/\ ). */
export function nombreHojaValido(nombre: string): string {
  const limpio = String(nombre || 'Hoja').replace(/[\[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim();
  return (limpio || 'Hoja').slice(0, 31);
}

export interface CeldaResuelta {
  /** valor crudo que se escribe: texto, número o null (vacía) */
  v: string | number | null;
  /** formato numérico; undefined para texto */
  z?: string;
}

/** Resuelve el valor de una celda según el tipo de su columna. Función pura. */
export function resolverCelda(valor: ValorCelda, columna: ColumnaExcel): CeldaResuelta {
  let bruto: unknown = valor;
  let moneda: string | undefined;
  if (valor !== null && typeof valor === 'object') {
    bruto = valor.v;
    moneda = valor.moneda;
  }
  if (bruto === null || bruto === undefined || bruto === '') return { v: null };

  switch (columna.tipo) {
    case 'fecha': {
      const serial = fechaASerialExcel(bruto);
      // Si no es una fecha real se conserva el texto original, sin inventar nada
      return serial === null ? { v: String(bruto) } : { v: serial, z: FORMATO_FECHA };
    }
    case 'entero': {
      const n = Number(bruto);
      return Number.isFinite(n) ? { v: n, z: FORMATO_ENTERO } : { v: String(bruto) };
    }
    case 'moneda': {
      const n = Number(bruto);
      return Number.isFinite(n) ? { v: n, z: formatoMoneda(moneda) } : { v: String(bruto) };
    }
    default:
      return { v: String(bruto) };
  }
}

function direccion(col: number, fila: number): string {
  let s = '';
  let n = col;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `${s}${fila + 1}`;
}

const PANEL_CONGELADO =
  '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>';

/** Inserta el panel congelado (fila 1) en el XML de una hoja. Lanza si no encuentra dónde. */
export function congelarEncabezadoXml(xml: string): string {
  if (/<pane\b/.test(xml)) return xml;
  const nuevo = xml.replace(/<sheetView([^>]*?)\/>/, `<sheetView$1>${PANEL_CONGELADO}</sheetView>`);
  if (nuevo === xml) throw new Error('No se pudo congelar el encabezado de la hoja');
  return nuevo;
}

/**
 * Genera el archivo .xlsx. `XLSX` es la librería `xlsx` (SheetJS). Devuelve los bytes.
 */
export function generarXlsx(XLSX: any, hojas: HojaExcel[]): Uint8Array {
  if (!hojas.length) throw new Error('El libro necesita al menos una hoja');
  const wb = XLSX.utils.book_new();
  const usados = new Set<string>();

  for (const hoja of hojas) {
    let nombre = nombreHojaValido(hoja.nombre);
    let base = nombre;
    let i = 2;
    while (usados.has(nombre.toLowerCase())) {
      const sufijo = ` ${i++}`;
      nombre = base.slice(0, 31 - sufijo.length) + sufijo;
    }
    usados.add(nombre.toLowerCase());

    const aoa: Array<Array<string | number | null>> = [hoja.columnas.map((c) => c.encabezado)];
    const formatos: Array<Array<string | undefined>> = [[]];
    for (const fila of hoja.filas) {
      const valores: Array<string | number | null> = [];
      const fmts: Array<string | undefined> = [];
      hoja.columnas.forEach((col, ci) => {
        const r = resolverCelda(fila[ci], col);
        valores.push(r.v);
        fmts.push(r.z);
      });
      aoa.push(valores);
      formatos.push(fmts);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    for (let r = 1; r < aoa.length; r++) {
      for (let c = 0; c < hoja.columnas.length; c++) {
        const z = formatos[r][c];
        const celda = ws[direccion(c, r)];
        if (z && celda) celda.z = z;
      }
    }
    ws['!cols'] = hoja.columnas.map((c) => ({ wch: c.ancho ?? Math.max(12, c.encabezado.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, nombre);
  }

  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const zip = XLSX.CFB.read(new Uint8Array(buf), { type: 'array' });
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let hojasParchadas = 0;
  zip.FullPaths.forEach((ruta: string, idx: number) => {
    if (!/xl\/worksheets\/sheet\d+\.xml$/.test(ruta)) return;
    const entrada = zip.FileIndex[idx];
    const xml = dec.decode(entrada.content as Uint8Array);
    const parchado = enc.encode(congelarEncabezadoXml(xml));
    entrada.content = parchado;
    entrada.size = parchado.length;
    hojasParchadas += 1;
  });
  if (hojasParchadas !== hojas.length) {
    throw new Error(`Se esperaban ${hojas.length} hojas y se encontraron ${hojasParchadas}`);
  }
  const salida = XLSX.CFB.write(zip, { type: 'array', fileType: 'zip' });
  return salida instanceof Uint8Array ? salida : new Uint8Array(salida);
}

/** Descarga los bytes como archivo (solo navegador). */
export function descargarXlsx(bytes: Uint8Array, nombreArchivo: string): void {
  if (!bytes || bytes.length === 0) throw new Error('El Excel generado está vacío. Intenta nuevamente.');
  const blob = new Blob([bytes as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

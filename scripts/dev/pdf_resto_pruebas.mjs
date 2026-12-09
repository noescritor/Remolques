/**
 * Pruebas y muestras de los reportes PDF rediseñados con el tema compartido (Parte 1).
 *
 *   node scripts/dev/pdf_resto_pruebas.mjs            -> solo pruebas (no escribe archivos)
 *   node scripts/dev/pdf_resto_pruebas.mjs --muestras -> además escribe PDF/PNG en COORDINACION/EVIDENCIA
 *
 * Todo con datos ficticios. Compila con esbuild a una carpeta temporal dentro del worktree
 * (.tmp_pdf_resto, se borra al terminar); las fuentes `?url` se resuelven a la ruta del archivo.
 */
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TMP = join(RAIZ, '.tmp_pdf_resto');
const EVIDENCIA = resolve(RAIZ, '..', 'Remolques', 'COORDINACION', 'EVIDENCIA');
const muestras = process.argv.includes('--muestras');

const pluginFuentes = {
  name: 'fuentes-url',
  setup(b) {
    b.onResolve({ filter: /\.woff2?\?url$/ }, (a) => {
      const limpio = a.path.replace(/\?url$/, '');
      const ruta = limpio.startsWith('.') ? resolve(a.resolveDir, limpio) : join(RAIZ, 'node_modules', limpio);
      return { path: ruta, namespace: 'fuente-url' };
    });
    b.onLoad({ filter: /.*/, namespace: 'fuente-url' }, (a) => ({
      contents: `export default ${JSON.stringify(a.path)};`,
      loader: 'js',
    }));
  },
};

const ENTRADA = `
export { renderToBuffer } from '@react-pdf/renderer';
export { renderToStaticMarkup } from 'react-dom/server';
export { createElement } from 'react';
export { PresupuestoPDF } from '../src/app/components/Presupuestos/PresupuestoPDF';
export { ReparacionCotizacionPDF } from '../src/app/components/Reparaciones/ReparacionCotizacionPDF';
export { PDFTemplateMoodboard } from '../src/app/components/Cotizaciones/PDFTemplateMoodboard';
`;

mkdirSync(TMP, { recursive: true });
writeFileSync(join(TMP, 'entrada.tsx'), ENTRADA);
await build({
  entryPoints: [join(TMP, 'entrada.tsx')],
  outfile: join(TMP, 'salida.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  jsx: 'automatic',
  logLevel: 'error',
  plugins: [pluginFuentes],
});
const M = await import(pathToFileURL(join(TMP, 'salida.mjs')).href);
const h = M.createElement;

// ── Verificación ──
let fallos = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ', msg);
  else {
    fallos++;
    console.log('  FALLA', msg);
  }
}

function textoPdf(buf) {
  // Extrae texto con pymupdf para comprobar que los datos aparecen
  const py = spawnSync('python', ['-c', 'import sys,fitz;d=fitz.open("pdf",sys.stdin.buffer.read());print("".join(p.get_text() for p in d));print("PAGINAS=%d"%len(d))'], { input: buf, encoding: 'utf-8' });
  return py.stdout || '';
}
function escribirMuestra(nombre, buf) {
  if (!muestras) return;
  mkdirSync(EVIDENCIA, { recursive: true });
  const pdf = join(EVIDENCIA, `${nombre}.pdf`);
  writeFileSync(pdf, buf);
  const py = spawnSync('python', ['-c', `
import sys,fitz
d=fitz.open(sys.argv[1])
for i,p in enumerate(d):
    if i>=2: break
    p.get_pixmap(dpi=80).save(sys.argv[2]+"_%d.png"%(i+1))
`, pdf, join(EVIDENCIA, nombre)], { encoding: 'utf-8' });
  if (py.status !== 0) console.log('  (sin PNG)', py.stderr);
}

// ── Datos ficticios ──
const sec = (items) => ({ items, total: items.reduce((s, i) => s + (i.importe || 0), 0) });
const it = (pzas, material, cu, sin_precio = false) => ({ pzas, material, cu, importe: cu * pzas, sin_precio });

function presupuesto(largo) {
  const muchos = (pref, n, cu) => Array.from({ length: n }, (_, i) => it(i + 1, `${pref} ficticio ${i + 1}`, cu + i * 10));
  return {
    id: 'p1', organizacion_id: 'o', cliente_id: 'c1', folio: 'PRE-9001', nomenclatura_id: 'PLAT-48-DEMO',
    fecha: '2026-12-01T12:00:00Z', concepto: 'Plataforma demo 48 pies, cama baja, suspensión neumática (muestra ficticia)',
    total_costo: 482310.5, precio_venta: 612900, created_at: '2026-12-01',
    datos: {
      acero: sec(largo ? muchos('Viga IPR', 40, 1800) : [it(12, 'Viga IPR 12" demo', 2450), it(4, 'PTR 4x4 demo', 980)]),
      tornilleria: sec(largo ? muchos('Tornillo grado 8', 30, 12) : [it(120, 'Tornillo 5/8 demo', 8.5)]),
      piramide: sec([it(2, 'Pirámide demo', 3100)]),
      truckzone: sec([it(1, 'Kit luces demo', 4200, false)]),
      luz: sec([it(1, 'Arnes demo', 0, true)]),
      aire: sec([]), pintura: sec([it(3, 'Primario demo (lt)', 650)]),
      piso: sec(largo ? muchos('Tablón de piso', 25, 520) : [it(30, 'Tablón demo', 520)]),
      otros: sec([it(1, 'Misceláneo demo', 1200)]),
      extras: sec([]), rines: sec([it(8, 'Rin 22.5 demo', 3300)]),
      manoobra: sec([it(1, 'Armado demo', 42000)]),
      adicionales: sec([]), indirectos: sec([it(1, 'Indirectos demo', 9800)]),
      meta: { confianza: largo ? 'completa' : 'parcial' },
    },
  };
}
const clienteDemo = { id: 'c1', razon_social: 'Transportes Ficticios del Norte SA de CV', nombre_comercial: 'Transportes Ficticios' };

function reparacion(largo) {
  const n = largo ? 45 : 3;
  return {
    detalle: {
      reparacion: { id: 'r1', folio: 'REP-9001', cliente_id: 'c1', fecha_entrada: '2026-12-02', fecha_salida: null, estatus: 'abierta',
        es_garantia: false, sin_cobro: false, motivo_sin_cobro: null, reparacion_origen_id: null, observacion: null,
        contacto: 'Ana Ficticia', telefono: '55 0000 0000', cancelada_at: null, motivo_cancelacion: null },
      cliente: { id: 'c1', nombre_razon_social: 'Fletes Imaginarios SA de CV' },
      equipos: [
        { id: 't1', reparacion_id: 'r1', equipo_cliente_id: 'e1', tipo_id: null, trabajo: 'Cambio de balatas demo', estatus: 'pendiente', orden: 1,
          equipo: { id: 'e1', tipo: 'Plataforma', placas: 'DEMO-123', niv: 'NIVFICTICIO0001' } },
        { id: 't2', reparacion_id: 'r1', equipo_cliente_id: 'e1', tipo_id: null, trabajo: 'Soldadura de largueros demo', estatus: 'pendiente', orden: 2,
          equipo: { id: 'e1', tipo: 'Plataforma', placas: 'DEMO-123', niv: 'NIVFICTICIO0001' } },
      ],
      cotizaciones: [], cotizacion_vigente: null, reparacion_origen: null,
    },
    cotizacion: {
      id: 'q1', reparacion_id: 'r1', numero: 2, estado: 'enviada', utilidad_pct: 20, iva_pct: 16,
      subtotal_mano_obra: 0, subtotal_materiales: 0, subtotal_servicios: 0, utilidad: 0, subtotal: 0, iva: 0, total: 0,
      notas: 'Nota ficticia: los precios no incluyen traslado de la unidad.', valida_hasta: '2026-12-31', created_at: '2026-12-02',
      mano_obra: Array.from({ length: largo ? 12 : 2 }, (_, i) => ({ trabajador: `Operario Demo ${i + 1}`, descripcion: `Trabajo demo ${i + 1}`, horas: 3.5 + i, tarifa_hora: 180 })),
      conceptos: Array.from({ length: n }, (_, i) => ({ tipo: i % 3 === 0 ? 'servicio' : 'pza', descripcion: `Refaccion ficticia ${i + 1}`, cantidad: 1 + (i % 4), precio_unitario: 350.5 + i * 15 })),
    },
  };
}

console.log('Presupuesto');
for (const largo of [false, true]) {
  const p = presupuesto(largo);
  const buf = await M.renderToBuffer(h(M.PresupuestoPDF, { presupuesto: p, cliente: clienteDemo }));
  const txt = textoPdf(buf);
  const pag = Number((txt.match(/PAGINAS=(\d+)/) || [])[1]);
  ok(buf.length > 5000, `${largo ? 'largo' : 'corto'}: renderiza (${buf.length} bytes, ${pag} hoja/s)`);
  for (const dato of ['PRE-9001', 'PLAT-48-DEMO', 'Transportes Ficticios', 'Plataforma demo 48 pies', 'PRECIO DE VENTA', '612,900.00', 'Rin 22.5 demo', 'SIN PRECIO', 'Armado demo'])
    ok(txt.includes(dato), `${largo ? 'largo' : 'corto'}: aparece "${dato}"`);
  ok(txt.includes(largo ? 'TOTAL (COSTO)' : 'TOTAL (COSTO ESTIMADO)'), `${largo ? 'largo' : 'corto'}: etiqueta de total según confianza`);
  if (largo) ok(pag > 1, 'largo: ocupa más de una hoja');
  escribirMuestra(largo ? 'pdf_resto_presupuesto_largo' : 'pdf_resto_presupuesto', buf);
}
// sin cliente
{
  const buf = await M.renderToBuffer(h(M.PresupuestoPDF, { presupuesto: presupuesto(false) }));
  ok(textoPdf(buf).includes('A QUIEN CORRESPONDA'), 'sin cliente: "A QUIEN CORRESPONDA"');
}

console.log('Cotización de reparación');
for (const largo of [false, true]) {
  const { detalle, cotizacion } = reparacion(largo);
  const buf = await M.renderToBuffer(h(M.ReparacionCotizacionPDF, { detalle, cotizacion }));
  const txt = textoPdf(buf);
  const pag = Number((txt.match(/PAGINAS=(\d+)/) || [])[1]);
  ok(buf.length > 5000, `${largo ? 'larga' : 'corta'}: renderiza (${buf.length} bytes, ${pag} hoja/s)`);
  for (const dato of ['REP-9001', 'Fletes Imaginarios', 'Ana Ficticia', 'DEMO-123', 'NIVFICTICIO0001', 'Cambio de balatas demo', 'Operario Demo 1', 'Refaccion ficticia 1', 'Utilidad (20%)', 'IVA (16%)', 'Nota ficticia', '2026-12-31'])
    ok(txt.includes(dato), `${largo ? 'larga' : 'corta'}: aparece "${dato}"`);
  if (largo) ok(pag > 1, 'larga: ocupa más de una hoja');
  escribirMuestra(largo ? 'pdf_resto_reparacion_larga' : 'pdf_resto_reparacion', buf);
}
{
  const { detalle, cotizacion } = reparacion(false);
  const buf = await M.renderToBuffer(h(M.ReparacionCotizacionPDF, { detalle, cotizacion: { ...cotizacion, mano_obra: [], conceptos: [], notas: null, valida_hasta: null } }));
  const txt = textoPdf(buf);
  ok(txt.includes('Sin mano de obra capturada') && txt.includes('Sin materiales ni servicios capturados'), 'vacía: mensajes de sin captura');
}

console.log('Cotización (plantilla Moodboard: interna y portal)');
const COSTOS_SECRETOS = ['costo_unitario', 'COSTO-SECRETO', 'margen', 'utilidad', 'costos_indirectos', 'comisiones_pago', 'precio_costo'];
function cotizacionDemo(n) {
  return {
    cot: {
      id: 'k1', folio: 'COT-9001', cliente_id: 'c1', fecha: '2026-12-03', validez_dias: 15, estado: 'Enviada', con_factura: true,
      descripcion: 'Proyecto ficticio de plataforma', subtotal: 0, iva: 0, total: 0, nota: '', created_at: '2026-12-03',
      costos_indirectos: { nota: 'COSTO-SECRETO indirecto' }, comisiones_pago: { total: 'COSTO-SECRETO comision' },
      items: Array.from({ length: n }, (_, i) => ({
        id: `i${i}`, producto_id: `pr${i}`, posicion: i, cantidad: 1 + (i % 3), unidad: 'PZA', descripcion: `Equipo ficticio ${i + 1}`,
        precio_unitario: 25000 + i * 1000, costo_unitario: 99999.99, iva_item: 0, total_item: 0,
        configuracion: { resumen_lineas: [{ etiqueta: 'Largo', valor: '48 ft' }, { etiqueta: 'Suspension', valor: 'Neumatica' }] },
      })),
    },
    productos: Array.from({ length: n }, (_, i) => ({ id: `pr${i}`, nombre: `Producto ficticio ${i + 1}`, descripcion: 'Descripcion ficticia del producto', tipo: 'producto', precio: 25000, costo: 99999.99, margen: 33, precio_costo: 'COSTO-SECRETO' })),
  };
}
const ajustesDemo = { nombre_empresa: 'Armadora Leolca', tagline: 'Remolques y plataformas', direccion: 'Domicilio ficticio 123', email: 'ventas@ejemplo.test', telefono: '55 0000 0000', sitio_web: 'www.ejemplo.test', iva_por_defecto: 0.16, cuenta_bancaria: '0000 0000 0000 0000 00' };
const clienteCot = { id: 'c1', nombre_razon_social: 'Cliente Ficticio SA de CV', nombre_contacto: 'Luis Demo', ciudad: 'Toluca', estado: 'Edo. Méx.', correo: 'cliente@ejemplo.test', telefono: '55 1111 1111' };
const htmls = {};
for (const n of [2, 22]) {
  const { cot, productos } = cotizacionDemo(n);
  const html = M.renderToStaticMarkup(h(M.PDFTemplateMoodboard, { cotizacion: cot, cliente: clienteCot, productos, ajustes: ajustesDemo }));
  htmls[n] = html;
  const quien = n === 2 ? 'corta' : 'larga';
  for (const dato of ['COT-9001', 'Cliente Ficticio SA de CV', 'Producto ficticio 1', 'Suspension', 'Neumatica', 'Total a Pagar', 'Subtotal', 'Términos y Condiciones', 'Métodos de Pago', 'ventas@ejemplo.test'])
    ok(html.includes(dato), `${quien}: aparece "${dato}"`);
  for (const k of COSTOS_SECRETOS) ok(!html.includes(k), `${quien}: ningún dato de costo ("${k}")`);
  ok(!html.includes('99999') && !html.includes('99,999'), `${quien}: no sale el costo 99,999.99`);
  ok(!/background:\s*#000[;"]/.test(html) && !/linear-gradient|box-shadow/.test(html), `${quien}: sin fondos negros, gradientes ni sombras`);
  ok(html.includes('table-header-group'), `${quien}: encabezado de tabla repetible`);
}

if (muestras) {
  // Cotización: HTML con las fuentes incrustadas, impreso a PDF con Chrome
  const f = (p) => pathToFileURL(join(RAIZ, 'node_modules', p)).href;
  const css = `
  @font-face{font-family:'DM Sans';font-weight:400;src:url(${f('@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff')})}
  @font-face{font-family:'DM Sans';font-weight:500;src:url(${f('@fontsource/dm-sans/files/dm-sans-latin-500-normal.woff')})}
  @font-face{font-family:'DM Sans';font-weight:700;src:url(${f('@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff')})}
  @font-face{font-family:'DM Mono';font-weight:400;src:url(${f('@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff')})}
  @font-face{font-family:'DM Mono';font-weight:500;src:url(${f('@fontsource/dm-mono/files/dm-mono-latin-500-normal.woff')})}
  @page{size:A4 portrait;margin:0} html,body{margin:0;background:#fff}`;
  const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  for (const [n, nombre] of [[2, 'pdf_resto_cotizacion'], [22, 'pdf_resto_cotizacion_larga']]) {
    const htmlRuta = join(TMP, `${nombre}.html`);
    writeFileSync(htmlRuta, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${htmls[n]}</body></html>`);
    const pdf = join(EVIDENCIA, `${nombre}.pdf`);
    const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${join(TMP, 'perfil')}`, '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, pathToFileURL(htmlRuta).href], { encoding: 'utf-8', timeout: 90000 });
    ok(existsSync(pdf), `${nombre}.pdf generado con Chrome`);
    if (existsSync(pdf)) escribirMuestra(nombre, readFileSync(pdf));
  }
}

rmSync(TMP, { recursive: true, force: true });
console.log(fallos === 0 ? '\nTodo bien.' : `\n${fallos} falla(s).`);
process.exit(fallos === 0 ? 0 : 1);

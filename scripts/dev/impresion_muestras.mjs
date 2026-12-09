/**
 * Genera las muestras de la Parte 2 (impresión HTML) imprimiendo a PDF con Chrome headless
 * el banco scripts/dev/impresion_muestras.html (datos ficticios).
 * Requiere el banco compilado y servido: npx vite build --config scripts/dev/vite.muestras.config.ts; python -m http.server 5198 -d .tmp_muestras
 *   node scripts/dev/impresion_muestras.mjs [vista ...]
 */
import { mkdirSync, existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EVIDENCIA = resolve(RAIZ, '..', 'Remolques', 'COORDINACION', 'EVIDENCIA');
const BASE = process.env.IMPRESION_BASE || 'http://localhost:5198/scripts/dev/impresion_muestras.html';
const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const perfil = join(tmpdir(), 'perfil_impresion_muestras');

const TODAS = [
  ['calidad', 'calidad'],
  ['calidad_largo', 'calidad&largo=1'],
  ['calidad_blanco', 'calidad_blanco'],
  ['orden_trabajo', 'orden'],
  ['liberacion', 'liberacion'],
  ['vale_entrega', 'vale'],
  ['vale_entrega_largo', 'vale&largo=1'],
  ['plan_semanal', 'plan'],
  ['orden_compra', 'compra'],
  ['orden_compra_largo', 'compra&largo=1'],
  ['nota_ticket', 'nota'],
];
const elegidas = process.argv.slice(2);
mkdirSync(EVIDENCIA, { recursive: true });
for (const [nombre, q] of TODAS) {
  if (elegidas.length && !elegidas.includes(nombre)) continue;
  const pdf = join(EVIDENCIA, `impresion_${nombre}.pdf`);
  if (existsSync(pdf)) rmSync(pdf);
  const r = spawnSync(chrome, ['--headless=new', '--disable-gpu', `--user-data-dir=${perfil}`, '--no-pdf-header-footer', '--virtual-time-budget=4000', `--print-to-pdf=${pdf}`, `${BASE}?v=${q}`], { encoding: 'utf-8', timeout: 120000 });
  const py = spawnSync('python', ['-c', `
import sys,fitz
d=fitz.open(sys.argv[1]); print(len(d), "hoja(s)")
for i,p in enumerate(d):
    if i>=2: break
    p.get_pixmap(dpi=80).save(sys.argv[2]+"_%d.png"%(i+1))
`, pdf, join(EVIDENCIA, `impresion_${nombre}`)], { encoding: 'utf-8' });
  console.log(nombre, existsSync(pdf) ? (py.stdout || '').trim() : 'SIN PDF');
}

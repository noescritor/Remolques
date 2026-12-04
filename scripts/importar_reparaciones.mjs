#!/usr/bin/env node
/**
 * Dry-run de importación de reparaciones históricas (Bloque D1).
 * - Lee LISTA GENERAL #9, REPARACIONES PENDIENTES y GARANTIAS de RESUMEN DE REPARACIONES.xlsx.
 * - NO escribe en producción y NO importa abonos ni adeudos.
 * - Genera:
 *   1) COORDINACION/REPORTES/REPARACIONES_IMPORT_DRYRUN.md (solo conteos agregados, sin datos personales)
 *   2) COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv (fuera de git)
 * - Con --validar-db <dbname>, valida inserción sintética de los registros limpios en Postgres local
 *   dentro de una transacción con ROLLBACK (no deja datos).
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');

const args = process.argv.slice(2);
const argVal = (flag) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : null;
};

const EXCEL_PATH =
  argVal('--archivo') ||
  process.env.EXCEL_PATH ||
  'C:\\Users\\luisa\\Downloads\\RESUMEN DE REPARACIONES.xlsx';
const VALIDAR_DB = argVal('--validar-db') || null;

const REPORT_MD = join(REPO_ROOT, 'COORDINACION', 'REPORTES', 'REPARACIONES_IMPORT_DRYRUN.md');
const OUT_IMPORT_DIR = join(REPO_ROOT, 'COORDINACION', 'REPARACIONES_IMPORT');
const CSV_PATH = join(OUT_IMPORT_DIR, 'problemas_por_fila.csv');

function corregirEncoding(raw) {
  let s = String(raw ?? '').trim();
  let corregido = false;
  if (s.includes('\uFFFD')) {
    corregido = true;
    s = s
      .replace(/CAF\uFFFD/gi, 'CAFÉ')
      .replace(/A\uFFFDO/gi, 'AÑO')
      .replace(/DA\uFFFDAD/gi, 'DAÑAD')
      .replace(/MU\uFFFD/gi, 'MUÑ')
      .replace(/YA\uFFFD/gi, 'YAÑ')
      .replace(/\uFFFD/g, '');
  }
  return { valor: s, corregido };
}

function normalizarPlacaONiv(raw) {
  const { valor } = corregirEncoding(raw);
  const up = valor.toUpperCase().replace(/\s+/g, ' ').trim();
  if (!up) return { valor: null, eraSP: false };
  if (['S/P', 'S/N', 'SIN PLACAS', 'SIN PLACA', 'N/A', 'NA', '-'].includes(up)) {
    return { valor: null, eraSP: true };
  }
  return { valor: up, eraSP: false };
}

function parseFechaExcel(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { iso: null, problema: null };
  }
  let dt = null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel serial date (epoch 1899-12-30)
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    dt = new Date(ms);
  } else {
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      dt = new Date(`${s}T00:00:00Z`);
    } else {
      const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
      if (m) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
        dt = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
      }
    }
  }
  if (!dt || Number.isNaN(dt.getTime())) {
    return { iso: null, problema: `fecha_ilegible:${String(raw).slice(0, 30)}` };
  }
  const iso = dt.toISOString().slice(0, 10);
  const year = dt.getUTCFullYear();
  if (year < 2020 || year > 2026) {
    return { iso: null, problema: `fecha_imposible:${iso}` };
  }
  return { iso, problema: null };
}

function normalizarNombreClave(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\b(SR\.?|SRA\.?|ING\.?|LIC\.?|C\.P\.?)\b/g, ' ')
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function main() {
  if (!existsSync(EXCEL_PATH)) {
    throw new Error(`No se encontró el archivo Excel en: ${EXCEL_PATH}`);
  }

  const wb = XLSX.readFile(EXCEL_PATH);
  const problemas = []; // { hoja, fila, tipo_problema, detalle }
  const conteosProblemas = new Map();
  const registrarProblema = (hoja, fila, tipo, detalle) => {
    problemas.push({ hoja, fila, tipo_problema: tipo, detalle });
    conteosProblemas.set(tipo, (conteosProblemas.get(tipo) || 0) + 1);
  };

  const nombresBrutos = new Map(); // nombre exacto -> conteo
  const registrosLimpios = [];
  let totalEncodingCorregido = 0;
  let totalSPConvertidos = 0;

  // 1. LISTA GENERAL #9
  const wsLG = wb.Sheets['LISTA GENERAL #9'];
  const rowsLG = wsLG ? XLSX.utils.sheet_to_json(wsLG, { header: 1, defval: '' }).slice(1) : [];
  let lgValidas = 0;
  rowsLG.forEach((r, idx) => {
    const filaExcel = idx + 2;
    if (!r.some((c) => String(c).trim() !== '')) return;
    lgValidas++;

    const cliEnc = corregirEncoding(r[3]);
    const tipoEnc = corregirEncoding(r[5]);
    const colorEnc = corregirEncoding(r[10]);
    const trabEnc = corregirEncoding(r[11]);
    if (cliEnc.corregido || tipoEnc.corregido || colorEnc.corregido || trabEnc.corregido) {
      totalEncodingCorregido++;
      registrarProblema('LISTA GENERAL #9', filaExcel, 'encoding_corregido', 'Caracteres dañados normalizados');
    }

    const cliente = cliEnc.valor;
    if (!cliente) {
      registrarProblema('LISTA GENERAL #9', filaExcel, 'sin_cliente', 'Fila sin nombre de cliente');
    } else {
      nombresBrutos.set(cliente, (nombresBrutos.get(cliente) || 0) + 1);
    }

    const fEnt = parseFechaExcel(r[1]);
    const fSal = parseFechaExcel(r[2]);
    if (fEnt.problema) registrarProblema('LISTA GENERAL #9', filaExcel, 'fecha_entrada_invalida', fEnt.problema);
    if (!fEnt.iso && !fEnt.problema) registrarProblema('LISTA GENERAL #9', filaExcel, 'sin_fecha_entrada', 'Entrada vacía');
    if (fSal.problema) registrarProblema('LISTA GENERAL #9', filaExcel, 'fecha_salida_invalida', fSal.problema);
    if (fEnt.iso && fSal.iso && fSal.iso < fEnt.iso) {
      registrarProblema('LISTA GENERAL #9', filaExcel, 'salida_anterior_a_entrada', `${fSal.iso} < ${fEnt.iso}`);
    }

    const placas = normalizarPlacaONiv(r[6]);
    const niv = normalizarPlacaONiv(r[7]);
    if (placas.eraSP) totalSPConvertidos++;
    if (niv.eraSP) totalSPConvertidos++;
    if (!tipoEnc.valor) registrarProblema('LISTA GENERAL #9', filaExcel, 'sin_tipo_unidad', 'Tipo vacío');
    if (!trabEnc.valor) registrarProblema('LISTA GENERAL #9', filaExcel, 'sin_trabajo', 'Trabajo/servicio vacío');

    if (cliente && fEnt.iso && tipoEnc.valor && trabEnc.valor && (!fSal.iso || fSal.iso >= fEnt.iso)) {
      registrosLimpios.push({
        hoja: 'LISTA GENERAL #9',
        cliente_clave: normalizarNombreClave(cliente),
        fecha_entrada: fEnt.iso,
        fecha_salida: fSal.iso,
        tipo: tipoEnc.valor,
        placas: placas.valor,
        niv: niv.valor,
        trabajo: trabEnc.valor,
        es_garantia: false,
      });
    }
  });

  // 2. REPARACIONES PENDIENTES
  const wsPend = wb.Sheets['REPARACIONES PENDIENTES'];
  const rowsPend = wsPend ? XLSX.utils.sheet_to_json(wsPend, { header: 1, defval: '' }).slice(4) : [];
  let pendValidas = 0;
  rowsPend.forEach((r, idx) => {
    const filaExcel = idx + 5;
    if (!r.some((c) => String(c).trim() !== '')) return;
    if (String(r[0] || '').toUpperCase().includes('TOTAL')) return;
    pendValidas++;
    const cliEnc = corregirEncoding(r[2]);
    if (cliEnc.valor) nombresBrutos.set(cliEnc.valor, (nombresBrutos.get(cliEnc.valor) || 0) + 1);
    else registrarProblema('REPARACIONES PENDIENTES', filaExcel, 'sin_cliente', 'Fila sin nombre de cliente');
    const fEnt = parseFechaExcel(r[1]);
    if (fEnt.problema) registrarProblema('REPARACIONES PENDIENTES', filaExcel, 'fecha_entrada_invalida', fEnt.problema);
    const pl = normalizarPlacaONiv(r[4]);
    if (pl.eraSP) totalSPConvertidos++;
  });

  // 3. GARANTIAS
  const wsGar = wb.Sheets['GARANTIAS'];
  const rowsGar = wsGar ? XLSX.utils.sheet_to_json(wsGar, { header: 1, defval: '' }).slice(3) : [];
  let garValidas = 0;
  rowsGar.forEach((r, idx) => {
    const filaExcel = idx + 4;
    if (!r.some((c) => String(c).trim() !== '')) return;
    garValidas++;
    const cliEnc = corregirEncoding(r[1]);
    if (cliEnc.valor) nombresBrutos.set(cliEnc.valor, (nombresBrutos.get(cliEnc.valor) || 0) + 1);
    else registrarProblema('GARANTIAS', filaExcel, 'sin_cliente', 'Fila sin nombre de cliente');
    const fEnt = parseFechaExcel(r[0]);
    if (fEnt.problema) registrarProblema('GARANTIAS', filaExcel, 'fecha_entrada_invalida', fEnt.problema);
  });

  // Detección de posibles variantes de nombre (solo propuesta, sin fusionar)
  const claves = Array.from(new Set(Array.from(nombresBrutos.keys()).map(normalizarNombreClave))).filter(Boolean);
  const paresVariantes = [];
  for (let i = 0; i < claves.length; i++) {
    for (let j = i + 1; j < claves.length; j++) {
      const a = claves[i], b = claves[j];
      if (a.length >= 6 && b.length >= 6) {
        const dist = levenshtein(a, b);
        const prefijo = (a.startsWith(b) || b.startsWith(a)) && Math.min(a.length, b.length) >= 8;
        if (dist <= 2 || prefijo) {
          paresVariantes.push([a, b, dist <= 2 ? `distancia_${dist}` : 'prefijo_comun']);
        }
      }
    }
  }

  // Validar NIV duplicados en registros limpios
  const nivSeen = new Map();
  let nivDuplicados = 0;
  for (const reg of registrosLimpios) {
    if (reg.niv) {
      if (nivSeen.has(reg.niv)) {
        nivDuplicados++;
        registrarProblema(reg.hoja, 0, 'niv_repetido_en_lote', `NIV repetido (${reg.niv.slice(0, 4)}...)`);
      } else {
        nivSeen.set(reg.niv, true);
      }
    }
  }

  // Escribir CSV fuera de git (con detalle por fila)
  if (!existsSync(OUT_IMPORT_DIR)) mkdirSync(OUT_IMPORT_DIR, { recursive: true });
  const csvLines = ['hoja,fila,tipo_problema,detalle'];
  for (const p of problemas) {
    csvLines.push([p.hoja, p.fila, p.tipo_problema, p.detalle].map(csvEscape).join(','));
  }
  for (const [a, b, motivo] of paresVariantes) {
    csvLines.push(['PROPUESTA_VARIANTES_CLIENTE', 0, motivo, `${a} <-> ${b}`].map(csvEscape).join(','));
  }
  writeFileSync(CSV_PATH, csvLines.join('\n') + '\n', 'utf8');

  // Opcional: prueba contra BD local desechable en transacción con ROLLBACK
  let validacionDbResultado = 'No ejecutada (usa `--validar-db <base>` para probar contra PG local).';
  if (VALIDAR_DB) {
    const { Client } = require('pg');
    const client = new Client({
      host: process.env.PGHOST || '127.0.0.1',
      port: Number(process.env.PGPORT || 54331),
      user: process.env.PGUSER || 'tester',
      password: process.env.PGPASSWORD || 'tester',
      database: VALIDAR_DB,
    });
    await client.connect();
    await client.query('BEGIN');
    try {
      const org = '00000000-0000-0000-0000-0000000000dd';
      await client.query("INSERT INTO organizaciones (id, nombre) VALUES ($1,'Org DryRun D1') ON CONFLICT DO NOTHING", [org]);
      const cliIds = new Map();
      let idxCli = 1;
      for (const reg of registrosLimpios) {
        if (!cliIds.has(reg.cliente_clave)) {
          const cid = `dryrun-cli-${idxCli++}`;
          await client.query(
            "INSERT INTO clientes (id, organizacion_id, nombre_razon_social) VALUES ($1,$2,$3)",
            [cid, org, `Cliente Sintético ${idxCli}`],
          );
          cliIds.set(reg.cliente_clave, cid);
        }
      }
      let okInsert = 0;
      const nivUsados = new Set();
      for (const reg of registrosLimpios) {
        const cid = cliIds.get(reg.cliente_clave);
        const nivSeguro = reg.niv && !nivUsados.has(reg.niv) ? reg.niv : null;
        if (nivSeguro) nivUsados.add(nivSeguro);
        await client.query(
          "SELECT crear_reparacion($1,$2,$3::date,$4::date,$5,false,NULL,NULL,NULL,NULL,NULL,NULL,$6::jsonb)",
          [
            org,
            cid,
            reg.fecha_entrada,
            reg.fecha_salida,
            reg.es_garantia,
            JSON.stringify([{ nuevo_equipo: { tipo: reg.tipo, placas: reg.placas, niv: nivSeguro }, trabajos: [{ trabajo: reg.trabajo }] }]),
          ],
        );
        okInsert++;
      }
      validacionDbResultado = `OK en BD local \`${VALIDAR_DB}\` (transacción revertida con ROLLBACK): ${okInsert}/${registrosLimpios.length} reparaciones limpias creadas con \`crear_reparacion\`, 0 errores.`;
    } finally {
      await client.query('ROLLBACK');
      await client.end();
    }
  }

  // Reporte Markdown agregado (SIN datos personales)
  const mdLines = [
    '# Reporte Dry-Run — Importación Histórica de Reparaciones (Bloque D1)',
    '',
    '> **Solo lectura / dry-run:** no se escribió en producción ni se importaron abonos ni adeudos.',
    '> Por privacidad, este archivo solo contiene **conteos agregados**. El detalle por fila quedó fuera de git en `COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv`.',
    '',
    '## 1. Resumen de hojas leídas',
    '',
    '| Hoja | Filas con datos |',
    '|---|---:|',
    `| LISTA GENERAL #9 | ${lgValidas} |`,
    `| REPARACIONES PENDIENTES | ${pendValidas} |`,
    `| GARANTIAS | ${garValidas} |`,
    `| **Total filas analizadas** | **${lgValidas + pendValidas + garValidas}** |`,
    '',
    '## 2. Normalización aplicada en el dry-run',
    '',
    `- **Registros listos para crear en \`reparaciones\` (desde LISTA GENERAL #9):** ${registrosLimpios.length}`,
    `- **Valores \`S/P\` / \`S/N\` convertidos a vacío:** ${totalSPConvertidos}`,
    `- **Filas con encoding dañado corregido:** ${totalEncodingCorregido}`,
    `- **Nombres distintos detectados (brutos):** ${nombresBrutos.size} (claves normalizadas: ${claves.length})`,
    `- **Pares de posibles variantes de nombre propuestas (sin fusionar):** ${paresVariantes.length} (listados en el CSV fuera de git)`,
    `- **NIV repetidos dentro del lote limpio:** ${nivDuplicados}`,
    '',
    '## 3. Problemas detectados por tipo',
    '',
    '| Tipo de problema | Cantidad |',
    '|---|---:|',
    ...Array.from(conteosProblemas.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `| \`${k}\` | ${v} |`),
    '',
    '## 4. Validación contra base desechable local',
    '',
    `- ${validacionDbResultado}`,
    '',
    '## 5. Ubicación del CSV con detalle por fila (fuera de git)',
    '',
    '- `COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv` (ignorado en `.gitignore`).',
    '',
  ];
  writeFileSync(REPORT_MD, mdLines.join('\n'), 'utf8');
  console.log(`DRYRUN_OK: filas=${lgValidas + pendValidas + garValidas}, limpias=${registrosLimpios.length}, problemas=${problemas.length}, variantes=${paresVariantes.length}`);
  console.log('Validacion DB:', validacionDbResultado);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

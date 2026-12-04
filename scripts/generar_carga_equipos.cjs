#!/usr/bin/env node
/**
 * Generador de scripts SQL y Excel de proyectos propuestos para la carga inicial única de equipos.
 * Fuente por defecto: COORDINACION/CARGA_EQUIPOS_2026-11-26/PROPUESTA_CARGA_2026-11-26.xlsx
 * Salida SQL por defecto: COORDINACION/SQL_PARA_LUIS/2026-11-28-CARGA/
 *   - 0_clientes_parecidos.sql (solo lectura, detecta parecidos contra la base y dentro del lote)
 *   - 1_antes.sql              (solo lectura, una sola fila)
 *   - 2_carga.sql              (una sola transacción, idempotente, agrupado en proyectos)
 *   - 3_verificar.sql          (solo lectura, una sola fila)
 *   - 4_deshacer.sql           (borra equipos y proyectos del lote sin actividad posterior; lista el resto)
 * Salida Excel por defecto: COORDINACION/CARGA_EQUIPOS_2026-11-26/PROYECTOS_PROPUESTOS_2026-12-03.xlsx
 */

const fs = require('fs');
const path = require('path');

const ORG_DEFAULT = '00000000-0000-0000-0000-000000000001';
const LOTE_DEFAULT = 'carga_inicial_2026_11_28';
const ANIO_PLAN_DEFAULT = 2026;

// Catálogo exacto de las 55 fases sembradas por sembrar_tablero_produccion()
const CATALOGO_FASES = {
  plataforma: [
    { grupo: 'principal', orden: 1, nombre: 'Corte' },
    { grupo: 'principal', orden: 2, nombre: 'Dispositivo' },
    { grupo: 'principal', orden: 3, nombre: 'Armado de baras' },
    { grupo: 'principal', orden: 4, nombre: 'IPR' },
    { grupo: 'principal', orden: 5, nombre: 'Perchas' },
    { grupo: 'principal', orden: 6, nombre: 'Acabado y extras' },
    { grupo: 'principal', orden: 7, nombre: 'Escoreado y lavado' },
    { grupo: 'principal', orden: 8, nombre: 'Primer' },
    { grupo: 'principal', orden: 9, nombre: 'Pintura' },
    { grupo: 'principal', orden: 10, nombre: 'Luz' },
    { grupo: 'principal', orden: 11, nombre: 'Aire' },
    { grupo: 'principal', orden: 12, nombre: 'Piso' },
  ],
  gondola: [
    { grupo: 'principal', orden: 1, nombre: 'Corte' },
    { grupo: 'principal', orden: 2, nombre: 'Dispositivo' },
    { grupo: 'principal', orden: 3, nombre: 'Armado de baras' },
    { grupo: 'principal', orden: 4, nombre: 'Jalón y cajones para tina' },
    { grupo: 'principal', orden: 5, nombre: 'Suspensión, ejes y patines' },
    { grupo: 'principal', orden: 6, nombre: 'Acabados' },
    { grupo: 'principal', orden: 7, nombre: 'Montado de tina' },
    { grupo: 'principal', orden: 8, nombre: 'Escoreado y lavado' },
    { grupo: 'principal', orden: 9, nombre: 'Primer' },
    { grupo: 'principal', orden: 10, nombre: 'Pintura' },
    { grupo: 'principal', orden: 11, nombre: 'Aire' },
    { grupo: 'principal', orden: 12, nombre: 'Luz' },
    { grupo: 'tina', orden: 1, nombre: 'Piso y vueltas laterales' },
    { grupo: 'tina', orden: 2, nombre: 'Cuellos y placas superiores' },
    { grupo: 'tina', orden: 3, nombre: 'Ensamble de HSS principal' },
    { grupo: 'tina', orden: 4, nombre: 'Ensamble de frente y HSS lateral' },
    { grupo: 'tina', orden: 5, nombre: 'Ensamble de porterías' },
    { grupo: 'tina', orden: 6, nombre: 'Complementos' },
    { grupo: 'tina', orden: 7, nombre: 'Resoldado externo' },
    { grupo: 'tina', orden: 8, nombre: 'Resoldado interno' },
    { grupo: 'tina', orden: 9, nombre: 'Ensamble de puerta y plafonera' },
    { grupo: 'tina', orden: 10, nombre: 'Terminados' },
  ],
  dolly: [
    { grupo: 'principal', orden: 1, nombre: 'Armado de puentes' },
    { grupo: 'principal', orden: 2, nombre: 'Armado de cuadro' },
    { grupo: 'principal', orden: 3, nombre: 'Perchas y platos' },
    { grupo: 'principal', orden: 4, nombre: 'Portaloderas y lanza' },
    { grupo: 'principal', orden: 5, nombre: 'Retráctil y ejes' },
    { grupo: 'principal', orden: 6, nombre: 'Escoreado y lavado' },
    { grupo: 'principal', orden: 7, nombre: 'Primer' },
    { grupo: 'principal', orden: 8, nombre: 'Pintura' },
    { grupo: 'principal', orden: 9, nombre: 'Luz' },
    { grupo: 'principal', orden: 10, nombre: 'Aire' },
  ],
  traila: [
    { grupo: 'principal', orden: 1, nombre: 'Armado de cuadro' },
    { grupo: 'principal', orden: 2, nombre: 'Ensamble de travesaños' },
    { grupo: 'principal', orden: 3, nombre: 'Ensamble de ejes' },
    { grupo: 'principal', orden: 4, nombre: 'Ensamble de pasamanos' },
    { grupo: 'principal', orden: 5, nombre: 'Ensamble de lanza' },
    { grupo: 'principal', orden: 6, nombre: 'Puerta o tapa' },
    { grupo: 'principal', orden: 7, nombre: 'Acabados' },
    { grupo: 'principal', orden: 8, nombre: 'Primer' },
    { grupo: 'principal', orden: 9, nombre: 'Pintura' },
    { grupo: 'principal', orden: 10, nombre: 'Luz' },
    { grupo: 'principal', orden: 11, nombre: 'Piso' },
  ],
};

const ROMANOS = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
  VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12,
};

function normalizarTexto(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarFaseNombre(str) {
  return normalizarTexto(str)
    .replace(/[,.;]+/g, ' ')
    .replace(/\bY\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function resolverLineaYTipo(tipoRaw) {
  const norm = normalizarTexto(tipoRaw);
  if (norm === 'PLATAFORMA') return { linea: 'plataforma', tipo_equipo: '01', esJaula: false };
  if (norm === 'JAULA') return { linea: 'plataforma', tipo_equipo: '01', esJaula: true };
  if (norm === 'DOLLY') return { linea: 'dolly', tipo_equipo: '02', esJaula: false };
  if (norm === 'GONDOLA') return { linea: 'gondola', tipo_equipo: '03', esJaula: false };
  if (norm === 'TRAILA') return { linea: 'traila', tipo_equipo: '09', esJaula: false };
  throw new Error(`Tipo de equipo no soportado para carga: "${tipoRaw}"`);
}

function construirEtiqueta(nombreRaw, marcaRaw, esJaula) {
  let etiqueta = String(nombreRaw || '').trim();
  if (esJaula && !/\bJAULA\b/i.test(etiqueta)) {
    etiqueta = `JAULA · ${etiqueta}`;
  }
  const esPorConfirmar = normalizarTexto(marcaRaw) === 'POR CONFIRMAR';
  if (esPorConfirmar && !/·\s*POR\s+CONFIRMAR\s*$/i.test(etiqueta)) {
    etiqueta = `${etiqueta} · POR CONFIRMAR`;
  }
  return { etiqueta, porConfirmar: esPorConfirmar };
}

function quitarParentesisFinalesBalanceados(str) {
  let s = str.trim();
  while (s.endsWith(')')) {
    let depth = 0;
    let openIdx = -1;
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i] === ')') depth++;
      else if (s[i] === '(') {
        depth--;
        if (depth === 0) {
          openIdx = i;
          break;
        }
      }
    }
    if (openIdx <= 0) break;
    s = s.slice(0, openIdx).trim();
  }
  return s;
}

function extraerEtiquetaBase(etiquetaRaw) {
  let s = String(etiquetaRaw || '').trim();
  if (!s) return '';
  s = s.replace(/\s*·\s*POR\s+CONFIRMAR\s*$/i, '').trim();
  s = s.replace(/^JAULA\s*·\s*/i, '').trim();
  let prev;
  do {
    prev = s;
    s = quitarParentesisFinalesBalanceados(s);
    s = s.replace(/\s*#\s*\d+\s*$/, '').trim();
  } while (s !== prev);
  return s;
}

function extraerNombreCliente(tipoRaw, nombreRaw) {
  let s = String(nombreRaw || '').trim();
  if (!s) return null;

  s = s.replace(/\s*·\s*POR\s+CONFIRMAR\s*$/i, '').trim();
  s = s.replace(/^JAULA\s*·\s*/i, '').trim();

  // Inventario propio (sin cliente, con etiqueta)
  if (/^Traila\s+(A-\d+|para\s+caballos)/i.test(s)) return null;
  if (/^Stock\b/i.test(s)) return null;
  if (/^RIFA\b/i.test(s)) return null;
  if (/^Dolly\s+(Amaillo|Amarillo|Susp\.)/i.test(s)) return null;

  let prev;
  do {
    prev = s;
    s = quitarParentesisFinalesBalanceados(s);
    s = s.replace(/\s*#\s*\d+\s*$/, '').trim();
  } while (s !== prev);

  return s || null;
}

function parsearFechaPedido(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    const ms = Math.round((valor - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  const s = String(valor).trim();
  if (!s) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (us) {
    const mm = Number(us[1]);
    const dd = Number(us[2]);
    let yyyy = Number(us[3]);
    if (yyyy < 100) yyyy += 2000;
    const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
    if (dt.getUTCFullYear() === yyyy && dt.getUTCMonth() === mm - 1 && dt.getUTCDate() === dd) {
      return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  }

  throw new Error(`Fecha de pedido no reconocida: "${valor}"`);
}

function parsearFasesPlan(fasesRaw, lineaClave, anioPlan = ANIO_PLAN_DEFAULT) {
  const texto = String(fasesRaw || '').trim();
  if (!texto || /^sin\s+fases\s+iniciadas$/i.test(texto)) {
    return { empatadas: [], noEmpatadas: [] };
  }

  const catalogo = CATALOGO_FASES[lineaClave] || [];
  const empatadas = [];
  const noEmpatadas = [];

  const bloques = texto.split('|');
  for (const bloque of bloques) {
    let b = bloque.trim();
    if (!b) continue;

    let grupo = 'principal';
    if (/^tina\s*:/i.test(b)) {
      grupo = 'tina';
      b = b.replace(/^tina\s*:\s*/i, '').trim();
    }

    const partes = b.split(';');
    for (const parte of partes) {
      const p = parte.trim();
      if (!p || /^sin\s+fases\s+iniciadas$/i.test(p)) continue;

      const idxColon = p.lastIndexOf(':');
      if (idxColon < 0) {
        noEmpatadas.push({ raw: p, motivo: 'formato_sin_dos_puntos', linea: lineaClave, grupo });
        continue;
      }

      const faseLabel = p.slice(0, idxColon).trim();
      const valorRaw = p.slice(idxColon + 1).trim();

      const mFase = /^Fase\s+([IVX]+)\s+(.+)$/i.exec(faseLabel);
      if (!mFase) {
        noEmpatadas.push({ raw: p, fase: faseLabel, valor: valorRaw, motivo: 'prefijo_fase_invalido', linea: lineaClave, grupo });
        continue;
      }

      const orden = ROMANOS[mFase[1].toUpperCase()] || null;
      const nombrePlan = mFase[2].trim();
      const nombrePlanNorm = normalizarFaseNombre(nombrePlan);

      const candidata = catalogo.find((f) => {
        if (f.grupo !== grupo || f.orden !== orden) return false;
        const catNorm = normalizarFaseNombre(f.nombre);
        if (catNorm === nombrePlanNorm) return true;
        return catNorm.length >= 6 && levenshtein(catNorm, nombrePlanNorm) <= 1;
      });

      if (!candidata) {
        noEmpatadas.push({
          raw: p,
          fase: faseLabel,
          valor: valorRaw,
          motivo: 'fase_no_existe_en_linea',
          linea: lineaClave,
          grupo,
        });
        continue;
      }

      const valNorm = normalizarTexto(valorRaw);
      let estado = null;
      let fechaPropuesta = null;
      const mFecha = /^(\d{1,2})\/(\d{1,2})$/.exec(valorRaw);
      if (mFecha) {
        const dd = Number(mFecha[1]);
        const mm = Number(mFecha[2]);
        const dt = new Date(Date.UTC(anioPlan, mm - 1, dd));
        if (dt.getUTCFullYear() === anioPlan && dt.getUTCMonth() === mm - 1 && dt.getUTCDate() === dd) {
          estado = 'terminada';
          fechaPropuesta = `${anioPlan}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        }
      } else if (valNorm === 'INCOMPLETO') {
        estado = 'incompleta';
      } else if (valNorm === 'PROCESO') {
        estado = 'en_proceso';
      } else if (valNorm === 'PAUSA') {
        estado = 'pausada';
      }

      if (!estado) {
        noEmpatadas.push({
          raw: p,
          fase: faseLabel,
          valor: valorRaw,
          motivo: 'estado_o_fecha_no_reconocido',
          linea: lineaClave,
          grupo,
        });
        continue;
      }

      empatadas.push({
        grupo: candidata.grupo,
        orden: candidata.orden,
        nombre_catalogo: candidata.nombre,
        estado,
        fecha_propuesta: fechaPropuesta,
        nota: `Plan 19-nov: ${valorRaw}`,
      });
    }
  }

  return { empatadas, noEmpatadas };
}

function calcularIniciales(nombreCliente) {
  if (!nombreCliente) return 'INV';
  const nom = String(nombreCliente);
  const palabras = nom.split(' ').filter(Boolean);
  if (palabras.length >= 2) {
    return (
      palabras
        .slice(0, 3)
        .map((p) => p[0])
        .join('')
        .toUpperCase() || 'CLI'
    );
  }
  return nom.substring(0, 3).toUpperCase() || 'CLI';
}

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  return `'${String(val).replace(/'/g, "''")}'`;
}

function leerColumnaFlexible(row, nombresCandidatos) {
  for (const cand of nombresCandidatos) {
    if (row[cand] !== undefined && row[cand] !== null && String(row[cand]).trim() !== '') {
      return String(row[cand]).trim();
    }
  }
  for (const [k, v] of Object.entries(row)) {
    const kn = normalizarTexto(k);
    if (nombresCandidatos.some((c) => normalizarTexto(c) === kn)) {
      const txt = String(v ?? '').trim();
      if (txt) return txt;
    }
  }
  return null;
}

function escaparRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function reemplazarClienteEnEtiqueta(etiqueta, clienteExtraido, clienteFinal) {
  let res = String(etiqueta || '').trim();
  // Corrección puntual confirmada por Luis
  if (/Dolly\s+Amaillo/i.test(res)) {
    res = res.replace(/Dolly\s+Amaillo/gi, 'Dolly Amarillo');
  }
  if (!clienteExtraido || !clienteFinal || clienteExtraido === clienteFinal) {
    return res;
  }
  const re = new RegExp(escaparRegex(clienteExtraido), 'i');
  if (re.test(res)) {
    return res.replace(re, clienteFinal);
  }
  return res;
}

function detectarParecidoNombres(normA, normB) {
  if (!normA || !normB || normA === normB) return null;
  const motivos = [];

  // 1. Prefijo (uno empieza con el otro, mínimo 4 caracteres)
  const minLen = Math.min(normA.length, normB.length);
  if (minLen >= 4 && (normA.startsWith(normB) || normB.startsWith(normA))) {
    motivos.push('prefijo');
  }

  // 2. Comparten al menos 2 palabras de 3 letras o más
  const palabrasA = new Set(normA.split(/[^A-Z0-9]+/).filter((w) => w.length >= 3));
  const palabrasB = new Set(normB.split(/[^A-Z0-9]+/).filter((w) => w.length >= 3));
  let comunes = 0;
  for (const w of palabrasA) {
    if (palabrasB.has(w)) comunes++;
  }
  if (comunes >= 2) {
    motivos.push('palabras_comunes');
  }

  // 3. Difieren en una sola letra (sustitución o inserción/eliminación de 1 carácter)
  if (levenshtein(normA, normB) === 1) {
    motivos.push('una_letra');
  }

  return motivos.length > 0 ? motivos.join(', ') : null;
}

function parsearHojaCarga(rows, anioPlan = ANIO_PLAN_DEFAULT) {
  const equipos = [];
  const noCargados = [];
  const reporteFasesNoEmpatadas = [];

  for (const r of rows) {
    const renglon = Number(r['#']);
    const seCarga = normalizarTexto(r['¿Se carga?']);
    if (seCarga !== 'SI') {
      noCargados.push({ renglon, tipo: r['Tipo'], nombre: r['Nombre en el sistema'] });
      continue;
    }

    const { linea, tipo_equipo, esJaula } = resolverLineaYTipo(r['Tipo']);
    const nombreSistemaRaw = String(r['Nombre en el sistema'] || '').trim();
    const { etiqueta: etiquetaBaseConst, porConfirmar } = construirEtiqueta(nombreSistemaRaw, r['Marca'], esJaula);
    const clienteExtraido = extraerNombreCliente(r['Tipo'], nombreSistemaRaw);
    const clienteEnSistema = leerColumnaFlexible(r, ['Cliente en sistema']);
    const clienteNuevoCorregido = leerColumnaFlexible(r, [
      'Cliente nuevo (nombre corregido)',
      'Cliente nuevo',
    ]);

    if (clienteEnSistema && clienteNuevoCorregido) {
      throw new Error(
        `Renglón #${renglon}: no puedes llenar "Cliente en sistema" ("${clienteEnSistema}") y "Cliente nuevo (nombre corregido)" ("${clienteNuevoCorregido}") al mismo tiempo.`
      );
    }

    const clienteNombre = clienteEnSistema || clienteNuevoCorregido || clienteExtraido || null;
    const clienteNorm = clienteNombre ? normalizarTexto(clienteNombre) : null;
    const clienteOrigen = clienteEnSistema
      ? 'en_sistema'
      : clienteNuevoCorregido
        ? 'nuevo_corregido'
        : clienteExtraido
          ? 'extraido'
          : 'ninguno';

    const etiqueta = reemplazarClienteEnEtiqueta(etiquetaBaseConst, clienteExtraido, clienteNombre);
    const medida = String(r['Medida'] || '').trim() || null;
    const fechaPedido = parsearFechaPedido(r['Fecha de pedido']);
    const estadoRaw = String(r['Estado inicial'] || '').trim();
    const estadoInicial = normalizarTexto(estadoRaw) === 'EN PRODUCCION' ? 'En Producción' : 'Pendiente';
    const materialFaltante = String(r['Material faltante'] || '').trim() || null;
    const porQue = String(r['Por qué'] || '').trim() || null;
    const proyectoManual = leerColumnaFlexible(r, ['Proyecto']);
    const { empatadas, noEmpatadas } = parsearFasesPlan(r['Fases (plan 19-nov)'], linea, anioPlan);

    if (noEmpatadas.length > 0) {
      reporteFasesNoEmpatadas.push({
        renglon,
        etiqueta,
        linea,
        fases: noEmpatadas,
      });
    }

    equipos.push({
      renglon,
      nombreSistema: nombreSistemaRaw,
      tipo_origen: String(r['Tipo'] || '').trim(),
      linea,
      tipo_equipo,
      esJaula,
      etiqueta,
      porConfirmar,
      clienteExtraido,
      clienteEnSistema,
      clienteNuevoCorregido,
      clienteOrigen,
      clienteNombre,
      clienteNorm,
      modelo: medida,
      fechaPedido,
      estadoInicial,
      materialFaltante,
      porQue,
      proyectoManual,
      fases: empatadas,
      fasesNoEmpatadas: noEmpatadas,
    });
  }

  return { equipos, noCargados, reporteFasesNoEmpatadas };
}

function pluralizarTipo(tipo, cantidad) {
  const t = String(tipo || 'Equipo').trim();
  if (cantidad === 1) return t;
  const norm = normalizarTexto(t);
  if (norm === 'PLATAFORMA') return 'Plataformas';
  if (norm === 'GONDOLA') return 'Góndolas';
  if (norm === 'DOLLY') return 'Dollys';
  if (norm === 'TRAILA') return 'Tráilas';
  if (norm === 'JAULA') return 'Jaulas';
  return `${t}s`;
}

function construirNombreProyecto(grupo) {
  const { equipos, clienteNombre, proyectoManual, porConfirmar, etiquetaBase } = grupo;
  let base;

  if (proyectoManual) {
    base = proyectoManual;
  } else if (clienteNombre) {
    if (equipos.length === 1) {
      const eq = equipos[0];
      const desc = eq.modelo ? `${eq.tipo_origen} ${eq.modelo}` : eq.tipo_origen;
      base = `${clienteNombre} — ${desc}`;
    } else {
      const conteo = new Map();
      for (const eq of equipos) {
        const k = eq.tipo_origen || 'Equipo';
        conteo.set(k, (conteo.get(k) || 0) + 1);
      }
      const resumen = [...conteo.entries()]
        .map(([tipo, n]) => `${n} ${pluralizarTipo(tipo, n)}`)
        .join(' + ');
      base = `${clienteNombre} — ${resumen}`;
    }
  } else if (equipos.length > 1) {
    const label = etiquetaBase || extraerEtiquetaBase(equipos[0].etiqueta) || 'Inventario';
    base = `${label} (${equipos.length} equipos)`;
  } else {
    base = String(equipos[0].etiqueta || '').replace(/\s*·\s*POR\s+CONFIRMAR\s*$/i, '').trim() || 'Equipo';
  }

  const sufijo = porConfirmar && !/·\s*POR\s+CONFIRMAR\s*$/i.test(base) ? ' · POR CONFIRMAR' : '';
  const maxBase = 200 - sufijo.length;
  return `${base.slice(0, maxBase).trim()}${sufijo}`;
}

/**
 * Regla de agrupación en proyectos:
 * 1. Columna "Proyecto" (ajuste manual): manda sobre la regla. Nunca mezcla clientes distintos.
 * 2. Con cliente + fecha de pedido: clave = cliente + fecha.
 * 3. Con cliente sin fecha de pedido: clave = solo cliente, marcado POR CONFIRMAR.
 * 4. Sin cliente (inventario propio): un proyecto por equipo, salvo >= 2 equipos con misma etiqueta base y misma fecha.
 */
function agruparEquiposEnProyectos(equipos) {
  // Contar coincidencias de inventario propio por (etiquetaBaseNorm, fechaPedido)
  const conteoInv = new Map();
  for (const eq of equipos) {
    if (eq.proyectoManual || eq.clienteNorm) continue;
    const baseNorm = normalizarTexto(extraerEtiquetaBase(eq.etiqueta));
    if (baseNorm && eq.fechaPedido) {
      const k = `${baseNorm}::${eq.fechaPedido}`;
      conteoInv.set(k, (conteoInv.get(k) || 0) + 1);
    }
  }

  const gruposMap = new Map();

  for (const eq of equipos) {
    let clave;
    let porConfirmar = false;
    let motivoPorConfirmar = '';
    let etiquetaBase = extraerEtiquetaBase(eq.etiqueta);

    if (eq.proyectoManual) {
      clave = `MANUAL::${normalizarTexto(eq.proyectoManual)}`;
      porConfirmar = false;
      motivoPorConfirmar = '';
    } else if (eq.clienteNorm) {
      if (eq.fechaPedido) {
        clave = `CLI::${eq.clienteNorm}::${eq.fechaPedido}`;
        porConfirmar = false;
        motivoPorConfirmar = '';
      } else {
        clave = `CLI::${eq.clienteNorm}::SIN_FECHA`;
        porConfirmar = true;
        motivoPorConfirmar = 'Cliente sin fecha de pedido (agrupación supuesta)';
      }
    } else {
      const baseNorm = normalizarTexto(etiquetaBase);
      const invKey = baseNorm && eq.fechaPedido ? `${baseNorm}::${eq.fechaPedido}` : null;
      if (invKey && (conteoInv.get(invKey) || 0) >= 2) {
        clave = `INV::${invKey}`;
        porConfirmar = false;
        motivoPorConfirmar = '';
      } else {
        clave = `INV_EQ::${eq.renglon}`;
        porConfirmar = Boolean(eq.porConfirmar);
        motivoPorConfirmar = porConfirmar ? (eq.porQue || 'Equipo de inventario marcado POR CONFIRMAR') : '';
      }
    }

    if (!gruposMap.has(clave)) {
      gruposMap.set(clave, {
        clave,
        clienteNombre: eq.clienteNombre || null,
        clienteNorm: eq.clienteNorm || null,
        fechaPedido: eq.fechaPedido || null,
        proyectoManual: eq.proyectoManual || null,
        porConfirmar,
        motivoPorConfirmar,
        etiquetaBase,
        equipos: [eq],
      });
    } else {
      const grp = gruposMap.get(clave);
      // Invariante estricta: NUNCA juntar clientes distintos en el mismo proyecto
      if ((grp.clienteNorm || null) !== (eq.clienteNorm || null)) {
        throw new Error(
          `Conflicto de clientes en proyecto "${clave}": renglón #${grp.equipos[0].renglon} (${grp.clienteNombre || 'Sin cliente'}) vs renglón #${eq.renglon} (${eq.clienteNombre || 'Sin cliente'}). Nunca se mezclan clientes distintos.`
        );
      }
      if (!grp.fechaPedido && eq.fechaPedido) grp.fechaPedido = eq.fechaPedido;
      if (porConfirmar && !grp.porConfirmar) {
        grp.porConfirmar = true;
        grp.motivoPorConfirmar = motivoPorConfirmar;
      }
      grp.equipos.push(eq);
    }
  }

  // Clientes que algún renglón del lote define sin usar "Cliente en sistema"
  // (pueden crearse nuevos si no existen aún en BD; también pueden ser referenciados por "Cliente en sistema" desde otro renglón)
  const clientesCreadosEnLoteNorm = new Set();
  for (const eq of equipos) {
    if (eq.clienteNorm && eq.clienteOrigen !== 'en_sistema') {
      clientesCreadosEnLoteNorm.add(eq.clienteNorm);
    }
  }

  const proyectos = [];
  for (const grp of gruposMap.values()) {
    const nombre = construirNombreProyecto(grp);
    const eqEnSistema = grp.equipos.find((e) => e.clienteOrigen === 'en_sistema') || null;
    const clienteDeSistema = Boolean(grp.clienteNorm && eqEnSistema);
    const requiereExistirEnBd = Boolean(
      clienteDeSistema && !clientesCreadosEnLoteNorm.has(grp.clienteNorm)
    );
    const renglonRefCliente = (eqEnSistema || grp.equipos[0]).renglon;
    const proy = {
      clave: grp.clave,
      nombre,
      clienteNombre: grp.clienteNombre,
      clienteNorm: grp.clienteNorm,
      clienteDeSistema,
      requiereExistirEnBd,
      renglonRefCliente,
      fechaPedido: grp.fechaPedido,
      porConfirmar: grp.porConfirmar,
      motivoPorConfirmar: grp.motivoPorConfirmar,
      equipos: grp.equipos,
    };
    for (const eq of grp.equipos) {
      eq.proyectoClave = proy.clave;
      eq.proyectoNombre = proy.nombre;
      eq.proyectoPorConfirmar = proy.porConfirmar;
      eq.proyectoMotivoPorConfirmar = proy.motivoPorConfirmar;
    }
    proyectos.push(proy);
  }

  return proyectos;
}

function generarExcelProyectosPropuestos(equipos, proyectos, excelOutPath) {
  const XLSX = require('xlsx');
  const wb = XLSX.utils.book_new();

  // Hoja 1: una fila por equipo
  const filasEquipos = equipos.map((eq) => ({
    'Renglón': eq.renglon,
    'Nombre en el sistema': eq.nombreSistema || eq.etiqueta,
    'Cliente': eq.clienteNombre || '(Inventario propio)',
    'Fecha de pedido': eq.fechaPedido || '',
    'Clave de proyecto': eq.proyectoClave,
    'Nombre propuesto del proyecto': eq.proyectoNombre,
    'Por confirmar': eq.proyectoPorConfirmar ? 'Sí' : 'No',
    'Por qué': eq.proyectoMotivoPorConfirmar || '',
  }));
  const wsEquipos = XLSX.utils.json_to_sheet(filasEquipos);
  XLSX.utils.book_append_sheet(wb, wsEquipos, 'Proyectos propuestos');

  // Hoja 2: resumen (número de proyectos y equipos por proyecto)
  const filasResumen = [
    { 'Métrica': 'Total de equipos a cargar', 'Valor': equipos.length },
    { 'Métrica': 'Total de proyectos propuestos', 'Valor': proyectos.length },
    { 'Métrica': 'Proyectos con más de 1 equipo', 'Valor': proyectos.filter((p) => p.equipos.length > 1).length },
    { 'Métrica': 'Proyectos POR CONFIRMAR', 'Valor': proyectos.filter((p) => p.porConfirmar).length },
    { 'Métrica': 'Proyectos sin cliente (inventario)', 'Valor': proyectos.filter((p) => !p.clienteNorm).length },
  ];
  const wsResumen = XLSX.utils.json_to_sheet(filasResumen);

  const filasPorProyecto = proyectos.map((p) => ({
    'Clave de proyecto': p.clave,
    'Nombre propuesto del proyecto': p.nombre,
    'Cliente': p.clienteNombre || '(Inventario propio)',
    'Fecha de pedido': p.fechaPedido || '',
    'Equipos': p.equipos.length,
    'Por confirmar': p.porConfirmar ? 'Sí' : 'No',
    'Por qué': p.motivoPorConfirmar || '',
    'Renglones': p.equipos.map((e) => e.renglon).join(', '),
  }));
  XLSX.utils.sheet_add_json(wsResumen, filasPorProyecto, { origin: 'A8' });
  XLSX.utils.book_append_sheet(wb, wsResumen, 'Resumen');

  // Hoja 3: Clientes del lote (para revisar duplicados y correcciones ortográficas)
  const porClienteExtraido = new Map();
  for (const eq of equipos) {
    const extraido = eq.clienteExtraido || eq.clienteNombre;
    if (!extraido) continue;
    const key = `${normalizarTexto(extraido)}||${normalizarTexto(eq.clienteEnSistema || '')}||${normalizarTexto(eq.clienteNuevoCorregido || '')}`;
    if (!porClienteExtraido.has(key)) {
      porClienteExtraido.set(key, {
        extraido,
        extraidoNorm: normalizarTexto(extraido),
        enSistema: eq.clienteEnSistema || '',
        nuevoCorregido: eq.clienteNuevoCorregido || '',
        finalNorm: eq.clienteNorm || normalizarTexto(extraido),
        renglones: [eq.renglon],
      });
    } else {
      porClienteExtraido.get(key).renglones.push(eq.renglon);
    }
  }
  const listaClientes = [...porClienteExtraido.values()].sort((a, b) =>
    a.extraidoNorm.localeCompare(b.extraidoNorm)
  );
  const filasClientes = listaClientes.map((c) => {
    const parecidos = [];
    for (const otro of listaClientes) {
      if (otro === c || otro.extraidoNorm === c.extraidoNorm) continue;
      const motivo = detectarParecidoNombres(c.extraidoNorm, otro.extraidoNorm);
      if (motivo) {
        parecidos.push(`${otro.extraido} (${motivo})`);
      }
    }
    return {
      'Nombre extraído': c.extraido,
      'Renglones': c.renglones.join(', '),
      'Cliente en sistema': c.enSistema,
      'Cliente nuevo (nombre corregido)': c.nuevoCorregido,
      'Parecidos dentro del lote': parecidos.join('; '),
    };
  });
  const wsClientes = XLSX.utils.aoa_to_sheet([
    ["Llena 'Cliente en sistema' con el nombre exacto como aparece en Clientes si ya existe. Si es nuevo y quieres corregir la escritura, llena 'Cliente nuevo'."],
    [],
  ]);
  XLSX.utils.sheet_add_json(wsClientes, filasClientes, { origin: 'A3' });
  XLSX.utils.book_append_sheet(wb, wsClientes, 'Clientes');

  fs.mkdirSync(path.dirname(excelOutPath), { recursive: true });
  XLSX.writeFile(wb, excelOutPath);
}

function extraerClientesUnicos(equipos) {
  const mapa = new Map();
  for (const eq of equipos) {
    if (!eq.clienteNorm) continue;
    if (!mapa.has(eq.clienteNorm)) {
      mapa.set(eq.clienteNorm, {
        nombre: eq.clienteNombre,
        normalizado: eq.clienteNorm,
        renglones: [eq.renglon],
      });
    } else {
      mapa.get(eq.clienteNorm).renglones.push(eq.renglon);
    }
  }
  return [...mapa.values()].sort((a, b) => a.normalizado.localeCompare(b.normalizado));
}

const SQL_NORM_EXPR = (col) =>
  `regexp_replace(upper(translate(trim(coalesce(${col}, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')), '\\s+', ' ', 'g')`;

function generarArchivosSQL(equipos, opciones = {}) {
  const orgId = opciones.orgId || ORG_DEFAULT;
  const lote = opciones.lote || LOTE_DEFAULT;
  const proyectos = opciones.proyectos || agruparEquiposEnProyectos(equipos);
  const clientesUnicos = extraerClientesUnicos(equipos);

  // ── 0_clientes_parecidos.sql (solo lectura, sin extensiones) ───────────────
  const valuesCandidatosConRenglones = clientesUnicos
    .map(
      (c) =>
        `  (${sqlLiteral(c.nombre)}, ${sqlLiteral(c.normalizado)}, ${sqlLiteral(c.renglones.join(', '))})`
    )
    .join(',\n');

  const condPrefijo = (a, b) =>
    `(least(length(${a}), length(${b})) >= 4 AND (${a} LIKE ${b} || '%' OR ${b} LIKE ${a} || '%'))`;
  const condPalabras = (a, b) =>
    `((SELECT COUNT(*) FROM (SELECT DISTINCT tok FROM regexp_split_to_table(${a}, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3 INTERSECT SELECT DISTINCT tok FROM regexp_split_to_table(${b}, '[^A-Z0-9]+') AS tok WHERE length(tok) >= 3) _pc) >= 2)`;
  const condUnaLetra = (a, b) =>
    `((length(${a}) = length(${b}) AND (SELECT COUNT(*) FROM generate_series(1, length(${a})) AS i WHERE substr(${a}, i, 1) <> substr(${b}, i, 1)) = 1) OR (length(${a}) = length(${b}) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(${a})) AS i WHERE substr(${a}, 1, i - 1) || substr(${a}, i + 1) = ${b})) OR (length(${b}) = length(${a}) + 1 AND EXISTS (SELECT 1 FROM generate_series(1, length(${b})) AS i WHERE substr(${b}, 1, i - 1) || substr(${b}, i + 1) = ${a})))`;

  const clientesParecidosSql = `-- 0_clientes_parecidos.sql (SOLO LECTURA, SIN EXTENSIONES) — Detecta clientes parecidos antes de 1_antes.sql
-- Lote: ${lote}
-- Organización objetivo: ${orgId}
-- Criterios: prefijo (uno empieza con el otro), >=2 palabras de >=3 letras en común, o diferencia de 1 sola letra.

WITH candidatos(nombre_en_carga, nombre_norm, renglones) AS (
VALUES
${valuesCandidatosConRenglones}
),
existentes AS (
  SELECT
    id,
    nombre_razon_social,
    ${SQL_NORM_EXPR('nombre_razon_social')} AS norm
  FROM public.clientes
  WHERE organizacion_id = ${sqlLiteral(orgId)}::uuid
),
por_crear AS (
  SELECT c.nombre_en_carga, c.nombre_norm, c.renglones
  FROM candidatos c
  LEFT JOIN existentes e ON e.norm = c.nombre_norm
  WHERE e.id IS NULL
),
contra_base AS (
  SELECT
    p.nombre_en_carga,
    p.renglones,
    e.nombre_razon_social AS cliente_parecido,
    'base'::text AS origen_parecido,
    array_to_string(
      array_remove(ARRAY[
        CASE WHEN ${condPrefijo('p.nombre_norm', 'e.norm')} THEN 'prefijo' END,
        CASE WHEN ${condPalabras('p.nombre_norm', 'e.norm')} THEN 'palabras_comunes' END,
        CASE WHEN ${condUnaLetra('p.nombre_norm', 'e.norm')} THEN 'una_letra' END
      ], NULL),
      ', '
    ) AS motivo_parecido
  FROM por_crear p
  JOIN existentes e ON e.norm <> p.nombre_norm
  WHERE ${condPrefijo('p.nombre_norm', 'e.norm')}
     OR ${condPalabras('p.nombre_norm', 'e.norm')}
     OR ${condUnaLetra('p.nombre_norm', 'e.norm')}
),
dentro_lote AS (
  SELECT
    a.nombre_en_carga,
    a.renglones,
    b.nombre_en_carga AS cliente_parecido,
    'lote'::text AS origen_parecido,
    array_to_string(
      array_remove(ARRAY[
        CASE WHEN ${condPrefijo('a.nombre_norm', 'b.nombre_norm')} THEN 'prefijo' END,
        CASE WHEN ${condPalabras('a.nombre_norm', 'b.nombre_norm')} THEN 'palabras_comunes' END,
        CASE WHEN ${condUnaLetra('a.nombre_norm', 'b.nombre_norm')} THEN 'una_letra' END
      ], NULL),
      ', '
    ) AS motivo_parecido
  FROM candidatos a
  JOIN candidatos b ON a.nombre_norm < b.nombre_norm
  WHERE ${condPrefijo('a.nombre_norm', 'b.nombre_norm')}
     OR ${condPalabras('a.nombre_norm', 'b.nombre_norm')}
     OR ${condUnaLetra('a.nombre_norm', 'b.nombre_norm')}
)
SELECT nombre_en_carga, renglones, cliente_parecido, origen_parecido, motivo_parecido
FROM (
  SELECT * FROM contra_base
  UNION ALL
  SELECT * FROM dentro_lote
) resultados
ORDER BY origen_parecido, nombre_en_carga, cliente_parecido;
`;

  // ── 1_antes.sql (solo lectura, una sola fila) ──────────────────────────────
  const valuesClientes = clientesUnicos
    .map((c) => `  (${sqlLiteral(c.nombre)}, ${sqlLiteral(c.normalizado)}, ${c.renglones.length})`)
    .join(',\n');

  const proyectosPorConfirmarCount = proyectos.filter((p) => p.porConfirmar).length;

  const antesSql = `-- 1_antes.sql (SOLO LECTURA, UNA SOLA FILA) — Diagnóstico previo a la carga inicial de equipos y proyectos
-- Lote: ${lote}
-- Organización objetivo: ${orgId}
-- Equipos a cargar: ${equipos.length} | Proyectos a crear: ${proyectos.length} (POR CONFIRMAR: ${proyectosPorConfirmarCount})

WITH candidatos(nombre_excel, nombre_norm, equipos_en_lote) AS (
VALUES
${valuesClientes}
),
existentes AS (
  SELECT
    id,
    nombre_razon_social,
    ${SQL_NORM_EXPR('nombre_razon_social')} AS norm
  FROM public.clientes
  WHERE organizacion_id = ${sqlLiteral(orgId)}::uuid
)
SELECT
  o.id AS organizacion_id,
  o.nombre AS organizacion,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.cancelada_el IS NULL) AS ordenes_activas_actuales,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.cancelada_el IS NOT NULL) AS ordenes_canceladas_actuales,
  (SELECT COUNT(*) FROM public.proyectos_pedido p WHERE p.organizacion_id = o.id) AS proyectos_actuales,
  (SELECT COUNT(*) FROM public.ordenes_trabajo ot WHERE ot.organizacion_id = o.id AND ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)}) AS ya_cargadas_en_este_lote,
  ${equipos.length}::int AS equipos_a_cargar,
  ${proyectos.length}::int AS proyectos_que_se_crearian,
  ${proyectosPorConfirmarCount}::int AS proyectos_por_confirmar_a_crear,
  (SELECT COUNT(*) FROM public.clientes c WHERE c.organizacion_id = o.id) AS clientes_actuales,
  (SELECT COUNT(*) FROM candidatos c LEFT JOIN existentes e ON e.norm = c.nombre_norm WHERE e.id IS NULL) AS clientes_a_crear,
  (SELECT COUNT(*) FROM candidatos c JOIN existentes e ON e.norm = c.nombre_norm) AS clientes_existentes_empatados
FROM public.organizaciones o
WHERE o.id = ${sqlLiteral(orgId)}::uuid;
`;

  // ── 2_carga.sql (una sola transacción, idempotente, agrupado en proyectos) ─
  const payloadJson = JSON.stringify(
    proyectos.map((p) => ({
      proyecto_clave: p.clave,
      proyecto_nombre: p.nombre,
      cliente_nombre: p.clienteNombre,
      cliente_norm: p.clienteNorm,
      cliente_de_sistema: Boolean(p.clienteDeSistema),
      requiere_existir_en_bd: Boolean(p.requiereExistirEnBd),
      renglon_ref_cliente: p.renglonRefCliente ?? (p.equipos[0]?.renglon ?? null),
      fecha_pedido: p.fechaPedido,
      proyecto_por_confirmar: p.porConfirmar,
      equipos: p.equipos.map((e) => ({
        renglon: e.renglon,
        linea: e.linea,
        tipo_equipo: e.tipo_equipo,
        etiqueta: e.etiqueta,
        por_confirmar: e.porConfirmar,
        cliente_nombre: e.clienteNombre,
        cliente_norm: e.clienteNorm,
        modelo: e.modelo,
        fecha_pedido: e.fechaPedido,
        estado_inicial: e.estadoInicial,
        material_faltante: e.materialFaltante,
        por_que: e.porQue,
        fases: e.fases,
        fases_no_empatadas: e.fasesNoEmpatadas,
      })),
    })),
    null,
    2
  );

  const cargaSql = `-- 2_carga.sql — Carga inicial única de equipos agrupados en proyectos (una sola transacción, idempotente)
-- Lote: ${lote}
-- Organización objetivo: ${orgId}
-- Total proyectos en lote: ${proyectos.length} | Total equipos en lote: ${equipos.length}
-- NOTA: No modifica clientes existentes, órdenes previas ni proyectos previos. Correr dos veces no duplica nada.

BEGIN;

DO $carga$
DECLARE
  v_org UUID := ${sqlLiteral(orgId)}::uuid;
  v_lote TEXT := ${sqlLiteral(lote)};
  v_payload JSONB := $json_lote$
${payloadJson}
$json_lote$::jsonb;
  v_grupo JSONB;
  v_item JSONB;
  v_fase_item JSONB;
  v_proy_clave TEXT;
  v_proy_nombre TEXT;
  v_proy_fecha DATE;
  v_proy_folio TEXT;
  v_proyecto_id UUID;
  v_renglon INT;
  v_linea_clave TEXT;
  v_linea_id UUID;
  v_tipo_equipo TEXT;
  v_cliente_nombre TEXT;
  v_cliente_norm TEXT;
  v_cliente_id TEXT;
  v_cliente_creado BOOLEAN;
  v_nom_cli TEXT;
  v_palabras TEXT[];
  v_iniciales TEXT;
  v_seq BIGINT;
  v_mes TEXT;
  v_anio TEXT;
  v_nomenclatura TEXT;
  v_orden_id UUID;
  v_fase_id UUID;
  v_fases_aplicadas INT;
  v_estado_actual TEXT;
  v_proyectos_creados INT := 0;
  v_proyectos_reutilizados INT := 0;
  v_insertados INT := 0;
  v_omitidos INT := 0;
  v_clientes_creados INT := 0;
  v_clientes_creados_set TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- 0. Verificar organización existente
  IF NOT EXISTS (SELECT 1 FROM public.organizaciones WHERE id = v_org) THEN
    RAISE EXCEPTION 'La organización objetivo % no existe.', v_org;
  END IF;

  -- 1. Asegurar líneas y fases del tablero (idempotente, igual que crearOrdenManualMotor)
  IF (SELECT COUNT(*) FROM public.lineas_producto WHERE organizacion_id = v_org) < 4 THEN
    PERFORM public.sembrar_tablero_produccion(v_org);
  END IF;

  v_mes := to_char(timezone('America/Mexico_City', now()), 'MM');
  v_anio := to_char(timezone('America/Mexico_City', now()), 'YY');

  FOR v_grupo IN SELECT value FROM jsonb_array_elements(v_payload)
  LOOP
    v_proy_clave := v_grupo->>'proyecto_clave';
    v_proy_nombre := v_grupo->>'proyecto_nombre';
    v_proy_fecha := CASE
      WHEN NULLIF(trim(coalesce(v_grupo->>'fecha_pedido', '')), '') IS NOT NULL
      THEN (v_grupo->>'fecha_pedido')::date
      ELSE NULL
    END;

    -- Resolver cliente del grupo por nombre normalizado (nunca modifica ni fusiona existentes)
    v_cliente_nombre := NULLIF(trim(coalesce(v_grupo->>'cliente_nombre', '')), '');
    v_cliente_norm := NULLIF(trim(coalesce(v_grupo->>'cliente_norm', '')), '');
    v_cliente_id := NULL;
    v_cliente_creado := FALSE;

    IF v_cliente_norm IS NOT NULL THEN
      SELECT id INTO v_cliente_id
      FROM public.clientes
      WHERE organizacion_id = v_org
        AND ${SQL_NORM_EXPR('nombre_razon_social')} = v_cliente_norm
      ORDER BY created_at ASC, id ASC
      LIMIT 1;

      IF v_cliente_id IS NULL THEN
        IF coalesce((v_grupo->>'requiere_existir_en_bd')::boolean, FALSE) THEN
          RAISE EXCEPTION 'Cliente en sistema no encontrado en la base (renglón #%): "%". No se cargó nada.',
            coalesce(v_grupo->>'renglon_ref_cliente', '?'), v_cliente_nombre;
        END IF;
        INSERT INTO public.clientes (organizacion_id, nombre_razon_social)
        VALUES (v_org, v_cliente_nombre)
        RETURNING id INTO v_cliente_id;
        v_cliente_creado := TRUE;
        v_clientes_creados := v_clientes_creados + 1;
        v_clientes_creados_set := array_append(v_clientes_creados_set, v_cliente_id::text);
      ELSIF v_cliente_id::text = ANY(v_clientes_creados_set) THEN
        v_cliente_creado := TRUE;
      END IF;
    END IF;

    -- Idempotencia y reanudación del proyecto del grupo:
    -- 1) Buscar por evento 'creado' del lote + proyecto_clave
    v_proyecto_id := NULL;
    SELECT pe.proyecto_id INTO v_proyecto_id
    FROM public.proyecto_eventos pe
    JOIN public.proyectos_pedido pp ON pp.id = pe.proyecto_id AND pp.organizacion_id = v_org
    WHERE pe.organizacion_id = v_org
      AND pe.evento = 'creado'
      AND pe.detalle->>'lote' = v_lote
      AND pe.detalle->>'proyecto_clave' = v_proy_clave
    ORDER BY pe.creado_el ASC
    LIMIT 1;

    -- 2) Respaldo: buscar por ordenes_trabajo ya cargadas con ese lote + proyecto_clave
    IF v_proyecto_id IS NULL THEN
      SELECT ot.proyecto_id INTO v_proyecto_id
      FROM public.ordenes_trabajo ot
      WHERE ot.organizacion_id = v_org
        AND ot.caracteristicas->'carga_inicial'->>'lote' = v_lote
        AND ot.caracteristicas->'carga_inicial'->>'proyecto_clave' = v_proy_clave
      ORDER BY ot.created_at ASC
      LIMIT 1;
    END IF;

    IF v_proyecto_id IS NULL THEN
      SELECT public.siguiente_folio_proyecto(v_org) INTO v_proy_folio;
      INSERT INTO public.proyectos_pedido (
        organizacion_id,
        folio,
        nombre,
        cliente_id,
        fecha_pedido,
        estado,
        origen
      ) VALUES (
        v_org,
        v_proy_folio,
        v_proy_nombre,
        v_cliente_id,
        v_proy_fecha,
        'activo',
        'carga_inicial'
      )
      RETURNING id INTO v_proyecto_id;

      INSERT INTO public.proyecto_eventos (
        organizacion_id,
        proyecto_id,
        evento,
        detalle
      ) VALUES (
        v_org,
        v_proyecto_id,
        'creado',
        jsonb_build_object(
          'lote', v_lote,
          'proyecto_clave', v_proy_clave,
          'origen', 'carga_inicial'
        )
      );

      v_proyectos_creados := v_proyectos_creados + 1;
    ELSE
      v_proyectos_reutilizados := v_proyectos_reutilizados + 1;
    END IF;

    -- Insertar las órdenes del grupo con proyecto_id ya puesto (el trigger NO creará otro proyecto)
    FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(v_grupo->'equipos', '[]'::jsonb))
    LOOP
      v_renglon := (v_item->>'renglon')::int;

      IF EXISTS (
        SELECT 1
        FROM public.ordenes_trabajo
        WHERE organizacion_id = v_org
          AND caracteristicas->'carga_inicial'->>'lote' = v_lote
          AND (caracteristicas->'carga_inicial'->>'renglon')::int = v_renglon
      ) THEN
        v_omitidos := v_omitidos + 1;
        CONTINUE;
      END IF;

      v_linea_clave := v_item->>'linea';
      v_tipo_equipo := v_item->>'tipo_equipo';

      SELECT id INTO v_linea_id
      FROM public.lineas_producto
      WHERE organizacion_id = v_org AND clave = v_linea_clave
      LIMIT 1;

      IF v_linea_id IS NULL THEN
        RAISE EXCEPTION 'Línea de producción "%" no encontrada para la organización %', v_linea_clave, v_org;
      END IF;

      -- Iniciales idénticas a crearOrdenManualMotor
      v_iniciales := 'INV';
      IF v_cliente_id IS NOT NULL THEN
        SELECT COALESCE(NULLIF(nombre_razon_social, ''), NULLIF(nombre_contacto, ''), '')
        INTO v_nom_cli
        FROM public.clientes
        WHERE id = v_cliente_id AND organizacion_id = v_org;

        SELECT array_agg(p)
        INTO v_palabras
        FROM unnest(string_to_array(coalesce(v_nom_cli, ''), ' ')) AS p
        WHERE p <> '';

        IF coalesce(array_length(v_palabras, 1), 0) >= 2 THEN
          v_iniciales := COALESCE(
            NULLIF(
              upper(
                substr(v_palabras[1], 1, 1) ||
                substr(v_palabras[2], 1, 1) ||
                coalesce(substr(v_palabras[3], 1, 1), '')
              ),
              ''
            ),
            'CLI'
          );
        ELSE
          v_iniciales := COALESCE(NULLIF(upper(substr(coalesce(v_nom_cli, ''), 1, 3)), ''), 'CLI');
        END IF;
      END IF;

      SELECT public.obtener_siguiente_produccion() INTO v_seq;
      v_nomenclatura := v_seq::text || '-' || v_iniciales || v_tipo_equipo || v_mes || v_anio || '-1';

      INSERT INTO public.ordenes_trabajo (
        organizacion_id,
        proyecto_id,
        cotizacion_id,
        cliente_id,
        etiqueta,
        origen,
        linea_producto_id,
        tipo_equipo,
        modelo,
        nomenclatura_id,
        fecha_compromiso,
        fecha_pedido,
        material_faltante,
        caracteristicas,
        estado,
        estado_kanban,
        fase_actual_id
      ) VALUES (
        v_org,
        v_proyecto_id,
        NULL,
        v_cliente_id,
        v_item->>'etiqueta',
        'manual',
        v_linea_id,
        v_tipo_equipo,
        NULLIF(trim(coalesce(v_item->>'modelo', '')), ''),
        v_nomenclatura,
        NULL,
        CASE
          WHEN NULLIF(trim(coalesce(v_item->>'fecha_pedido', '')), '') IS NOT NULL
          THEN (v_item->>'fecha_pedido')::date
          ELSE NULL
        END,
        NULLIF(trim(coalesce(v_item->>'material_faltante', '')), ''),
        jsonb_build_object(
          'carga_inicial',
          jsonb_strip_nulls(
            jsonb_build_object(
              'lote', v_lote,
              'renglon', v_renglon,
              'proyecto_clave', v_proy_clave,
              'marca', CASE WHEN (v_item->>'por_confirmar')::boolean THEN 'POR CONFIRMAR' ELSE NULL END,
              'por_que', NULLIF(trim(coalesce(v_item->>'por_que', '')), ''),
              'cliente_creado_en_lote', v_cliente_creado,
              'fases_no_empatadas', CASE
                WHEN jsonb_array_length(coalesce(v_item->'fases_no_empatadas', '[]'::jsonb)) > 0
                THEN v_item->'fases_no_empatadas'
                ELSE NULL
              END
            )
          )
        ),
        'Pendiente',
        'pendiente',
        NULL
      )
      RETURNING id INTO v_orden_id;

      PERFORM public.crear_fases_orden(v_org, v_orden_id);

      v_fases_aplicadas := 0;
      FOR v_fase_item IN SELECT value FROM jsonb_array_elements(coalesce(v_item->'fases', '[]'::jsonb))
      LOOP
        SELECT id INTO v_fase_id
        FROM public.fases_produccion
        WHERE organizacion_id = v_org
          AND linea_producto_id = v_linea_id
          AND grupo = (v_fase_item->>'grupo')
          AND orden = (v_fase_item->>'orden')::int
        LIMIT 1;

        IF v_fase_id IS NULL THEN
          RAISE EXCEPTION 'Fase no encontrada en fases_produccion: linea=% grupo=% orden=%',
            v_linea_clave, v_fase_item->>'grupo', v_fase_item->>'orden';
        END IF;

        PERFORM public.actualizar_fase_orden(
          v_org,
          v_orden_id,
          v_fase_id,
          v_fase_item->>'estado',
          CASE
            WHEN NULLIF(trim(coalesce(v_fase_item->>'fecha_propuesta', '')), '') IS NOT NULL
            THEN (v_fase_item->>'fecha_propuesta')::date
            ELSE NULL
          END,
          v_fase_item->>'nota',
          NULL
        );
        v_fases_aplicadas := v_fases_aplicadas + 1;
      END LOOP;

      IF (v_item->>'estado_inicial') = 'En Producción' THEN
        SELECT estado INTO v_estado_actual FROM public.ordenes_trabajo WHERE id = v_orden_id;
        IF v_estado_actual = 'Pendiente' THEN
          UPDATE public.ordenes_trabajo
          SET estado = 'En Producción',
              estado_kanban = 'en_proceso'
          WHERE id = v_orden_id;
        END IF;
      END IF;

      v_insertados := v_insertados + 1;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Carga lote % completada: % proyectos creados (% reutilizados), % equipos insertados (% omitidos), % clientes nuevos.',
    v_lote, v_proyectos_creados, v_proyectos_reutilizados, v_insertados, v_omitidos, v_clientes_creados;
END $carga$;

COMMIT;
`;

  // ── 3_verificar.sql (solo lectura, una sola fila) ──────────────────────────
  const verificarSql = `-- 3_verificar.sql (SOLO LECTURA, UNA SOLA FILA) — Verificación posterior a 2_carga.sql
-- Lote: ${lote}
-- Organización objetivo: ${orgId}

WITH proyectos_lote AS (
  SELECT DISTINCT pp.id, pp.folio, pp.nombre, pp.cliente_id, pp.estado
  FROM public.proyectos_pedido pp
  JOIN public.proyecto_eventos pe
    ON pe.proyecto_id = pp.id
   AND pe.organizacion_id = pp.organizacion_id
   AND pe.evento = 'creado'
   AND pe.detalle->>'lote' = ${sqlLiteral(lote)}
  WHERE pp.organizacion_id = ${sqlLiteral(orgId)}::uuid
),
mezclados AS (
  SELECT ot.proyecto_id
  FROM public.ordenes_trabajo ot
  JOIN proyectos_lote pl ON pl.id = ot.proyecto_id
  WHERE ot.organizacion_id = ${sqlLiteral(orgId)}::uuid
  GROUP BY ot.proyecto_id
  HAVING COUNT(DISTINCT COALESCE(ot.cliente_id, '__SIN_CLIENTE__')) > 1
),
folios_dup AS (
  SELECT folio
  FROM public.proyectos_pedido
  WHERE organizacion_id = ${sqlLiteral(orgId)}::uuid
  GROUP BY folio
  HAVING COUNT(*) > 1
)
SELECT
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)}) AS total_lote,
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)} AND ot.etiqueta ILIKE '%POR CONFIRMAR%') AS total_por_confirmar,
  COUNT(*) FILTER (WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)} AND ot.cliente_id IS NULL) AS total_sin_cliente,
  COUNT(DISTINCT ot.cliente_id) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)}
      AND (ot.caracteristicas->'carga_inicial'->>'cliente_creado_en_lote')::boolean = TRUE
  ) AS clientes_creados_en_lote,
  COUNT(*) FILTER (
    WHERE coalesce(ot.caracteristicas->'carga_inicial'->>'lote', '') <> ${sqlLiteral(lote)}
      AND ot.cancelada_el IS NULL
  ) AS ordenes_previas_intactas,
  COUNT(*) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)}
      AND NOT EXISTS (SELECT 1 FROM public.orden_fases ofa WHERE ofa.orden_trabajo_id = ot.id)
  ) AS equipos_sin_fases_debe_ser_0,
  (SELECT COUNT(*) FROM proyectos_lote) AS proyectos_del_lote,
  COUNT(*) FILTER (
    WHERE ot.caracteristicas->'carga_inicial'->>'lote' = ${sqlLiteral(lote)}
      AND ot.proyecto_id IS NULL
  ) AS equipos_del_lote_sin_proyecto_debe_ser_0,
  (SELECT COUNT(*) FROM mezclados) AS proyectos_con_clientes_mezclados_debe_ser_0,
  (SELECT COUNT(*) FROM folios_dup) AS folios_proyecto_duplicados_debe_ser_0,
  (SELECT COUNT(*) FROM proyectos_lote WHERE nombre ILIKE '%POR CONFIRMAR%') AS proyectos_por_confirmar
FROM public.ordenes_trabajo ot
WHERE ot.organizacion_id = ${sqlLiteral(orgId)}::uuid;
`;

  // ── 4_deshacer.sql ─────────────────────────────────────────────────────────
  const deshacerSql = `-- 4_deshacer.sql — Revierte equipos y proyectos del lote que NO tengan actividad posterior ni documentos ligados.
-- Todo equipo o proyecto del lote conservado se lista al final. Nunca toca registros ajenos al lote.
-- Lote: ${lote}
-- Organización objetivo: ${orgId}

BEGIN;

CREATE TEMP TABLE _lote_conservados (
  orden_id UUID,
  renglon INT,
  nomenclatura_id TEXT,
  etiqueta TEXT,
  motivos TEXT
) ON COMMIT DROP;

CREATE TEMP TABLE _proyectos_conservados (
  proyecto_id UUID,
  folio TEXT,
  nombre TEXT,
  estado TEXT,
  motivos TEXT
) ON COMMIT DROP;

DO $deshacer$
DECLARE
  v_org UUID := ${sqlLiteral(orgId)}::uuid;
  v_lote TEXT := ${sqlLiteral(lote)};
  r RECORD;
  p RECORD;
  v_motivos TEXT[];
  v_borrados INT := 0;
  v_conservados INT := 0;
  v_proy_borrados INT := 0;
  v_proy_conservados INT := 0;
  v_clientes_borrados INT := 0;
  v_clientes_candidatos TEXT[] := ARRAY[]::TEXT[];
  v_cli_id TEXT;
BEGIN
  -- 1. Revisar y borrar equipos del lote sin actividad posterior
  FOR r IN
    SELECT
      ot.id,
      ot.nomenclatura_id,
      ot.etiqueta,
      ot.cliente_id,
      ot.created_at,
      ot.cancelada_el,
      (ot.caracteristicas->'carga_inicial'->>'renglon')::int AS renglon,
      coalesce((ot.caracteristicas->'carga_inicial'->>'cliente_creado_en_lote')::boolean, FALSE) AS cliente_creado_en_lote
    FROM public.ordenes_trabajo ot
    WHERE ot.organizacion_id = v_org
      AND ot.caracteristicas->'carga_inicial'->>'lote' = v_lote
    ORDER BY (ot.caracteristicas->'carga_inicial'->>'renglon')::int
  LOOP
    v_motivos := ARRAY[]::TEXT[];

    IF to_regclass('public.orden_despiece_entregas') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.orden_despiece_entregas e WHERE e.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'entregas_almacen');
    END IF;

    IF to_regclass('public.pago_aplicaciones') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.pago_aplicaciones pa WHERE pa.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'cobros_aplicados');
    END IF;

    IF to_regclass('public.equipo_valor_cobranza') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.equipo_valor_cobranza ev WHERE ev.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'valor_cobranza');
    END IF;

    IF to_regclass('public.planes_pago') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.planes_pago pp WHERE pp.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'plan_pagos');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.orden_calidad_inspecciones ci WHERE ci.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'calidad');
    END IF;

    IF to_regclass('public.orden_cambios') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.orden_cambios oc WHERE oc.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'cambios_registrados');
    END IF;

    IF r.cancelada_el IS NOT NULL THEN
      v_motivos := array_append(v_motivos, 'cancelada');
    END IF;

    IF to_regclass('public.plan_tareas') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.plan_tareas pt WHERE pt.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'plan_semanal');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.compras_proveedor cp WHERE cp.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'compras_ligadas');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.proyecto_facturas_cliente fc WHERE fc.orden_trabajo_id = r.id
    ) THEN
      v_motivos := array_append(v_motivos, 'facturas_cliente');
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.historial_fases hf
      WHERE hf.orden_trabajo_id = r.id
        AND (hf.usuario_id IS NOT NULL OR hf.fecha_cambio > r.created_at + interval '1 minute')
    ) THEN
      v_motivos := array_append(v_motivos, 'fases_modificadas_despues');
    END IF;

    IF coalesce(array_length(v_motivos, 1), 0) > 0 THEN
      INSERT INTO _lote_conservados (orden_id, renglon, nomenclatura_id, etiqueta, motivos)
      VALUES (r.id, r.renglon, r.nomenclatura_id, r.etiqueta, array_to_string(v_motivos, ', '));
      v_conservados := v_conservados + 1;
    ELSE
      IF r.cliente_creado_en_lote AND r.cliente_id IS NOT NULL THEN
        v_clientes_candidatos := array_append(v_clientes_candidatos, r.cliente_id);
      END IF;
      DELETE FROM public.ordenes_trabajo WHERE id = r.id AND organizacion_id = v_org;
      v_borrados := v_borrados + 1;
    END IF;
  END LOOP;

  -- 2. Revisar y borrar proyectos DEL LOTE que queden sin equipos y sin documentos ligados ni fusiones
  FOR p IN
    SELECT DISTINCT pp.id, pp.folio, pp.nombre, pp.estado, pp.fusionado_en
    FROM public.proyectos_pedido pp
    JOIN public.proyecto_eventos pe
      ON pe.proyecto_id = pp.id
     AND pe.organizacion_id = pp.organizacion_id
     AND pe.evento = 'creado'
     AND pe.detalle->>'lote' = v_lote
    WHERE pp.organizacion_id = v_org
    ORDER BY pp.folio
  LOOP
    v_motivos := ARRAY[]::TEXT[];

    IF EXISTS (SELECT 1 FROM public.ordenes_trabajo ot WHERE ot.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'conserva_equipos');
    END IF;

    IF EXISTS (SELECT 1 FROM public.cotizaciones c WHERE c.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_cotizaciones');
    END IF;

    IF EXISTS (SELECT 1 FROM public.compras_proveedor cp WHERE cp.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_compras');
    END IF;

    IF EXISTS (SELECT 1 FROM public.facturas_proveedor fp WHERE fp.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_facturas_proveedor');
    END IF;

    IF EXISTS (SELECT 1 FROM public.proyecto_facturas_cliente fc WHERE fc.proyecto_id = p.id) THEN
      v_motivos := array_append(v_motivos, 'tiene_facturas_cliente');
    END IF;

    IF p.estado = 'fusionado' OR p.fusionado_en IS NOT NULL THEN
      v_motivos := array_append(v_motivos, 'fusionado');
    END IF;

    IF EXISTS (SELECT 1 FROM public.proyectos_pedido otro WHERE otro.fusionado_en = p.id) THEN
      v_motivos := array_append(v_motivos, 'recibio_fusion');
    END IF;

    IF coalesce(array_length(v_motivos, 1), 0) > 0 THEN
      INSERT INTO _proyectos_conservados (proyecto_id, folio, nombre, estado, motivos)
      VALUES (p.id, p.folio, p.nombre, p.estado, array_to_string(v_motivos, ', '));
      v_proy_conservados := v_proy_conservados + 1;
    ELSE
      DELETE FROM public.proyecto_eventos WHERE proyecto_id = p.id AND organizacion_id = v_org;
      DELETE FROM public.proyectos_pedido WHERE id = p.id AND organizacion_id = v_org;
      v_proy_borrados := v_proy_borrados + 1;
    END IF;
  END LOOP;

  -- 3. Limpiar clientes creados por este lote únicamente si ya no tienen órdenes, proyectos, cotizaciones ni presupuestos
  FOR v_cli_id IN SELECT DISTINCT unnest(v_clientes_candidatos)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.ordenes_trabajo WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.proyectos_pedido WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.cotizaciones WHERE cliente_id = v_cli_id)
       AND NOT EXISTS (SELECT 1 FROM public.presupuestos WHERE cliente_id = v_cli_id)
    THEN
      DELETE FROM public.clientes WHERE id = v_cli_id AND organizacion_id = v_org;
      v_clientes_borrados := v_clientes_borrados + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'Deshacer lote %: % equipos borrados (% conservados), % proyectos borrados (% conservados), % clientes limpiados.',
    v_lote, v_borrados, v_conservados, v_proy_borrados, v_proy_conservados, v_clientes_borrados;
END $deshacer$;

-- Listar equipos conservados (0 filas si todos se pudieron revertir)
SELECT * FROM _lote_conservados ORDER BY renglon;

-- Listar proyectos conservados (0 filas si todos los del lote se pudieron revertir)
SELECT * FROM _proyectos_conservados ORDER BY folio;

COMMIT;
`;

  return {
    clientesParecidosSql,
    antesSql,
    cargaSql,
    verificarSql,
    deshacerSql,
    proyectos,
    resumen: {
      totalEquipos: equipos.length,
      totalProyectos: proyectos.length,
      proyectosMultiEquipo: proyectos.filter((p) => p.equipos.length > 1).length,
      proyectosPorConfirmar: proyectosPorConfirmarCount,
      porConfirmar: equipos.filter((e) => e.porConfirmar).length,
      sinCliente: equipos.filter((e) => !e.clienteNorm).length,
      clientesUnicos: clientesUnicos.length,
    },
  };
}

function ejecutarCLI() {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };

  const repoRoot = path.resolve(__dirname, '..');
  const excelDefault = path.join(repoRoot, 'COORDINACION', 'CARGA_EQUIPOS_2026-11-26', 'PROPUESTA_CARGA_2026-11-26.xlsx');
  const outDefault = path.join(repoRoot, 'COORDINACION', 'SQL_PARA_LUIS', '2026-11-28-CARGA');
  const excelOutDefault = path.join(repoRoot, 'COORDINACION', 'CARGA_EQUIPOS_2026-11-26', 'PROYECTOS_PROPUESTOS_2026-12-03.xlsx');

  const excelPath = getArg('--excel', excelDefault);
  const outDir = getArg('--out', outDefault);
  const excelOutPath = getArg('--excel-out', excelOutDefault);
  const orgId = getArg('--org-id', ORG_DEFAULT);
  const lote = getArg('--lote', LOTE_DEFAULT);

  const XLSX = require('xlsx');
  const wb = XLSX.readFile(excelPath);
  const ws = wb.Sheets['Carga'];
  if (!ws) {
    throw new Error(`No se encontró la hoja "Carga" en ${excelPath}`);
  }
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
  const { equipos, noCargados, reporteFasesNoEmpatadas } = parsearHojaCarga(rows);
  const proyectos = agruparEquiposEnProyectos(equipos);
  const { clientesParecidosSql, antesSql, cargaSql, verificarSql, deshacerSql, resumen } = generarArchivosSQL(equipos, {
    orgId,
    lote,
    proyectos,
  });

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, '0_clientes_parecidos.sql'), clientesParecidosSql, 'utf8');
  fs.writeFileSync(path.join(outDir, '1_antes.sql'), antesSql, 'utf8');
  fs.writeFileSync(path.join(outDir, '2_carga.sql'), cargaSql, 'utf8');
  fs.writeFileSync(path.join(outDir, '3_verificar.sql'), verificarSql, 'utf8');
  fs.writeFileSync(path.join(outDir, '4_deshacer.sql'), deshacerSql, 'utf8');

  if (excelOutPath && excelOutPath !== 'none') {
    generarExcelProyectosPropuestos(equipos, proyectos, excelOutPath);
    console.log(`Excel de proyectos propuestos escrito en: ${excelOutPath}`);
  }

  console.log(`Generados 5 scripts en: ${outDir}`);
  console.log(
    `Equipos: ${resumen.totalEquipos} | Proyectos: ${resumen.totalProyectos} (multi-equipo: ${resumen.proyectosMultiEquipo}, POR CONFIRMAR: ${resumen.proyectosPorConfirmar}) | No cargados: ${noCargados.length} | Sin cliente: ${resumen.sinCliente} | Clientes únicos: ${resumen.clientesUnicos}`
  );
  if (reporteFasesNoEmpatadas.length > 0) {
    console.log('\nFases del plan 19-nov que NO empataron con la línea del tablero:');
    for (const item of reporteFasesNoEmpatadas) {
      console.log(`  Renglón #${item.renglon} (${item.linea}) ${item.etiqueta}:`);
      for (const f of item.fases) {
        console.log(`    - ${f.raw} [${f.motivo}]`);
      }
    }
  }
}

if (require.main === module) {
  ejecutarCLI();
}

module.exports = {
  CATALOGO_FASES,
  ORG_DEFAULT,
  LOTE_DEFAULT,
  normalizarTexto,
  normalizarFaseNombre,
  resolverLineaYTipo,
  construirEtiqueta,
  extraerEtiquetaBase,
  extraerNombreCliente,
  reemplazarClienteEnEtiqueta,
  detectarParecidoNombres,
  parsearFechaPedido,
  parsearFasesPlan,
  calcularIniciales,
  parsearHojaCarga,
  agruparEquiposEnProyectos,
  generarExcelProyectosPropuestos,
  extraerClientesUnicos,
  generarArchivosSQL,
};

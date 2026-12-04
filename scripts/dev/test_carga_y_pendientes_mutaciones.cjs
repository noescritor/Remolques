/**
 * Pruebas unitarias + diferenciales + mutaciones para:
 *  A) scripts/generar_carga_equipos.cjs (generador SQL de carga inicial)
 *  B) supabase/functions/make-server-feea4382/motor/pendientes_completar.ts
 *  C) supabase/functions/make-server-feea4382/index.ts (ruta GET /pendientes-completar)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '../..');
const GEN_PATH = path.join(REPO, 'scripts', 'generar_carga_equipos.cjs');
const PEND_MOTOR = path.join(REPO, 'supabase/functions/make-server-feea4382/motor/pendientes_completar.ts');
const PEND_TEST = path.join(REPO, 'supabase/functions/make-server-feea4382/motor/pendientes_completar.test.ts');
const INDEX_PATH = path.join(REPO, 'supabase/functions/make-server-feea4382/index.ts');
const PEND_RUTAS_TEST = path.join(REPO, 'supabase/functions/make-server-feea4382/pendientes_completar_rutas.test.ts');

function correrPruebasGenerador() {
  // Cargar módulo fresco (sin caché de require)
  delete require.cache[require.resolve(GEN_PATH)];
  const gen = require(GEN_PATH);

  // 1. Regla 1: solo ¿Se carga? = Sí
  const parsed = gen.parsearHojaCarga([
    { '#': 1, '¿Se carga?': 'Sí', Marca: '', Tipo: 'Plataforma', 'Nombre en el sistema': 'CLIENTE UNO #1', Medida: '40FT', 'Fecha de pedido': 46062, 'Estado inicial': 'Pendiente', 'Fases (plan 19-nov)': '', 'Material faltante': '', 'Por qué': '' },
    { '#': 2, '¿Se carga?': 'No', Marca: '', Tipo: 'Volteo', 'Nombre en el sistema': 'NO CARGAR', Medida: '', 'Fecha de pedido': '', 'Estado inicial': 'Pendiente', 'Fases (plan 19-nov)': '', 'Material faltante': '', 'Por qué': '' },
  ]);
  assert.strictEqual(parsed.equipos.length, 1);
  assert.strictEqual(parsed.noCargados.length, 1);

  // 2. Regla 3: Jaulas en plataforma con palabra JAULA
  const jaula = gen.resolverLineaYTipo('Jaula');
  assert.strictEqual(jaula.linea, 'plataforma');
  assert.strictEqual(jaula.tipo_equipo, '01');
  assert.strictEqual(jaula.esJaula, true);
  const etJaula = gen.construirEtiqueta('JUAN PEREZ #1', 'POR CONFIRMAR', true);
  assert.strictEqual(etJaula.etiqueta, 'JAULA · JUAN PEREZ #1 · POR CONFIRMAR');

  // 3. Regla 3: Tráilas de inventario propio sin cliente
  assert.strictEqual(gen.extraerNombreCliente('Tráila', 'Traila A-01 Rojo de 3 Ton. · POR CONFIRMAR'), null);
  assert.strictEqual(gen.extraerNombreCliente('Tráila', 'Traila para caballos Rojo · POR CONFIRMAR'), null);
  assert.strictEqual(gen.extraerNombreCliente('Plataforma', 'Stock #1 · POR CONFIRMAR'), null);
  assert.strictEqual(
    gen.extraerNombreCliente('Plataforma', 'ALFREDO SANCHEZ (ALFREDO SANCHEZ (Blanca 3 Ejes.))'),
    'ALFREDO SANCHEZ'
  );

  // 4. Regla 4: Fechas seriales y MM/DD/YY
  assert.strictEqual(gen.parsearFechaPedido(46062), '2026-02-09');
  assert.strictEqual(gen.parsearFechaPedido('10/26/26'), '2026-10-26');
  assert.strictEqual(gen.parsearFechaPedido(''), null);

  // 5. Regla 5: Fases empatadas vs no empatadas (nunca adivinar)
  const fOk = gen.parsearFasesPlan(
    'Fase V suspensión, ejes y patines: incompleto; Fase VII montado de tina: 02/11 | Tina: Fase IX ensamble de puerta y plafonera: 11/11',
    'gondola'
  );
  assert.strictEqual(fOk.empatadas.length, 3);
  assert.strictEqual(fOk.noEmpatadas.length, 0);
  assert.strictEqual(fOk.empatadas[0].estado, 'incompleta');
  assert.strictEqual(fOk.empatadas[1].estado, 'terminada');
  assert.strictEqual(fOk.empatadas[1].fecha_propuesta, '2026-11-02');
  assert.strictEqual(fOk.empatadas[2].grupo, 'tina');
  assert.strictEqual(fOk.empatadas[2].orden, 9);

  // Fases de traila en línea plataforma NO deben empatar
  const fBad = gen.parsearFasesPlan('Fase I armado de cuadro: 03/11; Fase VII acabados: proceso', 'plataforma');
  assert.strictEqual(fBad.empatadas.length, 0);
  assert.strictEqual(fBad.noEmpatadas.length, 2);

  // 6. Prueba diferencial de iniciales contra lógica de crearOrdenManualMotor
  assert.strictEqual(gen.calcularIniciales(null), 'INV');
  assert.strictEqual(gen.calcularIniciales('GERMAIN RAMIREZ SALAZAR'), 'GRS');
  assert.strictEqual(gen.calcularIniciales('BRAYCA'), 'BRA');

  // 7. SQL generado contiene idempotencia por lote+renglon y transacción única
  const sqls = gen.generarArchivosSQL(parsed.equipos);
  assert.ok(sqls.cargaSql.includes('BEGIN;') && sqls.cargaSql.includes('COMMIT;'));
  assert.ok(sqls.cargaSql.includes("caracteristicas->'carga_inicial'->>'lote' = v_lote"));
  assert.ok(sqls.deshacerSql.includes('orden_despiece_entregas'));
  assert.ok(sqls.deshacerSql.includes('pago_aplicaciones'));
  assert.ok(sqls.deshacerSql.includes('orden_calidad_inspecciones'));
}

const MUTACIONES_GEN = [
  {
    id: 'G1_ignorar_se_carga',
    desc: 'Cargar también renglones con ¿Se carga? = No',
    buscar: "if (seCarga !== 'SI') {",
    reemplazar: 'if (false) {',
  },
  {
    id: 'G2_jaula_sin_plataforma',
    desc: 'No asignar jaula a línea plataforma',
    buscar: "if (norm === 'JAULA') return { linea: 'plataforma', tipo_equipo: '01', esJaula: true };",
    reemplazar: "if (norm === 'JAULA') return { linea: 'traila', tipo_equipo: '09', esJaula: false };",
  },
  {
    id: 'G3_traila_propia_con_cliente',
    desc: 'No dejar Tráilas A-01..A-06 como inventario propio sin cliente',
    buscar: "if (/^Traila\\s+(A-\\d+|para\\s+caballos)/i.test(s)) return null;",
    reemplazar: "if (false) return null;",
  },
  {
    id: 'G4_no_agregar_por_confirmar',
    desc: 'Omitir sufijo · POR CONFIRMAR en construirEtiqueta',
    buscar: "if (esPorConfirmar && !/·\\s*POR\\s+CONFIRMAR\\s*$/i.test(etiqueta)) {",
    reemplazar: 'if (false) {',
  },
  {
    id: 'G5_sin_fecha_mmddyy',
    desc: 'Romper parseo de fecha MM/DD/YY (renglón 77)',
    buscar: 'const us = /^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{2,4})$/.exec(s);',
    reemplazar: 'const us = null;',
  },
  {
    id: 'G6_adivinar_fase_por_orden',
    desc: 'Empatar fase solo por número de orden ignorando el nombre (adivinando)',
    buscar: 'if (catNorm === nombrePlanNorm) return true;',
    reemplazar: 'return true;',
  },
  {
    id: 'G7_sin_idempotencia_lote',
    desc: 'Quitar chequeo de idempotencia lote+renglón en 2_carga.sql',
    buscar: "AND caracteristicas->'carga_inicial'->>'lote' = v_lote",
    reemplazar: 'AND FALSE',
  },
];

const MUTACIONES_PEND_MOTOR = [
  {
    id: 'P1_incluir_cancelados_query',
    desc: 'Quitar filtro .is("cancelada_el", null) en consulta de ordenes_trabajo',
    buscar: `.eq("organizacion_id", orgId)
      .is("cancelada_el", null)`,
    reemplazar: `.eq("organizacion_id", orgId)`,
  },
  {
    id: 'P2_cortar_paginacion_1000',
    desc: 'Cortar leerTodasLasPaginas en la primera página (pierde >1000)',
    buscar: 'if (lote.length < pageSize) {\n      break;\n    }',
    reemplazar: 'break;',
  },
  {
    id: 'P3_ocultar_error_consulta',
    desc: 'Tragar error en leerTodasLasPaginas devolviendo vacío',
    buscar: 'if (error) {\n      throw error;\n    }',
    reemplazar: 'if (error) { return []; }',
  },
  {
    id: 'P4_quitar_marca_roto',
    desc: 'No quitar · POR CONFIRMAR en quitarMarcaPorConfirmar',
    buscar: '.replace(/\\s*·?\\s*POR\\s+CONFIRMAR\\s*$/i, "")',
    reemplazar: '',
  },
];

const MUTACIONES_PEND_INDEX = [
  {
    id: 'PI1_ruta_oculta_error_como_vacio',
    desc: 'Devolver 200 vacío en GET /pendientes-completar cuando falla BD',
    buscar: 'return c.json(\n      { error: error?.message || "No se pudieron consultar los pendientes por completar." },\n      500\n    );',
    reemplazar: 'return c.json({ contadores: {}, secciones: {} }, 200);',
  },
];

function correrDeno(testFile, flags) {
  const res = spawnSync('deno', ['test', ...flags, testFile], { encoding: 'utf8' });
  return res.status === 0;
}

function ejecutarMutaciones(nombre, targetFile, mutaciones, runner) {
  console.log(`\n=== ${nombre} ===`);
  const original = fs.readFileSync(targetFile, 'utf8');
  let muertas = 0;
  const vivas = [];

  try {
    if (!runner()) {
      console.error(`La suite base de ${nombre} no pasó antes de mutar.`);
      process.exit(1);
    }

    for (const m of mutaciones) {
      const norm = original.replace(/\r\n/g, '\n');
      if (!norm.includes(m.buscar)) {
        console.error(`[ERROR] Patrón no encontrado para ${m.id}`);
        process.exit(1);
      }
      fs.writeFileSync(targetFile, norm.replace(m.buscar, m.reemplazar), 'utf8');
      let paso = false;
      try {
        paso = runner();
      } catch {
        paso = false;
      }
      if (!paso) {
        muertas++;
        console.log(`[MUERTA] ${m.id} — ${m.desc}`);
      } else {
        vivas.push(m.id);
        console.log(`[VIVA]   ${m.id} — ${m.desc}`);
      }
    }
  } finally {
    fs.writeFileSync(targetFile, original, 'utf8');
  }

  console.log(`Subtotal ${nombre}: ${muertas}/${mutaciones.length} muertas, ${vivas.length} vivas.`);
  return { muertas, total: mutaciones.length, vivas };
}

const r1 = ejecutarMutaciones('Generador SQL (scripts/generar_carga_equipos.cjs)', GEN_PATH, MUTACIONES_GEN, () => {
  correrPruebasGenerador();
  return true;
});

const r2 = ejecutarMutaciones('Motor Pendientes (motor/pendientes_completar.ts)', PEND_MOTOR, MUTACIONES_PEND_MOTOR, () =>
  correrDeno(PEND_TEST, ['--allow-read', '--no-check'])
);

const r3 = ejecutarMutaciones('Ruta Pendientes (index.ts)', INDEX_PATH, MUTACIONES_PEND_INDEX, () =>
  correrDeno(PEND_RUTAS_TEST, ['--allow-read', '--allow-env', '--allow-net', '--no-check'])
);

const totalMuertas = r1.muertas + r2.muertas + r3.muertas;
const total = r1.total + r2.total + r3.total;
const totalVivas = r1.vivas.length + r2.vivas.length + r3.vivas.length;
console.log(`\nResumen global mutaciones: ${totalMuertas}/${total} muertas, ${totalVivas} vivas.`);
if (totalVivas > 0) process.exit(1);

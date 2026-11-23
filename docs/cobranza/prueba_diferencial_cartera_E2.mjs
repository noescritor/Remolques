// Prueba diferencial obligatoria E2: compara v_cartera_cotizacion (SQL) contra
// repartirSaldoEnTresPartes (TypeScript) sobre 350 escenarios aleatorios en Postgres real.
// Uso: PGDATABASE=test_cobranza_e2 PGPORT=54331 PGUSER=tester node docs/cobranza/prueba_diferencial_cartera_E2.mjs
import pg from 'pg';

const { Client } = pg;

function redondear2(n) {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

function diferenciaDiasIso(a, b) {
  const [y1, m1, d1] = a.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = b.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}

function bucketAntiguedad(dias) {
  if (dias <= 0) return 'por_vencer';
  if (dias <= 30) return '1_30';
  if (dias <= 60) return '31_60';
  if (dias <= 90) return '61_90';
  return '91_mas';
}

function repartirSaldoEnTresPartes(saldoRaw, parcialidadesPendientes, hoy) {
  const saldo = redondear2(Math.max(0, Number(saldoRaw) || 0));
  const activas = parcialidadesPendientes
    .filter((p) => redondear2(Number(p.monto_pendiente) || 0) > 0.005)
    .map((p) => ({
      ...p,
      fecha_vencimiento: String(p.fecha_vencimiento).slice(0, 10),
      monto_pendiente: redondear2(Number(p.monto_pendiente) || 0),
    }))
    .sort((a, b) => {
      if (a.fecha_vencimiento !== b.fecha_vencimiento) {
        return a.fecha_vencimiento < b.fecha_vencimiento ? -1 : 1;
      }
      if (a.numero !== b.numero) return a.numero - b.numero;
      return String(a.parcialidad_id).localeCompare(String(b.parcialidad_id));
    });

  let sumaPlan = 0;
  let acumPrevio = 0;
  let vencido = 0;
  let por_vencer = 0;
  let bucket_1_30 = 0;
  let bucket_31_60 = 0;
  let bucket_61_90 = 0;
  let bucket_91_mas = 0;

  for (const p of activas) {
    sumaPlan = redondear2(sumaPlan + p.monto_pendiente);
    const efectivo = redondear2(Math.min(p.monto_pendiente, Math.max(0, saldo - acumPrevio)));
    acumPrevio = redondear2(acumPrevio + p.monto_pendiente);
    if (efectivo <= 0.005) continue;
    const dias = diferenciaDiasIso(hoy, p.fecha_vencimiento);
    const bucket = bucketAntiguedad(dias);
    if (dias > 0) {
      vencido = redondear2(vencido + efectivo);
      if (bucket === '1_30') bucket_1_30 = redondear2(bucket_1_30 + efectivo);
      else if (bucket === '31_60') bucket_31_60 = redondear2(bucket_31_60 + efectivo);
      else if (bucket === '61_90') bucket_61_90 = redondear2(bucket_61_90 + efectivo);
      else bucket_91_mas = redondear2(bucket_91_mas + efectivo);
    } else {
      por_vencer = redondear2(por_vencer + efectivo);
    }
  }
  const sin_fecha = redondear2(Math.max(0, saldo - vencido - por_vencer));
  return {
    saldo,
    vencido,
    por_vencer,
    sin_fecha,
    bucket_1_30,
    bucket_31_60,
    bucket_61_90,
    bucket_91_mas,
    anomalia_plan_excede_saldo: sumaPlan > saldo + 0.005,
  };
}

async function main() {
  const client = new Client({
    host: process.env.PGHOST || '127.0.0.1',
    port: Number(process.env.PGPORT || 54331),
    user: process.env.PGUSER || 'tester',
    password: process.env.PGPASSWORD || 'tester',
    database: process.env.PGDATABASE || 'test_cobranza_e2',
  });
  await client.connect();

  let seed = 20261123;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const ESCENARIOS = 350;
  let divergencias = 0;

  try {
    await client.query('BEGIN');
    const orgId = '00000000-0000-0000-0000-000000000001';
    const { rows: hoyRows } = await client.query("SELECT ((NOW() AT TIME ZONE 'America/Mexico_City')::date)::text AS hoy");
    const hoy = hoyRows[0].hoy;

    const cliId = 'cli-diff-e2';
    await client.query(
      "INSERT INTO clientes (id, organizacion_id, nombre_razon_social) VALUES ($1, $2, 'Cliente Diff E2') ON CONFLICT DO NOTHING",
      [cliId, orgId],
    );

    const cotIds = [];
    for (let i = 0; i < ESCENARIOS; i++) {
      const cotId = `cot-diff-e2-${i}`;
      cotIds.push(cotId);
      const total = redondear2(10000 + rand() * 190000);
      await client.query(
        "INSERT INTO cotizaciones (id, organizacion_id, folio, cliente_id, total, estado, fecha) VALUES ($1, $2, $3, $4, $5, 'Aprobada', $6::date)",
        [cotId, orgId, `DIFF-${i}`, cliId, total, hoy],
      );

      // 0 a 2 pagos vigentes (dejando saldo > 0 en la mayoria)
      const numPagos = Math.floor(rand() * 3);
      let cobrado = 0;
      for (let p = 0; p < numPagos; p++) {
        const m = redondear2(rand() * (total * 0.45) + 100);
        if (cobrado + m < total - 10) {
          cobrado = redondear2(cobrado + m);
          await client.query(
            "INSERT INTO pagos (id, organizacion_id, cotizacion_id, tipo_pago, monto, fecha, estado) VALUES (gen_random_uuid()::text, $1, $2, 'Transferencia', $3, $4::date, 'vigente')",
            [orgId, cotId, m, hoy],
          );
        }
      }

      // Plan de cotización (75% de escenarios)
      if (rand() < 0.75) {
        const nParcs = 1 + Math.floor(rand() * 5);
        const { rows: plRows } = await client.query(
          "INSERT INTO planes_pago (organizacion_id, cotizacion_id, nombre, activo) VALUES ($1, $2, 'Plan Cot', true) RETURNING id",
          [orgId, cotId],
        );
        const planId = plRows[0].id;
        let rem = total;
        for (let k = 1; k <= nParcs; k++) {
          const m = k === nParcs ? redondear2(Math.max(1, rem * (0.5 + rand() * 0.5))) : redondear2(Math.max(1, (rem / (nParcs - k + 1)) * (0.5 + rand() * 0.5)));
          rem = Math.max(1, redondear2(rem - m));
          const offset = Math.floor(rand() * 160) - 110;
          await client.query(
            "INSERT INTO plan_pagos_parcialidades (organizacion_id, plan_id, numero, fecha_vencimiento, monto) VALUES ($1, $2, $3, ($4::date + $5::int), $6)",
            [orgId, planId, k, hoy, offset, m],
          );
        }
      }

      // Plan por equipo adicional en 25% de escenarios para forzar convivencia/anomalía
      if (rand() < 0.25) {
        const { rows: ordRows } = await client.query(
          "INSERT INTO ordenes_trabajo (organizacion_id, cotizacion_id, cliente_id, nomenclatura_id, modelo, tipo_equipo, estado, origen) VALUES ($1, $2, $3, $4, 'Plana', 'Plana', 'Pendiente', 'cotizacion') RETURNING id",
          [orgId, cotId, cliId, `EQ-DIFF-${i}`],
        );
        const { rows: plRows } = await client.query(
          "INSERT INTO planes_pago (organizacion_id, cotizacion_id, orden_trabajo_id, nombre, activo) VALUES ($1, $2, $3, 'Plan Eq', true) RETURNING id",
          [orgId, cotId, ordRows[0].id],
        );
        const offset = Math.floor(rand() * 120) - 80;
        await client.query(
          "INSERT INTO plan_pagos_parcialidades (organizacion_id, plan_id, numero, fecha_vencimiento, monto) VALUES ($1, $2, 1, ($3::date + $4::int), $5)",
          [orgId, plRows[0].id, hoy, offset, redondear2(total * 0.6)],
        );
      }
    }

    const { rows: sqlRows } = await client.query(
      'SELECT * FROM v_cartera_cotizacion WHERE cotizacion_id = ANY($1::text[])',
      [cotIds],
    );
    const { rows: parcRows } = await client.query(
      'SELECT parcialidad_id, cotizacion_id, numero, fecha_vencimiento::text AS fecha_vencimiento, monto_pendiente FROM v_cartera_parcialidades WHERE cotizacion_id = ANY($1::text[])',
      [cotIds],
    );

    const parcsPorCot = new Map();
    for (const pr of parcRows) {
      const arr = parcsPorCot.get(pr.cotizacion_id) || [];
      arr.push(pr);
      parcsPorCot.set(pr.cotizacion_id, arr);
    }

    for (const row of sqlRows) {
      const expected = repartirSaldoEnTresPartes(Number(row.saldo), parcsPorCot.get(row.cotizacion_id) || [], hoy);
      const campos = ['vencido', 'por_vencer', 'sin_fecha', 'bucket_1_30', 'bucket_31_60', 'bucket_61_90', 'bucket_91_mas'];
      for (const c of campos) {
        if (Math.abs(Number(row[c]) - expected[c]) > 0.01) {
          console.error('DIVERGENCIA', row.cotizacion_id, c, 'SQL=', row[c], 'TS=', expected[c]);
          divergencias++;
        }
      }
      if (Boolean(row.anomalia_plan_excede_saldo) !== expected.anomalia_plan_excede_saldo) {
        console.error('DIVERGENCIA anomalia', row.cotizacion_id, 'SQL=', row.anomalia_plan_excede_saldo, 'TS=', expected.anomalia_plan_excede_saldo);
        divergencias++;
      }
      const sumaInv = redondear2(Number(row.vencido) + Number(row.por_vencer) + Number(row.sin_fecha));
      if (Math.abs(sumaInv - Number(row.saldo)) > 0.01) {
        console.error('INVARIANTE ROTO', row.cotizacion_id, sumaInv, row.saldo);
        divergencias++;
      }
    }

    console.log(`DIFERENCIAL_CARTERA_E2: escenarios=${sqlRows.length}, parcialidades=${parcRows.length}, divergencias=${divergencias}`);
    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }
  process.exit(divergencias > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

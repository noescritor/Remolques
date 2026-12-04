// Oráculo independiente de Bloque E2 (basado en arnes_revision_e2/oraculo.mjs):
// parte de datos crudos (cotizaciones, órdenes activas/canceladas, pagos, aplicaciones, planes)
// y calcula cartera sin usar vistas de E1/E2 ni funciones del motor.
// Compara contra v_cartera_cotizacion y v_cartera_parcialidades en Postgres real.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pg = require('pg');
const { Client } = pg;

const N = Number(process.env.N || 300);
let seed = Number(process.env.SEED || 777001);
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const cents = (n) => Math.round(n);
const m = (c) => (c / 100).toFixed(2);

const OFFSETS = [-200, -120, -91, -90, -89, -61, -60, -59, -31, -30, -29, -2, -1, 0, 1, 2, 7, 45, 120];
const ESTADOS = ['Aprobada', 'Aprobada', 'Aprobada', 'Aprobada', 'Pagada', 'Enviada', 'Borrador'];

const client = new Client({
  host: process.env.PGHOST || '127.0.0.1',
  port: Number(process.env.PGPORT || 54331),
  user: process.env.PGUSER || 'tester',
  password: process.env.PGPASSWORD || 'tester',
  database: process.env.PGDATABASE || 'rev_e2_r2',
});

(async () => {
  await client.connect();
  await client.query('BEGIN');
  const org = '00000000-0000-0000-0000-0000000000aa';
  await client.query("INSERT INTO organizaciones (id, nombre) VALUES ($1,'Org Oraculo') ON CONFLICT DO NOTHING", [org]).catch(async () => {
    await client.query('ROLLBACK');
    throw new Error('no pude crear organizacion');
  });
  const { rows: [{ hoy }] } = await client.query("select ((now() at time zone 'America/Mexico_City')::date)::text hoy");
  const hoyMs = Date.parse(hoy + 'T00:00:00Z');
  const dias = (f) => Math.round((hoyMs - Date.parse(f + 'T00:00:00Z')) / 86400000);
  const sumDate = (off) => new Date(hoyMs + off * 86400000).toISOString().slice(0, 10);

  const model = [];
  for (let c = 0; c < 3; c++) {
    await client.query(
      "INSERT INTO clientes (id, organizacion_id, nombre_razon_social) VALUES ($1,$2,$3)",
      [`cli-or-${c}`, org, `Cli ${c}`],
    );
  }

  for (let i = 0; i < N; i++) {
    const cotId = `cot-or-${i}`;
    // 3% de cotizaciones sin cliente (O5: deben quedar fuera de v_cartera_cotizacion)
    const cli = rnd() < 0.03 ? null : `cli-or-${ri(0, 2)}`;
    const estado = pick(ESTADOS);
    const total = ri(100000, 20000000) + (rnd() < 0.3 ? 0 : ri(0, 99));
    await client.query(
      "INSERT INTO cotizaciones (id, organizacion_id, folio, cliente_id, total, estado, fecha) VALUES ($1,$2,$3,$4,$5,$6,$7::date)",
      [cotId, org, `OR-${i}`, cli, m(total), estado, hoy],
    );
    const nOrd = cli ? pick([0, 1, 1, 1, 2, 3]) : 0;
    const ords = [];
    for (let o = 0; o < nOrd; o++) {
      const cancelada = rnd() < 0.12;
      const { rows } = await client.query(
        "INSERT INTO ordenes_trabajo (organizacion_id, cotizacion_id, cliente_id, nomenclatura_id, modelo, tipo_equipo, estado, origen, cancelada_el) VALUES ($1,$2,$3,$4,'Plana','Plana','Pendiente','cotizacion',$5) RETURNING id",
        [org, cotId, cli, `EQ-OR-${i}-${o}`, cancelada ? new Date().toISOString() : null],
      );
      ords.push({ id: rows[0].id, cancelada });
    }
    const ordsActivas = ords.filter((o) => !o.cancelada);

    // pagos
    const pagos = [];
    const nPag = pick([0, 0, 1, 1, 2, 3, 4]);
    for (let p = 0; p < nPag; p++) {
      const monto = rnd() < 0.08 ? total : Math.max(100, cents(rnd() * total * 0.5));
      const vigente = rnd() < 0.8;
      const { rows } = await client.query(
        "INSERT INTO pagos (id, organizacion_id, cotizacion_id, tipo_pago, monto, fecha, estado) VALUES (gen_random_uuid()::text,$1,$2,'Transferencia',$3,$4::date,$5) RETURNING id",
        [org, cotId, m(monto), hoy, vigente ? 'vigente' : 'anulado'],
      );
      const apl = [];
      if (ordsActivas.length && rnd() < 0.5) {
        let resto = monto;
        for (const o of ordsActivas) {
          if (rnd() < 0.6 && resto > 100) {
            const a = Math.max(100, cents(rnd() * resto * 0.7));
            if (a <= resto) {
              resto -= a;
              apl.push({ oid: o.id, monto: a });
              await client.query(
                "INSERT INTO pago_aplicaciones (organizacion_id, pago_id, orden_trabajo_id, monto) VALUES ($1,$2,$3,$4)",
                [org, rows[0].id, o.id, m(a)],
              );
            }
          }
        }
      }
      pagos.push({ id: rows[0].id, monto, vigente, apl });
    }

    // planes
    const planes = [];
    const crearPlan = async (oid, cancelada, activo) => {
      const { rows } = await client.query(
        "INSERT INTO planes_pago (organizacion_id, cotizacion_id, orden_trabajo_id, nombre, activo) VALUES ($1,$2,$3,'P',$4) RETURNING id",
        [org, cotId, oid, activo],
      );
      const nP = ri(1, 5);
      const parcs = [];
      for (let k = 1; k <= nP; k++) {
        const monto = Math.max(100, cents(total * (0.05 + rnd() * 0.5)));
        const off = pick(OFFSETS);
        const f = sumDate(off);
        const { rows: pr } = await client.query(
          "INSERT INTO plan_pagos_parcialidades (organizacion_id, plan_id, numero, fecha_vencimiento, monto) VALUES ($1,$2,$3,$4::date,$5) RETURNING id",
          [org, rows[0].id, k, f, m(monto)],
        );
        parcs.push({ id: pr[0].id, numero: k, fecha: f, monto });
      }
      planes.push({ oid, cancelada, activo, parcs });
    };
    if (rnd() < 0.7) await crearPlan(null, false, true);
    else if (rnd() < 0.3) await crearPlan(null, false, false);
    if (rnd() < 0.3) await crearPlan(null, false, false);
    for (const o of ords) if (rnd() < 0.35) await crearPlan(o.id, o.cancelada, true);
    model.push({ cotId, estado, total, ordsActivas, pagos, planes, cli });
  }

  // ---------- Oráculo ----------
  const exp = new Map();
  const expParc = new Map();
  for (const c of model) {
    if (!c.cli) continue; // O5: cliente_id IS NULL excluido de v_cartera_cotizacion
    if (c.estado !== 'Aprobada' && c.estado !== 'Pagada') continue;
    const cobrado = c.pagos.filter((p) => p.vigente).reduce((s, p) => s + p.monto, 0);
    const saldo = Math.max(0, c.total - cobrado);
    if (saldo <= 0) continue;

    const sinAsignarTotal = c.pagos
      .filter((p) => p.vigente)
      .reduce((s, p) => s + (p.monto - p.apl.reduce((a, x) => a + x.monto, 0)), 0);
    const cobEq = (oid) => {
      const ap = c.pagos
        .filter((p) => p.vigente)
        .reduce((s, p) => s + p.apl.filter((x) => x.oid === oid).reduce((a, x) => a + x.monto, 0), 0);
      return ap + (c.ordsActivas.length === 1 ? sinAsignarTotal : 0);
    };

    const pend = [];
    for (const pl of c.planes) {
      if (!pl.activo) continue;
      if (pl.oid !== null && pl.cancelada) continue; // 20261127_01: planes de equipo cancelado excluidos
      const totalCob = pl.oid === null ? cobrado : cobEq(pl.oid);
      const ord = [...pl.parcs].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.numero - b.numero));
      let acum = 0;
      for (const p of ord) {
        const cub = Math.min(p.monto, Math.max(0, totalCob - acum));
        acum += p.monto;
        const pe = p.monto - cub;
        if (pe > 0) {
          pend.push({ ...p, pe });
          expParc.set(p.id, pe);
        }
      }
    }
    pend.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    let acum = 0, venc = 0, pv = 0;
    const bk = { '1_30': 0, '31_60': 0, '61_90': 0, '91_mas': 0 };
    for (const p of pend) {
      const ef = Math.min(p.pe, Math.max(0, saldo - acum));
      acum += p.pe;
      const d = dias(p.fecha);
      if (d > 0) {
        venc += ef;
        const b = d <= 30 ? '1_30' : d <= 60 ? '31_60' : d <= 90 ? '61_90' : '91_mas';
        bk[b] += ef;
      } else {
        pv += ef;
      }
    }
    exp.set(c.cotId, {
      saldo,
      vencido: venc,
      por_vencer: pv,
      sin_fecha: Math.max(0, saldo - venc - pv),
      ...Object.fromEntries(Object.entries(bk).map(([k, v]) => ['bucket_' + k, v])),
      anomalia: pend.reduce((s, p) => s + p.pe, 0) > saldo,
    });
  }

  const ids = model.map((c) => c.cotId);
  if (process.env.ANALYZE) await client.query('ANALYZE');
  const t0 = Date.now();
  const { rows: vc } = await client.query("select * from v_cartera_cotizacion where cotizacion_id = any($1)", [ids]);
  const tVistaMs = Date.now() - t0;
  console.log('t_vista_cot_ms', tVistaMs);
  const { rows: vp } = await client.query("select parcialidad_id::text, monto_pendiente from v_cartera_parcialidades where cotizacion_id = any($1)", [ids]);

  let dif = 0;
  const log = (...a) => { if (dif < 15) console.error(...a); dif++; };
  const campos = ['saldo', 'vencido', 'por_vencer', 'sin_fecha', 'bucket_1_30', 'bucket_31_60', 'bucket_61_90', 'bucket_91_mas'];
  const vcMap = new Map(vc.map((r) => [r.cotizacion_id, r]));
  for (const [id, e] of exp) {
    const r = vcMap.get(id);
    if (!r) { log('FALTA EN VISTA', id); continue; }
    for (const k of campos) {
      if (Math.round(Number(r[k]) * 100) !== Math.round(e[k])) {
        log('DIF', id, k, 'vista', r[k], 'oraculo', m(e[k]));
      }
    }
    if (Boolean(r.anomalia_plan_excede_saldo) !== e.anomalia) {
      log('DIF anomalia', id, r.anomalia_plan_excede_saldo, e.anomalia);
    }
    const inv = Math.round(Number(r.vencido) * 100) + Math.round(Number(r.por_vencer) * 100) + Math.round(Number(r.sin_fecha) * 100);
    if (inv !== Math.round(Number(r.saldo) * 100)) {
      log('INVARIANTE', id, inv, r.saldo);
    }
  }
  for (const r of vc) if (!exp.has(r.cotizacion_id)) log('SOBRA EN VISTA', r.cotizacion_id);

  const vpMap = new Map(vp.map((r) => [r.parcialidad_id, Number(r.monto_pendiente)]));
  for (const [id, pe] of expParc) {
    if (!vpMap.has(id)) log('FALTA PARC', id);
    else if (Math.round(vpMap.get(id) * 100) !== Math.round(pe)) log('DIF PARC', id, vpMap.get(id), m(pe));
  }
  for (const id of vpMap.keys()) if (!expParc.has(id)) log('SOBRA PARC', id);

  const conVenc = [...exp.values()].filter((e) => e.vencido > 0).length;
  const anom = [...exp.values()].filter((e) => e.anomalia).length;
  console.log(`ORACULO: cotizaciones=${N} en_cartera=${exp.size} con_vencido=${conVenc} con_anomalia=${anom} parcialidades=${expParc.size} divergencias=${dif}`);
  await client.query('ROLLBACK');
  await client.end();
  process.exit(dif ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});

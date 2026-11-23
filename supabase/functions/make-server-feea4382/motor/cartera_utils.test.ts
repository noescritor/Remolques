import { assertEquals } from "jsr:@std/assert@1";
import {
  agruparCarteraPorCliente,
  bucketAntiguedad,
  diasSinContacto,
  estadoPromesa,
  ordenarCartera,
  repartirSaldoEnTresPartes,
  traducirErrorCobranza,
} from "../../../../src/app/utils/cartera.ts";

Deno.test("bucketAntiguedad: limites exactos 0, 1, 30, 31, 60, 61, 90, 91", () => {
  assertEquals(bucketAntiguedad(-5), "por_vencer");
  assertEquals(bucketAntiguedad(0), "por_vencer");
  assertEquals(bucketAntiguedad(1), "1_30");
  assertEquals(bucketAntiguedad(30), "1_30");
  assertEquals(bucketAntiguedad(31), "31_60");
  assertEquals(bucketAntiguedad(60), "31_60");
  assertEquals(bucketAntiguedad(61), "61_90");
  assertEquals(bucketAntiguedad(90), "61_90");
  assertEquals(bucketAntiguedad(91), "91_mas");
});

Deno.test("repartirSaldoEnTresPartes: hoy no es vencida vs ayer (1 dia), plan parcial y sin plan", () => {
  // Hoy no es vencida
  const rHoy = repartirSaldoEnTresPartes(
    10000,
    [{ numero: 1, fecha_vencimiento: "2026-11-23", monto_pendiente: 10000 }],
    "2026-11-23",
  );
  assertEquals(rHoy.vencido, 0);
  assertEquals(rHoy.por_vencer, 10000);
  assertEquals(rHoy.sin_fecha, 0);

  // Ayer es 1 dia vencida
  const rAyer = repartirSaldoEnTresPartes(
    10000,
    [{ numero: 1, fecha_vencimiento: "2026-11-22", monto_pendiente: 6000 }],
    "2026-11-23",
  );
  assertEquals(rAyer.vencido, 6000);
  assertEquals(rAyer.bucket_1_30, 6000);
  assertEquals(rAyer.sin_fecha, 4000);
  assertEquals(rAyer.anomalia_plan_excede_saldo, false);

  // Sin plan
  const rSin = repartirSaldoEnTresPartes(25000, [], "2026-11-23");
  assertEquals(rSin.vencido, 0);
  assertEquals(rSin.por_vencer, 0);
  assertEquals(rSin.sin_fecha, 25000);
});

Deno.test("repartirSaldoEnTresPartes: anomalia recorta desde vencimiento mas lejano", () => {
  const r = repartirSaldoEnTresPartes(
    50000,
    [
      { parcialidad_id: "p2", numero: 2, fecha_vencimiento: "2026-12-10", monto_pendiente: 40000 },
      { parcialidad_id: "p1", numero: 1, fecha_vencimiento: "2026-11-01", monto_pendiente: 40000 },
    ],
    "2026-11-23",
  );
  assertEquals(r.anomalia_plan_excede_saldo, true);
  assertEquals(r.vencido, 40000);
  assertEquals(r.por_vencer, 10000);
  assertEquals(r.sin_fecha, 0);
  assertEquals(r.vencido + r.por_vencer + r.sin_fecha, 50000);
});

Deno.test("repartirSaldoEnTresPartes: propiedad invariante en 200 escenarios aleatorios", () => {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 200; i++) {
    const saldo = Math.round((rand() * 200000 + 1) * 100) / 100;
    const n = Math.floor(rand() * 6);
    const parcs = Array.from({ length: n }, (_, idx) => {
      const offset = Math.floor(rand() * 180) - 120;
      const d = new Date(Date.UTC(2026, 10, 23 + offset));
      return {
        parcialidad_id: `p-${idx}`,
        numero: idx + 1,
        fecha_vencimiento: d.toISOString().slice(0, 10),
        monto_pendiente: Math.round((rand() * 80000 + 1) * 100) / 100,
      };
    });
    const res = repartirSaldoEnTresPartes(saldo, parcs, "2026-11-23");
    const suma = Math.round((res.vencido + res.por_vencer + res.sin_fecha) * 100) / 100;
    assertEquals(suma, res.saldo);
    const sumaBuckets = Math.round((res.bucket_1_30 + res.bucket_31_60 + res.bucket_61_90 + res.bucket_91_mas) * 100) / 100;
    assertEquals(sumaBuckets, res.vencido);
  }
});

Deno.test("estadoPromesa: cumplida en dos cobros, anulado no cuenta, vigente hoy, incumplida ayer", () => {
  const promesa = {
    fecha_contacto: "2026-11-15T18:00:00Z",
    promesa_fecha: "2026-11-23",
    promesa_monto: 10000,
  };
  // Cumplida con dos cobros vigentes
  assertEquals(
    estadoPromesa(
      promesa,
      [
        { monto: 6000, fecha: "2026-11-16", estado: "vigente" },
        { monto: 4000, fecha: "2026-11-23", estado: "vigente" },
      ],
      "2026-11-24",
    ),
    "cumplida",
  );
  // Cobro anulado no cuenta -> incumplida cuando promesa_fecha < hoy
  assertEquals(
    estadoPromesa(
      promesa,
      [{ monto: 10000, fecha: "2026-11-20", estado: "anulado" }],
      "2026-11-24",
    ),
    "incumplida",
  );
  // Vigente cuando vence hoy mismo
  assertEquals(estadoPromesa(promesa, [], "2026-11-23"), "vigente");
});

Deno.test("agruparCarteraPorCliente: dos clientes con mismo nombre, seguimiento anulado ignorado, orden estable", () => {
  const res = agruparCarteraPorCliente({
    filasCotizacion: [
      {
        cotizacion_id: "c1", cliente_id: "cli-1", folio: "F1", estado: "Aprobada", total: 50000, cobrado: 0, saldo: 50000,
        vencido: 20000, por_vencer: 30000, sin_fecha: 0, bucket_1_30: 20000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-10", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "c2", cliente_id: "cli-2", folio: "F2", estado: "Aprobada", total: 80000, cobrado: 0, saldo: 80000,
        vencido: 50000, por_vencer: 0, sin_fecha: 30000, bucket_1_30: 0, bucket_31_60: 50000, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-10-15", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
    ],
    clientesInfo: new Map([
      ["cli-1", { nombre_razon_social: "Transportes Norte" }],
      ["cli-2", { nombre_razon_social: "Transportes Norte" }],
    ]),
    seguimientos: [
      {
        id: "s-anulado", cliente_id: "cli-1", fecha_contacto: "2026-11-23T12:00:00Z",
        medio: "llamada", resultado: "contactado", estado: "anulado",
      },
      {
        id: "s-vigente", cliente_id: "cli-1", fecha_contacto: "2026-11-20T12:00:00Z",
        medio: "whatsapp", resultado: "promesa_pago", promesa_fecha: "2026-11-21", promesa_monto: 10000, estado: "vigente",
      },
    ],
    cobrosPorCliente: new Map(),
    hoy: "2026-11-23",
  });

  assertEquals(res.clientes.length, 2);
  assertEquals(res.clientes[0].cliente_id, "cli-2"); // mayor vencido primero
  assertEquals(res.clientes[1].cliente_id, "cli-1");
  assertEquals(res.clientes[1].dias_sin_contacto, 3); // ignoro s-anulado del dia 23
  assertEquals(res.clientes[1].tiene_promesa_incumplida, true);
  assertEquals(res.resumen.promesas_incumplidas, 1);
  assertEquals(res.resumen.clientes_con_vencido, 2);
});

Deno.test("diasSinContacto, ordenarCartera y traducirErrorCobranza", () => {
  assertEquals(diasSinContacto(null, "2026-11-23"), null);
  assertEquals(diasSinContacto("2026-11-20T18:00:00Z", "2026-11-23"), 3);
  assertEquals(ordenarCartera([]), []);
  assertEquals(traducirErrorCobranza(new Error("promesa_incompleta")).includes("fecha y monto"), true);
  assertEquals(traducirErrorCobranza(new Error("plan_activo_existente")).includes("plan de pagos activo"), true);
});

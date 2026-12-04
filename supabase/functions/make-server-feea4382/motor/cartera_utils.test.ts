import { assertEquals } from "jsr:@std/assert@1";
import {
  diasSinContacto,
  diferenciaDiasIso,
  esFechaCalendarioValida,
  esFechaContactoValida,
  estadoPromesa,
  fechaIsoMexico,
} from "./cartera.ts";
import { traducirErrorCobranza } from "../../../../src/app/utils/cartera.ts";

Deno.test("estadoPromesa: bordes exactos de ventana, monto exacto, cumplida antes de vencer, anulado y fuera de ventana", () => {
  const promesa = {
    fecha_contacto: "2026-11-15T18:00:00Z", // 2026-11-15 en Mexico
    promesa_fecha: "2026-11-23",
    promesa_monto: 10000,
  };

  // Cumplida exactamente en el borde inferior (fecha_contacto) y superior (promesa_fecha) con monto exacto
  assertEquals(
    estadoPromesa(
      promesa,
      [
        { monto: 6000, fecha: "2026-11-15", estado: "vigente" },
        { monto: 4000, fecha: "2026-11-23", estado: "vigente" },
      ],
      "2026-11-24",
    ),
    "cumplida",
  );

  // Cumplida incluso cuando todavia no vence (hoy < promesa_fecha) — mata M20
  assertEquals(
    estadoPromesa(
      promesa,
      [{ monto: 10000, fecha: "2026-11-16", estado: "vigente" }],
      "2026-11-20",
    ),
    "cumplida",
  );

  // Pago el dia exacto del inicio cuenta — mata M7
  assertEquals(
    estadoPromesa(
      promesa,
      [{ monto: 10000, fecha: "2026-11-15", estado: "vigente" }],
      "2026-11-24",
    ),
    "cumplida",
  );

  // Pago el dia exacto del fin cuenta — mata M8
  assertEquals(
    estadoPromesa(
      promesa,
      [{ monto: 10000, fecha: "2026-11-23", estado: "vigente" }],
      "2026-11-24",
    ),
    "cumplida",
  );

  // Pagos fuera de ventana (antes del inicio o despues del fin) NO cuentan
  assertEquals(
    estadoPromesa(
      promesa,
      [
        { monto: 10000, fecha: "2026-11-14", estado: "vigente" },
        { monto: 10000, fecha: "2026-11-24", estado: "vigente" },
      ],
      "2026-11-24",
    ),
    "incumplida",
  );

  // Cobro anulado NO cuenta — mata M9
  assertEquals(
    estadoPromesa(
      promesa,
      [{ monto: 10000, fecha: "2026-11-20", estado: "anulado" }],
      "2026-11-24",
    ),
    "incumplida",
  );

  // Vigente cuando vence hoy mismo — mata M5
  assertEquals(estadoPromesa(promesa, [], "2026-11-23"), "vigente");

  // Incumplida al dia siguiente sin pago
  assertEquals(estadoPromesa(promesa, [], "2026-11-24"), "incumplida");
});

Deno.test("diasSinContacto, fechaIsoMexico, diferenciaDiasIso y validacion estricta de fechas", () => {
  assertEquals(diasSinContacto(null, "2026-11-23"), null);
  assertEquals(diasSinContacto("2026-11-20T18:00:00Z", "2026-11-23"), 3);
  // Contacto futuro (+1 dia permitido) no debe devolver negativo — mata M29
  assertEquals(diasSinContacto("2026-11-24T18:00:00Z", "2026-11-23"), 0);

  assertEquals(fechaIsoMexico("2026-11-23"), "2026-11-23");
  assertEquals(diferenciaDiasIso("2026-11-23", "2026-11-20"), 3);

  assertEquals(esFechaCalendarioValida("2026-02-28"), true);
  assertEquals(esFechaCalendarioValida("2024-02-29"), true);
  assertEquals(esFechaCalendarioValida("2026-02-29"), false);
  assertEquals(esFechaCalendarioValida("2026-02-31"), false);
  assertEquals(esFechaCalendarioValida("hola"), false);

  assertEquals(esFechaContactoValida("2026-11-23"), true);
  assertEquals(esFechaContactoValida("2026-11-23T15:30:00Z"), true);
  assertEquals(esFechaContactoValida("2026-02-31T10:00:00Z"), false);
  assertEquals(esFechaContactoValida("hola"), false);
});

Deno.test("traducirErrorCobranza traduce codigos conocidos incluyendo fecha_invalida", () => {
  assertEquals(traducirErrorCobranza(new Error("promesa_incompleta")).includes("fecha y monto"), true);
  assertEquals(traducirErrorCobranza(new Error("plan_activo_existente")).includes("plan de pagos activo"), true);
  assertEquals(traducirErrorCobranza(new Error("fecha_invalida")).includes("YYYY-MM-DD"), true);
});

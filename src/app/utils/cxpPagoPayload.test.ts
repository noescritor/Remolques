declare const Deno: {
  test: (name: string, fn: () => void | Promise<void>) => void;
};
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { validarYConstruirPayloadPagoFactura } from "./cxpPagoPayload.ts";

Deno.test("cxpPagoPayload: con Efectivo exige folio de recibo y recibido_por, y los incluye en el payload (libre y por partidas)", () => {
  // Sin folio de recibo
  const sinRef = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 5000,
    tipo_cambio: null,
    metodo_pago: "Efectivo",
    referencia: "   ",
    recibido_por: "Juan Pérez",
    complemento_pago: "",
    notas: "",
  });
  assertEquals(sinRef.ok, false);
  if (sinRef.ok === false) {
    assertEquals(sinRef.error, "Para pagos en efectivo el folio del recibo es obligatorio");
  }

  // Sin recibido_por
  const sinRecibio = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 5000,
    tipo_cambio: null,
    metodo_pago: "Efectivo",
    referencia: "REC-001",
    recibido_por: "   ",
    complemento_pago: "",
    notas: "",
  });
  assertEquals(sinRecibio.ok, false);
  if (sinRecibio.ok === false) {
    assertEquals(sinRecibio.error, "Para pagos en efectivo debes indicar quién recibió el dinero");
  }

  // Válido en modo libre
  const okLibre = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 5000,
    tipo_cambio: null,
    metodo_pago: "Efectivo",
    referencia: "REC-001",
    recibido_por: " Juan Pérez ",
    complemento_pago: "",
    notas: "Pago en mostrador",
  });
  assertEquals(okLibre.ok, true);
  if (okLibre.ok === true) {
    assertEquals(okLibre.payload.recibido_por, "Juan Pérez");
    assertEquals(okLibre.payload.referencia, "REC-001");
    assertEquals("asignaciones" in okLibre.payload, false);
  }

  // Válido en modo por partidas
  const okPartidas = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 2500,
    tipo_cambio: null,
    metodo_pago: "Efectivo",
    referencia: "REC-002",
    recibido_por: "María López",
    complemento_pago: "",
    notas: "",
    asignaciones: [{ partida_id: "part-1", monto: 2500 }],
  });
  assertEquals(okPartidas.ok, true);
  if (okPartidas.ok === true) {
    assertEquals(okPartidas.payload.recibido_por, "María López");
    assertEquals(okPartidas.payload.asignaciones?.length, 1);
  }
});

Deno.test("cxpPagoPayload: con Transferencia NO manda recibido_por ni exige folio de recibo", () => {
  const res = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 12000,
    tipo_cambio: null,
    metodo_pago: "Transferencia",
    referencia: "",
    recibido_por: "No debería mandarse",
    complemento_pago: "",
    notas: "",
  });
  assertEquals(res.ok, true);
  if (res.ok === true) {
    assertEquals("recibido_por" in res.payload, false);
    assertEquals(res.payload.metodo_pago, "Transferencia");
  }
});

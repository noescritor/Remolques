// @ts-nocheck
import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { codigoBloqueoCuenta } from "./cuentaGuardia.ts";

Deno.test("codigoBloqueoCuenta: solo 403 con código conocido", () => {
  assertEquals(codigoBloqueoCuenta(403, { codigo: "cuenta_desactivada" }), "cuenta_desactivada");
  assertEquals(codigoBloqueoCuenta(403, { codigo: "debe_cambiar_password" }), "debe_cambiar_password");
  assertEquals(codigoBloqueoCuenta(403, { codigo: "sin_permiso" }), null);
  assertEquals(codigoBloqueoCuenta(403, null), null);
  assertEquals(codigoBloqueoCuenta(200, { codigo: "cuenta_desactivada" }), null);
  assertEquals(codigoBloqueoCuenta(401, { codigo: "debe_cambiar_password" }), null);
});

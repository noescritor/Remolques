// @ts-nocheck
import { assert, assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { CARACTERES_CONFUSOS, generarPasswordTemporal, LARGO_PASSWORD_TEMPORAL } from "./passwordTemporal.ts";

Deno.test("generarPasswordTemporal: 10 caracteres, sin 0/O/o/1/l/I, con mayúscula, minúscula y dígito", () => {
  for (let i = 0; i < 500; i++) {
    const p = generarPasswordTemporal();
    assertEquals(p.length, LARGO_PASSWORD_TEMPORAL);
    assertEquals(p.length, 10);
    for (const c of CARACTERES_CONFUSOS) assert(!p.includes(c), `${p} contiene ${c}`);
    assert(/[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p), `${p} no mezcla clases`);
    assert(/^[A-Za-z0-9]+$/.test(p));
  }
});

Deno.test("generarPasswordTemporal: no repite siempre el mismo valor", () => {
  const set = new Set(Array.from({ length: 50 }, () => generarPasswordTemporal()));
  assert(set.size > 45);
});

Deno.test("generarPasswordTemporal: usa la fuente de azar inyectada (determinista)", () => {
  const a = generarPasswordTemporal(10, () => 0);
  const b = generarPasswordTemporal(10, () => 0);
  assertEquals(a, b);
});

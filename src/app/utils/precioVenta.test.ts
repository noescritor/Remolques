// @ts-nocheck
import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  MARGEN_VENTA_DEFAULT,
  analizarSubidaCostos,
  calcularPrecioVenta,
  construirFilasPendientesExcel,
  esSinCosto,
  filtrarPendientes,
  fraccionAPorcentaje,
  margenVigente,
  porcentajeAFraccion,
  textoFormulaPrecio,
  validarCostoCaptura,
} from "./precioVenta.ts";

Deno.test("calcularPrecioVenta: costo x 1.35 redondeado a centavos, null si costo <= 0", () => {
  assertEquals(calcularPrecioVenta(100), 135);
  assertEquals(calcularPrecioVenta(123.45), 166.66); // 166.6575
  assertEquals(calcularPrecioVenta("10.10"), 13.64); // 13.635 -> 13.64
  assertEquals(calcularPrecioVenta(0), null);
  assertEquals(calcularPrecioVenta(null), null);
  assertEquals(calcularPrecioVenta(-5), null);
  assertEquals(calcularPrecioVenta(100, 0.5), 150);
});

Deno.test("margenVigente y textos", () => {
  assertEquals(margenVigente({ general: 0.4 }), 0.4);
  assertEquals(margenVigente(null), MARGEN_VENTA_DEFAULT);
  assertEquals(margenVigente({ general: "0.4" }), MARGEN_VENTA_DEFAULT);
  assertEquals(margenVigente({ general: 11 }), MARGEN_VENTA_DEFAULT);
  assertEquals(textoFormulaPrecio(), "costo × 1.35");
  assertEquals(textoFormulaPrecio(0.4), "costo × 1.4");
  assertEquals(fraccionAPorcentaje(0.35), 35);
  assertEquals(porcentajeAFraccion(35), 0.35);
  assertEquals(porcentajeAFraccion(28.5), 0.285);
});

Deno.test("esSinCosto y validarCostoCaptura", () => {
  assertEquals(esSinCosto({ costo: 0 }), true);
  assertEquals(esSinCosto({ costo: null }), true);
  assertEquals(esSinCosto({ costo: "0.00" }), true);
  assertEquals(esSinCosto({ costo: "12.5" }), false);
  assertEquals(validarCostoCaptura("1,234.567"), { ok: true, valor: 1234.57, error: "" });
  assertEquals(validarCostoCaptura(" $50 "), { ok: true, valor: 50, error: "" });
  assertEquals(validarCostoCaptura("").ok, false);
  assertEquals(validarCostoCaptura("0").ok, false);
  assertEquals(validarCostoCaptura("-3").ok, false);
  assertEquals(validarCostoCaptura("abc").ok, false);
  assertEquals(validarCostoCaptura("1e5").ok, false);
});

Deno.test("filtrarPendientes busca sin acentos por nombre, id, unidad y categoría", () => {
  const ps = [
    { id: "a1", nombre: "Tornillo Ácero", unidad: "pz", categoria_id: "c1" },
    { id: "b2", nombre: "Pintura", unidad: "lt", categoria_id: "c2" },
  ];
  const cat = (id?: string | null) => (id === "c1" ? "Ferretería" : "Químicos");
  assertEquals(filtrarPendientes(ps, "acero", cat).map((p) => p.id), ["a1"]);
  assertEquals(filtrarPendientes(ps, "ferreteria", cat).map((p) => p.id), ["a1"]);
  assertEquals(filtrarPendientes(ps, "LT", cat).map((p) => p.id), ["b2"]);
  assertEquals(filtrarPendientes(ps, "", cat).length, 2);
});

Deno.test("construirFilasPendientesExcel: id, nombre, unidad y costo vacío", () => {
  assertEquals(construirFilasPendientesExcel([{ id: "x", nombre: "N", unidad: null }]), [
    { id: "x", nombre: "N", unidad: "", costo: "" },
  ]);
});

Deno.test("analizarSubidaCostos: cuenta actualizaciones, errores y omitidas", () => {
  const pend = [
    { id: "a", nombre: "A" },
    { id: "b", nombre: "B" },
    { id: "c", nombre: "C" },
  ];
  const r = analizarSubidaCostos(
    [
      { id: "a", nombre: "A", unidad: "pz", costo: 10.5 },
      { id: "b", nombre: "B", unidad: "pz", costo: "" }, // omitida
      { id: "zzz", nombre: "?", costo: 5 }, // no está en pendientes
      { id: "c", nombre: "C", costo: "abc" }, // inválido
      { id: "a", nombre: "A", costo: 3 }, // repetido
      { id: "", nombre: "", costo: 3 }, // sin id
    ],
    pend,
  );
  assertEquals(r.actualizan, 1);
  assertEquals(r.errores, 4);
  assertEquals(r.omitidas, 1);
  assertEquals(r.filas[0], { fila: 2, id: "a", nombre: "A", costo: 10.5, estado: "actualiza" });
  assertEquals(r.filas.filter((f) => f.estado === "error").map((f) => f.fila), [4, 5, 6, 7]);
});

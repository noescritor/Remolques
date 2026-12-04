import { assertEquals, assertThrows } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const generador = require("../../../../scripts/generar_carga_equipos.cjs");
const { agruparEquiposEnProyectos } = generador;

function equipoBase(overrides: Record<string, any> = {}) {
  return {
    renglon: 1,
    linea: "plataforma",
    etiqueta: "EQUIPO #1",
    porConfirmar: false,
    clienteNombre: "GERMAIN RAMIREZ SALAZAR",
    clienteNorm: "GERMAIN RAMIREZ SALAZAR",
    modelo: "40FT",
    fechaPedido: "2026-02-09",
    proyectoManual: null,
    ...overrides,
  };
}

Deno.test("agrupacion_proyectos: con cliente y fecha de pedido agrupa en 1 proyecto sin POR CONFIRMAR", () => {
  const equipos = [
    equipoBase({ renglon: 1, linea: "plataforma", etiqueta: "GERMAIN #1" }),
    equipoBase({ renglon: 2, linea: "dolly", etiqueta: "GERMAIN #2" }),
    equipoBase({ renglon: 3, linea: "plataforma", fechaPedido: "2026-03-15", etiqueta: "GERMAIN #3" }),
  ];
  const grupos = agruparEquiposEnProyectos(equipos);
  assertEquals(grupos.length, 2);
  assertEquals(grupos[0].clave, "CLI::GERMAIN RAMIREZ SALAZAR::2026-02-09");
  assertEquals(grupos[0].equipos.length, 2);
  assertEquals(grupos[0].porConfirmar, false);
  assertEquals(grupos[0].nombre.includes("POR CONFIRMAR"), false);
  assertEquals(grupos[1].clave, "CLI::GERMAIN RAMIREZ SALAZAR::2026-03-15");
  assertEquals(grupos[1].equipos.length, 1);
});

Deno.test("agrupacion_proyectos: con cliente sin fecha de pedido agrupa por cliente y agrega POR CONFIRMAR", () => {
  const equipos = [
    equipoBase({ renglon: 10, clienteNombre: "CLIENTE A", clienteNorm: "CLIENTE A", fechaPedido: null, etiqueta: "CLIENTE A #1" }),
    equipoBase({ renglon: 11, clienteNombre: "CLIENTE A", clienteNorm: "CLIENTE A", fechaPedido: null, etiqueta: "CLIENTE A #2" }),
  ];
  const grupos = agruparEquiposEnProyectos(equipos);
  assertEquals(grupos.length, 1);
  assertEquals(grupos[0].clave, "CLI::CLIENTE A::SIN_FECHA");
  assertEquals(grupos[0].equipos.length, 2);
  assertEquals(grupos[0].porConfirmar, true);
  assertEquals(grupos[0].nombre.endsWith("· POR CONFIRMAR"), true);
});

Deno.test("agrupacion_proyectos: sin cliente crea 1 proyecto por equipo salvo misma etiqueta base y fecha (RIFA DIC 2026)", () => {
  const equipos = [
    equipoBase({ renglon: 9, clienteNombre: null, clienteNorm: null, fechaPedido: "2026-10-27", etiqueta: "RIFA DIC 2026 #1" }),
    equipoBase({ renglon: 10, clienteNombre: null, clienteNorm: null, fechaPedido: "2026-10-27", etiqueta: "RIFA DIC 2026 #2" }),
    equipoBase({ renglon: 78, clienteNombre: null, clienteNorm: null, fechaPedido: "2026-10-27", etiqueta: "RIFA DIC 2026 #3", linea: "dolly" }),
    equipoBase({ renglon: 20, clienteNombre: null, clienteNorm: null, fechaPedido: null, etiqueta: "STOCK PLATAFORMA #1" }),
    equipoBase({ renglon: 21, clienteNombre: null, clienteNorm: null, fechaPedido: null, etiqueta: "STOCK PLATAFORMA #2" }),
  ];
  const grupos = agruparEquiposEnProyectos(equipos);
  assertEquals(grupos.length, 3);
  const rifa = grupos.find((g: any) => g.clave === "INV::RIFA DIC 2026::2026-10-27");
  assertEquals(Boolean(rifa), true);
  assertEquals(rifa.equipos.length, 3);
  assertEquals(rifa.porConfirmar, false);
  const individuales = grupos.filter(
    (g: any) => g.clave !== "INV::RIFA DIC 2026::2026-10-27" && g.equipos.length === 1,
  );
  assertEquals(individuales.length, 2);
});

Deno.test("agrupacion_proyectos: columna manual Proyecto manda sobre la regla automatica", () => {
  const equipos = [
    equipoBase({ renglon: 1, clienteNombre: "CLIENTE A", clienteNorm: "CLIENTE A", fechaPedido: "2026-01-01", proyectoManual: "PEDIDO ESPECIAL A" }),
    equipoBase({ renglon: 2, clienteNombre: "CLIENTE A", clienteNorm: "CLIENTE A", fechaPedido: "2026-05-05", proyectoManual: "PEDIDO ESPECIAL A" }),
  ];
  const grupos = agruparEquiposEnProyectos(equipos);
  assertEquals(grupos.length, 1);
  assertEquals(grupos[0].clave, "MANUAL::PEDIDO ESPECIAL A");
  assertEquals(grupos[0].nombre, "PEDIDO ESPECIAL A");
  assertEquals(grupos[0].equipos.length, 2);
});

Deno.test("agrupacion_proyectos: rechaza mezclar clientes distintos en un mismo proyecto", () => {
  const equipos = [
    equipoBase({ renglon: 1, clienteNombre: "CLIENTE A", clienteNorm: "CLIENTE A", proyectoManual: "GRUPO MEZCLADO" }),
    equipoBase({ renglon: 2, clienteNombre: "CLIENTE B", clienteNorm: "CLIENTE B", proyectoManual: "GRUPO MEZCLADO" }),
  ];
  assertThrows(
    () => agruparEquiposEnProyectos(equipos),
    Error,
    "Nunca se mezclan clientes distintos",
  );
});

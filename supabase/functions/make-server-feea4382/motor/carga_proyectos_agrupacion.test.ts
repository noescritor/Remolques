import { assertEquals, assertThrows } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const generador = require("../../../../scripts/generar_carga_equipos.cjs");
const { agruparEquiposEnProyectos, parsearHojaCarga } = generador;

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

function filaExcelBase(overrides: Record<string, any> = {}) {
  return {
    "#": 1,
    "¿Se carga?": "SI",
    "Marca": "",
    "Tipo": "Plataforma",
    "Nombre en el sistema": "RCARDO MARTINEZ #1",
    "Medida": "40FT",
    "Fecha de pedido": "2026-02-09",
    "Estado inicial": "Pendiente",
    "Fases (plan 19-nov)": "",
    "Material faltante": "",
    "Por qué": "",
    "Cliente en sistema": "",
    "Cliente nuevo (nombre corregido)": "",
    ...overrides,
  };
}

Deno.test("ronda3: Cliente en sistema manda sobre nombre extraido, actualiza etiqueta y clave de proyecto", () => {
  const { equipos } = parsearHojaCarga([
    filaExcelBase({
      "#": 81,
      "Tipo": "Dolly",
      "Nombre en el sistema": "RCARDO MARTINEZ #1 (Ref 5)",
      "Fecha de pedido": "",
      "Marca": "POR CONFIRMAR",
      "Cliente en sistema": "RICARDO MARTINEZ",
    }),
    filaExcelBase({
      "#": 38,
      "Nombre en el sistema": "EFREN MUÑOZ #1",
      "Fecha de pedido": "",
      "Cliente en sistema": "EFREN MUÑOZ AGUILAR",
    }),
  ]);

  assertEquals(equipos[0].clienteNombre, "RICARDO MARTINEZ");
  assertEquals(equipos[0].etiqueta, "RICARDO MARTINEZ #1 (Ref 5) · POR CONFIRMAR");
  assertEquals(equipos[1].clienteNombre, "EFREN MUÑOZ AGUILAR");

  const proyectos = agruparEquiposEnProyectos(equipos);
  assertEquals(proyectos[0].clave, "CLI::RICARDO MARTINEZ::SIN_FECHA");
  assertEquals(proyectos[0].nombre.startsWith("RICARDO MARTINEZ —"), true);
  assertEquals(proyectos[0].requiereExistirEnBd, true);
  assertEquals(proyectos[1].clave, "CLI::EFREN MUNOZ AGUILAR::SIN_FECHA");
  assertEquals(proyectos[1].requiereExistirEnBd, true);
});

Deno.test("ronda3: Cliente en sistema que se crea dentro del mismo lote no exige existir previamente en BD", () => {
  const { equipos } = parsearHojaCarga([
    filaExcelBase({
      "#": 5,
      "Nombre en el sistema": "AGUSTIN ANDADE LOZADA #1",
      "Fecha de pedido": "2026-02-12",
      "Cliente en sistema": "AGUSTIN ANDRADE LOZADA",
    }),
    filaExcelBase({
      "#": 70,
      "Tipo": "Dolly",
      "Nombre en el sistema": "AGUSTIN ANDRADE LOZADA #1",
      "Fecha de pedido": "2026-09-22",
    }),
  ]);
  const proyectos = agruparEquiposEnProyectos(equipos);
  assertEquals(proyectos.length, 2);
  assertEquals(proyectos[0].clienteNorm, "AGUSTIN ANDRADE LOZADA");
  assertEquals(proyectos[0].requiereExistirEnBd, false);
  assertEquals(proyectos[1].clienteNorm, "AGUSTIN ANDRADE LOZADA");
  assertEquals(proyectos[1].requiereExistirEnBd, false);
});

Deno.test("ronda3: Cliente nuevo (nombre corregido) crea con nombre corregido y corrige Dolly Amaillo", () => {
  const { equipos } = parsearHojaCarga([
    filaExcelBase({
      "#": 57,
      "Tipo": "Góndola",
      "Nombre en el sistema": "JAIROROMERO #1",
      "Fecha de pedido": "",
      "Cliente nuevo (nombre corregido)": "JAIRO ROMERO",
    }),
    filaExcelBase({
      "#": 89,
      "Tipo": "Dolly",
      "Nombre en el sistema": "Dolly Amaillo",
      "Fecha de pedido": "",
      "Marca": "POR CONFIRMAR",
    }),
  ]);
  assertEquals(equipos[0].clienteNombre, "JAIRO ROMERO");
  assertEquals(equipos[0].etiqueta, "JAIRO ROMERO #1");
  assertEquals(equipos[1].etiqueta, "Dolly Amarillo · POR CONFIRMAR");

  const proyectos = agruparEquiposEnProyectos(equipos);
  assertEquals(proyectos[0].clave, "CLI::JAIRO ROMERO::SIN_FECHA");
  assertEquals(proyectos[0].nombre.includes("JAIRO ROMERO"), true);
  assertEquals(proyectos[0].requiereExistirEnBd, false);
  assertEquals(proyectos[1].nombre, "Dolly Amarillo · POR CONFIRMAR");
});

Deno.test("ronda3: llenar Cliente en sistema y Cliente nuevo a la vez lanza error claro", () => {
  assertThrows(
    () =>
      parsearHojaCarga([
        filaExcelBase({
          "#": 99,
          "Cliente en sistema": "RICARDO MARTINEZ",
          "Cliente nuevo (nombre corregido)": "RICARDO MARTINEZ NUEVO",
        }),
      ]),
    Error,
    'no puedes llenar "Cliente en sistema"',
  );
});

import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  tituloPlanProduccion,
  formatearFechaPdf,
  formatearCeldaFasePdf,
  construirModeloPdfTablero,
  nombreArchivoPdfTablero,
} from "../../../../src/app/utils/tableroPdfUtils.ts";

Deno.test("tituloPlanProduccion devuelve el formato oficial de Leolca por línea", () => {
  assertEquals(tituloPlanProduccion("plataforma", "Plataforma"), "PLAN DE PRODUCCIÓN DE PLATAFORMAS");
  assertEquals(tituloPlanProduccion("gondola", "Góndola"), "PLAN DE PRODUCCIÓN DE GÓNDOLAS");
  assertEquals(tituloPlanProduccion("dolly", "Dolly"), "PLAN DE PRODUCCIÓN DE DOLLYS");
  assertEquals(tituloPlanProduccion("traila", "Traila"), "PLAN DE PRODUCCIÓN DE TRAILAS");
});

Deno.test("formatearFechaPdf formatea YYYY-MM-DD a DD-mes y maneja nulos", () => {
  assertEquals(formatearFechaPdf("2026-12-08"), "08-dic");
  assertEquals(formatearFechaPdf("2026-01-15T18:30:00Z"), "15-ene");
  assertEquals(formatearFechaPdf(null), "—");
  assertEquals(formatearFechaPdf(""), "—");
});

Deno.test("formatearCeldaFasePdf traduce cada estado exactamente como el formato de Leolca", () => {
  assertEquals(formatearCeldaFasePdf({ estado: "terminada", fecha_fin: "2026-12-08T12:00:00Z" }), {
    texto: "08-dic",
    tono: "terminada",
  });
  assertEquals(formatearCeldaFasePdf({ estado: "terminada", fecha_fin: null }), {
    texto: "LISTO",
    tono: "terminada",
  });
  assertEquals(formatearCeldaFasePdf({ estado: "en_proceso" }), { texto: "PROCESO", tono: "en_proceso" });
  assertEquals(formatearCeldaFasePdf({ estado: "pausada" }), { texto: "PAUSA", tono: "pausada" });
  assertEquals(formatearCeldaFasePdf({ estado: "incompleta" }), { texto: "INCOMPLETO", tono: "incompleta" });
  assertEquals(formatearCeldaFasePdf({ estado: "pendiente" }), { texto: "", tono: "pendiente" });
  assertEquals(formatearCeldaFasePdf(undefined), { texto: "N/A", tono: "na" });
});

Deno.test("construirModeloPdfTablero: plataforma sin bloque tina y góndola con Ensamble de tina abajo", () => {
  const fasesPlat = [
    { id: "f2", orden: 2, nombre: "Suspensión", grupo: "principal" },
    { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal" },
  ];
  const filasPlat = [
    {
      orden_id: "o1",
      etiqueta: "Transportes Uno #1",
      cliente_nombre: "Transportes Uno",
      fecha_inicio: "2026-12-01",
      fecha_compromiso: "2026-12-20",
      material_faltante: "Ejes 30k",
      celdas: {
        f1: { estado: "terminada", fecha_fin: "2026-12-05" },
        f2: { estado: "en_proceso", fecha_fin: null },
      },
    },
  ];

  const mPlat = construirModeloPdfTablero({
    lineaClave: "plataforma",
    lineaNombre: "Plataforma",
    fechaIso: "2026-12-08",
    fases: fasesPlat,
    filas: filasPlat,
  });

  assertEquals(mPlat.titulo, "PLAN DE PRODUCCIÓN DE PLATAFORMAS");
  assertEquals(mPlat.mostrar_bloque_tina, false);
  assertEquals(mPlat.fases_principales.map((f) => f.id), ["f1", "f2"]);
  assertEquals(mPlat.filas_principales[0].celdas[0].texto, "05-dic");
  assertEquals(mPlat.filas_principales[0].celdas[1].texto, "PROCESO");
  assertEquals(mPlat.filas_principales[0].material_faltante, "Ejes 30k");

  // Góndola con fases de grupo 'tina'
  const fasesGond = [
    { id: "p1", orden: 1, nombre: "Chasis", grupo: "principal" },
    { id: "t1", orden: 1, nombre: "Corte tina", grupo: "tina" },
    { id: "t2", orden: 2, nombre: "Soldadura tina", grupo: "tina" },
  ];
  const mGond = construirModeloPdfTablero({
    lineaClave: "gondola",
    lineaNombre: "Góndola",
    fechaIso: "2026-12-08",
    fases: fasesGond,
    filas: [
      {
        orden_id: "g1",
        etiqueta: "Góndola Norte #1",
        cliente_nombre: "Norte",
        fecha_inicio: "2026-12-02",
        fecha_compromiso: "2026-12-22",
        material_faltante: null,
        celdas: {
          p1: { estado: "pausada" },
          t1: { estado: "terminada", fecha_fin: "2026-12-06" },
          t2: { estado: "incompleta" },
        },
      },
    ],
  });

  assertEquals(mGond.titulo, "PLAN DE PRODUCCIÓN DE GÓNDOLAS");
  assertEquals(mGond.mostrar_bloque_tina, true);
  assertEquals(mGond.fases_principales.length, 1);
  assertEquals(mGond.fases_tina.length, 2);
  assertEquals(mGond.filas_principales[0].celdas[0].texto, "PAUSA");
  assertEquals(mGond.filas_tina[0].celdas[0].texto, "06-dic");
  assertEquals(mGond.filas_tina[0].celdas[1].texto, "INCOMPLETO");
});

Deno.test("nombreArchivoPdfTablero sanitiza línea y fecha", () => {
  assertEquals(nombreArchivoPdfTablero("gondola", "2026-12-08"), "plan-produccion-gondola-2026-12-08.pdf");
});

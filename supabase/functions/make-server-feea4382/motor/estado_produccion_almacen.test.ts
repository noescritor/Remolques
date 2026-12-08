import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  derivarEstadoProduccionDesdeFilas,
  resumirFranjaProduccion,
} from "../../../../src/app/utils/estadoProduccionAlmacen.ts";
import {
  obtenerEstadoProduccionOTMotor,
  derivarEstadoProduccionDesdeFilas as derivarEnMotor,
} from "./checklist_almacen.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const OT_1 = "33330001-0000-4000-8000-000000000001";

Deno.test("resumirFranjaProduccion: fase actual en proceso", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    ingresadaEl: "2026-12-08T10:00:00Z",
    faseActualId: "f2",
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Corte", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Ensamble de chasis", grupo: "principal" },
      { id: "f3", orden: 3, nombre: "Pintura", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-07T18:00:00Z" },
      { fase_id: "f2", estado: "en_proceso", fecha_fin: null },
      { fase_id: "f3", estado: "pendiente", fecha_fin: null },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.esPorEntrar, false);
  assertEquals(res.avisoPorEntrar, null);
  assertEquals(res.textoPrincipal, "En producción · Fase actual: Ensamble de chasis (en proceso)");
  assertEquals(res.textoCortoModal, "En producción · Ensamble de chasis (en proceso)");
  assertEquals(dto.fases.map((f) => f.estado), ["terminada", "en_proceso", "pendiente"]);
});

Deno.test("resumirFranjaProduccion: siguiente fase pendiente y equipo Por entrar", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "por_entrar",
    ingresadaEl: null,
    faseActualId: null,
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Suspensión", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "pendiente", fecha_fin: null },
      { fase_id: "f2", estado: "pendiente", fecha_fin: null },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.esPorEntrar, true);
  assertEquals(res.avisoPorEntrar, "Este equipo aún no entra a producción");
  assertEquals(dto.fase_actual, null);
  assertEquals(dto.siguiente_fase?.nombre, "Chasis");
  assertEquals(res.textoPrincipal, "Por entrar · Siguiente fase: Chasis");
});

Deno.test("resumirFranjaProduccion: todas las fases terminadas", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    faseActualId: null,
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Pintura", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-06T12:00:00Z" },
      { fase_id: "f2", estado: "terminada", fecha_fin: "2026-12-07T12:00:00Z" },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.todasTerminadas, true);
  assertEquals(res.textoPrincipal, "En producción · Todas las fases terminadas");
});

Deno.test("resumirFranjaProduccion: sin fases registradas devuelve lista vacía sin error", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    faseActualId: null,
    fasesLinea: [],
    ordenFases: [],
  });
  const res = resumirFranjaProduccion(dto);
  assertEquals(res.sinFases, true);
  assertEquals(dto.fases.length, 0);
  assertEquals(res.textoPrincipal, "En producción · Sin fases de producción registradas");
});

Deno.test("obtenerEstadoProduccionOTMotor devuelve lista vacía si la orden no tiene linea_producto_id", async () => {
  const mockClient: any = {
    from: (table: string) => {
      if (table === "ordenes_trabajo") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: {
                      id: OT_1,
                      organizacion_id: ORG_A,
                      linea_producto_id: null,
                      etapa: "por_entrar",
                      ingresada_el: null,
                      fase_actual_id: null,
                    },
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      throw new Error(`No debió consultar ${table}`);
    },
  };

  const res = await obtenerEstadoProduccionOTMotor(mockClient, { otId: OT_1, orgId: ORG_A });
  assertEquals(res.etapa, "por_entrar");
  assertEquals(res.fases.length, 0);
  assertEquals(res.fase_actual, null);
});

// Revisión Claude: la copia del motor (la que corre en el API) debe dar exactamente
// lo mismo que la de src/ en todos los caminos, no solo en "sin línea".
const FASES_DESORDENADAS = [
  { id: "f4", orden: 4, nombre: "Pintura", grupo: "principal" },
  { id: "x1", orden: 1, nombre: "Extra", grupo: "adicional" },
  { id: "f1", orden: 1, nombre: "Corte", grupo: "principal" },
  { id: "f3", orden: 3, nombre: "Suspensión", grupo: null },
  { id: "f2", orden: 2, nombre: "Chasis", grupo: "principal" },
];
const CASOS_PARIDAD: Array<{ nombre: string; input: Parameters<typeof derivarEstadoProduccionDesdeFilas>[0] }> = [
  { nombre: "fase actual marcada", input: { ordenId: OT_1, etapa: "en_produccion", ingresadaEl: "2026-12-08T10:00:00Z", faseActualId: "f2", fasesLinea: FASES_DESORDENADAS, ordenFases: [{ fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-07" }, { fase_id: "f2", estado: "en_proceso" }] } },
  { nombre: "sin fase marcada, busca la activa", input: { ordenId: OT_1, etapa: "en_produccion", faseActualId: null, fasesLinea: FASES_DESORDENADAS, ordenFases: [{ fase_id: "f1", estado: "terminada" }, { fase_id: "f2", estado: "terminada" }, { fase_id: "f3", estado: "pausada" }] } },
  { nombre: "fase marcada que ya no existe, busca la activa", input: { ordenId: OT_1, etapa: "en_produccion", faseActualId: "borrada", fasesLinea: FASES_DESORDENADAS, ordenFases: [{ fase_id: "f1", estado: "incompleta" }] } },
  { nombre: "por entrar con siguiente fase", input: { ordenId: OT_1, etapa: "por_entrar", faseActualId: null, fasesLinea: FASES_DESORDENADAS, ordenFases: [] } },
  { nombre: "principales terminadas, siguiente es la adicional", input: { ordenId: OT_1, etapa: "en_produccion", faseActualId: null, fasesLinea: FASES_DESORDENADAS, ordenFases: ["f1", "f2", "f3", "f4"].map((id) => ({ fase_id: id, estado: "terminada" })) } },
  { nombre: "todo terminado", input: { ordenId: OT_1, etapa: "en_produccion", faseActualId: null, fasesLinea: FASES_DESORDENADAS, ordenFases: ["f1", "f2", "f3", "f4", "x1"].map((id) => ({ fase_id: id, estado: "terminada" })) } },
];

Deno.test("Paridad: la copia del motor da lo mismo que src/ en todos los caminos", () => {
  for (const caso of CASOS_PARIDAD) {
    assertEquals(derivarEnMotor(caso.input as any), derivarEstadoProduccionDesdeFilas(caso.input), caso.nombre);
  }
});

Deno.test("Motor: ordena principales por orden, toma la activa y da siguiente fase", () => {
  const activa = derivarEnMotor(CASOS_PARIDAD[1].input as any);
  assertEquals(activa.fases.map((f: any) => f.id), ["f1", "f2", "f3", "f4", "x1"]);
  assertEquals(activa.fase_actual, { id: "f3", nombre: "Suspensión", estado: "pausada" });
  assertEquals(activa.siguiente_fase, null);
  const porEntrar = derivarEnMotor(CASOS_PARIDAD[3].input as any);
  assertEquals(porEntrar.etapa, "por_entrar");
  assertEquals(porEntrar.fase_actual, null);
  assertEquals(porEntrar.siguiente_fase, { id: "f1", nombre: "Corte", estado: "pendiente" });
  const adicional = derivarEnMotor(CASOS_PARIDAD[4].input as any);
  assertEquals(adicional.siguiente_fase?.id, "x1");
});

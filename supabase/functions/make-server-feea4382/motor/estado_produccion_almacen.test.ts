import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  derivarEstadoProduccionDesdeFilas,
  resumirFranjaProduccion,
} from "../../../../src/app/utils/estadoProduccionAlmacen.ts";
import { obtenerEstadoProduccionOTMotor } from "./checklist_almacen.ts";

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

import { assertEquals, assert } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import { cargarDatosCosteo } from "./cargar_costos.ts";

function crearMockCosteo(tipo: string, nombreModelo: string, paramsRows: any[], opcionesRows: any[] = []) {
  return {
    from: (table: string) => {
      if (table === "modelos") {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({
                data: {
                  id: `mod-${tipo}-id`,
                  tipo,
                  largo_ft: null,
                  num_ejes: 2,
                  costos_derivados_de: null,
                  productos: { nombre: nombreModelo }
                },
                error: null
              })
            })
          })
        };
      }
      if (table === "grupos_configuracion") {
        return {
          select: () => Promise.resolve({
            data: [{ id: "g-frente", clave: "frente", nombre: "Frente", seleccion: "unica_con_medida", regla: null }]
          })
        };
      }
      if (table === "opciones_configuracion") {
        return {
          select: () => Promise.resolve({ data: opcionesRows })
        };
      }
      if (table === "receta_base" || table === "costos_modelo" || table === "procesos_manufactura" || table === "opcion_costos") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ data: [] }),
              order: () => Promise.resolve({ data: [] }),
              then: (resolve: any) => resolve({ data: [] })
            }),
            order: () => Promise.resolve({ data: [] }),
            then: (resolve: any) => resolve({ data: [] })
          })
        };
      }
      if (table === "parametros_costeo") {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: paramsRows })
          })
        };
      }
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [] }),
          then: (resolve: any) => resolve({ data: [] })
        })
      };
    }
  };
}

Deno.test("cargarDatosCosteo: con largo_ft nulo el modelo mapeado lleva 0 y lee indirectos_pct y utilidad_pct", async () => {
  const mockSupabase = crearMockCosteo(
    "dolly",
    "DOLLY 2 EJES",
    [
      { clave: "indirectos_pct", valor: { plataforma: 0.025, dolly: 0.025, gondola: 0.025 } },
      { clave: "utilidad_pct", valor: { plataforma: 0.22, dolly: 0.22, gondola: 0.22 } }
    ],
    [
      { id: "op-concha", grupo_id: "g-frente", clave: "concha", medidas: { "1.50": 7680 } }
    ]
  );

  const res = await cargarDatosCosteo(mockSupabase as any, "mod-dolly-id");
  assertEquals(res.modelo.largo_ft, 0);
  assert(!isNaN(res.modelo.largo_ft));
  assertEquals(res.modelo.tipo, "dolly");
  assertEquals(res.indirectos_pct, 0.025);
  assertEquals(res.utilidad_pct, 0.22);
  assertEquals(res.opciones_medidas?.length, 1);
  assertEquals(res.opciones_medidas?.[0].opcion_clave, "concha");
  assertEquals(res.opciones_medidas?.[0].medidas?.["1.50"], 7680);
});

Deno.test("cargarDatosCosteo: para tipo gondola lee indirectos_pct.gondola y utilidad_pct.gondola", async () => {
  const mockSupabase = crearMockCosteo(
    "gondola",
    "GONDOLA 2 EJES 45 M3",
    [
      { clave: "indirectos_pct", valor: { plataforma: 0.025, dolly: 0.025, gondola: 0.03 } },
      { clave: "utilidad_pct", valor: { plataforma: 0.22, dolly: 0.22, gondola: 0.25 } }
    ]
  );

  const res = await cargarDatosCosteo(mockSupabase as any, "mod-gondola-id");
  assertEquals(res.modelo.largo_ft, 0);
  assert(!isNaN(res.modelo.largo_ft));
  assertEquals(res.modelo.tipo, "gondola");
  assertEquals(res.indirectos_pct, 0.03);
  assertEquals(res.utilidad_pct, 0.25);
});

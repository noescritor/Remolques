import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  cargarRecursosIndependientes,
  actualizarErrorRecurso,
  combinarErroresTrasReintento,
  type ErrorCargaRecurso,
} from "./cargaDatosResiliente.ts";

declare const Deno: any;

const RECURSOS_BASE = [
  { clave: "ordenes", etiqueta: "Órdenes de trabajo" },
  { clave: "lineas", etiqueta: "Líneas de producción" },
  { clave: "fases", etiqueta: "Fases de producción" },
  { clave: "presupuestos", etiqueta: "Presupuestos" },
  { clave: "proveedores", etiqueta: "Proveedores" },
  { clave: "compras-proveedor", etiqueta: "Compras a proveedor" },
  { clave: "cotizacion-eventos", etiqueta: "Eventos de cotizaciones" },
] as const;

Deno.test("D. Cada recurso de useSupabaseData puede fallar por separado sin tumbar el resto ni borrar datos previos", async () => {
  for (const recursoFallido of RECURSOS_BASE) {
    // Estado previo simulado (datos ya cargados que NO deben borrarse al fallar un recargue)
    const estado: Record<string, any[]> = {};
    for (const r of RECURSOS_BASE) {
      estado[r.clave] = [{ id: `previo-${r.clave}` }];
    }

    const errores = await cargarRecursosIndependientes(
      RECURSOS_BASE.map((r) => ({
        clave: r.clave,
        etiqueta: r.etiqueta,
        cargar: async () => {
          if (r.clave === recursoFallido.clave) {
            throw new Error(`Fallo simulado en ${r.clave}`);
          }
          return [{ id: `nuevo-${r.clave}` }];
        },
        onExito: (datos) => {
          estado[r.clave] = datos;
        },
      }))
    );

    // 1. Reporta exactamente el recurso fallido
    assertEquals(errores.length, 1);
    assertEquals(errores[0].clave, recursoFallido.clave);
    assertEquals(errores[0].etiqueta, recursoFallido.etiqueta);
    assertEquals(errores[0].mensaje, `Fallo simulado en ${recursoFallido.clave}`);

    // 2. El recurso fallido CONSERVA sus datos previos (no se borra con [])
    assertEquals(estado[recursoFallido.clave], [{ id: `previo-${recursoFallido.clave}` }]);

    // 3. Todos los demás recursos SÍ cargaron sus datos nuevos
    for (const r of RECURSOS_BASE) {
      if (r.clave !== recursoFallido.clave) {
        assertEquals(estado[r.clave], [{ id: `nuevo-${r.clave}` }]);
      }
    }

    // 4. Al reintentar el recurso fallido y tener éxito, actualiza datos y limpia el error
    const nuevosErrores = await cargarRecursosIndependientes([
      {
        clave: recursoFallido.clave,
        etiqueta: recursoFallido.etiqueta,
        cargar: async () => [{ id: `recuperado-${recursoFallido.clave}` }],
        onExito: (datos) => {
          estado[recursoFallido.clave] = datos;
        },
      },
    ]);
    const finales = combinarErroresTrasReintento(errores, [recursoFallido.clave], nuevosErrores);
    assertEquals(finales, []);
    assertEquals(estado[recursoFallido.clave], [{ id: `recuperado-${recursoFallido.clave}` }]);
  }
});

Deno.test("D. CalidadInspeccionModal: fallo en operarios no tumba la inspección ni borra operarios previos", async () => {
  let detalle: any = null;
  let operarios = [{ id: "op-1", nombre: "Juan Pérez" }];

  const errores = await cargarRecursosIndependientes([
    {
      clave: "inspeccion",
      etiqueta: "Inspección de calidad",
      cargar: async () => ({ inspeccion: { id: "insp-1", folio: "CAL-001" } }),
      onExito: (det) => {
        detalle = det;
      },
    },
    {
      clave: "operarios",
      etiqueta: "Operarios",
      cargar: async () => {
        throw new Error("503 Servicio no disponible");
      },
      onExito: (ops) => {
        operarios = ops;
      },
    },
  ]);

  assertEquals(detalle?.inspeccion?.folio, "CAL-001");
  // No borra los operarios previos con []
  assertEquals(operarios, [{ id: "op-1", nombre: "Juan Pérez" }]);
  assertEquals(errores.length, 1);
  assertEquals(errores[0].clave, "operarios");
  assertEquals(errores[0].mensaje, "503 Servicio no disponible");

  // actualizarErrorRecurso limpia el error tras reintento exitoso
  const limpiado = actualizarErrorRecurso(errores, "operarios", null);
  assertEquals(limpiado, []);
});

Deno.test("D. Verificación estática: sin .catch(() => []) en las rutas protegidas de useSupabaseData y CalidadInspeccionModal", () => {
  const hookSrc = Deno.readTextFileSync("src/app/hooks/useSupabaseData.ts");
  const modalSrc = Deno.readTextFileSync("src/app/components/Calidad/CalidadInspeccionModal.tsx");

  assertEquals(hookSrc.includes("fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('lineas', `${BASE_URL}/produccion/lineas`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('fases', `${BASE_URL}/produccion/fases`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('presupuestos', `${BASE_URL}/presupuestos`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('proveedores', `${BASE_URL}/proveedores`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('compras-proveedor', `${BASE_URL}/compras-proveedor`, token).catch(() => [])"), false);
  assertEquals(hookSrc.includes("fetchJson('cotizacion-eventos', `${BASE_URL}/cotizacion-eventos`, token).catch(() => [])"), false);
  assertEquals(modalSrc.includes("listarOperarios().catch(() => [])"), false);
});

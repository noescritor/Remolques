import { assertEquals, assertRejects } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  esEquipoPorConfirmar,
  quitarMarcaPorConfirmar,
  obtenerPendientesCompletar,
} from "./pendientes_completar.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const ORG_B = "00000000-0000-0000-0000-000000000002";

function crearMockSupabase(opts: {
  ordenes?: any[];
  productos?: any[];
  proyectos?: any[];
  fallarTabla?: string;
}) {
  const ordenes = opts.ordenes ?? [];
  const productos = opts.productos ?? [];
  const proyectos = opts.proyectos ?? [];

  return {
    from(table: string) {
      const filters: {
        eq: Record<string, any>;
        isNull: string[];
        ilike: Array<[string, string]>;
        orExpr?: string;
      } = {
        eq: {},
        isNull: [],
        ilike: [],
      };
      let rangeStart = 0;
      let rangeEnd = 999;

      const builder: any = {
        select() { return builder; },
        eq(col: string, val: any) { filters.eq[col] = val; return builder; },
        is(col: string, val: any) {
          if (val === null) filters.isNull.push(col);
          return builder;
        },
        ilike(col: string, pattern: string) {
          filters.ilike.push([col, pattern]);
          return builder;
        },
        or(expr: string) { filters.orExpr = expr; return builder; },
        order() { return builder; },
        range(from: number, to: number) {
          rangeStart = from;
          rangeEnd = to;
          return builder;
        },
        then(resolve: any) {
          if (opts.fallarTabla === table) {
            return resolve({ data: null, error: new Error(`Error simulado en ${table}`) });
          }
          if (table === "ordenes_trabajo" && !filters.isNull.includes("cancelada_el")) {
            return resolve({ data: null, error: new Error("Falta filtro .is('cancelada_el', null)") });
          }
          const src =
            table === "ordenes_trabajo"
              ? ordenes
              : table === "proyectos_pedido"
                ? proyectos
                : productos;
          const filtered = src.filter((row: any) => {
            for (const [k, v] of Object.entries(filters.eq)) {
              if (row[k] !== v) return false;
            }
            for (const col of filters.isNull) {
              if (row[col] !== null && row[col] !== undefined) return false;
            }
            for (const [col, pat] of filters.ilike) {
              const needle = pat.replace(/%/g, "").toLowerCase();
              const val = String(row[col] ?? "").toLowerCase();
              if (!val.includes(needle)) return false;
            }
            if (filters.orExpr && table === "productos") {
              const c = row.costo;
              if (!(c === null || c === undefined || Number(c) <= 0)) return false;
            }
            return true;
          });
          resolve({ data: filtered.slice(rangeStart, rangeEnd + 1), error: null });
        },
      };
      return builder;
    },
  };
}

Deno.test("pendientes_completar: quitarMarcaPorConfirmar solo quita el sufijo POR CONFIRMAR", () => {
  assertEquals(
    quitarMarcaPorConfirmar("JORGE GONZALEZ HERNANDEZ #1 · POR CONFIRMAR"),
    "JORGE GONZALEZ HERNANDEZ #1"
  );
  assertEquals(
    quitarMarcaPorConfirmar("JAULA · CINTHYA RAMIREZ #1 · POR CONFIRMAR"),
    "JAULA · CINTHYA RAMIREZ #1"
  );
  assertEquals(
    quitarMarcaPorConfirmar("Traila A-01 Rojo"),
    "Traila A-01 Rojo"
  );
  assertEquals(esEquipoPorConfirmar("Camorra #1 · POR CONFIRMAR"), true);
  assertEquals(esEquipoPorConfirmar("Camorra #1"), false);
});

Deno.test("pendientes_completar: excluye cancelados, aisla por org y clasifica las 6 secciones", async () => {
  const mock = crearMockSupabase({
    ordenes: [
      {
        id: "ot-1",
        organizacion_id: ORG_A,
        nomenclatura_id: "101-INV011126-1",
        etiqueta: "Stock #1 · POR CONFIRMAR",
        modelo: null,
        estado: "En Producción",
        origen: "manual",
        cliente_id: null,
        fecha_pedido: null,
        fecha_compromiso: null,
        cancelada_el: null,
      },
      {
        id: "ot-2",
        organizacion_id: ORG_A,
        nomenclatura_id: "102-GRS011126-1",
        etiqueta: "GERMAIN #1",
        modelo: "40FT 2EJES",
        estado: "Pendiente",
        origen: "manual",
        cliente_id: "cli-1",
        fecha_pedido: "2026-02-09",
        fecha_compromiso: "2026-12-01",
        cancelada_el: null,
      },
      {
        // Cancelado: NO debe aparecer en ninguna sección aunque le falte todo
        id: "ot-cancelada",
        organizacion_id: ORG_A,
        nomenclatura_id: "103-INV011126-1",
        etiqueta: "Cancelado · POR CONFIRMAR",
        modelo: null,
        estado: "Pendiente",
        origen: "manual",
        cliente_id: null,
        fecha_pedido: null,
        fecha_compromiso: null,
        cancelada_el: "2026-11-27T10:00:00Z",
      },
      {
        // Otra organización: NO debe aparecer
        id: "ot-org-b",
        organizacion_id: ORG_B,
        nomenclatura_id: "104-INV011126-1",
        etiqueta: "Otro · POR CONFIRMAR",
        modelo: null,
        estado: "Pendiente",
        origen: "manual",
        cliente_id: null,
        fecha_pedido: null,
        fecha_compromiso: null,
        cancelada_el: null,
      },
    ],
    productos: [
      { id: "p-1", organizacion_id: ORG_A, nombre: "Placa A", costo: null },
      { id: "p-2", organizacion_id: ORG_A, nombre: "Placa B", costo: 0 },
      { id: "p-3", organizacion_id: ORG_A, nombre: "Placa C", costo: 450 },
      { id: "p-b", organizacion_id: ORG_B, nombre: "Placa Org B", costo: null },
    ],
    proyectos: [
      {
        id: "pry-1",
        organizacion_id: ORG_A,
        folio: "PRY-0010",
        nombre: "CLIENTE X — 2 Plataformas · POR CONFIRMAR",
        estado: "activo",
        origen: "carga_inicial",
        cliente_id: "cli-1",
        fecha_pedido: null,
        cliente: { id: "cli-1", nombre_razon_social: "CLIENTE X" },
      },
      {
        // Proyecto activo SIN marca POR CONFIRMAR: no debe salir
        id: "pry-2",
        organizacion_id: ORG_A,
        folio: "PRY-0011",
        nombre: "CLIENTE Y — 1 Dolly",
        estado: "activo",
        origen: "carga_inicial",
        cliente_id: "cli-2",
        fecha_pedido: "2026-02-09",
      },
      {
        // Proyecto fusionado aunque diga POR CONFIRMAR: no debe salir
        id: "pry-3",
        organizacion_id: ORG_A,
        folio: "PRY-0012",
        nombre: "CLIENTE Z · POR CONFIRMAR",
        estado: "fusionado",
        origen: "carga_inicial",
      },
      {
        // Otra organización: no debe salir
        id: "pry-b",
        organizacion_id: ORG_B,
        folio: "PRY-0001",
        nombre: "OTRA ORG · POR CONFIRMAR",
        estado: "activo",
        origen: "carga_inicial",
      },
    ],
  });

  const res = await obtenerPendientesCompletar(mock, ORG_A);
  assertEquals(res.contadores.proyectos_por_confirmar, 1);
  assertEquals(res.secciones.proyectos_por_confirmar[0].id, "pry-1");
  assertEquals(res.secciones.proyectos_por_confirmar[0].folio, "PRY-0010");
  assertEquals(res.contadores.por_confirmar, 1);
  assertEquals(res.contadores.sin_cliente, 1);
  assertEquals(res.contadores.sin_fecha_pedido, 1);
  assertEquals(res.contadores.sin_fecha_compromiso, 1);
  assertEquals(res.contadores.sin_modelo_medida, 1);
  assertEquals(res.contadores.productos_sin_costo, 2);
  assertEquals(res.secciones.por_confirmar[0].id, "ot-1");
});

Deno.test("pendientes_completar: pagina más allá de 1000 filas sin truncar", async () => {
  const ordenes: any[] = [];
  for (let i = 1; i <= 1250; i++) {
    ordenes.push({
      id: `ot-${i}`,
      organizacion_id: ORG_A,
      nomenclatura_id: `${i}-INV011126-1`,
      etiqueta: i <= 1005 ? `Equipo ${i} · POR CONFIRMAR` : `Equipo ${i}`,
      modelo: "40FT",
      estado: "Pendiente",
      origen: "manual",
      cliente_id: "cli-1",
      fecha_pedido: "2026-11-01",
      fecha_compromiso: "2026-12-01",
      cancelada_el: null,
    });
  }
  const productos: any[] = [];
  for (let i = 1; i <= 1120; i++) {
    productos.push({ id: `prod-${i}`, organizacion_id: ORG_A, nombre: `Prod ${i}`, costo: null });
  }

  const mock = crearMockSupabase({ ordenes, productos });
  const res = await obtenerPendientesCompletar(mock, ORG_A);
  assertEquals(res.contadores.por_confirmar, 1005);
  assertEquals(res.contadores.productos_sin_costo, 1120);
});

Deno.test("pendientes_completar: propaga errores de consulta (nunca oculta como sin pendientes)", async () => {
  const mockErrOrd = crearMockSupabase({ fallarTabla: "ordenes_trabajo" });
  await assertRejects(() => obtenerPendientesCompletar(mockErrOrd, ORG_A), Error, "Error simulado");

  const mockErrProd = crearMockSupabase({ fallarTabla: "productos" });
  await assertRejects(() => obtenerPendientesCompletar(mockErrProd, ORG_A), Error, "Error simulado");

  const mockErrProy = crearMockSupabase({ fallarTabla: "proyectos_pedido" });
  await assertRejects(() => obtenerPendientesCompletar(mockErrProy, ORG_A), Error, "Error simulado");
});

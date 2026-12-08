import { assertEquals, assert, assertRejects } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import {
  guardarParametrosCosteo,
  obtenerParametrosCosteo,
  recalcularPreciosVenta,
} from "./catalogo_costos.ts";

const ORG_A = "00000000-0000-0000-0000-000000000001";
const ORG_B = "00000000-0000-0000-0000-0000000000bb";

// Columnas reales (migraciones 20261007_01 y 20261016_01). Simulador estricto:
// cualquier columna inexistente en select/eq/insert/update revienta.
const ESQUEMA: Record<string, Set<string>> = {
  parametros_costeo: new Set(["id", "organizacion_id", "clave", "valor", "created_at", "updated_at"]),
  costos_historial: new Set([
    "id", "organizacion_id", "tabla", "registro_id", "concepto", "campo",
    "valor_anterior", "valor_nuevo", "usuario_id", "creado_en",
  ]),
};

function validar(tabla: string, cols: string[]) {
  const validas = ESQUEMA[tabla];
  if (!validas) throw new Error(`Tabla no registrada en simulador estricto: ${tabla}`);
  for (const c of cols) {
    if (!validas.has(c)) throw new Error(`Columna inexistente en ${tabla}: "${c}"`);
  }
}

function crearMock(estado: Record<string, any[]>, rpcImpl?: (name: string, args: any) => any) {
  const rpcs: Array<{ name: string; args: any }> = [];
  const client = {
    estado,
    rpcs,
    rpc(name: string, args: any) {
      rpcs.push({ name, args });
      return Promise.resolve(rpcImpl ? rpcImpl(name, args) : { data: 0, error: null });
    },
    from(tabla: string) {
      const filtros: Array<(r: any) => boolean> = [];
      let modo: "select" | "update" = "select";
      let cambios: any = null;
      const filas = () => (estado[tabla] ||= []).filter((r) => filtros.every((f) => f(r)));
      const b: any = {
        select(sel = "*") {
          if (sel.trim() !== "*") validar(tabla, sel.split(",").map((s) => s.trim()).filter(Boolean));
          return b;
        },
        eq(col: string, val: any) {
          validar(tabla, [col]);
          filtros.push((r) => r[col] === val);
          return b;
        },
        in(col: string, vals: any[]) {
          validar(tabla, [col]);
          filtros.push((r) => vals.includes(r[col]));
          return b;
        },
        insert(items: any[]) {
          for (const it of items) validar(tabla, Object.keys(it));
          const nuevos = items.map((it, i) => ({ id: `${tabla}-${(estado[tabla] ||= []).length + i + 1}`, ...it }));
          estado[tabla].push(...nuevos);
          const r: any = {
            select: () => r,
            single: async () => ({ data: nuevos[0], error: null }),
            then: (res: any) => res({ data: nuevos, error: null }),
          };
          return r;
        },
        update(c: any) {
          validar(tabla, Object.keys(c));
          modo = "update";
          cambios = c;
          return b;
        },
        async maybeSingle() {
          return { data: filas()[0] ?? null, error: null };
        },
        async single() {
          const f = filas()[0];
          if (modo === "update" && f) Object.assign(f, cambios);
          return { data: f ?? null, error: f ? null : new Error("not found") };
        },
        then(res: any) {
          return res({ data: filas(), error: null });
        },
      };
      return b;
    },
  };
  return client;
}

Deno.test("margen_venta_pct: crea el parámetro {general} y registra historial", async () => {
  const db = crearMock({ parametros_costeo: [], costos_historial: [] });
  const r = await guardarParametrosCosteo(db, ORG_A, "u1", { margen_venta_pct: { general: 0.4 } });
  assertEquals(r.margen_venta_pct.valor, { general: 0.4 });
  assertEquals(db.estado.parametros_costeo.length, 1);
  assertEquals(db.estado.parametros_costeo[0].clave, "margen_venta_pct");
  assertEquals(db.estado.parametros_costeo[0].organizacion_id, ORG_A);
  assertEquals(db.estado.costos_historial[0].campo, "margen_venta_pct");
  assertEquals(JSON.parse(db.estado.costos_historial[0].valor_nuevo), { general: 0.4 });
});

Deno.test("margen_venta_pct: actualiza el existente de su organización sin tocar el de otra", async () => {
  const db = crearMock({
    parametros_costeo: [
      { id: "pa", organizacion_id: ORG_A, clave: "margen_venta_pct", valor: { general: 0.35 } },
      { id: "pb", organizacion_id: ORG_B, clave: "margen_venta_pct", valor: { general: 0.5 } },
    ],
    costos_historial: [],
  });
  await guardarParametrosCosteo(db, ORG_A, "u1", { margen_venta_pct: { general: 0.28 } });
  assertEquals(db.estado.parametros_costeo.find((p) => p.id === "pa")!.valor, { general: 0.28 });
  assertEquals(db.estado.parametros_costeo.find((p) => p.id === "pb")!.valor, { general: 0.5 });
});

Deno.test("margen_venta_pct: valida rango y tipo", async () => {
  const db = crearMock({ parametros_costeo: [], costos_historial: [] });
  for (const malo of [{ general: 11 }, { general: -1 }, { general: NaN }, { general: "0.3" as any }, {} as any]) {
    await assertRejects(
      () => guardarParametrosCosteo(db, ORG_A, "u1", { margen_venta_pct: malo }),
      Error,
      "debe ser",
    );
  }
  await assertRejects(
    () => guardarParametrosCosteo(db, ORG_A, "u1", { margen_venta_pct: null as any }),
    Error,
    "debe ser",
  );
  assertEquals(db.estado.parametros_costeo.length, 0);
});

Deno.test("obtenerParametrosCosteo devuelve margen_venta_pct (o null) filtrando por organización", async () => {
  const db = crearMock({
    parametros_costeo: [
      { id: "pa", organizacion_id: ORG_A, clave: "margen_venta_pct", valor: { general: 0.35 } },
      { id: "pb", organizacion_id: ORG_B, clave: "margen_venta_pct", valor: { general: 0.9 } },
    ],
  });
  assertEquals((await obtenerParametrosCosteo(db, ORG_A)).margen_venta_pct, { general: 0.35 });
  assertEquals((await obtenerParametrosCosteo(db, "otra")).margen_venta_pct, null);
});

Deno.test("recalcularPreciosVenta: llama la RPC con la organización dada y devuelve el conteo", async () => {
  const db = crearMock({}, () => ({ data: 12, error: null }));
  assertEquals(await recalcularPreciosVenta(db, ORG_A), { actualizados: 12 });
  assertEquals(db.rpcs, [{ name: "recalcular_precios_venta", args: { p_org: ORG_A } }]);
});

Deno.test("recalcularPreciosVenta: error de la RPC y organización vacía se rechazan", async () => {
  const dbMal = crearMock({}, () => ({ data: null, error: { message: "boom" } }));
  await assertRejects(() => recalcularPreciosVenta(dbMal, ORG_A), Error, "No se pudieron recalcular los precios: boom");
  const dbVacio = crearMock({});
  await assertRejects(() => recalcularPreciosVenta(dbVacio, ""), Error, "Organización requerida");
  assertEquals(dbVacio.rpcs.length, 0);
  const dbRaro = crearMock({}, () => ({ data: "abc", error: null }));
  await assertRejects(() => recalcularPreciosVenta(dbRaro, ORG_A), Error, "inválida");
  assert(true);
});

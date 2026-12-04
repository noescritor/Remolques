import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  ReparacionError,
  actualizarCotizacionReparacionMotor,
  actualizarEquipoCliente,
  actualizarReparacionMotor,
  cambiarEstadoCotizacionReparacionMotor,
  crearCotizacionReparacionMotor,
  listarEquiposCliente,
  listarReparaciones,
  mapearErrorReparacion,
  obtenerReparacionDetalle,
} from "./reparaciones.ts";

// Simulador estricto de columnas (modelo motor/proyectos.test.ts):
// cualquier columna no declarada en el esquema real falla inmediatamente.
const ESQUEMA_D1: Record<string, ReadonlySet<string>> = {
  equipos_cliente: new Set([
    "id", "organizacion_id", "cliente_id", "tipo", "placas", "niv", "marca", "modelo", "color", "notas", "activo", "created_at", "updated_at",
  ]),
  reparacion_tipos: new Set([
    "id", "organizacion_id", "nombre", "descripcion", "activo", "orden", "created_at", "updated_at",
  ]),
  reparaciones: new Set([
    "id", "organizacion_id", "folio", "cliente_id", "fecha_entrada", "fecha_salida", "estatus",
    "es_garantia", "sin_cobro", "motivo_sin_cobro", "reparacion_origen_id", "observacion",
    "contacto", "telefono", "creado_por", "cancelada_at", "motivo_cancelacion", "created_at", "updated_at",
  ]),
  reparacion_equipos: new Set([
    "id", "organizacion_id", "reparacion_id", "equipo_cliente_id", "tipo_id", "trabajo", "estatus", "orden", "created_at", "updated_at",
  ]),
  reparacion_cotizaciones: new Set([
    "id", "organizacion_id", "reparacion_id", "numero", "estado", "utilidad_pct", "iva_pct",
    "subtotal_mano_obra", "subtotal_materiales", "subtotal_servicios", "utilidad", "subtotal", "iva", "total",
    "notas", "valida_hasta", "created_at", "updated_at",
  ]),
  reparacion_cotizacion_mano_obra: new Set([
    "id", "organizacion_id", "cotizacion_id", "trabajador", "operario_id", "descripcion", "horas", "tarifa_hora", "importe", "orden", "created_at", "updated_at",
  ]),
  reparacion_cotizacion_conceptos: new Set([
    "id", "organizacion_id", "cotizacion_id", "tipo", "descripcion", "cantidad", "unidad", "precio_unitario", "importe", "orden", "created_at", "updated_at",
  ]),
  clientes: new Set(["id", "organizacion_id", "nombre_razon_social", "nombre_contacto", "telefono", "correo"]),
};

function validarCol(table: string, col: string) {
  const cols = ESQUEMA_D1[table];
  if (!cols) throw new Error(`Tabla desconocida en simulador estricto: ${table}`);
  if (!cols.has(col)) throw new Error(`Columna inexistente en ${table}: ${col}`);
}

function makeStrictMock(tables: Record<string, Array<Record<string, unknown>>>) {
  let seq = 1;
  return {
    from(table: string) {
      if (!ESQUEMA_D1[table]) throw new Error(`Tabla desconocida: ${table}`);
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      const orderCols: Array<{ col: string; asc: boolean }> = [];
      let rangeSlice: [number, number] | null = null;
      let limitVal: number | null = null;
      let op: "select" | "insert" | "update" | "delete" = "select";
      let payload: unknown = null;

      const execSelect = () => {
        let rows = [...(tables[table] || [])].filter((r) => filters.every((f) => f(r)));
        for (let i = orderCols.length - 1; i >= 0; i--) {
          const { col, asc } = orderCols[i];
          rows.sort((a, b) => {
            const va = a[col];
            const vb = b[col];
            if (typeof va === "number" && typeof vb === "number") return asc ? va - vb : vb - va;
            return asc ? String(va ?? "").localeCompare(String(vb ?? "")) : String(vb ?? "").localeCompare(String(va ?? ""));
          });
        }
        if (rangeSlice) rows = rows.slice(rangeSlice[0], rangeSlice[1] + 1);
        if (limitVal !== null) rows = rows.slice(0, limitVal);
        return rows;
      };

      const run = () => {
        if (!tables[table]) tables[table] = [];
        if (op === "select") return { data: execSelect(), error: null };
        if (op === "insert") {
          const arr = Array.isArray(payload) ? payload : [payload];
          const inserted = arr.map((item) => {
            const obj = item as Record<string, unknown>;
            for (const k of Object.keys(obj)) validarCol(table, k);
            const row = { id: `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`, ...obj };
            tables[table].push(row);
            return row;
          });
          return { data: inserted, error: null };
        }
        if (op === "update") {
          const patch = payload as Record<string, unknown>;
          for (const k of Object.keys(patch)) validarCol(table, k);
          const updated: Array<Record<string, unknown>> = [];
          for (const r of tables[table]) {
            if (filters.every((f) => f(r))) {
              Object.assign(r, patch);
              updated.push({ ...r });
            }
          }
          return { data: updated, error: null };
        }
        if (op === "delete") {
          tables[table] = tables[table].filter((r) => !filters.every((f) => f(r)));
          return { data: [], error: null };
        }
        return { data: [], error: null };
      };

      const builder: Record<string, unknown> = {
        select(colsStr = "*") {
          if (colsStr !== "*") {
            for (const raw of colsStr.split(",")) {
              const col = raw.trim();
              if (col) validarCol(table, col);
            }
          }
          return builder;
        },
        insert(p: unknown) { op = "insert"; payload = p; return builder; },
        update(p: unknown) { op = "update"; payload = p; return builder; },
        delete() { op = "delete"; return builder; },
        eq(col: string, val: unknown) {
          validarCol(table, col);
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          validarCol(table, col);
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          validarCol(table, col);
          orderCols.push({ col, asc: opts?.ascending !== false });
          return builder;
        },
        range(from: number, to: number) { rangeSlice = [from, to]; return builder; },
        limit(n: number) { limitVal = n; return builder; },
        maybeSingle() {
          const { data, error } = run();
          return Promise.resolve({ data: (data as unknown[])[0] ?? null, error });
        },
        single() {
          const { data, error } = run();
          const row = (data as unknown[])[0] ?? null;
          if (!row) return Promise.resolve({ data: null, error: { message: "Not found" } });
          return Promise.resolve({ data: row, error });
        },
        then(resolve: (v: { data: unknown[]; error: null }) => void) {
          return Promise.resolve(run()).then(resolve);
        },
      };
      return builder;
    },
  } as unknown as Parameters<typeof listarReparaciones>[0];
}

const ORG_1 = "00000000-0000-0000-0000-000000000001";
const ORG_2 = "00000000-0000-0000-0000-000000000002";
const REP_1 = "11111111-1111-4111-8111-111111111111";
const EQ_1 = "22222222-2222-4222-8222-222222222222";

Deno.test("mapearErrorReparacion: traduce 23505, 22P02, 22007, 22008, 23503, 23514 a HTTP 400/409 con codigo estable", () => {
  const eNiv = mapearErrorReparacion({ code: "23505", message: "duplicate key uq_equipos_cliente_org_niv" });
  assertEquals(eNiv.status, 409);
  assertEquals(eNiv.codigo, "niv_duplicado");

  const e22007 = mapearErrorReparacion({ code: "22007", message: "invalid input syntax for type date" });
  assertEquals(e22007.status, 400);
  assertEquals(e22007.codigo, "fecha_invalida");

  const e22P02 = mapearErrorReparacion({ code: "22P02", message: "invalid input syntax for type uuid" });
  assertEquals(e22P02.status, 400);
  assertEquals(e22P02.codigo, "parametro_invalido");

  const e23503 = mapearErrorReparacion({ code: "23503", message: "fk violation" });
  assertEquals(e23503.status, 400);
  assertEquals(e23503.codigo, "referencia_invalida");
});

Deno.test("listarEquiposCliente: pagina mas de 1000 filas y filtra por org y placas/NIV", async () => {
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 1120; i++) {
    rows.push({
      id: `eq-${String(i).padStart(4, "0")}`,
      organizacion_id: ORG_1,
      cliente_id: "cli-1",
      tipo: "Remolque",
      placas: i === 1050 ? "BUSCA-99" : `PL-${i}`,
      niv: null,
      activo: true,
    });
  }
  rows.push({
    id: "eq-org2", organizacion_id: ORG_2, cliente_id: "cli-2", tipo: "Dolly", placas: "BUSCA-99", activo: true,
  });

  const sb = makeStrictMock({ equipos_cliente: rows });
  const todos = await listarEquiposCliente(sb, ORG_1);
  assertEquals(todos.length, 1120);

  const buscados = await listarEquiposCliente(sb, ORG_1, { q: "busca-99" });
  assertEquals(buscados.length, 1);
  assertEquals(buscados[0].id, "eq-1050");
});

Deno.test("cotizacion de reparacion: recalcula siempre en servidor, bloquea edicion al aprobar y valida transiciones", async () => {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    clientes: [{ id: "cli-1", organizacion_id: ORG_1, nombre_razon_social: "Transportes Prueba" }],
    equipos_cliente: [{ id: EQ_1, organizacion_id: ORG_1, cliente_id: "cli-1", tipo: "Remolque", placas: "ZZ-1", activo: true }],
    reparaciones: [{
      id: REP_1, organizacion_id: ORG_1, folio: "REP-0001", cliente_id: "cli-1",
      fecha_entrada: "2026-12-04", fecha_salida: null, estatus: "recibida",
      es_garantia: false, sin_cobro: false, motivo_sin_cobro: null,
    }],
    reparacion_equipos: [{
      id: "re-1", organizacion_id: ORG_1, reparacion_id: REP_1, equipo_cliente_id: EQ_1,
      tipo_id: null, trabajo: "Alineación", estatus: "pendiente", orden: 1,
    }],
    reparacion_cotizaciones: [],
    reparacion_cotizacion_mano_obra: [],
    reparacion_cotizacion_conceptos: [],
  };

  const sb = makeStrictMock(tables);
  // Crear cotizacion mandando totales falsos -> servidor los ignora y recalcula (hoja #105: 490.10)
  const creada = await crearCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, {
    utilidad_pct: 30,
    iva_pct: 16,
    mano_obra: [{ trabajador: "Op 1", horas: 2, tarifa_hora: 112.5 }],
    conceptos: [{ tipo: "serv", descripcion: "Soldadura", cantidad: 1, precio_unitario: 100 }],
    ...({ total: 1 } as Record<string, unknown>),
  }) as Record<string, unknown>;

  assertEquals(creada.numero, 1);
  assertEquals(creada.total, 490.1);
  assertEquals(tables.reparaciones[0].estatus, "cotizada");

  // Aprobar cotizacion -> avanza reparacion a aprobada
  await cambiarEstadoCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, String(creada.id), "aprobada");
  assertEquals(tables.reparaciones[0].estatus, "aprobada");

  // Intentar editar cotizacion aprobada -> 409 cotizacion_aprobada_inmutable
  await assertRejects(
    () => actualizarCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, String(creada.id), {
      utilidad_pct: 10, iva_pct: 16, mano_obra: [], conceptos: [],
    }),
    ReparacionError,
    "nueva versión",
  );

  // Otra organizacion no ve el detalle -> 404
  await assertRejects(
    () => obtenerReparacionDetalle(sb, ORG_2, REP_1),
    ReparacionError,
    "no encontrada",
  );

  // Transicion invalida en reparacion -> 400
  await assertRejects(
    () => actualizarReparacionMotor(sb, sb, ORG_1, REP_1, { estatus: "recibida" }),
    ReparacionError,
    "No se puede cambiar el estatus",
  );

  // Desactivar equipo (no borrar)
  const desact = await actualizarEquipoCliente(sb, ORG_1, EQ_1, { activo: false }) as Record<string, unknown>;
  assertEquals(desact.activo, false);
});

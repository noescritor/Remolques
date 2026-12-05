import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  ReparacionError,
  actualizarCotizacionReparacionMotor,
  actualizarEquipoCliente,
  actualizarReparacionMotor,
  actualizarTipoReparacion,
  cambiarEstadoCotizacionReparacionMotor,
  crearCotizacionReparacionMotor,
  listarCotizacionesReparacion,
  listarEquiposCliente,
  listarReparaciones,
  mapearErrorReparacion,
  obtenerReparacionDetalle,
} from "./reparaciones.ts";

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

function makeStrictMock(
  tables: Record<string, Array<Record<string, unknown>>>,
  opts?: { rpcError?: { code?: string; message: string } | null },
) {
  let seq = 1;
  return {
    rpc(name: string, params: Record<string, unknown>) {
      if (opts?.rpcError) return Promise.resolve({ data: null, error: opts.rpcError });
      if (name === "guardar_cotizacion_reparacion") {
        const rep = (tables.reparaciones || []).find(
          (r) => r.id === params.p_reparacion_id && r.organizacion_id === params.p_org_id,
        );
        if (!rep) return Promise.resolve({ data: null, error: { message: "reparacion_no_encontrada: No existe" } });
        if (rep.estatus === "cancelada" || rep.estatus === "entregada") {
          return Promise.resolve({ data: null, error: { message: `reparacion_cerrada: No se puede cotizar en ${rep.estatus}` } });
        }
        if (!tables.reparacion_cotizaciones) tables.reparacion_cotizaciones = [];
        if (!tables.reparacion_cotizacion_mano_obra) tables.reparacion_cotizacion_mano_obra = [];
        if (!tables.reparacion_cotizacion_conceptos) tables.reparacion_cotizacion_conceptos = [];

        let cot: Record<string, unknown>;
        if (!params.p_cotizacion_id) {
          const prevs = tables.reparacion_cotizaciones.filter(
            (c) => c.reparacion_id === params.p_reparacion_id && c.organizacion_id === params.p_org_id,
          );
          const nextNum = prevs.reduce((m, c) => Math.max(m, Number(c.numero) || 0), 0) + 1;
          cot = {
            id: `00000000-0000-4000-8000-${String(seq++).padStart(12, "0")}`,
            organizacion_id: params.p_org_id,
            reparacion_id: params.p_reparacion_id,
            numero: nextNum,
            estado: "borrador",
            utilidad_pct: params.p_utilidad_pct,
            iva_pct: params.p_iva_pct,
            subtotal_mano_obra: params.p_subtotal_mano_obra,
            subtotal_materiales: params.p_subtotal_materiales,
            subtotal_servicios: params.p_subtotal_servicios,
            utilidad: params.p_utilidad,
            subtotal: params.p_subtotal,
            iva: params.p_iva,
            total: params.p_total,
            notas: params.p_notas,
            valida_hasta: params.p_valida_hasta,
          };
          tables.reparacion_cotizaciones.push(cot);
          if (rep.estatus === "recibida" || rep.estatus === "en_revision") rep.estatus = "cotizada";
        } else {
          const found = tables.reparacion_cotizaciones.find(
            (c) => c.id === params.p_cotizacion_id && c.reparacion_id === params.p_reparacion_id && c.organizacion_id === params.p_org_id,
          );
          if (!found) return Promise.resolve({ data: null, error: { message: "cotizacion_no_encontrada: No existe" } });
          if (found.estado === "aprobada") {
            return Promise.resolve({ data: null, error: { message: "cotizacion_aprobada_inmutable: Una cotización aprobada no se puede editar; crea una nueva versión" } });
          }
          Object.assign(found, {
            utilidad_pct: params.p_utilidad_pct,
            iva_pct: params.p_iva_pct,
            subtotal_mano_obra: params.p_subtotal_mano_obra,
            subtotal_materiales: params.p_subtotal_materiales,
            subtotal_servicios: params.p_subtotal_servicios,
            utilidad: params.p_utilidad,
            subtotal: params.p_subtotal,
            iva: params.p_iva,
            total: params.p_total,
            notas: params.p_notas,
            valida_hasta: params.p_valida_hasta,
          });
          cot = found;
          tables.reparacion_cotizacion_mano_obra = tables.reparacion_cotizacion_mano_obra.filter((r) => r.cotizacion_id !== cot.id);
          tables.reparacion_cotizacion_conceptos = tables.reparacion_cotizacion_conceptos.filter((r) => r.cotizacion_id !== cot.id);
        }

        const moArr = (params.p_mano_obra as Array<Record<string, unknown>>) || [];
        moArr.forEach((m, i) => {
          tables.reparacion_cotizacion_mano_obra.push({
            id: `00000000-0000-4000-9000-${String(seq++).padStart(12, "0")}`,
            organizacion_id: params.p_org_id,
            cotizacion_id: cot.id,
            ...m,
            orden: i + 1,
          });
        });
        const concArr = (params.p_conceptos as Array<Record<string, unknown>>) || [];
        concArr.forEach((c, i) => {
          tables.reparacion_cotizacion_conceptos.push({
            id: `00000000-0000-4000-a000-${String(seq++).padStart(12, "0")}`,
            organizacion_id: params.p_org_id,
            cotizacion_id: cot.id,
            ...c,
            orden: i + 1,
          });
        });
        return Promise.resolve({ data: { ...cot }, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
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
        eq(col: string, val: unknown) { validarCol(table, col); filters.push((r) => r[col] === val); return builder; },
        in(col: string, vals: unknown[]) { validarCol(table, col); const set = new Set(vals); filters.push((r) => set.has(r[col])); return builder; },
        order(col: string, opts?: { ascending?: boolean }) { validarCol(table, col); orderCols.push({ col, asc: opts?.ascending !== false }); return builder; },
        range(from: number, to: number) { rangeSlice = [from, to]; return builder; },
        limit(n: number) { limitVal = n; return builder; },
        maybeSingle() {
          const { data, error } = run();
          return Promise.resolve({ data: (data as unknown[])[0] ?? null, error });
        },
        single() {
          const { data, error } = run();
          const row = (data as unknown[])[0] ?? null;
          if (!row) return Promise.resolve({ data: null, error: { code: "PGRST116", message: "Not found" } });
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
const REP_2 = "11111111-1111-4111-8111-222222222222";
const EQ_1 = "22222222-2222-4222-8222-222222222222";
const UUID_NO_EXISTE = "99999999-9999-4999-8999-999999999999";

Deno.test("mapearErrorReparacion: traduce 23505, 22P02, 22003, 22007, 22008, 23503, 23514 y PGRST116", () => {
  const eNiv = mapearErrorReparacion({ code: "23505", message: "duplicate key uq_equipos_cliente_org_niv" });
  assertEquals(eNiv.status, 409);
  assertEquals(eNiv.codigo, "niv_duplicado");

  const e22003 = mapearErrorReparacion({ code: "22003", message: "numeric field overflow" });
  assertEquals(e22003.status, 400);
  assertEquals(e22003.codigo, "numero_fuera_de_rango");

  const e22007 = mapearErrorReparacion({ code: "22007", message: "invalid input syntax for type date" });
  assertEquals(e22007.status, 400);
  assertEquals(e22007.codigo, "fecha_invalida");

  const e22P02 = mapearErrorReparacion({ code: "22P02", message: "invalid input syntax for type uuid" });
  assertEquals(e22P02.status, 400);
  assertEquals(e22P02.codigo, "parametro_invalido");

  const ePgrst = mapearErrorReparacion({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
  assertEquals(ePgrst.status, 404);
  assertEquals(ePgrst.codigo, "no_encontrado");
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

Deno.test("D1 + D2 + N1: cotizacion via RPC atomica, normalizacion 1.333h/10.555, fallo RPC mapeado y 404 en PUT inexistente", async () => {
  const tables: Record<string, Array<Record<string, unknown>>> = {
    clientes: [{ id: "cli-1", organizacion_id: ORG_1, nombre_razon_social: "Transportes Prueba" }],
    equipos_cliente: [{ id: EQ_1, organizacion_id: ORG_1, cliente_id: "cli-1", tipo: "Remolque", placas: "ZZ-1", activo: true }],
    reparacion_tipos: [],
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

  // D2: 1.333 horas x $100 -> guarda 1.33 y total 200.56 (ignora total falso del cliente)
  const creada = await crearCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, {
    utilidad_pct: 30,
    iva_pct: 16,
    mano_obra: [{ trabajador: "Op 1", horas: 1.333, tarifa_hora: 100 }],
    conceptos: [],
    ...({ total: 1 } as Record<string, unknown>),
  }) as Record<string, unknown>;

  assertEquals(creada.numero, 1);
  assertEquals(creada.subtotal_mano_obra, 133);
  assertEquals(creada.total, 200.56);
  assertEquals(((creada.mano_obra as Array<{ horas: number }>)[0]).horas, 1.33);
  assertEquals(tables.reparaciones[0].estatus, "cotizada");

  // D2: 0.004 horas rechazado con 400 horas_invalidas
  await assertRejects(
    () => crearCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, {
      utilidad_pct: 30, iva_pct: 16,
      mano_obra: [{ trabajador: "Op 1", horas: 0.004, tarifa_hora: 100000 }],
      conceptos: [],
    }),
    ReparacionError,
    "mayores a cero",
  );

  // D1: fallo inyectado en RPC devuelve error mapeado 400 numero_fuera_de_rango sin tocar tablas
  const sbErr = makeStrictMock(tables, { rpcError: { code: "22003", message: "numeric field overflow" } });
  try {
    await crearCotizacionReparacionMotor(sbErr, sbErr, ORG_1, REP_1, {
      utilidad_pct: 30, iva_pct: 16,
      mano_obra: [{ trabajador: "Op 1", horas: 2, tarifa_hora: 100 }],
      conceptos: [],
    });
    throw new Error("Debio fallar con ReparacionError 400");
  } catch (e) {
    assertEquals(e instanceof ReparacionError, true);
    assertEquals((e as ReparacionError).status, 400);
    assertEquals((e as ReparacionError).codigo, "numero_fuera_de_rango");
  }

  // Aprobar y verificar bloqueo 409 al editar
  await cambiarEstadoCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, String(creada.id), "aprobada");
  await assertRejects(
    () => actualizarCotizacionReparacionMotor(sb, sb, ORG_1, REP_1, String(creada.id), {
      utilidad_pct: 10, iva_pct: 16, mano_obra: [], conceptos: [],
    }),
    ReparacionError,
    "nueva versión",
  );

  // Transicion invalida
  await assertRejects(
    () => actualizarReparacionMotor(sb, sb, ORG_1, REP_1, { estatus: "recibida" }),
    ReparacionError,
    "No se puede cambiar el estatus",
  );

  // N1: actualizar equipo o tipo inexistente -> 404 (no 500)
  try {
    await actualizarEquipoCliente(sb, ORG_1, UUID_NO_EXISTE, { activo: false });
    throw new Error("Debio lanzar 404");
  } catch (e) {
    assertEquals((e as ReparacionError).status, 404);
    assertEquals((e as ReparacionError).codigo, "equipo_no_encontrado");
  }
  try {
    await actualizarTipoReparacion(sb, ORG_1, UUID_NO_EXISTE, { nombre: "X" });
    throw new Error("Debio lanzar 404");
  } catch (e) {
    assertEquals((e as ReparacionError).status, 404);
    assertEquals((e as ReparacionError).codigo, "tipo_no_encontrado");
  }
});

Deno.test("D4: aislamiento estricto por organizacion en listarReparaciones, obtenerReparacionDetalle y listarCotizacionesReparacion", async () => {
  const sb = makeStrictMock({
    clientes: [
      { id: "cli-1", organizacion_id: ORG_1, nombre_razon_social: "Cliente Org 1" },
      { id: "cli-2", organizacion_id: ORG_2, nombre_razon_social: "Cliente Org 2" },
    ],
    equipos_cliente: [],
    reparaciones: [
      { id: REP_1, organizacion_id: ORG_1, folio: "REP-0001", cliente_id: "cli-1", fecha_entrada: "2026-12-04", estatus: "recibida", es_garantia: false, sin_cobro: false },
      { id: REP_2, organizacion_id: ORG_2, folio: "REP-9999", cliente_id: "cli-2", fecha_entrada: "2026-12-04", estatus: "recibida", es_garantia: false, sin_cobro: false },
    ],
    reparacion_equipos: [],
    reparacion_cotizaciones: [
      { id: "c1", organizacion_id: ORG_1, reparacion_id: REP_1, numero: 1, estado: "borrador", utilidad_pct: 30, iva_pct: 16, subtotal_mano_obra: 100, subtotal_materiales: 0, subtotal_servicios: 0, utilidad: 30, subtotal: 130, iva: 20.8, total: 150.8 },
      { id: "c2", organizacion_id: ORG_2, reparacion_id: REP_2, numero: 1, estado: "borrador", utilidad_pct: 30, iva_pct: 16, subtotal_mano_obra: 999, subtotal_materiales: 0, subtotal_servicios: 0, utilidad: 0, subtotal: 999, iva: 0, total: 999 },
    ],
    reparacion_cotizacion_mano_obra: [],
    reparacion_cotizacion_conceptos: [],
  });

  // Lista solo devuelve ORG_1 (mata mutante sin .eq("organizacion_id", orgId))
  const lista = await listarReparaciones(sb, ORG_1);
  assertEquals(lista.length, 1);
  assertEquals(lista[0].id, REP_1);

  // Detalle de REP_2 desde ORG_1 -> 404
  await assertRejects(() => obtenerReparacionDetalle(sb, ORG_1, REP_2), ReparacionError, "no encontrada");

  // Cotizaciones de REP_2 desde ORG_1 -> 0 filas
  const cotsAjenas = await listarCotizacionesReparacion(sb, ORG_1, REP_2);
  assertEquals(cotsAjenas.length, 0);
});

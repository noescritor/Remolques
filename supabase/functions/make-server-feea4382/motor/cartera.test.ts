import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  CarteraError,
  anularSeguimiento,
  listarCarteraParcialidadesPaginado,
  mapearErrorRpcCobranza,
  obtenerCartera,
  obtenerCarteraCliente,
  registrarSeguimiento,
} from "./cartera.ts";
import { CobrosError, actualizarPlanPago, registrarCobro } from "./cobros.ts";

function makeMockSupabase(tables: Record<string, Array<Record<string, unknown>>>) {
  return {
    from(table: string) {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      let orderCols: Array<{ col: string; asc: boolean }> = [];
      let rangeSlice: [number, number] | null = null;

      const exec = () => {
        let rows = [...(tables[table] || [])].filter((r) => filters.every((f) => f(r)));
        for (let i = orderCols.length - 1; i >= 0; i--) {
          const { col, asc } = orderCols[i];
          rows.sort((a, b) => {
            const va = String(a[col] ?? "");
            const vb = String(b[col] ?? "");
            return asc ? va.localeCompare(vb) : vb.localeCompare(va);
          });
        }
        if (rangeSlice) {
          rows = rows.slice(rangeSlice[0], rangeSlice[1] + 1);
        }
        return rows;
      };

      const builder: Record<string, unknown> = {
        select() { return builder; },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        neq(col: string, val: unknown) {
          filters.push((r) => r[col] !== val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        order(col: string, opts?: { ascending?: boolean }) {
          orderCols.push({ col, asc: opts?.ascending !== false });
          return builder;
        },
        range(from: number, to: number) {
          rangeSlice = [from, to];
          return builder;
        },
        single() {
          const rows = exec();
          if (rows.length === 0) return Promise.resolve({ data: null, error: { message: "Not found" } });
          return Promise.resolve({ data: rows[0], error: null });
        },
        then(resolve: (v: { data: unknown[]; error: null }) => void) {
          return Promise.resolve({ data: exec(), error: null }).then(resolve);
        },
      };
      return builder;
    },
  } as unknown as Parameters<typeof obtenerCartera>[0];
}

Deno.test("mapearErrorRpcCobranza: mapea errores reales de PG y 22P02 a 400/404", () => {
  assertEquals(mapearErrorRpcCobranza(new Error("cliente_no_encontrado: x")).status, 404);
  assertEquals(mapearErrorRpcCobranza(new Error("seguimiento_no_encontrado: x")).status, 404);
  assertEquals(mapearErrorRpcCobranza(new Error("promesa_incompleta: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("fecha_contacto_futura: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("cotizacion_no_pertenece_cliente: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("orden_no_pertenece_cliente: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("motivo_requerido: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza({ code: "22P02", message: "invalid input syntax" }).status, 400);
});

Deno.test("listarCarteraParcialidadesPaginado: pagina mas de 1000 parcialidades y filtra por org", async () => {
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 0; i < 1150; i++) {
    rows.push({
      parcialidad_id: `p-${String(i).padStart(4, "0")}`,
      organizacion_id: "org-1",
      cliente_id: "cli-1",
      cotizacion_id: "cot-1",
      numero: i + 1,
      fecha_vencimiento: "2026-11-01",
      monto_pendiente: 100,
    });
  }
  rows.push({
    parcialidad_id: "p-org2",
    organizacion_id: "org-2",
    cliente_id: "cli-2",
    cotizacion_id: "cot-2",
    numero: 1,
    fecha_vencimiento: "2026-11-01",
    monto_pendiente: 500,
  });

  const sb = makeMockSupabase({ v_cartera_parcialidades: rows });
  const res = await listarCarteraParcialidadesPaginado(sb, "org-1");
  assertEquals(res.length, 1150);
});

Deno.test("obtenerCartera: aislamiento org, filtros soloVencidos/q/bucket y promesas", async () => {
  const sb = makeMockSupabase({
    v_cartera_cotizacion: [
      {
        cotizacion_id: "cot-1", organizacion_id: "org-1", cliente_id: "cli-1", folio: "F1", estado: "Aprobada",
        total: 100000, cobrado: 0, saldo: 100000, vencido: 40000, por_vencer: 60000, sin_fecha: 0,
        bucket_1_30: 40000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-10", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "cot-2", organizacion_id: "org-1", cliente_id: "cli-2", folio: "F2", estado: "Aprobada",
        total: 50000, cobrado: 0, saldo: 50000, vencido: 0, por_vencer: 0, sin_fecha: 50000,
        bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: null, fecha_aprobacion_ref: "2026-11-01", dias_desde_aprobacion: 22,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "cot-org2", organizacion_id: "org-2", cliente_id: "cli-org2", folio: "F9", estado: "Aprobada",
        total: 90000, cobrado: 0, saldo: 90000, vencido: 90000, por_vencer: 0, sin_fecha: 0,
        bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 90000,
        parcialidad_mas_vieja: "2026-01-01", fecha_aprobacion_ref: "2026-01-01", dias_desde_aprobacion: 300,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
    ],
    clientes: [
      { id: "cli-1", organizacion_id: "org-1", nombre_razon_social: "Alpha Logistica" },
      { id: "cli-2", organizacion_id: "org-1", nombre_razon_social: "Beta Fletes" },
      { id: "cli-org2", organizacion_id: "org-2", nombre_razon_social: "Ajeno SA" },
    ],
    cobranza_seguimientos: [
      {
        id: "seg-1", organizacion_id: "org-1", cliente_id: "cli-1",
        fecha_contacto: "2026-11-18T12:00:00Z", medio: "llamada", resultado: "promesa_pago",
        promesa_fecha: "2026-11-21", promesa_monto: 20000, estado: "vigente",
      },
    ],
    pagos: [],
  });

  const full = await obtenerCartera(sb, "org-1", {}, "2026-11-23");
  assertEquals(full.clientes.length, 2);
  assertEquals(full.resumen.clientes_con_vencido, 1);
  assertEquals(full.resumen.promesas_incumplidas, 1);

  const soloV = await obtenerCartera(sb, "org-1", { soloVencidos: true }, "2026-11-23");
  assertEquals(soloV.clientes.length, 1);
  assertEquals(soloV.clientes[0].cliente_id, "cli-1");

  const porNombre = await obtenerCartera(sb, "org-1", { q: "beta" }, "2026-11-23");
  assertEquals(porNombre.clientes.length, 1);
  assertEquals(porNombre.clientes[0].cliente_id, "cli-2");

  await assertRejects(
    () => obtenerCarteraCliente(sb, "org-1", "cli-org2", "2026-11-23"),
    CarteraError,
    "Cliente no encontrado",
  );
});

Deno.test("registrarSeguimiento y anularSeguimiento validan UUID y monto antes de llamar RPC", async () => {
  const dummyClient = {} as Parameters<typeof registrarSeguimiento>[0];
  await assertRejects(
    () => registrarSeguimiento(dummyClient, "org-1", "u1", {
      cliente_id: "cli-1", medio: "llamada", resultado: "contactado", orden_trabajo_id: "no-uuid",
    }),
    CarteraError,
    "UUID válido",
  );
  await assertRejects(
    () => registrarSeguimiento(dummyClient, "org-1", "u1", {
      cliente_id: "cli-1", medio: "llamada", resultado: "promesa_pago", promesa_fecha: "2026-11-25", promesa_monto: "abc",
    }),
    CarteraError,
    "número mayor a cero",
  );
  await assertRejects(
    () => anularSeguimiento(dummyClient, "org-1", "u1", "no-uuid", "error"),
    CarteraError,
    "UUID válido",
  );
});

Deno.test("Limpieza E1 §5: 23505 en actualizarPlanPago -> 409 plan_activo_existente y monto no numerico -> 400", async () => {
  const dummyClient = {} as Parameters<typeof registrarCobro>[0];
  await assertRejects(
    () => registrarCobro(dummyClient, "org-1", "u1", {
      cotizacion_id: "cot-1", monto: Number("abc"), tipo_pago: "Efectivo",
    }),
    CobrosError,
    "número mayor a cero",
  );
  await assertRejects(
    () => registrarCobro(dummyClient, "org-1", "u1", {
      cotizacion_id: "cot-1", monto: 1000, tipo_pago: "Efectivo",
      aplicaciones: [{ orden_trabajo_id: "o1", monto: Number("abc") }],
    }),
    CobrosError,
    "número mayor a cero",
  );

  let calls = 0;
  const mockDup = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        update() { return this; },
        single() {
          calls += 1;
          if (calls === 1) {
            return Promise.resolve({ data: { id: "pl-1", cotizacion_id: "cot-1", orden_trabajo_id: null }, error: null });
          }
          return Promise.resolve({ data: null, error: { code: "23505", message: "duplicate key value violates unique constraint uq_planes_pago_activo_cot" } });
        },
      };
    },
  } as unknown as Parameters<typeof actualizarPlanPago>[0];

  try {
    await actualizarPlanPago(mockDup, "org-1", "pl-1", { activo: true });
    throw new Error("Debio lanzar CobrosError 409");
  } catch (err) {
    assertEquals(err instanceof CobrosError, true);
    assertEquals((err as CobrosError).status, 409);
    assertEquals((err as CobrosError).codigo, "plan_activo_existente");
  }
});

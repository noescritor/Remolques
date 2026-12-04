import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  CarteraError,
  anularSeguimiento,
  listarCarteraParcialidadesPaginado,
  mapearErrorRpcCobranza,
  obtenerCartera,
  obtenerCarteraCliente,
  obtenerResumenCartera,
  registrarSeguimiento,
} from "./cartera.ts";
import { CobrosError, actualizarPlanPago, registrarCobro } from "./cobros.ts";

function makeMockSupabase(
  tables: Record<string, Array<Record<string, unknown>>>,
  onTableQuery?: (table: string) => void,
) {
  return {
    from(table: string) {
      onTableQuery?.(table);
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
        is(col: string, val: unknown) {
          filters.push((r) => (r[col] ?? null) === val);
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

Deno.test("mapearErrorRpcCobranza: mapea errores reales de PG, 22007/22008 y 22P02 a 400/404", () => {
  assertEquals(mapearErrorRpcCobranza(new Error("cliente_no_encontrado: x")).status, 404);
  assertEquals(mapearErrorRpcCobranza(new Error("seguimiento_no_encontrado: x")).status, 404);
  assertEquals(mapearErrorRpcCobranza(new Error("promesa_incompleta: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("fecha_contacto_futura: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("cotizacion_no_pertenece_cliente: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("orden_no_pertenece_cliente: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza(new Error("motivo_requerido: x")).status, 400);
  assertEquals(mapearErrorRpcCobranza({ code: "22P02", message: "invalid input syntax" }).status, 400);
  const err22007 = mapearErrorRpcCobranza({ code: "22007", message: "invalid input syntax for type date" });
  assertEquals(err22007.status, 400);
  assertEquals(err22007.codigo, "fecha_invalida");
  const err22008 = mapearErrorRpcCobranza({ code: "22008", message: "date/time field value out of range" });
  assertEquals(err22008.status, 400);
  assertEquals(err22008.codigo, "fecha_invalida");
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

Deno.test("obtenerCartera: aislamiento org, orden, saldo 0 omitido, parcialidad mas vieja, multiples seguimientos y anulados", async () => {
  const sb = makeMockSupabase({
    v_cartera_cotizacion: [
      {
        cotizacion_id: "cot-1a", organizacion_id: "org-1", cliente_id: "cli-1", folio: "F1A", estado: "Aprobada",
        total: 60000, cobrado: 0, saldo: 60000, vencido: 30000, por_vencer: 30000, sin_fecha: 0,
        bucket_1_30: 30000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-15", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "cot-1b", organizacion_id: "org-1", cliente_id: "cli-1", folio: "F1B", estado: "Aprobada",
        total: 40000, cobrado: 0, saldo: 40000, vencido: 10000, por_vencer: 30000, sin_fecha: 0,
        bucket_1_30: 10000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-05", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "cot-2", organizacion_id: "org-1", cliente_id: "cli-2", folio: "F2", estado: "Aprobada",
        total: 50000, cobrado: 0, saldo: 50000, vencido: 0, por_vencer: 0, sin_fecha: 50000,
        bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: null, fecha_aprobacion_ref: "2026-11-01", dias_desde_aprobacion: 22,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      // Saldo 0 debe omitirse (mata M18)
      {
        cotizacion_id: "cot-cero", organizacion_id: "org-1", cliente_id: "cli-cero", folio: "F0", estado: "Pagada",
        total: 10000, cobrado: 10000, saldo: 0, vencido: 0, por_vencer: 0, sin_fecha: 0,
        bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: null, fecha_aprobacion_ref: "2026-11-01", dias_desde_aprobacion: 22,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      // Cotizacion de otra org debe excluirse (mata M11)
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
      { id: "cli-cero", organizacion_id: "org-1", nombre_razon_social: "Cero Deuda" },
      { id: "cli-org2", organizacion_id: "org-2", nombre_razon_social: "Ajeno SA" },
      // Mismo id en otra org para probar filtro de org en clientes (mata M14)
      { id: "cli-1", organizacion_id: "org-2", nombre_razon_social: "Nombre Org2" },
    ],
    cobranza_seguimientos: [
      // Seguimiento anulado mas reciente debe ignorarse (mata M10)
      {
        id: "seg-anulado", organizacion_id: "org-1", cliente_id: "cli-1",
        fecha_contacto: "2026-11-22T12:00:00Z", medio: "whatsapp", resultado: "contactado",
        estado: "anulado",
      },
      // Seguimiento de otra org para mismo cliente_id debe ignorarse (mata M13)
      {
        id: "seg-org2", organizacion_id: "org-2", cliente_id: "cli-1",
        fecha_contacto: "2026-11-23T12:00:00Z", medio: "llamada", resultado: "rechaza_pago",
        estado: "vigente",
      },
      // Seguimiento vigente mas reciente (mata M25: debe elegirse este y no el viejo)
      {
        id: "seg-nuevo", organizacion_id: "org-1", cliente_id: "cli-1",
        fecha_contacto: "2026-11-18T12:00:00Z", medio: "llamada", resultado: "promesa_pago",
        promesa_fecha: "2026-11-21", promesa_monto: 20000, estado: "vigente",
      },
      // Seguimiento vigente mas viejo
      {
        id: "seg-viejo", organizacion_id: "org-1", cliente_id: "cli-1",
        fecha_contacto: "2026-11-10T12:00:00Z", medio: "correo", resultado: "sin_respuesta",
        estado: "vigente",
      },
    ],
    cotizaciones: [
      { id: "cot-1a", organizacion_id: "org-1", cliente_id: "cli-1", estado: "Aprobada" },
      { id: "cot-1b", organizacion_id: "org-1", cliente_id: "cli-1", estado: "Aprobada" },
      { id: "cot-2", organizacion_id: "org-1", cliente_id: "cli-2", estado: "Aprobada" },
      // O5: cotizacion aprobada sin cliente_id
      { id: "cot-sin-cli", organizacion_id: "org-1", cliente_id: null, estado: "Aprobada" },
    ],
    // Pago de otro cliente y pago anulado de cli-1 NO deben cumplir la promesa de cli-1 (mata M26 y M28)
    pagos: [
      { id: "p-otro", organizacion_id: "org-1", cotizacion_id: "cot-2", monto: 25000, fecha: "2026-11-20", estado: "vigente" },
      { id: "p-anulado", organizacion_id: "org-1", cotizacion_id: "cot-1a", monto: 20000, fecha: "2026-11-20", estado: "anulado" },
    ],
  });

  const full = await obtenerCartera(sb, "org-1", {}, "2026-11-23");
  assertEquals(full.fecha_corte, "2026-11-23"); // mata M30
  assertEquals(full.clientes.length, 2); // cli-cero y cli-org2 excluidos
  assertEquals(full.clientes[0].cliente_id, "cli-1"); // mayor vencido primero (mata M16)
  assertEquals(full.clientes[0].cliente_nombre, "Alpha Logistica"); // no tomo nombre de org-2
  assertEquals(full.clientes[0].parcialidad_mas_vieja, "2026-11-05"); // minimo entre 11-15 y 11-05 (mata M19)
  assertEquals(full.clientes[0].ultimo_contacto_resultado, "promesa_pago"); // ignoro anulado, org-2 y seg-viejo
  assertEquals(full.clientes[0].dias_sin_contacto, 5);
  assertEquals(full.resumen.clientes_con_vencido, 1);
  assertEquals(full.resumen.promesas_incumplidas, 1); // mata M24
  assertEquals(full.resumen.cotizaciones_sin_cliente, 1); // O5

  const soloV = await obtenerCartera(sb, "org-1", { soloVencidos: true }, "2026-11-23");
  assertEquals(soloV.clientes.length, 1); // mata M17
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

Deno.test("D1 + O1: promesa cumplida con cotizacion liquidada (obtenerCartera y obtenerCarteraCliente) y pagos ajenos/anulados/fuera de ventana", async () => {
  const sb = makeMockSupabase({
    v_cartera_cotizacion: [
      {
        cotizacion_id: "cot-A", organizacion_id: "org-1", cliente_id: "cli-1", folio: "FA", estado: "Aprobada",
        total: 100000, cobrado: 0, saldo: 100000, vencido: 50000, por_vencer: 50000, sin_fecha: 0,
        bucket_1_30: 50000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-10", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
      {
        cotizacion_id: "cot-C", organizacion_id: "org-1", cliente_id: "cli-2", folio: "FC", estado: "Aprobada",
        total: 80000, cobrado: 0, saldo: 80000, vencido: 80000, por_vencer: 0, sin_fecha: 0,
        bucket_1_30: 80000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-10", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
    ],
    v_cartera_parcialidades: [],
    clientes: [
      { id: "cli-1", organizacion_id: "org-1", nombre_razon_social: "Alpha" },
      { id: "cli-2", organizacion_id: "org-1", nombre_razon_social: "Beta" },
    ],
    cotizaciones: [
      { id: "cot-A", organizacion_id: "org-1", cliente_id: "cli-1", estado: "Aprobada" },
      // cot-B ya liquidada (Pagada), no aparece en v_cartera_cotizacion
      { id: "cot-B", organizacion_id: "org-1", cliente_id: "cli-1", estado: "Pagada" },
      { id: "cot-C", organizacion_id: "org-1", cliente_id: "cli-2", estado: "Aprobada" },
    ],
    cobranza_seguimientos: [
      {
        id: "seg-1", organizacion_id: "org-1", cliente_id: "cli-1",
        fecha_contacto: "2026-11-18T12:00:00Z", medio: "llamada", resultado: "promesa_pago",
        promesa_fecha: "2026-11-21", promesa_monto: 20000, estado: "vigente",
      },
      {
        id: "seg-2", organizacion_id: "org-1", cliente_id: "cli-2",
        fecha_contacto: "2026-11-18T12:00:00Z", medio: "llamada", resultado: "promesa_pago",
        promesa_fecha: "2026-11-21", promesa_monto: 20000, estado: "vigente",
      },
    ],
    pagos: [
      // Pago valido en cot-B (liquidada) dentro de ventana -> cumple promesa de cli-1
      { id: "p-b", organizacion_id: "org-1", cotizacion_id: "cot-B", monto: 20000, fecha: "2026-11-20", estado: "vigente" },
      // Pago fuera de ventana en cot-C -> NO cumple promesa de cli-2
      { id: "p-c-fuera", organizacion_id: "org-1", cotizacion_id: "cot-C", monto: 25000, fecha: "2026-11-22", estado: "vigente" },
      // Pago anulado en cot-C dentro de ventana -> NO cumple promesa de cli-2
      { id: "p-c-anu", organizacion_id: "org-1", cotizacion_id: "cot-C", monto: 25000, fecha: "2026-11-19", estado: "anulado" },
    ],
    ordenes_trabajo: [],
  });

  const cartera = await obtenerCartera(sb, "org-1", {}, "2026-11-23");
  const c1 = cartera.clientes.find((c) => c.cliente_id === "cli-1")!;
  const c2 = cartera.clientes.find((c) => c.cliente_id === "cli-2")!;
  assertEquals((c1.promesa_activa as { estatus: string }).estatus, "cumplida");
  assertEquals((c2.promesa_activa as { estatus: string }).estatus, "incumplida");

  // Detalle de cliente tambien respeta D1 y no mezcla pagos de otro cliente (mata M27)
  const det1 = await obtenerCarteraCliente(sb, "org-1", "cli-1", "2026-11-23");
  assertEquals(det1.seguimientos[0].estatus_promesa, "cumplida");

  const det2 = await obtenerCarteraCliente(sb, "org-1", "cli-2", "2026-11-23");
  assertEquals(det2.seguimientos[0].estatus_promesa, "incumplida");
});

Deno.test("O1 + O5: obtenerCartera no consulta pagos si no hay promesas, y obtenerResumenCartera es ligero", async () => {
  const consultadas: string[] = [];
  const sb = makeMockSupabase(
    {
      v_cartera_cotizacion: [
        {
          cotizacion_id: "cot-1", organizacion_id: "org-1", cliente_id: "cli-1", folio: "F1", estado: "Aprobada",
          total: 50000, cobrado: 0, saldo: 50000, vencido: 20000, por_vencer: 30000, sin_fecha: 0,
          bucket_1_30: 20000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        },
        {
          cotizacion_id: "cot-2", organizacion_id: "org-1", cliente_id: "cli-2", folio: "F2", estado: "Aprobada",
          total: 30000, cobrado: 0, saldo: 30000, vencido: 0, por_vencer: 30000, sin_fecha: 0,
          bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        },
      ],
      clientes: [
        { id: "cli-1", organizacion_id: "org-1", nombre_razon_social: "Alpha" },
        { id: "cli-2", organizacion_id: "org-1", nombre_razon_social: "Beta" },
      ],
      cobranza_seguimientos: [],
      cotizaciones: [
        { id: "cot-nula", organizacion_id: "org-1", cliente_id: null, estado: "Aprobada" },
      ],
    },
    (t) => consultadas.push(t),
  );

  await obtenerCartera(sb, "org-1", {}, "2026-11-23");
  assertEquals(consultadas.includes("pagos"), false);

  consultadas.length = 0;
  const resumen = await obtenerResumenCartera(sb, "org-1");
  assertEquals(resumen.clientes_con_vencido, 1);
  assertEquals(resumen.total_vencido, 20000);
  assertEquals(resumen.total_saldo, 80000);
  assertEquals(resumen.cotizaciones_sin_cliente, 1);
  assertEquals(consultadas.includes("pagos"), false);
  assertEquals(consultadas.includes("cobranza_seguimientos"), false);
  assertEquals(consultadas.includes("clientes"), false);
});

Deno.test("registrarSeguimiento y anularSeguimiento validan UUID, monto y fechas estrictas antes de llamar RPC", async () => {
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
  // Monto 0 o negativo (mata M23)
  await assertRejects(
    () => registrarSeguimiento(dummyClient, "org-1", "u1", {
      cliente_id: "cli-1", medio: "llamada", resultado: "promesa_pago", promesa_fecha: "2026-11-25", promesa_monto: 0,
    }),
    CarteraError,
    "número mayor a cero",
  );
  // O3: fechas invalidas ("hola" y "2026-02-31") -> 400 fecha_invalida
  for (const badDate of ["hola", "2026-02-31"]) {
    try {
      await registrarSeguimiento(dummyClient, "org-1", "u1", {
        cliente_id: "cli-1", medio: "llamada", resultado: "contactado", fecha_contacto: badDate,
      });
      throw new Error("Debio lanzar CarteraError 400");
    } catch (e) {
      assertEquals(e instanceof CarteraError, true);
      assertEquals((e as CarteraError).status, 400);
      assertEquals((e as CarteraError).codigo, "fecha_invalida");
    }
    try {
      await registrarSeguimiento(dummyClient, "org-1", "u1", {
        cliente_id: "cli-1", medio: "llamada", resultado: "promesa_pago", promesa_fecha: badDate, promesa_monto: 1000,
      });
      throw new Error("Debio lanzar CarteraError 400");
    } catch (e) {
      assertEquals(e instanceof CarteraError, true);
      assertEquals((e as CarteraError).status, 400);
      assertEquals((e as CarteraError).codigo, "fecha_invalida");
    }
  }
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

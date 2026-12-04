import { assertEquals } from "jsr:@std/assert@1";
import { obtenerCartera } from "./cartera.ts";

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

Deno.test("REV: promesa cumplida pagando una cotizacion completa (sale de cartera) y aun debe otra", async () => {
  const sb = makeMockSupabase({
    v_cartera_cotizacion: [
      {
        cotizacion_id: "cot-1", organizacion_id: "org-1", cliente_id: "cli-1", folio: "F1", estado: "Aprobada",
        total: 100000, cobrado: 0, saldo: 100000, vencido: 100000, por_vencer: 0, sin_fecha: 0,
        bucket_1_30: 100000, bucket_31_60: 0, bucket_61_90: 0, bucket_91_mas: 0,
        parcialidad_mas_vieja: "2026-11-10", fecha_aprobacion_ref: "2026-10-01", dias_desde_aprobacion: 53,
        anomalia_plan_excede_saldo: false, origen: "cotizacion",
      },
    ],
    clientes: [{ id: "cli-1", organizacion_id: "org-1", nombre_razon_social: "Alpha" }],
    cobranza_seguimientos: [
      {
        id: "seg-1", organizacion_id: "org-1", cliente_id: "cli-1", fecha_contacto: "2026-11-18T12:00:00Z",
        medio: "llamada", resultado: "promesa_pago", promesa_fecha: "2026-11-21", promesa_monto: 20000, estado: "vigente",
      },
    ],
    // el cliente pagó $20,000 el 20-nov a una OTRA cotización (cot-3) que quedó liquidada y por eso ya no está en la cartera
    pagos: [{ id: "p1", organizacion_id: "org-1", cotizacion_id: "cot-3", monto: 20000, fecha: "2026-11-20", estado: "vigente" }],
    cotizaciones: [{ id: "cot-3", organizacion_id: "org-1", cliente_id: "cli-1" }],
  });
  const r = await obtenerCartera(sb, "org-1", {}, "2026-11-23");
  assertEquals((r.clientes[0].promesa_activa as { estatus?: string } | null)?.estatus, "cumplida");
  assertEquals(r.resumen.promesas_incumplidas, 0);
});

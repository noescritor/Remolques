// @ts-nocheck
// Hotfix 2026-12-11: al editar en CxP se perdía el tipo de documento (nota de remisión)
// y el UUID fiscal de las facturas con XML, porque la lista no traía esos campos.
import { assertEquals, assert } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import { listarFacturas, guardarFacturaConPartidasMotor } from "./cuentas_por_pagar.ts";

const ORG = "00000000-0000-0000-0000-0000000000aa";
const PROV = "00000000-0000-0000-0000-0000000000bb";

function cadena(resultado: any, registro: any) {
  const q: any = {
    select(cols: string, _o?: any) { registro.selects.push({ tabla: registro.tablaActual, cols }); return q; },
    eq() { return q; }, neq() { return q; }, in() { return q; }, or() { return q; }, is() { return q; },
    gte() { return q; }, lte() { return q; }, lt() { return q; }, gt() { return q; }, ilike() { return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: resultado.unico, error: resultado.error || null }); },
    single() { return Promise.resolve({ data: resultado.unico, error: resultado.error || null }); },
    then(ok: any, ko: any) { return Promise.resolve({ data: resultado.lista || [], error: resultado.error || null, count: (resultado.lista || []).length }).then(ok, ko); },
  };
  return q;
}

function cliente(tablas: Record<string, any>, registro: any) {
  return {
    from(t: string) { registro.tablaActual = t; return cadena(tablas[t] || {}, registro); },
    rpc(fn: string, args: any) { registro.rpc.push({ fn, args }); return Promise.resolve({ data: { id: "fac-1" }, error: null }); },
  };
}

const basePayload = {
  proveedor_id: PROV,
  folio: "A-100",
  fecha_emision: "2026-12-01",
  moneda: "MXN",
  importe: 116,
  partidas: [
    { tipo: "concepto", descripcion: "Placa", cantidad: 1, precio_unitario: 100, importe: 100 },
    { tipo: "impuesto_trasladado", descripcion: "IVA 16%", cantidad: 1, precio_unitario: 16, importe: 16, tasa_o_cuota: 0.16 },
  ],
};

Deno.test("hotfix CxP - la lista de facturas trae uuid_fiscal, tipo_documento y nota_remision_id", async () => {
  const reg: any = { selects: [], rpc: [] };
  const fake = cliente({ v_facturas_proveedor_saldo: { lista: [] }, proveedores: { lista: [] } }, reg);
  await listarFacturas(fake, ORG, { page: 1, page_size: 50 });
  const sel = reg.selects.find((s: any) => s.tabla === "v_facturas_proveedor_saldo");
  assert(sel, "debe consultar la vista de saldos");
  for (const campo of ["uuid_fiscal", "tipo_documento", "nota_remision_id"]) {
    assert(new RegExp(`\\b${campo}\\b`).test(sel.cols), `falta ${campo} en el select de la lista`);
  }
});

Deno.test("hotfix CxP - editar sin mandar UUID conserva el UUID que ya tenía la factura", async () => {
  const reg: any = { selects: [], rpc: [] };
  const fake = cliente({
    facturas_proveedor: { lista: [{ uuid_fiscal: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE" }] },
    almacen_recepciones: { lista: [] },
  }, reg);
  await guardarFacturaConPartidasMotor(fake, ORG, "fac-1", { ...basePayload });
  const llamada = reg.rpc.find((r: any) => r.fn === "guardar_factura_con_partidas");
  assertEquals(llamada.args.p_uuid_fiscal, "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE");
});

Deno.test("hotfix CxP - editar una factura sin XML deja el UUID en null", async () => {
  const reg: any = { selects: [], rpc: [] };
  const fake = cliente({ facturas_proveedor: { lista: [{ uuid_fiscal: null }] }, almacen_recepciones: { lista: [] } }, reg);
  await guardarFacturaConPartidasMotor(fake, ORG, "fac-1", { ...basePayload, tipo_documento: "nota_remision" });
  const llamada = reg.rpc.find((r: any) => r.fn === "guardar_factura_con_partidas");
  assertEquals(llamada.args.p_uuid_fiscal, null);
  assertEquals(llamada.args.p_tipo_documento, "nota_remision");
});

Deno.test("hotfix CxP - alta nueva no consulta UUID previo y respeta el que viene", async () => {
  const reg: any = { selects: [], rpc: [] };
  const fake = cliente({ facturas_proveedor: { lista: [{ uuid_fiscal: "NO-DEBE-USARSE" }] } }, reg);
  await guardarFacturaConPartidasMotor(fake, ORG, null, { ...basePayload, uuid_fiscal: " nuevo-uuid ", confirmo_duplicado: true });
  const llamada = reg.rpc.find((r: any) => r.fn === "guardar_factura_con_partidas");
  assertEquals(llamada.args.p_uuid_fiscal, "nuevo-uuid");
});

Deno.test("hotfix CxP - si no se puede leer la factura a editar, no se llama al RPC", async () => {
  const reg: any = { selects: [], rpc: [] };
  const fake = cliente({ facturas_proveedor: { lista: [], error: { message: "boom" } }, almacen_recepciones: { lista: [] } }, reg);
  let status = 0;
  try { await guardarFacturaConPartidasMotor(fake, ORG, "fac-1", { ...basePayload }); } catch (e: any) { status = e.status; }
  assertEquals(status, 500);
  assertEquals(reg.rpc.length, 0);
});

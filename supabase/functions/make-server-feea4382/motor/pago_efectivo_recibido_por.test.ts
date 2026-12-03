import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { registrarPago } from "./cuentas_por_pagar.ts";
import { validarYConstruirPayloadPagoFactura } from "../../../../src/app/utils/cxpPagoPayload.ts";

const ORG_ID = "11111111-1111-1111-1111-111111111111";
const FACTURA_ID = "22222222-2222-2222-2222-222222222222";

function crearMockCxp() {
  let ultimaRpc: { fn: string; params: Record<string, any> } | null = null;
  const client: any = {
    rpc: async (fn: string, params: Record<string, any>) => {
      ultimaRpc = { fn, params };
      return {
        data: {
          exito: true,
          pago_id: "33333333-3333-3333-3333-333333333333",
          nuevo_saldo: 5000,
        },
        error: null,
      };
    },
    getUltimaRpc: () => ultimaRpc,
  };
  return client;
}

Deno.test("POST /cxp/facturas/:id/pagos (registrarPago): Efectivo con referencia y recibido_por pasa y envía p_recibido_por", async () => {
  const sb = crearMockCxp();
  const built = validarYConstruirPayloadPagoFactura({
    fecha_pago: "2026-12-03",
    monto: 5000,
    tipo_cambio: null,
    metodo_pago: "Efectivo",
    referencia: "REC-2026-010",
    recibido_por: "Carlos Ramírez",
    complemento_pago: "",
    notas: "Recibo firmado",
  });
  assertEquals(built.ok, true);
  if (built.ok === false) return;

  const res = await registrarPago(sb, ORG_ID, FACTURA_ID, built.payload);
  assertEquals(res.exito, true);
  assertEquals(sb.getUltimaRpc()?.fn, "registrar_pago_factura");
  assertEquals(sb.getUltimaRpc()?.params.p_metodo, "Efectivo");
  assertEquals(sb.getUltimaRpc()?.params.p_referencia, "REC-2026-010");
  assertEquals(sb.getUltimaRpc()?.params.p_recibido_por, "Carlos Ramírez");
});

Deno.test("POST /cxp/facturas/:id/pagos (registrarPago): Efectivo sin recibido_por responde 400 con mensaje exacto", async () => {
  const sb = crearMockCxp();
  const err: any = await assertRejects(() =>
    registrarPago(sb, ORG_ID, FACTURA_ID, {
      fecha_pago: "2026-12-03",
      monto: 5000,
      metodo_pago: "Efectivo",
      referencia: "REC-2026-011",
    })
  );
  assertEquals(err.status, 400);
  assertEquals(err.message, "Para pagos en efectivo debes indicar quién recibió el dinero");
  assertEquals(sb.getUltimaRpc(), null);
});

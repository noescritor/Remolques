/**
 * Utilidad pura para validar y construir el payload de POST /cxp/facturas/:id/pagos.
 * Regla de negocio (Bloque 3):
 * - Si metodo_pago es 'Efectivo', exige folio del recibo (referencia) y nombre de quien recibió (recibido_por).
 * - Para cualquier otro método, NO envía recibido_por.
 */

export interface InputPayloadPagoFactura {
  fecha_pago: string;
  monto: number;
  tipo_cambio: number | null;
  metodo_pago: string;
  referencia: string;
  recibido_por?: string;
  complemento_pago: string;
  notas: string;
  asignaciones?: Array<{ partida_id: string; monto: number }>;
}

export interface PayloadPagoFactura {
  fecha_pago: string;
  monto: number;
  tipo_cambio: number | null;
  metodo_pago: string;
  referencia: string;
  recibido_por?: string;
  complemento_pago: string;
  notas: string;
  asignaciones?: Array<{ partida_id: string; monto: number }>;
}

export type ResultadoValidacionPagoFactura =
  | { ok: true; payload: PayloadPagoFactura }
  | { ok: false; error: string };

export function esMetodoEfectivo(metodoPago?: string | null): boolean {
  return String(metodoPago || '').trim().toLowerCase() === 'efectivo';
}

export function validarYConstruirPayloadPagoFactura(
  input: InputPayloadPagoFactura,
): ResultadoValidacionPagoFactura {
  const metodo = String(input.metodo_pago || '').trim() || 'Transferencia';
  const referencia = String(input.referencia || '').trim();
  const recibidoPor = String(input.recibido_por || '').trim();

  if (esMetodoEfectivo(metodo)) {
    if (!referencia) {
      return {
        ok: false,
        error: 'Para pagos en efectivo el folio del recibo es obligatorio',
      };
    }
    if (!recibidoPor) {
      return {
        ok: false,
        error: 'Para pagos en efectivo debes indicar quién recibió el dinero',
      };
    }
  }

  const payload: PayloadPagoFactura = {
    fecha_pago: input.fecha_pago,
    monto: input.monto,
    tipo_cambio: input.tipo_cambio,
    metodo_pago: metodo,
    referencia,
    complemento_pago: input.complemento_pago,
    notas: input.notas,
  };

  if (esMetodoEfectivo(metodo)) {
    payload.recibido_por = recibidoPor;
  }

  if (input.asignaciones && input.asignaciones.length > 0) {
    payload.asignaciones = input.asignaciones;
  }

  return { ok: true, payload };
}

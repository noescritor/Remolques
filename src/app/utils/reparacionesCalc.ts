// Función pura del cálculo de cotización por reparación, transiciones y validaciones (Bloque D1).
// Copia sincronizada con supabase/functions/make-server-feea4382/motor/reparaciones_calc.ts
// (verificada contra paridad exacta en motor/reparaciones_calc.test.ts).

export type EstatusReparacion =
  | 'recibida'
  | 'en_revision'
  | 'cotizada'
  | 'aprobada'
  | 'en_proceso'
  | 'terminada'
  | 'entregada'
  | 'cancelada';

export type EstadoCotizacionReparacion =
  | 'borrador'
  | 'enviada'
  | 'aprobada'
  | 'rechazada'
  | 'cancelada';

export type TipoConceptoReparacion = 'pza' | 'serv' | 'litro' | 'metro' | 'otro';

export interface ManoObraInput {
  trabajador?: string;
  operario_id?: string | null;
  descripcion?: string | null;
  horas: number;
  tarifa_hora: number;
}

export interface ConceptoReparacionInput {
  tipo: TipoConceptoReparacion | string;
  descripcion?: string;
  cantidad: number;
  unidad?: string | null;
  precio_unitario: number;
}

export interface ResultadoCotizacionReparacion {
  subtotal_mano_obra: number;
  subtotal_materiales: number;
  subtotal_servicios: number;
  utilidad: number;
  subtotal: number;
  iva: number;
  total: number;
}

export function redondear2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round((n + Math.sign(n) * Number.EPSILON) * 100) / 100;
  return r === 0 ? 0 : r;
}

export function redondear4(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round((n + Math.sign(n) * Number.EPSILON) * 10000) / 10000;
  return r === 0 ? 0 : r;
}

const MAX_NUMERIC_10_2 = 99_999_999.99;
const MAX_NUMERIC_12_4 = 99_999_999.9999;
const MAX_NUMERIC_12_2 = 9_999_999_999.99;

export interface ManoObraNormalizada extends ManoObraInput {
  horas: number;
  tarifa_hora: number;
  importe: number;
}

export interface ConceptoNormalizado extends ConceptoReparacionInput {
  tipo: TipoConceptoReparacion;
  cantidad: number;
  precio_unitario: number;
  importe: number;
}

export function normalizarRenglonesCotizacion(
  manoObra: ReadonlyArray<ManoObraInput>,
  conceptos: ReadonlyArray<ConceptoReparacionInput>,
): { manoObra: ManoObraNormalizada[]; conceptos: ConceptoNormalizado[] } {
  const moNorm: ManoObraNormalizada[] = [];
  for (const r of manoObra || []) {
    const hRaw = Number(r.horas);
    const tRaw = Number(r.tarifa_hora);
    if (!Number.isFinite(hRaw)) {
      throw new Error('horas_invalidas: Las horas trabajadas deben ser un número válido');
    }
    if (!Number.isFinite(tRaw)) {
      throw new Error('tarifa_invalida: La tarifa por hora debe ser un número válido');
    }
    const h = redondear2(hRaw);
    const t = redondear2(tRaw);
    if (h <= 0) {
      throw new Error('horas_invalidas: Las horas trabajadas (redondeadas a 2 decimales) deben ser mayores a cero');
    }
    if (t < 0) {
      throw new Error('tarifa_invalida: La tarifa por hora no puede ser negativa');
    }
    if (h > MAX_NUMERIC_10_2 || t > MAX_NUMERIC_12_2 || h * t > MAX_NUMERIC_12_2) {
      throw new Error('numero_fuera_de_rango: Las horas o la tarifa exceden el límite numérico permitido');
    }
    moNorm.push({
      ...r,
      horas: h,
      tarifa_hora: t,
      importe: redondear2(h * t),
    });
  }

  const concNorm: ConceptoNormalizado[] = [];
  for (const c of conceptos || []) {
    const cantRaw = Number(c.cantidad);
    const puRaw = Number(c.precio_unitario);
    if (!Number.isFinite(cantRaw)) {
      throw new Error('cantidad_invalida: La cantidad del concepto debe ser un número válido');
    }
    if (!Number.isFinite(puRaw)) {
      throw new Error('precio_invalido: El precio unitario debe ser un número válido');
    }
    const cant = redondear4(cantRaw);
    const pu = redondear2(puRaw);
    if (cant <= 0) {
      throw new Error('cantidad_invalida: La cantidad del concepto (redondeada a 4 decimales) debe ser mayor a cero');
    }
    if (pu < 0) {
      throw new Error('precio_invalido: El precio unitario no puede ser negativo');
    }
    if (cant > MAX_NUMERIC_12_4 || pu > MAX_NUMERIC_12_2 || cant * pu > MAX_NUMERIC_12_2) {
      throw new Error('numero_fuera_de_rango: La cantidad o el precio unitario exceden el límite numérico permitido');
    }
    const tipoNorm = String(c.tipo || 'pza').trim().toLowerCase() as TipoConceptoReparacion;
    concNorm.push({
      ...c,
      tipo: tipoNorm,
      cantidad: cant,
      precio_unitario: pu,
      importe: redondear2(cant * pu),
    });
  }

  return { manoObra: moNorm, conceptos: concNorm };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function esFechaCalendarioValida(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function calcularCotizacionReparacion(
  manoObra: ReadonlyArray<ManoObraInput>,
  conceptos: ReadonlyArray<ConceptoReparacionInput>,
  utilidadPct = 30,
  ivaPct = 16,
): ResultadoCotizacionReparacion {
  const uPct = Number(utilidadPct);
  const iPct = Number(ivaPct);
  if (!Number.isFinite(uPct) || uPct < 0 || uPct > 100) {
    throw new Error('utilidad_invalida: El porcentaje de utilidad debe estar entre 0 y 100');
  }
  if (!Number.isFinite(iPct) || iPct < 0 || iPct > 100) {
    throw new Error('iva_invalido: El porcentaje de IVA debe estar entre 0 y 100');
  }

  const { manoObra: moNorm, conceptos: concNorm } = normalizarRenglonesCotizacion(manoObra, conceptos);

  let moRaw = 0;
  for (const r of moNorm) {
    moRaw += r.horas * r.tarifa_hora;
  }

  let matRaw = 0;
  let servRaw = 0;
  for (const c of concNorm) {
    const imp = c.cantidad * c.precio_unitario;
    if (c.tipo === 'serv') {
      servRaw += imp;
    } else {
      matRaw += imp;
    }
  }

  const baseRaw = moRaw + matRaw + servRaw;
  const utilidadRaw = baseRaw * (uPct / 100);
  const subtotalRaw = baseRaw + utilidadRaw;
  const ivaRaw = subtotalRaw * (iPct / 100);
  const totalRaw = subtotalRaw + ivaRaw;

  if (totalRaw > MAX_NUMERIC_12_2) {
    throw new Error('numero_fuera_de_rango: El total de la cotización excede el límite numérico permitido');
  }

  return {
    subtotal_mano_obra: redondear2(moRaw),
    subtotal_materiales: redondear2(matRaw),
    subtotal_servicios: redondear2(servRaw),
    utilidad: redondear2(utilidadRaw),
    subtotal: redondear2(subtotalRaw),
    iva: redondear2(ivaRaw),
    total: redondear2(totalRaw),
  };
}

export const TRANSICIONES_ESTATUS_REPARACION: Record<EstatusReparacion, ReadonlyArray<EstatusReparacion>> = {
  recibida: ['en_revision', 'cotizada', 'aprobada', 'en_proceso', 'cancelada'],
  en_revision: ['cotizada', 'aprobada', 'en_proceso', 'cancelada'],
  cotizada: ['en_revision', 'aprobada', 'en_proceso', 'cancelada'],
  aprobada: ['en_proceso', 'terminada', 'cancelada'],
  en_proceso: ['terminada', 'cancelada'],
  terminada: ['en_proceso', 'entregada', 'cancelada'],
  entregada: [],
  cancelada: [],
};

export function esTransicionEstatusReparacionValida(
  actual: EstatusReparacion,
  nuevo: EstatusReparacion,
): boolean {
  if (actual === nuevo) return true;
  const permitidos = TRANSICIONES_ESTATUS_REPARACION[actual];
  return Array.isArray(permitidos) && permitidos.includes(nuevo);
}

export const TRANSICIONES_ESTADO_COTIZACION_REP: Record<
  EstadoCotizacionReparacion,
  ReadonlyArray<EstadoCotizacionReparacion>
> = {
  borrador: ['enviada', 'aprobada', 'rechazada', 'cancelada'],
  enviada: ['borrador', 'aprobada', 'rechazada', 'cancelada'],
  aprobada: ['cancelada'],
  rechazada: ['borrador', 'cancelada'],
  cancelada: [],
};

export function esTransicionEstadoCotizacionRepValida(
  actual: EstadoCotizacionReparacion,
  nuevo: EstadoCotizacionReparacion,
): boolean {
  if (actual === nuevo) return true;
  const permitidos = TRANSICIONES_ESTADO_COTIZACION_REP[actual];
  return Array.isArray(permitidos) && permitidos.includes(nuevo);
}

export function validarFechasReparacion(fechaEntrada: string, fechaSalida?: string | null): string | null {
  if (!esFechaCalendarioValida(fechaEntrada)) {
    return 'fecha_invalida: La fecha de entrada no es una fecha válida (YYYY-MM-DD)';
  }
  if (fechaSalida !== undefined && fechaSalida !== null && fechaSalida !== '') {
    if (!esFechaCalendarioValida(fechaSalida)) {
      return 'fecha_invalida: La fecha de salida no es una fecha válida (YYYY-MM-DD)';
    }
    if (fechaSalida < fechaEntrada) {
      return 'fecha_salida_anterior: La fecha de salida no puede ser anterior a la fecha de entrada';
    }
  }
  return null;
}

export const ETIQUETA_ESTATUS_REPARACION: Record<EstatusReparacion, string> = {
  recibida: 'Recibida',
  en_revision: 'En revisión',
  cotizada: 'Cotizada',
  aprobada: 'Aprobada',
  en_proceso: 'En proceso',
  terminada: 'Terminada',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
};

export const ETIQUETA_ESTADO_COTIZACION_REP: Record<EstadoCotizacionReparacion, string> = {
  borrador: 'Borrador',
  enviada: 'Enviada',
  aprobada: 'Aprobada',
  rechazada: 'Rechazada',
  cancelada: 'Cancelada',
};

export function traducirErrorReparaciones(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('niv_duplicado') || raw.includes('uq_equipos_cliente_org_niv')) {
    return 'Ya existe una unidad registrada con ese mismo NIV en tu organización.';
  }
  if (raw.includes('equipo_otro_cliente')) {
    return 'El equipo seleccionado pertenece a otro cliente.';
  }
  if (raw.includes('reparacion_origen_otro_cliente')) {
    return 'La reparación original de la garantía debe pertenecer al mismo cliente.';
  }
  if (raw.includes('cotizacion_aprobada_inmutable')) {
    return 'Una cotización aprobada no se puede editar. Crea una nueva versión.';
  }
  if (raw.includes('motivo_sin_cobro_requerido')) {
    return 'Debes indicar el motivo cuando marcas "No se cobra".';
  }
  if (raw.includes('motivo_requerido')) {
    return 'Debes capturar un motivo para cancelar.';
  }
  if (raw.includes('fecha_salida_anterior')) {
    return 'La fecha de salida no puede ser anterior a la fecha de entrada.';
  }
  if (raw.includes('fecha_invalida')) {
    return 'Una de las fechas capturadas no es válida (usa formato YYYY-MM-DD).';
  }
  if (raw.includes('transicion_invalida')) {
    return 'El cambio de estatus solicitado no está permitido.';
  }
  if (raw.includes('utilidad_invalida')) {
    return 'El porcentaje de utilidad debe estar entre 0 % y 100 %.';
  }
  if (raw.includes('horas_invalidas')) {
    return 'Las horas trabajadas (redondeadas a 2 decimales) deben ser mayores a cero.';
  }
  if (raw.includes('cantidad_invalida')) {
    return 'La cantidad del concepto (redondeada a 4 decimales) debe ser mayor a cero.';
  }
  if (raw.includes('numero_fuera_de_rango')) {
    return 'Uno de los montos o cantidades excede el límite numérico permitido.';
  }
  if (raw.includes('reparacion_cerrada')) {
    return 'No se puede cotizar una reparación que ya fue cancelada o entregada.';
  }
  if (raw.includes('tipo_duplicado') || raw.includes('uq_reparacion_tipos_org_nombre')) {
    return 'Ya existe un tipo de reparación con ese nombre.';
  }
  return raw || 'Ocurrió un error al procesar la operación de reparaciones.';
}

export type BucketAntiguedad = 'por_vencer' | '1_30' | '31_60' | '61_90' | '91_mas';
export type MedioSeguimiento = 'llamada' | 'whatsapp' | 'correo' | 'visita' | 'otro';
export type ResultadoSeguimiento =
  | 'sin_respuesta'
  | 'contactado'
  | 'promesa_pago'
  | 'solicita_prorroga'
  | 'rechaza_pago'
  | 'pagado'
  | 'otro';
export type EstadoPromesa = 'vigente' | 'cumplida' | 'incumplida';

export interface CarteraParcialidadDto {
  parcialidad_id: string;
  organizacion_id?: string;
  cliente_id: string;
  cotizacion_id: string;
  orden_trabajo_id?: string | null;
  plan_id: string;
  numero: number;
  fecha_vencimiento: string;
  monto: number;
  monto_cubierto: number;
  monto_pendiente: number;
  estatus: string;
  dias_vencido: number;
  bucket: BucketAntiguedad;
}

export interface CarteraCotizacionDto {
  cotizacion_id: string;
  organizacion_id?: string;
  cliente_id: string;
  folio: string;
  estado: string;
  total: number;
  cobrado: number;
  saldo: number;
  vencido: number;
  por_vencer: number;
  sin_fecha: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_91_mas: number;
  parcialidad_mas_vieja: string | null;
  fecha_aprobacion_ref: string | null;
  dias_desde_aprobacion: number;
  anomalia_plan_excede_saldo: boolean;
  origen: 'cotizacion' | 'reparacion' | string;
}

export interface SeguimientoCobranzaDto {
  id: string;
  organizacion_id?: string;
  cliente_id: string;
  cotizacion_id?: string | null;
  orden_trabajo_id?: string | null;
  fecha_contacto: string;
  medio: MedioSeguimiento;
  contacto?: string | null;
  resultado: ResultadoSeguimiento;
  nota?: string | null;
  promesa_fecha?: string | null;
  promesa_monto?: number | null;
  proxima_accion?: string | null;
  proxima_accion_fecha?: string | null;
  creado_por?: string | null;
  created_at?: string;
  estado: 'vigente' | 'anulado';
  anulado_at?: string | null;
  anulado_por?: string | null;
  motivo_anulacion?: string | null;
  estatus_promesa?: EstadoPromesa | null;
}

export interface PromesaResumenDto {
  seguimiento_id: string;
  fecha_contacto: string;
  promesa_fecha: string;
  promesa_monto: number;
  estatus: EstadoPromesa;
}

export interface CarteraClienteDto {
  cliente_id: string;
  cliente_nombre: string;
  nombre_contacto: string | null;
  telefono: string | null;
  correo: string | null;
  saldo_total: number;
  vencido: number;
  por_vencer: number;
  sin_fecha: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_91_mas: number;
  cotizaciones_count: number;
  tiene_anomalia_plan: boolean;
  parcialidad_mas_vieja: string | null;
  ultimo_contacto_fecha: string | null;
  ultimo_contacto_resultado: ResultadoSeguimiento | null;
  dias_sin_contacto: number | null;
  promesa_activa: PromesaResumenDto | null;
  tiene_promesa_incumplida: boolean;
  proxima_accion: string | null;
  proxima_accion_fecha: string | null;
}

export interface CarteraResumenDto {
  total_saldo: number;
  total_vencido: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_91_mas: number;
  por_vencer: number;
  sin_fecha: number;
  clientes_con_vencido: number;
  promesas_vigentes: number;
  promesas_incumplidas: number;
  cotizaciones_sin_cliente?: number;
}

export interface CarteraResumenLigeroDto {
  clientes_con_vencido: number;
  total_vencido: number;
  total_saldo: number;
  cotizaciones_sin_cliente: number;
}

export interface CarteraResponseDto {
  fecha_corte: string;
  resumen: CarteraResumenDto;
  clientes: CarteraClienteDto[];
}

export function traducirErrorCobranza(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (raw.includes('cliente_requerido') || raw.includes('cliente_no_encontrado')) {
    return 'No se encontró el cliente seleccionado en tu organización.';
  }
  if (raw.includes('medio_invalido')) {
    return 'El medio de contacto seleccionado no es válido.';
  }
  if (raw.includes('resultado_invalido')) {
    return 'El resultado del seguimiento no es válido.';
  }
  if (raw.includes('promesa_incompleta')) {
    return 'Para una promesa de pago debes indicar fecha y monto mayor a cero.';
  }
  if (raw.includes('fecha_contacto_futura')) {
    return 'La fecha de contacto no puede ser mayor a un día en el futuro.';
  }
  if (raw.includes('fecha_invalida')) {
    return 'Una de las fechas capturadas no es válida (usa formato YYYY-MM-DD).';
  }
  if (raw.includes('cotizacion_no_pertenece_cliente')) {
    return 'La cotización seleccionada no pertenece a este cliente.';
  }
  if (raw.includes('orden_no_pertenece_cliente')) {
    return 'La orden de trabajo seleccionada no pertenece a este cliente o cotización.';
  }
  if (raw.includes('seguimiento_no_encontrado')) {
    return 'No se encontró el seguimiento en tu organización.';
  }
  if (raw.includes('motivo_requerido')) {
    return 'Debes indicar el motivo de anulación.';
  }
  if (raw.includes('plan_activo_existente')) {
    return 'Ya existe otro plan de pagos activo para esta cotización o equipo.';
  }
  return raw || 'Ocurrió un error al procesar el seguimiento de cobranza.';
}

import { hoyMexicoIso, redondear2 } from './cobros.ts';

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
}

export interface CarteraResponseDto {
  fecha_corte: string;
  resumen: CarteraResumenDto;
  clientes: CarteraClienteDto[];
}

export function fechaIsoMexico(raw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return hoyMexicoIso(d);
}

export function diferenciaDiasIso(fechaMayorIso: string, fechaMenorIso: string): number {
  const [y1, m1, d1] = fechaMayorIso.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = fechaMenorIso.slice(0, 10).split('-').map(Number);
  const t1 = Date.UTC(y1, (m1 || 1) - 1, d1 || 1);
  const t2 = Date.UTC(y2, (m2 || 1) - 1, d2 || 1);
  return Math.round((t1 - t2) / 86400000);
}

export function bucketAntiguedad(diasVencido: number): BucketAntiguedad {
  if (diasVencido <= 0) return 'por_vencer';
  if (diasVencido <= 30) return '1_30';
  if (diasVencido <= 60) return '31_60';
  if (diasVencido <= 90) return '61_90';
  return '91_mas';
}

export function repartirSaldoEnTresPartes(
  saldoRaw: number,
  parcialidadesPendientes: ReadonlyArray<{
    parcialidad_id?: string;
    numero: number;
    fecha_vencimiento: string;
    monto_pendiente: number;
  }>,
  hoy: string,
): {
  saldo: number;
  vencido: number;
  por_vencer: number;
  sin_fecha: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_91_mas: number;
  parcialidad_mas_vieja: string | null;
  anomalia_plan_excede_saldo: boolean;
} {
  const saldo = redondear2(Math.max(0, Number(saldoRaw) || 0));
  const activas = parcialidadesPendientes
    .filter((p) => redondear2(Number(p.monto_pendiente) || 0) > 0.005)
    .map((p) => ({
      ...p,
      fecha_vencimiento: p.fecha_vencimiento.slice(0, 10),
      monto_pendiente: redondear2(Number(p.monto_pendiente) || 0),
    }))
    .sort((a, b) => {
      if (a.fecha_vencimiento !== b.fecha_vencimiento) {
        return a.fecha_vencimiento < b.fecha_vencimiento ? -1 : 1;
      }
      if (a.numero !== b.numero) return a.numero - b.numero;
      return String(a.parcialidad_id ?? '').localeCompare(String(b.parcialidad_id ?? ''));
    });

  let sumaPlan = 0;
  let acumPrevio = 0;
  let vencido = 0;
  let por_vencer = 0;
  let bucket_1_30 = 0;
  let bucket_31_60 = 0;
  let bucket_61_90 = 0;
  let bucket_91_mas = 0;
  let parcialidad_mas_vieja: string | null = null;

  for (const p of activas) {
    sumaPlan = redondear2(sumaPlan + p.monto_pendiente);
    const efectivo = redondear2(Math.min(p.monto_pendiente, Math.max(0, saldo - acumPrevio)));
    acumPrevio = redondear2(acumPrevio + p.monto_pendiente);
    if (efectivo <= 0.005) continue;

    const dias = diferenciaDiasIso(hoy, p.fecha_vencimiento);
    const bucket = bucketAntiguedad(dias);
    if (dias > 0) {
      vencido = redondear2(vencido + efectivo);
      if (!parcialidad_mas_vieja || p.fecha_vencimiento < parcialidad_mas_vieja) {
        parcialidad_mas_vieja = p.fecha_vencimiento;
      }
      if (bucket === '1_30') bucket_1_30 = redondear2(bucket_1_30 + efectivo);
      else if (bucket === '31_60') bucket_31_60 = redondear2(bucket_31_60 + efectivo);
      else if (bucket === '61_90') bucket_61_90 = redondear2(bucket_61_90 + efectivo);
      else if (bucket === '91_mas') bucket_91_mas = redondear2(bucket_91_mas + efectivo);
    } else {
      por_vencer = redondear2(por_vencer + efectivo);
    }
  }

  const sin_fecha = redondear2(Math.max(0, saldo - vencido - por_vencer));
  return {
    saldo,
    vencido,
    por_vencer,
    sin_fecha,
    bucket_1_30,
    bucket_31_60,
    bucket_61_90,
    bucket_91_mas,
    parcialidad_mas_vieja,
    anomalia_plan_excede_saldo: sumaPlan > saldo + 0.005,
  };
}

export function estadoPromesa(
  promesa: { fecha_contacto: string; promesa_fecha: string; promesa_monto: number },
  cobrosVigentesCliente: ReadonlyArray<{ monto: number; fecha: string; estado?: string | null }>,
  hoy: string,
): EstadoPromesa {
  const inicioIso = fechaIsoMexico(promesa.fecha_contacto);
  const finIso = promesa.promesa_fecha.slice(0, 10);
  const meta = redondear2(Number(promesa.promesa_monto) || 0);

  let pagado = 0;
  for (const c of cobrosVigentesCliente) {
    if (c.estado === 'anulado') continue;
    const f = c.fecha.slice(0, 10);
    if (f >= inicioIso && f <= finIso) {
      const m = Number(c.monto);
      if (Number.isFinite(m) && m > 0) pagado = redondear2(pagado + m);
    }
  }

  if (pagado >= meta - 0.005) return 'cumplida';
  if (finIso >= hoy) return 'vigente';
  return 'incumplida';
}

export function diasSinContacto(ultimoContactoFecha: string | null, hoy: string): number | null {
  if (!ultimoContactoFecha) return null;
  return Math.max(0, diferenciaDiasIso(hoy, fechaIsoMexico(ultimoContactoFecha)));
}

export function ordenarCartera(clientes: ReadonlyArray<CarteraClienteDto>): CarteraClienteDto[] {
  return [...clientes].sort((a, b) => {
    if (b.vencido !== a.vencido) return b.vencido - a.vencido;
    if (b.saldo_total !== a.saldo_total) return b.saldo_total - a.saldo_total;
    const cmpNombre = a.cliente_nombre.localeCompare(b.cliente_nombre, 'es');
    if (cmpNombre !== 0) return cmpNombre;
    return a.cliente_id.localeCompare(b.cliente_id);
  });
}

export function agruparCarteraPorCliente(input: {
  filasCotizacion: ReadonlyArray<CarteraCotizacionDto>;
  clientesInfo: ReadonlyMap<
    string,
    { nombre_razon_social?: string | null; nombre_contacto?: string | null; telefono?: string | null; correo?: string | null }
  >;
  seguimientos: ReadonlyArray<SeguimientoCobranzaDto>;
  cobrosPorCliente: ReadonlyMap<string, ReadonlyArray<{ monto: number; fecha: string; estado?: string | null }>>;
  hoy: string;
}): CarteraResponseDto {
  const porCliente = new Map<string, CarteraClienteDto>();

  for (const row of input.filasCotizacion) {
    const saldo = redondear2(Number(row.saldo) || 0);
    if (saldo <= 0.005) continue;

    let acc = porCliente.get(row.cliente_id);
    if (!acc) {
      const info = input.clientesInfo.get(row.cliente_id);
      acc = {
        cliente_id: row.cliente_id,
        cliente_nombre: info?.nombre_razon_social || 'Cliente sin nombre',
        nombre_contacto: info?.nombre_contacto ?? null,
        telefono: info?.telefono ?? null,
        correo: info?.correo ?? null,
        saldo_total: 0,
        vencido: 0,
        por_vencer: 0,
        sin_fecha: 0,
        bucket_1_30: 0,
        bucket_31_60: 0,
        bucket_61_90: 0,
        bucket_91_mas: 0,
        cotizaciones_count: 0,
        tiene_anomalia_plan: false,
        parcialidad_mas_vieja: null,
        ultimo_contacto_fecha: null,
        ultimo_contacto_resultado: null,
        dias_sin_contacto: null,
        promesa_activa: null,
        tiene_promesa_incumplida: false,
        proxima_accion: null,
        proxima_accion_fecha: null,
      };
      porCliente.set(row.cliente_id, acc);
    }

    acc.saldo_total = redondear2(acc.saldo_total + saldo);
    acc.vencido = redondear2(acc.vencido + (Number(row.vencido) || 0));
    acc.por_vencer = redondear2(acc.por_vencer + (Number(row.por_vencer) || 0));
    acc.sin_fecha = redondear2(acc.sin_fecha + (Number(row.sin_fecha) || 0));
    acc.bucket_1_30 = redondear2(acc.bucket_1_30 + (Number(row.bucket_1_30) || 0));
    acc.bucket_31_60 = redondear2(acc.bucket_31_60 + (Number(row.bucket_31_60) || 0));
    acc.bucket_61_90 = redondear2(acc.bucket_61_90 + (Number(row.bucket_61_90) || 0));
    acc.bucket_91_mas = redondear2(acc.bucket_91_mas + (Number(row.bucket_91_mas) || 0));
    acc.cotizaciones_count += 1;
    if (row.anomalia_plan_excede_saldo) acc.tiene_anomalia_plan = true;
    if (row.parcialidad_mas_vieja) {
      const pmv = row.parcialidad_mas_vieja.slice(0, 10);
      if (!acc.parcialidad_mas_vieja || pmv < acc.parcialidad_mas_vieja) {
        acc.parcialidad_mas_vieja = pmv;
      }
    }
  }

  // Agrupar seguimientos vigentes por cliente ordenados descendente por fecha_contacto
  const segsPorCliente = new Map<string, SeguimientoCobranzaDto[]>();
  for (const s of input.seguimientos) {
    if (s.estado === 'anulado') continue;
    const arr = segsPorCliente.get(s.cliente_id) || [];
    arr.push(s);
    segsPorCliente.set(s.cliente_id, arr);
  }

  let promesasVigentes = 0;
  let promesasIncumplidas = 0;

  for (const [clienteId, cliente] of porCliente.entries()) {
    const segs = (segsPorCliente.get(clienteId) || []).sort((a, b) => {
      if (b.fecha_contacto !== a.fecha_contacto) {
        return b.fecha_contacto.localeCompare(a.fecha_contacto);
      }
      return b.id.localeCompare(a.id);
    });

    const ultimo = segs[0];
    if (ultimo) {
      cliente.ultimo_contacto_fecha = ultimo.fecha_contacto;
      cliente.ultimo_contacto_resultado = ultimo.resultado;
      cliente.dias_sin_contacto = diasSinContacto(ultimo.fecha_contacto, input.hoy);
      cliente.proxima_accion = ultimo.proxima_accion ?? null;
      cliente.proxima_accion_fecha = ultimo.proxima_accion_fecha ? ultimo.proxima_accion_fecha.slice(0, 10) : null;
    }

    const cobrosCli = input.cobrosPorCliente.get(clienteId) || [];
    const segPromesa = segs.find(
      (s) => s.resultado === 'promesa_pago' && s.promesa_fecha && Number(s.promesa_monto) > 0,
    );
    if (segPromesa && segPromesa.promesa_fecha && segPromesa.promesa_monto != null) {
      const est = estadoPromesa(
        {
          fecha_contacto: segPromesa.fecha_contacto,
          promesa_fecha: segPromesa.promesa_fecha,
          promesa_monto: Number(segPromesa.promesa_monto),
        },
        cobrosCli,
        input.hoy,
      );
      cliente.promesa_activa = {
        seguimiento_id: segPromesa.id,
        fecha_contacto: segPromesa.fecha_contacto,
        promesa_fecha: segPromesa.promesa_fecha.slice(0, 10),
        promesa_monto: redondear2(Number(segPromesa.promesa_monto)),
        estatus: est,
      };
      if (est === 'vigente') promesasVigentes += 1;
      if (est === 'incumplida') {
        promesasIncumplidas += 1;
        cliente.tiene_promesa_incumplida = true;
      }
    }
  }

  const clientes = ordenarCartera(Array.from(porCliente.values()));
  const resumen: CarteraResumenDto = {
    total_saldo: redondear2(clientes.reduce((s, c) => s + c.saldo_total, 0)),
    total_vencido: redondear2(clientes.reduce((s, c) => s + c.vencido, 0)),
    bucket_1_30: redondear2(clientes.reduce((s, c) => s + c.bucket_1_30, 0)),
    bucket_31_60: redondear2(clientes.reduce((s, c) => s + c.bucket_31_60, 0)),
    bucket_61_90: redondear2(clientes.reduce((s, c) => s + c.bucket_61_90, 0)),
    bucket_91_mas: redondear2(clientes.reduce((s, c) => s + c.bucket_91_mas, 0)),
    por_vencer: redondear2(clientes.reduce((s, c) => s + c.por_vencer, 0)),
    sin_fecha: redondear2(clientes.reduce((s, c) => s + c.sin_fecha, 0)),
    clientes_con_vencido: clientes.filter((c) => c.vencido > 0.005).length,
    promesas_vigentes: promesasVigentes,
    promesas_incumplidas: promesasIncumplidas,
  };

  return { fecha_corte: input.hoy, resumen, clientes };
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

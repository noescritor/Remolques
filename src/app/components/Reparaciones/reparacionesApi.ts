import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { extraerListaOperarios } from '../../utils/operarios';
import type {
  ConceptoReparacionInput,
  EstadoCotizacionReparacion,
  EstatusReparacion,
  ManoObraInput,
} from '../../utils/reparacionesCalc';

async function authHeaders(): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }
  return headers;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await authHeaders();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(body?.error || body?.message || `Error ${res.status}`) as Error & {
      codigo?: string;
      status?: number;
    };
    err.codigo = body?.codigo;
    err.status = res.status;
    throw err;
  }
  return body as T;
}

export interface EquipoClienteDto {
  id: string;
  organizacion_id: string;
  cliente_id: string;
  tipo: string;
  placas: string | null;
  niv: string | null;
  marca: string | null;
  modelo: string | null;
  color: string | null;
  notas: string | null;
  activo: boolean;
}

export interface ReparacionTipoDto {
  id: string;
  organizacion_id: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  orden: number;
}

export interface ReparacionTrabajoDto {
  id: string;
  reparacion_id: string;
  equipo_cliente_id: string;
  tipo_id: string | null;
  trabajo: string;
  estatus: 'pendiente' | 'en_proceso' | 'terminado' | 'cancelado';
  orden: number;
  equipo: EquipoClienteDto | null;
}

export interface ReparacionCotizacionDto {
  id: string;
  reparacion_id: string;
  numero: number;
  estado: EstadoCotizacionReparacion;
  utilidad_pct: number;
  iva_pct: number;
  subtotal_mano_obra: number;
  subtotal_materiales: number;
  subtotal_servicios: number;
  utilidad: number;
  subtotal: number;
  iva: number;
  total: number;
  notas: string | null;
  valida_hasta: string | null;
  created_at: string;
  mano_obra: Array<ManoObraInput & { id?: string; importe?: number; orden?: number }>;
  conceptos: Array<ConceptoReparacionInput & { id?: string; importe?: number; orden?: number }>;
}

export interface ReparacionListaItemDto {
  id: string;
  folio: string;
  cliente_id: string;
  cliente_nombre: string;
  fecha_entrada: string;
  fecha_salida: string | null;
  estatus: EstatusReparacion;
  es_garantia: boolean;
  sin_cobro: boolean;
  motivo_sin_cobro: string | null;
  reparacion_origen_id: string | null;
  observacion: string | null;
  contacto: string | null;
  telefono: string | null;
  unidades: EquipoClienteDto[];
  trabajos: ReparacionTrabajoDto[];
  cotizacion_vigente: {
    id: string;
    numero: number;
    estado: EstadoCotizacionReparacion;
    total: number;
  } | null;
  total_vigente: number | null;
}

export interface ReparacionDetalleDto {
  reparacion: {
    id: string;
    folio: string;
    cliente_id: string;
    fecha_entrada: string;
    fecha_salida: string | null;
    estatus: EstatusReparacion;
    es_garantia: boolean;
    sin_cobro: boolean;
    motivo_sin_cobro: string | null;
    reparacion_origen_id: string | null;
    observacion: string | null;
    contacto: string | null;
    telefono: string | null;
    cancelada_at: string | null;
    motivo_cancelacion: string | null;
  };
  cliente: {
    id: string;
    nombre_razon_social?: string | null;
    nombre_contacto?: string | null;
    telefono?: string | null;
    correo?: string | null;
  } | null;
  reparacion_origen: {
    id: string;
    folio: string;
    fecha_entrada: string;
    estatus: string;
  } | null;
  equipos: ReparacionTrabajoDto[];
  cotizaciones: ReparacionCotizacionDto[];
  cotizacion_vigente: ReparacionCotizacionDto | null;
}

export interface ClienteBasicoDto {
  id: string;
  nombre_razon_social: string;
  nombre_contacto?: string | null;
  telefono?: string | null;
  correo?: string | null;
}

export const reparacionesApi = {
  listarClientes: () => fetchJson<ClienteBasicoDto[]>('/clientes'),
  crearCliente: (payload: Record<string, unknown>) =>
    fetchJson<ClienteBasicoDto>('/clientes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listarOperariosActivos: async () => {
    const res = await fetchJson<unknown>('/produccion/operarios?activos=1');
    return extraerListaOperarios(res) as Array<{ id: string; nombre: string }>;
  },
  listarEquiposCliente: (params?: { cliente_id?: string; q?: string; incluir_inactivos?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.cliente_id) qs.set('cliente_id', params.cliente_id);
    if (params?.q) qs.set('q', params.q);
    if (params?.incluir_inactivos) qs.set('incluir_inactivos', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<EquipoClienteDto[]>(`/equipos-cliente${suffix}`);
  },
  crearEquipoCliente: (payload: {
    cliente_id: string;
    tipo: string;
    placas?: string | null;
    niv?: string | null;
    marca?: string | null;
    modelo?: string | null;
    color?: string | null;
    notas?: string | null;
  }) =>
    fetchJson<EquipoClienteDto>('/equipos-cliente', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actualizarEquipoCliente: (id: string, payload: Partial<EquipoClienteDto>) =>
    fetchJson<EquipoClienteDto>(`/equipos-cliente/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  listarTipos: () => fetchJson<ReparacionTipoDto[]>('/reparacion-tipos'),
  crearTipo: (payload: { nombre: string; descripcion?: string | null; orden?: number }) =>
    fetchJson<ReparacionTipoDto>('/reparacion-tipos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listarReparaciones: (params?: { estatus?: string; cliente_id?: string; garantia?: boolean; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.estatus) qs.set('estatus', params.estatus);
    if (params?.cliente_id) qs.set('cliente_id', params.cliente_id);
    if (params?.garantia) qs.set('garantia', '1');
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<ReparacionListaItemDto[]>(`/reparaciones${suffix}`);
  },
  obtenerDetalle: (id: string) =>
    fetchJson<ReparacionDetalleDto>(`/reparaciones/${encodeURIComponent(id)}`),
  crearReparacion: (payload: {
    cliente_id: string;
    fecha_entrada: string;
    fecha_salida?: string | null;
    es_garantia?: boolean;
    sin_cobro?: boolean;
    motivo_sin_cobro?: string | null;
    reparacion_origen_id?: string | null;
    observacion?: string | null;
    contacto?: string | null;
    telefono?: string | null;
    equipos: Array<{
      equipo_cliente_id?: string | null;
      nuevo_equipo?: {
        tipo: string;
        placas?: string | null;
        niv?: string | null;
        marca?: string | null;
        modelo?: string | null;
        color?: string | null;
      } | null;
      trabajos: Array<{ tipo_id?: string | null; trabajo: string }>;
    }>;
  }) =>
    fetchJson<{ reparacion: { id: string; folio: string }; trabajos_creados: number }>('/reparaciones', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actualizarReparacion: (id: string, payload: Record<string, unknown>) =>
    fetchJson<ReparacionDetalleDto['reparacion']>(`/reparaciones/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  cancelarReparacion: (id: string, motivo: string) =>
    fetchJson<{ ya_cancelada: boolean; reparacion: ReparacionDetalleDto['reparacion'] }>(
      `/reparaciones/${encodeURIComponent(id)}/cancelar`,
      {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      },
    ),
  crearCotizacion: (
    reparacionId: string,
    payload: {
      utilidad_pct: number;
      iva_pct: number;
      notas?: string | null;
      valida_hasta?: string | null;
      mano_obra: ManoObraInput[];
      conceptos: ConceptoReparacionInput[];
    },
  ) =>
    fetchJson<ReparacionCotizacionDto>(`/reparaciones/${encodeURIComponent(reparacionId)}/cotizaciones`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  actualizarCotizacion: (
    reparacionId: string,
    cotizacionId: string,
    payload: {
      utilidad_pct: number;
      iva_pct: number;
      notas?: string | null;
      valida_hasta?: string | null;
      mano_obra: ManoObraInput[];
      conceptos: ConceptoReparacionInput[];
    },
  ) =>
    fetchJson<ReparacionCotizacionDto>(
      `/reparaciones/${encodeURIComponent(reparacionId)}/cotizaciones/${encodeURIComponent(cotizacionId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    ),
  cambiarEstadoCotizacion: (
    reparacionId: string,
    cotizacionId: string,
    estado: EstadoCotizacionReparacion,
  ) =>
    fetchJson<ReparacionCotizacionDto>(
      `/reparaciones/${encodeURIComponent(reparacionId)}/cotizaciones/${encodeURIComponent(cotizacionId)}/estado`,
      {
        method: 'POST',
        body: JSON.stringify({ estado }),
      },
    ),
  enviarAPlanta: (payload: {
    cliente_id: string;
    etiqueta: string;
    tipo_equipo?: string;
    modelo?: string;
    fecha_pedido?: string | null;
  }) =>
    fetchJson<{ orden?: { id: string; nomenclatura_id?: string }; nomenclatura_id?: string }>('/produccion/ordenes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

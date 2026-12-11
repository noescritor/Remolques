import { BASE_URL } from './api';
import { supabase } from './supabase/client';

async function getHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token || '';
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await getHeaders();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: { ...headers, ...(init?.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Error ${res.status}`) as Error & {
      status?: number;
      codigo?: string;
      partidas?: string[];
    };
    err.status = res.status;
    err.codigo = data.codigo;
    err.partidas = data.partidas;
    throw err;
  }
  return data as T;
}

export interface SolicitudListaItem {
  id: string;
  folio: string;
  estado: 'Borrador' | 'Enviada' | 'Cerrada' | 'Cancelada';
  fecha: string;
  fecha_limite: string | null;
  proyecto_id: string | null;
  orden_trabajo_id: string | null;
  cotizacion_id: string | null;
  notas: string | null;
  num_partidas: number;
  invitados_respondidos: number;
  invitados_total: number;
  tiene_compras: boolean;
}

export interface SolicitudPartidaDto {
  id: string;
  solicitud_id: string;
  producto_id: string | null;
  descripcion: string;
  cantidad: number;
  unidad: string | null;
  nota: string | null;
  orden: number;
  ganador_invitado_id: string | null;
  compra_id: string | null;
  producto?: {
    id: string;
    nombre: string;
    unidad: string;
    clave_contpaqi?: string | null;
  } | null;
}

export interface SolicitudInvitadoDto {
  id: string;
  solicitud_id: string;
  proveedor_id: string;
  estado: 'Por enviar' | 'Enviada' | 'Respondió' | 'No cotizó';
  enviada_el: string | null;
  respondio_el: string | null;
  dias_entrega: number | null;
  vigencia_hasta: string | null;
  moneda: 'MXN' | 'USD';
  condiciones_pago: string | null;
  notas: string | null;
  proveedor?: {
    id: string;
    nombre: string;
    contacto?: string | null;
    telefono?: string | null;
    condiciones_pago?: string | null;
  } | null;
}

export interface SolicitudPrecioDto {
  id: string;
  invitado_id: string;
  partida_id: string;
  precio_unitario: number | null;
  no_lo_maneja: boolean;
  clave_proveedor: string | null;
}

export interface SolicitudDetalleDto {
  id: string;
  folio: string;
  estado: 'Borrador' | 'Enviada' | 'Cerrada' | 'Cancelada';
  fecha: string;
  fecha_limite: string | null;
  proyecto_id: string | null;
  orden_trabajo_id: string | null;
  cotizacion_id: string | null;
  notas: string | null;
  partidas: SolicitudPartidaDto[];
  invitados: SolicitudInvitadoDto[];
  precios: SolicitudPrecioDto[];
}

export interface ComparativoRespuestaDto {
  invitados: Array<{
    id: string;
    proveedor_id: string;
    proveedor_nombre: string;
    moneda: 'MXN' | 'USD';
    dias_entrega: number | null;
    vigencia_hasta: string | null;
    condiciones_pago: string | null;
    total: number;
    partidas_cotizadas: number;
  }>;
  partidas: Array<{
    partida_id: string;
    producto_id: string | null;
    descripcion: string;
    cantidad: number;
    unidad: string | null;
    nota: string | null;
    orden: number;
    ganador_invitado_id: string | null;
    compra_id: string | null;
    producto?: { id: string; nombre: string; clave_contpaqi?: string | null; unidad?: string | null } | null;
    precios: Record<
      string,
      {
        precio_unitario: number | null;
        no_lo_maneja: boolean;
        clave_proveedor: string | null;
        moneda: string;
        es_mas_bajo: boolean;
      }
    >;
    ultimo_pagado: { precio: number; fecha: string | null; origen: string } | null;
    diferencia_pct: number | null;
  }>;
}

export interface SugerenciaProveedorDto {
  proveedor_id: string;
  proveedor_nombre: string;
  contacto: string | null;
  telefono: string | null;
  tipo: 'exacto' | 'parecido';
  origen: string;
  precio: number | null;
  moneda: string;
  fecha: string | null;
  descripcion_encontrada?: string | null;
}

export interface ProductoCatalogoItem {
  id: string;
  nombre: string;
  unidad: string;
  clave_contpaqi?: string | null;
}

export const solicitudesProveedorApi = {
  listar: async (): Promise<SolicitudListaItem[]> => {
    const res = await fetchJson<{ solicitudes: SolicitudListaItem[] }>('/solicitudes-proveedor');
    return res.solicitudes || [];
  },

  obtener: (id: string): Promise<SolicitudDetalleDto> =>
    fetchJson<SolicitudDetalleDto>(`/solicitudes-proveedor/${encodeURIComponent(id)}`),

  crear: (payload: {
    fecha?: string;
    fecha_limite?: string | null;
    proyecto_id?: string | null;
    orden_trabajo_id?: string | null;
    cotizacion_id?: string | null;
    notas?: string | null;
    partidas?: Array<{
      producto_id?: string | null;
      descripcion: string;
      cantidad: number;
      unidad?: string | null;
      nota?: string | null;
    }>;
    proveedor_ids?: string[];
  }): Promise<SolicitudDetalleDto> =>
    fetchJson<SolicitudDetalleDto>('/solicitudes-proveedor', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  actualizar: (
    id: string,
    payload: {
      fecha?: string;
      fecha_limite?: string | null;
      proyecto_id?: string | null;
      orden_trabajo_id?: string | null;
      notas?: string | null;
      partidas?: Array<{
        id?: string;
        producto_id?: string | null;
        descripcion: string;
        cantidad: number;
        unidad?: string | null;
        nota?: string | null;
      }>;
    },
  ): Promise<SolicitudDetalleDto> =>
    fetchJson<SolicitudDetalleDto>(`/solicitudes-proveedor/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  cancelar: (id: string) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/cancelar`, {
      method: 'POST',
    }),

  agregarInvitados: (id: string, proveedorIds: string[]) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/invitados`, {
      method: 'POST',
      body: JSON.stringify({ proveedor_ids: proveedorIds }),
    }),

  eliminarInvitado: (id: string, invId: string) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/invitados/${encodeURIComponent(invId)}`, {
      method: 'DELETE',
    }),

  marcarEnviada: (id: string, invId: string) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/invitados/${encodeURIComponent(invId)}/enviada`, {
      method: 'POST',
    }),

  capturarRespuesta: (
    id: string,
    invId: string,
    payload: {
      dias_entrega?: number | null;
      vigencia_hasta?: string | null;
      moneda: 'MXN' | 'USD';
      condiciones_pago?: string | null;
      notas?: string | null;
      precios: Array<{
        partida_id: string;
        precio_unitario: number | null;
        no_lo_maneja: boolean;
        clave_proveedor?: string | null;
      }>;
    },
  ) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/invitados/${encodeURIComponent(invId)}/respuesta`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  marcarNoCotizo: (id: string, invId: string) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/invitados/${encodeURIComponent(invId)}/no-cotizo`, {
      method: 'POST',
    }),

  guardarGanadores: (id: string, ganadores: Array<{ partida_id: string; invitado_id: string | null }>) =>
    fetchJson<{ ok: boolean }>(`/solicitudes-proveedor/${encodeURIComponent(id)}/ganadores`, {
      method: 'PUT',
      body: JSON.stringify({ ganadores }),
    }),

  generarCompras: (id: string) =>
    fetchJson<{ ok: boolean; compras: Array<{ compra_id: string; folio: string; proveedor_id: string; total: number }> }>(
      `/solicitudes-proveedor/${encodeURIComponent(id)}/generar-compras`,
      { method: 'POST' },
    ),

  obtenerComparativo: (id: string): Promise<ComparativoRespuestaDto> =>
    fetchJson<ComparativoRespuestaDto>(`/solicitudes-proveedor/${encodeURIComponent(id)}/comparativo`),

  sugerencias: async (params: { producto_id?: string; texto?: string }): Promise<SugerenciaProveedorDto[]> => {
    const qs = new URLSearchParams();
    if (params.producto_id) qs.set('producto_id', params.producto_id);
    if (params.texto) qs.set('texto', params.texto);
    const res = await fetchJson<{ sugerencias: SugerenciaProveedorDto[] }>(`/solicitudes-proveedor/sugerencias?${qs.toString()}`);
    return res.sugerencias || [];
  },

  buscarProductos: async (q: string): Promise<ProductoCatalogoItem[]> => {
    const qs = new URLSearchParams({ limit: '25' });
    if (q.trim()) qs.set('q', q.trim());
    const res = await fetchJson<ProductoCatalogoItem[] | { productos: ProductoCatalogoItem[] }>(`/productos?${qs.toString()}`);
    return Array.isArray(res) ? res : res.productos || [];
  },
};

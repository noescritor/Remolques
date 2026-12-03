import { supabase } from '../../utils/supabase/client';
import { BASE_URL } from '../../utils/api';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }
  return headers;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.error || `Error HTTP ${res.status}`);
    err.status = res.status;
    err.codigo = data?.codigo;
    throw err;
  }
  return data as T;
}

export interface ProyectoResumenItem {
  id: string;
  folio: string;
  nombre: string;
  cliente_id: string | null;
  cliente_nombre: string | null;
  cliente_rfc: string | null;
  fecha_pedido: string | null;
  estado: 'activo' | 'cerrado' | 'cancelado' | 'fusionado';
  origen: 'cotizacion' | 'manual' | 'migracion' | 'carga_inicial';
  fusionado_en_proyecto_id: string | null;
  notas: string | null;
  created_at: string;
  conteos: {
    equipos: number;
    cotizaciones: number;
    compras: number;
    facturas_proveedor: number;
    facturas_cliente: number;
    facturas_cliente_total: number;
  };
  avance_almacen: {
    total_partidas: number;
    partidas_completas: number;
    porcentaje: number | null;
  };
}

export interface ListaProyectosResponse {
  items: ProyectoResumenItem[];
  total: number;
  pagina: number;
  limite: number;
  total_paginas: number;
}

export interface DetalleProyectoResponse {
  proyecto: {
    id: string;
    folio: string;
    nombre: string;
    cliente_id: string | null;
    fecha_pedido: string | null;
    estado: 'activo' | 'cerrado' | 'cancelado' | 'fusionado';
    origen: string;
    fusionado_en_proyecto_id: string | null;
    notas: string | null;
    created_at: string;
    cliente: {
      id: string;
      nombre_razon_social?: string;
      nombre_contacto?: string;
      rfc?: string | null;
      correo?: string | null;
      telefono?: string | null;
    } | null;
    fusionado_en: {
      id: string;
      folio: string;
      nombre: string;
      estado: string;
    } | null;
  };
  permisos: {
    puede_ver_costos: boolean;
    puede_administrar: boolean;
  };
  resumen: {
    equipos: number;
    cotizaciones: number;
    presupuestos: number;
    compras: number;
    facturas_proveedor: number;
    facturas_cliente: number;
    facturas_cliente_canceladas: number;
    avance_almacen: {
      total_partidas: number;
      partidas_completas: number;
      porcentaje: number | null;
    };
    calidad_inspecciones: number;
    cambios: number;
  };
  equipos: any[];
  cotizaciones: any[];
  cotizaciones_arbol: any[];
  presupuestos: any[];
  compras: any[];
  facturas_proveedor: any[];
  facturas_cliente: any[];
  almacen: any[];
  calidad: {
    folios: any[];
    inspecciones: any[];
  };
  cambios: any[];
}

export interface BitacoraProyectoResponse {
  items: Array<{
    id: string;
    tipo: string;
    fecha: string;
    titulo: string;
    descripcion: string;
    orden_trabajo_id: string | null;
    equipo_label: string | null;
    detalle?: Record<string, any>;
  }>;
  total: number;
  pagina: number;
  limite: number;
  total_paginas: number;
}

export const proyectosApi = {
  listar(params: {
    estado?: string;
    cliente_id?: string;
    origen?: string;
    busqueda?: string;
    pagina?: number;
    limite?: number;
    incluir_fusionados?: boolean;
  } = {}): Promise<ListaProyectosResponse> {
    const qs = new URLSearchParams();
    if (params.estado) qs.set('estado', params.estado);
    if (params.cliente_id) qs.set('cliente_id', params.cliente_id);
    if (params.origen) qs.set('origen', params.origen);
    if (params.busqueda) qs.set('busqueda', params.busqueda);
    if (params.pagina) qs.set('pagina', String(params.pagina));
    if (params.limite) qs.set('limite', String(params.limite));
    if (params.incluir_fusionados) qs.set('incluir_fusionados', 'true');
    const query = qs.toString();
    return requestJson<ListaProyectosResponse>(`/proyectos${query ? `?${query}` : ''}`);
  },

  crear(payload: {
    nombre: string;
    cliente_id?: string | null;
    fecha_pedido?: string | null;
    notas?: string | null;
  }) {
    return requestJson<any>('/proyectos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  obtenerDetalle(id: string): Promise<DetalleProyectoResponse> {
    return requestJson<DetalleProyectoResponse>(`/proyectos/${id}`);
  },

  actualizar(
    id: string,
    payload: {
      nombre?: string;
      cliente_id?: string | null;
      fecha_pedido?: string | null;
      notas?: string | null;
    },
  ) {
    return requestJson<any>(`/proyectos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  cambiarEstado(id: string, payload: { estado: string; motivo: string }) {
    return requestJson<any>(`/proyectos/${id}/estado`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  obtenerBitacora(
    id: string,
    params: { tipo?: string; orden_trabajo_id?: string; pagina?: number; limite?: number } = {},
  ): Promise<BitacoraProyectoResponse> {
    const qs = new URLSearchParams();
    if (params.tipo) qs.set('tipo', params.tipo);
    if (params.orden_trabajo_id) qs.set('orden_trabajo_id', params.orden_trabajo_id);
    if (params.pagina) qs.set('pagina', String(params.pagina));
    if (params.limite) qs.set('limite', String(params.limite));
    const query = qs.toString();
    return requestJson<BitacoraProyectoResponse>(`/proyectos/${id}/bitacora${query ? `?${query}` : ''}`);
  },

  moverEquipo(proyectoDestinoId: string, payload: { orden_trabajo_id: string; motivo?: string }) {
    return requestJson<any>(`/proyectos/${proyectoDestinoId}/equipos`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  fusionar(proyectoDestinoId: string, payload: { proyecto_origen_id: string }) {
    return requestJson<any>(`/proyectos/${proyectoDestinoId}/fusionar`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  asociarCotizacion(proyectoId: string, payload: { cotizacion_id: string }) {
    return requestJson<any>(`/proyectos/${proyectoId}/cotizaciones`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  asociarCompra(
    proyectoId: string,
    payload: { compra_id: string; orden_trabajo_id?: string | null; desasociar?: boolean },
  ) {
    return requestJson<any>(`/proyectos/${proyectoId}/compras`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  asociarFacturaProveedor(
    proyectoId: string,
    payload: { factura_id: string; desasociar?: boolean },
  ) {
    return requestJson<any>(`/proyectos/${proyectoId}/facturas-proveedor`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registrarFacturaCliente(
    proyectoId: string,
    payload: {
      xml_contenido?: string | null;
      orden_trabajo_id?: string | null;
      uuid_fiscal?: string | null;
      serie?: string | null;
      folio?: string | null;
      fecha_emision?: string | null;
      tipo_comprobante?: string | null;
      moneda?: string | null;
      subtotal?: number | null;
      iva?: number | null;
      total?: number | null;
      rfc_receptor?: string | null;
      nombre_receptor?: string | null;
      notas?: string | null;
    },
  ): Promise<{ factura: any; advertencias: string[] }> {
    return requestJson<{ factura: any; advertencias: string[] }>(`/proyectos/${proyectoId}/facturas-cliente`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelarFacturaCliente(facturaId: string, payload: { motivo: string }) {
    return requestJson<any>(`/proyecto-facturas-cliente/${facturaId}/cancelar`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};

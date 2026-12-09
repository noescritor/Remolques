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

export type SituacionProyecto = 'sin_equipos' | 'por_iniciar' | 'en_produccion' | 'terminado';

export interface SeguimientoProyecto {
  equipos_por_estado: {
    pendiente: number;
    en_produccion: number;
    terminado: number;
    liberado: number;
  };
  equipos_por_entrar: number;
  avance_produccion: {
    fases_terminadas: number;
    fases_totales: number;
    porcentaje: number | null;
  };
  fecha_compromiso: string | null;
  dias_para_compromiso: number | null;
  atrasado: boolean;
  situacion: SituacionProyecto;
}

export interface CobranzaMonedaResumen {
  total: number;
  cobrado: number;
  saldo: number;
  saldo_a_favor: number;
  parcialidades_vencidas: number;
  proxima_parcialidad: { fecha: string; monto: number } | null;
  moneda: string;
  alertas?: string[];
}

export type CobranzaProyectoResumen =
  | CobranzaMonedaResumen
  | (Record<string, CobranzaMonedaResumen | string[]> & { alertas?: string[] });

export interface CotizacionCobranzaDetalle {
  cotizacion_id: string;
  folio: string;
  version: number;
  estado: string;
  moneda: string;
  total: number;
  cobrado: number;
  saldo: number;
  saldo_a_favor: number;
  num_cobros: number;
  ultimo_cobro_fecha: string | null;
  parcialidades: Array<{
    parcialidad_id: string;
    numero: number;
    fecha_vencimiento: string;
    monto: number;
    monto_cubierto: number;
    monto_pendiente: number;
    estatus: string;
    nota: string | null;
  }>;
}

export interface ProyectoResumenItem {
  id: string;
  folio: string;
  nombre: string;
  cliente_id: string | null;
  cliente_nombre: string | null;
  fecha_pedido: string | null;
  estado: 'activo' | 'cerrado' | 'cancelado' | 'fusionado';
  origen: 'cotizacion' | 'manual' | 'migracion' | 'carga_inicial';
  fusionado_en: string | null;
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
  seguimiento?: SeguimientoProyecto;
  cobranza?: CobranzaProyectoResumen;
  tareas_resumen?: {
    abiertas: number;
    vencidas: number;
  };
}

export interface ListaProyectosResponse {
  items: ProyectoResumenItem[];
  total: number;
  pagina: number;
  limite: number;
  total_paginas: number;
  permisos?: {
    puede_ver_costos: boolean;
  };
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
    fusionado_en: string | null;
    notas: string | null;
    created_at: string;
    cliente: {
      id: string;
      nombre_razon_social?: string;
      nombre_contacto?: string;
      correo?: string | null;
      telefono?: string | null;
    } | null;
    fusionado_en_detalle: {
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
  secciones_con_error: string[];
  errores_secciones: Record<string, string>;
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
    seguimiento?: SeguimientoProyecto;
    cobranza?: CobranzaProyectoResumen;
  };
  cobranza?: CobranzaProyectoResumen;
  cobranza_detalle?: {
    cotizaciones: CotizacionCobranzaDetalle[];
    alertas: string[];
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
    inspecciones: any[];
  };
  cambios: any[];
}

export type EstadoTareaProyecto = 'pendiente' | 'en_proceso' | 'bloqueada' | 'hecha';

export interface ProyectoTareaItem {
  id: string;
  organizacion_id: string;
  proyecto_id: string;
  orden_trabajo_id: string | null;
  equipo_label?: string | null;
  titulo: string;
  descripcion: string | null;
  estado: EstadoTareaProyecto;
  responsable_id: string | null;
  fecha_limite: string | null;
  posicion: number;
  creado_por: string | null;
  created_at: string;
  updated_at: string;
  completada_en: string | null;
  vencida?: boolean;
}

export interface ListaTareasProyectoResponse {
  proyecto_id: string;
  proyecto_estado: string;
  resumen: {
    abiertas: number;
    vencidas: number;
    total: number;
  };
  items: ProyectoTareaItem[];
}

export interface MiembroEquipoOrg {
  usuario_id: string;
  nombre?: string | null;
  email?: string | null;
  rol?: string | null;
  area_operativa?: string | null;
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
    situacion?: string;
    atrasado?: boolean;
    con_saldo?: boolean;
    pagina?: number;
    limite?: number;
    incluir_fusionados?: boolean;
  } = {}): Promise<ListaProyectosResponse> {
    const qs = new URLSearchParams();
    if (params.estado) qs.set('estado', params.estado);
    if (params.cliente_id) qs.set('cliente_id', params.cliente_id);
    if (params.origen) qs.set('origen', params.origen);
    if (params.busqueda) qs.set('busqueda', params.busqueda);
    if (params.situacion) qs.set('situacion', params.situacion);
    if (params.atrasado) qs.set('atrasado', '1');
    if (params.con_saldo) qs.set('con_saldo', '1');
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

  listarTareas(proyectoId: string): Promise<ListaTareasProyectoResponse> {
    return requestJson<ListaTareasProyectoResponse>(`/proyectos/${proyectoId}/tareas`);
  },

  crearTarea(
    proyectoId: string,
    payload: {
      titulo: string;
      descripcion?: string | null;
      estado?: EstadoTareaProyecto;
      responsable_id?: string | null;
      fecha_limite?: string | null;
      orden_trabajo_id?: string | null;
    },
  ): Promise<ProyectoTareaItem> {
    return requestJson<ProyectoTareaItem>(`/proyectos/${proyectoId}/tareas`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  actualizarTarea(
    tareaId: string,
    payload: {
      titulo?: string;
      descripcion?: string | null;
      responsable_id?: string | null;
      fecha_limite?: string | null;
      orden_trabajo_id?: string | null;
    },
  ): Promise<ProyectoTareaItem> {
    return requestJson<ProyectoTareaItem>(`/proyecto-tareas/${tareaId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  moverTarea(
    tareaId: string,
    payload: { estado: EstadoTareaProyecto; posicion: number },
  ): Promise<ProyectoTareaItem> {
    return requestJson<ProyectoTareaItem>(`/proyecto-tareas/${tareaId}/mover`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  eliminarTarea(tareaId: string): Promise<{ ok: boolean; id: string }> {
    return requestJson<{ ok: boolean; id: string }>(`/proyecto-tareas/${tareaId}`, {
      method: 'DELETE',
    });
  },

  agregarTareasPlantilla(proyectoId: string): Promise<{ creadas: number; omitidas: number; tareas: ProyectoTareaItem[] }> {
    return requestJson<{ creadas: number; omitidas: number; tareas: ProyectoTareaItem[] }>(
      `/proyectos/${proyectoId}/tareas/plantilla`,
      { method: 'POST', body: JSON.stringify({}) },
    );
  },

  listarMiembrosEquipo(): Promise<MiembroEquipoOrg[]> {
    return requestJson<MiembroEquipoOrg[]>('/equipo');
  },
};

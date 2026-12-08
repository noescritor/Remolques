import { supabase } from '../../utils/supabase/client';
import { BASE_URL } from '../../utils/api';

/** Cliente HTTP de la pestaña Costos (B2). La seguridad vive en el API: aquí solo se muestran los errores. */

export class CostosApiError extends Error {
  status: number;
  codigo?: string;
  constructor(message: string, status: number, codigo?: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

async function pedir<T>(path: string, init?: RequestInit): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers: { ...headers, ...(init?.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new CostosApiError(data?.error || `Error HTTP ${res.status}`, res.status, data?.codigo);
  return data as T;
}

export interface FilaComparativo {
  clave: string;
  concepto: string;
  cotizado: number | null;
  real: number;
  diferencia: number | null;
  porcentaje: number | null;
  sobre_presupuesto: boolean;
}

export interface BanderaCostos {
  codigo: string;
  mensaje: string;
  detalle: any[];
}

export interface EquipoDesglose {
  orden_trabajo_id: string;
  etiqueta: string | null;
  nomenclatura_id: string | null;
  estado: string | null;
  cancelado: boolean;
  material: number;
  mano_obra: number;
  gastos: number;
  total: number;
}

export interface CostosProyecto {
  proyecto: { id: string; folio: string | null; nombre: string | null; estado: string | null };
  moneda: 'MXN';
  avance: { equipos: number; equipos_terminados: number; parcial: boolean; nota: string | null };
  filas: FilaComparativo[];
  precio_venta: number;
  utilidad: { cotizada: number; real: number };
  margen_pct: { cotizado: number | null; real: number | null };
  indirectos_tasa_pct: number | null;
  otros_gastos_por_categoria: Record<string, number>;
  por_equipo: EquipoDesglose[];
  del_proyecto: { gastos: number };
  banderas: BanderaCostos[];
}

export type CategoriaGasto = 'servicio_externo' | 'flete' | 'tramite' | 'viaticos' | 'otro';

export interface GastoProyecto {
  id: string;
  proyecto_id: string;
  orden_trabajo_id: string | null;
  categoria: CategoriaGasto;
  concepto: string;
  monto: number;
  fecha: string;
  factura_proveedor_id: string | null;
  partida_id: string | null;
  anulado: boolean;
  motivo_anulacion: string | null;
  anulado_en: string | null;
  created_at: string;
}

export interface NuevoGasto {
  categoria: CategoriaGasto;
  concepto: string;
  monto: number;
  fecha: string;
  orden_trabajo_id?: string | null;
  factura_proveedor_id?: string | null;
  partida_id?: string | null;
}

export interface FacturaCxpResumen {
  id: string;
  folio: string;
  fecha_emision: string;
  moneda: string;
  importe: number;
  proveedor?: { nombre?: string | null } | null;
}

export interface PartidaCxpResumen {
  id: string;
  tipo: string;
  descripcion: string;
  importe: number;
}

export interface CostoHoraOperario {
  id: string;
  operario_id: string;
  costo_hora: number;
  vigente_desde: string;
  created_at: string;
}

export interface MargenProyectoResumen {
  precio_venta: number;
  utilidad_real: number;
  margen_real_pct: number | null;
  parcial: boolean;
  avisos: number;
}

export function obtenerMargenesProyectos(ids: string[]): Promise<{ margenes: Record<string, MargenProyectoResumen> }> {
  const unicos = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (unicos.length === 0) return Promise.resolve({ margenes: {} });
  const params = new URLSearchParams({ ids: unicos.join(',') });
  return pedir<{ margenes: Record<string, MargenProyectoResumen> }>(`/proyectos/margenes?${params.toString()}`);
}

export const costosApi = {
  obtener: (proyectoId: string) => pedir<CostosProyecto>(`/proyectos/${proyectoId}/costos`),
  obtenerMargenesProyectos,
  listarGastos: (proyectoId: string) => pedir<{ gastos: GastoProyecto[] }>(`/proyectos/${proyectoId}/gastos`),
  crearGasto: (proyectoId: string, body: NuevoGasto) =>
    pedir<GastoProyecto>(`/proyectos/${proyectoId}/gastos`, { method: 'POST', body: JSON.stringify(body) }),
  anularGasto: (gastoId: string, motivo: string) =>
    pedir<GastoProyecto>(`/proyecto-gastos/${gastoId}/anular`, { method: 'PUT', body: JSON.stringify({ motivo }) }),
  buscarFacturasCxp: (busqueda: string) => {
    const params = new URLSearchParams({ page_size: '15', orden: 'recientes' });
    if (busqueda.trim()) params.set('busqueda', busqueda.trim());
    return pedir<{ facturas: FacturaCxpResumen[] }>(`/cxp/facturas?${params.toString()}`);
  },
  partidasFacturaCxp: (facturaId: string) =>
    pedir<{ partidas: PartidaCxpResumen[] }>(`/cxp/facturas/${facturaId}/partidas`),

  listarCostosHora: () => pedir<{ costos: CostoHoraOperario[] }>('/operarios/costos-hora'),
  crearCostoHora: (operarioId: string, body: { costo_hora: number; vigente_desde: string }) =>
    pedir<CostoHoraOperario>(`/operarios/${operarioId}/costos-hora`, { method: 'POST', body: JSON.stringify(body) }),
  eliminarCostoHora: (id: string) => pedir<{ ok: boolean }>(`/operario-costos-hora/${id}`, { method: 'DELETE' }),

  capturarHoras: (tareaId: string, horas: Array<{ operario_id: string; horas: number | null }>) =>
    pedir<{ ok: boolean }>(`/produccion/tareas/${tareaId}/horas`, { method: 'PUT', body: JSON.stringify({ horas }) }),
};

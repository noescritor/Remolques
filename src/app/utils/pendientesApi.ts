import { BASE_URL } from './api';

export interface EquipoPendiente {
  id: string;
  proyecto_id?: string | null;
  nomenclatura_id: string | null;
  etiqueta: string | null;
  modelo: string | null;
  estado: string | null;
  origen: string | null;
  cliente_id: string | null;
  cliente_nombre: string | null;
  linea_clave: string | null;
  linea_nombre: string | null;
  fecha_pedido: string | null;
  fecha_compromiso: string | null;
  material_faltante: string | null;
}

export interface ProyectoPorConfirmarPendiente {
  id: string;
  folio: string;
  nombre: string;
  estado: string;
  origen: string | null;
  cliente_id: string | null;
  cliente_nombre: string | null;
  fecha_pedido: string | null;
  equipos_count: number;
}

export interface ProductoSinCostoPendiente {
  id: string;
  codigo: string | null;
  nombre: string;
  tipo_item: string | null;
  categoria: string | null;
  unidad: string | null;
  costo: number | null;
  precio_unitario: number | null;
}

export interface RespuestaPendientesCompletar {
  contadores: {
    proyectos_por_confirmar: number;
    por_confirmar: number;
    sin_cliente: number;
    sin_fecha_pedido: number;
    sin_fecha_compromiso: number;
    sin_modelo_medida: number;
    productos_sin_costo: number;
  };
  secciones: {
    proyectos_por_confirmar: ProyectoPorConfirmarPendiente[];
    por_confirmar: EquipoPendiente[];
    sin_cliente: EquipoPendiente[];
    sin_fecha_pedido: EquipoPendiente[];
    sin_fecha_compromiso: EquipoPendiente[];
    sin_modelo_medida: EquipoPendiente[];
    productos_sin_costo: ProductoSinCostoPendiente[];
  };
}

export function quitarMarcaPorConfirmar(etiqueta?: string | null): string {
  const s = String(etiqueta || '').trim();
  if (!s) return '';
  return s
    .replace(/\s*·\s*POR\s+CONFIRMAR\s*$/i, '')
    .replace(/\s+POR\s+CONFIRMAR\s*$/i, '')
    .replace(/\s*·\s*$/, '')
    .trim();
}

export async function obtenerPendientesCompletarApi(
  token: string
): Promise<RespuestaPendientesCompletar> {
  const res = await fetch(`${BASE_URL}/pendientes-completar`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error || `Error al consultar pendientes por completar (HTTP ${res.status})`
    );
  }
  if (!data || !data.contadores || !data.secciones) {
    throw new Error('Respuesta inesperada del servidor al consultar pendientes.');
  }
  return data as RespuestaPendientesCompletar;
}

/**
 * Confirma un equipo quitando únicamente "· POR CONFIRMAR" de su etiqueta
 * usando la ruta oficial de planeación PUT /produccion/ordenes/:id/planeacion.
 */
export async function confirmarEquipoPorConfirmarApi(
  token: string,
  ordenId: string,
  etiquetaActual: string | null
): Promise<void> {
  const nuevaEtiqueta = quitarMarcaPorConfirmar(etiquetaActual);
  const res = await fetch(`${BASE_URL}/produccion/ordenes/${ordenId}/planeacion`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ etiqueta: nuevaEtiqueta }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error || `No se pudo confirmar el equipo (HTTP ${res.status})`
    );
  }
}

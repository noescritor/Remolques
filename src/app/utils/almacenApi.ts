/**
 * Cliente API y utilidades de formato para Recepción de Facturas en Almacén (Bloque G)
 */

import { BASE_URL } from './api';

async function getAuthHeaders(supabase: any): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      headers['Authorization'] = `Bearer ${session.access_token}`;
    }
  } catch (err) {
    console.warn('[almacenApi] No se pudo obtener sesión:', err);
  }
  return headers;
}

/**
 * Formatea cantidades de stock (NUMERIC(14,4)) para la interfaz:
 * - Enteros sin decimales: 12 -> "12" (nunca "12.0000")
 * - Fracciones solo con los decimales necesarios: 12.5000 -> "12.5", 0.3333 -> "0.3333"
 */
export function formatearCantidadStock(v: number | string | null | undefined): string {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n - Math.round(n)) < 1e-6) {
    return String(Math.round(n));
  }
  return String(Number(n.toFixed(4)));
}

export interface PropuestaLineaAlmacen {
  partida_id: string;
  orden: number;
  descripcion: string;
  descripcion_normalizada: string;
  clave_sat: string | null;
  clave_unidad: string | null;
  cantidad_xml: number;
  precio_unitario_xml: number;
  importe: number;
  sugerencia_origen: 'alias' | 'similitud' | 'ninguna';
  sugerencia_puntaje: number;
  producto_id_sugerido: string | null;
  factor_conversion_sugerido: number;
  cantidad_recibir_sugerida: number | null;
  costo_unitario_mxn: number | null;
  costo_catalogo: number | null;
  diferencia_costo_pct: number | null;
  stock_actual: number | null;
  ultimo_costo_compra: number | null;
  ultimo_costo_compra_fecha: string | null;
  folios_compras_duplicadas: string[];
  banderas: {
    ya_recibida: boolean;
    compra_ya_recibida: boolean;
    posible_compra_duplicada: boolean;
    costo_fecha_anterior: boolean;
    requiere_factor: boolean;
    bloqueada_unidad: boolean;
    revisar_unidad: boolean;
    bloqueada_tipo_cambio: boolean;
    descuento_en_factura: boolean;
    es_servicio_probable: boolean;
  };
}

export interface PropuestaRecepcionAlmacen {
  factura: {
    id: string;
    folio: string;
    uuid_fiscal: string | null;
    fecha_emision: string;
    moneda: string;
    tipo_cambio_emision: number | null;
    estado: string;
    proveedor_id: string | null;
    proveedor_nombre: string | null;
    compra_id: string | null;
    descuento_en_factura: boolean;
  };
  compra_ya_recibida: boolean;
  posible_compra_duplicada: boolean;
  folios_compras_duplicadas: string[];
  folios_por_producto: Record<string, string[]>;
  productos: Array<{
    id: string;
    nombre: string;
    unidad: string;
    tipo_item: string;
    costo: number | null;
    stock_actual: number;
    ultimo_costo_compra: number | null;
    ultimo_costo_compra_fecha: string | null;
  }>;
  lineas: PropuestaLineaAlmacen[];
}

export interface LineaRecibirAlmacen {
  partida_id: string;
  producto_id: string;
  factor_conversion?: number;
  factor_confirmado?: boolean;
  cantidad_recibida?: number;
  guardar_alias?: boolean;
  descripcion_normalizada?: string;
  notas?: string;
}

export interface RecepcionAlmacenItem {
  id: string;
  factura_id: string;
  factura_folio: string;
  factura_fecha_emision: string | null;
  factura_moneda: string;
  proveedor_id: string | null;
  proveedor_nombre: string | null;
  estado: 'recibida' | 'anulada';
  notas: string | null;
  created_at: string;
  anulada_el: string | null;
  motivo_anulacion: string | null;
  lineas: Array<{
    id: string;
    partida_id: string;
    producto_id: string;
    producto_nombre: string;
    producto_unidad: string;
    cantidad_xml: number;
    unidad_xml: string | null;
    factor_conversion: number;
    cantidad_recibida: number;
    costo_unitario_mxn: number;
    costo_actualizado: boolean;
    activa: boolean;
    notas: string | null;
  }>;
}

export interface AlmacenItem {
  id: string;
  organizacion_id: string;
  nombre: string;
  tipo: 'principal' | 'produccion' | 'corte';
  activo: boolean;
  es_principal: boolean;
  created_at: string;
}

export interface ExistenciaDetalle {
  id: string;
  almacen_id: string;
  almacen_nombre: string;
  almacen_tipo: string;
  producto_id: string;
  orden_trabajo_id: string | null;
  equipo_etiqueta: string | null;
  tipo_disponibilidad: 'libre' | 'apartado';
  cantidad: number;
  updated_at: string | null;
}

export interface ExistenciaPorAlmacenProducto {
  almacen_id: string;
  almacen_nombre: string;
  almacen_tipo: string;
  libre: number;
  apartado: number;
  total: number;
  apartados: Array<{
    orden_trabajo_id: string;
    equipo_etiqueta: string;
    cantidad: number;
  }>;
}

export interface ResumenExistenciasProducto {
  producto_id: string;
  libre: number;
  apartado: number;
  total: number;
  por_almacen: ExistenciaPorAlmacenProducto[];
}

export interface ExistenciasResponse {
  almacenes: AlmacenItem[];
  existencias: ExistenciaDetalle[];
  por_producto: Record<string, ResumenExistenciasProducto>;
}

export async function fetchAlmacenesApi(supabase: any): Promise<AlmacenItem[]> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/almacenes`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'No se pudieron cargar los almacenes');
  }
  const data = await res.json();
  return Array.isArray(data?.almacenes) ? data.almacenes : [];
}

export async function fetchExistenciasApi(
  supabase: any,
  filtros?: { productoId?: string; almacenId?: string }
): Promise<ExistenciasResponse> {
  const headers = await getAuthHeaders(supabase);
  const params = new URLSearchParams();
  if (filtros?.productoId) params.set('producto_id', filtros.productoId);
  if (filtros?.almacenId) params.set('almacen_id', filtros.almacenId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${BASE_URL}/inventario/existencias${qs}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'No se pudieron cargar las existencias por almacén');
  }
  return res.json();
}

export async function fetchPropuestaAlmacenApi(
  supabase: any,
  facturaId: string
): Promise<PropuestaRecepcionAlmacen> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/almacen/facturas/${encodeURIComponent(facturaId)}/propuesta`, {
    headers,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'No se pudo obtener la propuesta de recepción en almacén');
  }
  return res.json();
}

export async function recibirFacturaAlmacenApi(
  supabase: any,
  facturaId: string,
  payload: {
    lineas: LineaRecibirAlmacen[];
    confirmo_doble?: boolean;
    notas?: string;
  }
): Promise<{
  ok: boolean;
  recepcion_id: string;
  total_lineas: number;
  lineas: Array<{
    partida_id: string;
    producto_id: string;
    producto_nombre: string;
    cantidad_recibida: number;
    costo_unitario_mxn: number;
    costo_actualizado: boolean;
  }>;
}> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/almacen/facturas/${encodeURIComponent(facturaId)}/recibir`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error: any = new Error(err.error || 'Error al recibir factura en almacén');
    error.status = res.status;
    error.codigo = err.codigo;
    throw error;
  }
  return res.json();
}

export async function fetchRecepcionesAlmacenApi(
  supabase: any,
  filtros?: { facturaId?: string; productoId?: string; estado?: string; limite?: number }
): Promise<RecepcionAlmacenItem[]> {
  const headers = await getAuthHeaders(supabase);
  const params = new URLSearchParams();
  if (filtros?.facturaId) params.set('factura_id', filtros.facturaId);
  if (filtros?.productoId) params.set('producto_id', filtros.productoId);
  if (filtros?.estado && filtros.estado !== 'todas') params.set('estado', filtros.estado);
  if (filtros?.limite) params.set('limite', String(filtros.limite));
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${BASE_URL}/almacen/recepciones${qs}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Error al cargar recepciones de almacén');
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function anularRecepcionAlmacenApi(
  supabase: any,
  recepcionId: string,
  motivo: string
): Promise<{ ok: boolean; recepcion_id: string; lineas_anuladas: number }> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/almacen/recepciones/${encodeURIComponent(recepcionId)}/anular`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ motivo }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error: any = new Error(err.error || 'Error al anular recepción de almacén');
    error.status = res.status;
    error.codigo = err.codigo;
    throw error;
  }
  return res.json();
}

// ============================================================================
// Bloque K2 — Vales de almacén
// ============================================================================

export type TipoValeAlmacen = 'traspaso' | 'salida' | 'apartar' | 'liberar';

export interface OtroAlmacenStock {
  almacen_id: string;
  almacen_nombre: string;
  disponible_libre: number;
}

export interface FaltanteValeItem {
  producto_id: string;
  producto_nombre: string;
  almacen_id: string;
  almacen_nombre: string;
  disponible: number;
  disponible_libre?: number;
  disponible_apartado?: number;
  pedido: number;
  faltante: number;
  en_otros_almacenes?: OtroAlmacenStock[];
}

export interface ValeAlmacenLineaItem {
  id: string;
  producto_id: string;
  producto_nombre: string;
  producto_unidad: string;
  cantidad: number;
  despiece_linea_id: string | null;
  ajuste_faltante: number;
  cantidad_de_apartado: number;
  cantidad_de_libre: number;
}

export interface ValeAlmacenItem {
  id: string;
  folio: string;
  tipo: TipoValeAlmacen;
  estado: 'entregado' | 'cancelado';
  almacen_origen_id: string;
  almacen_origen_nombre: string;
  almacen_destino_id: string | null;
  almacen_destino_nombre: string | null;
  orden_trabajo_id: string | null;
  equipo_etiqueta: string | null;
  equipo_nomenclatura: string | null;
  solicitado_por_texto: string | null;
  entregado_por: string | null;
  entregado_por_nombre: string | null;
  entregado_at: string;
  cancelado_por: string | null;
  cancelado_por_nombre: string | null;
  cancelado_at: string | null;
  motivo_cancelacion: string | null;
  motivo_ajuste: string | null;
  notas: string | null;
  created_at: string;
  lineas: ValeAlmacenLineaItem[];
}

export interface CrearValePayload {
  tipo: TipoValeAlmacen;
  almacen_origen_id: string;
  almacen_destino_id?: string | null;
  orden_trabajo_id?: string | null;
  lineas: Array<{ producto_id: string; cantidad: number; despiece_linea_id?: string | null }>;
  ajustar_faltante?: boolean;
  motivo_ajuste?: string | null;
  solicitado_por_texto?: string | null;
  notas?: string | null;
}

export interface EquipoOpcionVale {
  id: string;
  nomenclatura_id: string;
  etiqueta: string | null;
  modelo: string | null;
  estado: string | null;
}

export async function fetchValesAlmacenApi(
  supabase: any,
  filtros?: { tipo?: string; estado?: string; orden_trabajo_id?: string; almacen_id?: string }
): Promise<{ vales: ValeAlmacenItem[] }> {
  const headers = await getAuthHeaders(supabase);
  const params = new URLSearchParams();
  if (filtros?.tipo && filtros.tipo !== 'todos') params.set('tipo', filtros.tipo);
  if (filtros?.estado && filtros.estado !== 'todos') params.set('estado', filtros.estado);
  if (filtros?.orden_trabajo_id) params.set('orden_trabajo_id', filtros.orden_trabajo_id);
  if (filtros?.almacen_id && filtros.almacen_id !== 'todos') params.set('almacen_id', filtros.almacen_id);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${BASE_URL}/vales-almacen${qs}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error: any = new Error(err.error || 'Error al cargar los vales de almacén');
    error.status = res.status;
    error.codigo = err.codigo;
    throw error;
  }
  return res.json();
}

export async function crearValeAlmacenApi(
  supabase: any,
  payload: CrearValePayload
): Promise<{ ok: boolean; vale_id: string; folio: string; tipo: TipoValeAlmacen; estado: string; lineas: any[] }> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/vales-almacen`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error: any = new Error(err.error || 'No se pudo registrar el vale de almacén');
    error.status = res.status;
    error.codigo = err.codigo;
    if (Array.isArray(err.faltantes)) error.faltantes = err.faltantes;
    throw error;
  }
  return res.json();
}

export async function cancelarValeAlmacenApi(
  supabase: any,
  valeId: string,
  motivo: string
): Promise<{ ok: boolean; vale_id: string; folio: string; estado: string }> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/vales-almacen/${encodeURIComponent(valeId)}/cancelar`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ motivo }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error: any = new Error(err.error || 'No se pudo cancelar el vale de almacén');
    error.status = res.status;
    error.codigo = err.codigo;
    throw error;
  }
  return res.json();
}

export async function fetchEquiposParaValeApi(supabase: any): Promise<EquipoOpcionVale[]> {
  const headers = await getAuthHeaders(supabase);
  const res = await fetch(`${BASE_URL}/ordenes-trabajo`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'No se pudo cargar la lista de equipos');
  }
  const data = await res.json();
  const arr = Array.isArray(data) ? data : Array.isArray(data?.ordenes) ? data.ordenes : [];
  return arr
    .filter((o: any) => !o.cancelada_el)
    .map((o: any) => ({
      id: String(o.id),
      nomenclatura_id: String(o.nomenclatura_id || ''),
      etiqueta: o.etiqueta ? String(o.etiqueta) : null,
      modelo: o.modelo ? String(o.modelo) : null,
      estado: o.estado ? String(o.estado) : null,
    }));
}

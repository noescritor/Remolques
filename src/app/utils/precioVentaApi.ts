/**
 * Cliente de la API para el precio de venta automático y los pendientes de costo.
 * Cada función lanza Error con mensaje en español si la API falla; nunca devuelve
 * listas vacías para tapar un error.
 */
import { BASE_URL } from './api';
import { supabase } from './supabase/client';
import type { ProductoPendienteCosto } from './precioVenta';

async function cabeceras(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.access_token) h['Authorization'] = `Bearer ${session.access_token}`;
  return h;
}

async function leerError(res: Response, porDefecto: string): Promise<string> {
  try {
    const j = await res.json();
    if (j?.error) return String(j.error);
  } catch { /* cuerpo no JSON */ }
  return `${porDefecto} (${res.status})`;
}

export async function obtenerParametroMargenVenta(): Promise<{ general: number } | null> {
  const res = await fetch(`${BASE_URL}/catalogo-costos/parametros`, { headers: await cabeceras() });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo cargar el margen de venta'));
  const j = await res.json();
  return j?.margen_venta_pct ?? null;
}

export async function guardarMargenVenta(fraccion: number): Promise<void> {
  const res = await fetch(`${BASE_URL}/catalogo-costos/parametros`, {
    method: 'PUT',
    headers: await cabeceras(),
    body: JSON.stringify({ margen_venta_pct: { general: fraccion } }),
  });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo guardar el margen de venta'));
}

export async function recalcularPreciosVentaApi(): Promise<number> {
  const res = await fetch(`${BASE_URL}/catalogo-costos/recalcular-precios-venta`, {
    method: 'POST',
    headers: await cabeceras(),
    body: '{}',
  });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudieron recalcular los precios'));
  const j = await res.json();
  return Number(j?.actualizados) || 0;
}

/** Productos de la organización con costo 0 o vacío (ruta existente GET /productos?sin_costo=1). */
export async function listarProductosSinCosto(): Promise<ProductoPendienteCosto[]> {
  const res = await fetch(`${BASE_URL}/productos?sin_costo=1`, { headers: await cabeceras() });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudieron cargar los productos sin costo'));
  const j = await res.json();
  if (!Array.isArray(j)) throw new Error('Respuesta inesperada al cargar los productos sin costo');
  return j as ProductoPendienteCosto[];
}

export async function listarCategoriasProducto(): Promise<Array<{ id: string; nombre: string }>> {
  const { data, error } = await supabase.from('categorias_producto').select('id, nombre');
  if (error) throw new Error(`No se pudieron cargar las categorías: ${error.message}`);
  return (data || []) as Array<{ id: string; nombre: string }>;
}

/** Guarda el costo con la ruta existente PUT /productos/:id; el precio lo calcula el trigger. */
export async function guardarCostoProducto(id: string, costo: number): Promise<{ id: string; costo: number; precio_unitario: number | null }> {
  const res = await fetch(`${BASE_URL}/productos/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: await cabeceras(),
    body: JSON.stringify({ costo }),
  });
  if (!res.ok) throw new Error(await leerError(res, 'No se pudo guardar el costo'));
  return await res.json();
}

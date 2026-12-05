import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';

export const AREAS_OPERATIVAS = [
  'Dirección',
  'Cotizaciones',
  'Ventas',
  'Producción',
  'Almacén',
  'Calidad',
  'Cuentas por cobrar',
  'Cobranza',
  'Cuentas por pagar',
  'Personal',
] as const;

export type AreaOperativa = (typeof AREAS_OPERATIVAS)[number];
export const AREA_DESTINO_TODOS = 'Todos' as const;
export type AreaDestinoAviso = AreaOperativa | typeof AREA_DESTINO_TODOS;

export const AVISOS_ACTUALIZADOS_EVENT = 'remolques:avisos-actualizados';

export function notificarAvisosActualizados(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AVISOS_ACTUALIZADOS_EVENT));
  }
}

export interface AvisoItemDto {
  id: string;
  organizacion_id: string;
  autor_id: string | null;
  autor_nombre: string | null;
  tipo: 'manual' | 'automatico';
  evento_codigo: string | null;
  area_destino: AreaDestinoAviso;
  orden_trabajo_id: string | null;
  proyecto_id: string | null;
  titulo: string;
  mensaje: string;
  created_at: string;
  leido: boolean;
  leido_at: string | null;
  orden_nomenclatura: string | null;
  orden_etiqueta: string | null;
  orden_modelo: string | null;
  proyecto_folio: string | null;
  proyecto_nombre: string | null;
}

export interface AvisosListaDto {
  avisos: AvisoItemDto[];
  no_leidos: number;
  area_usuario: string | null;
  rol_usuario: string;
}

export interface EquipoOpcionAviso {
  id: string;
  nomenclatura_id?: string | null;
  etiqueta?: string | null;
  modelo?: string | null;
  proyecto_id?: string | null;
}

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

export const avisosApi = {
  obtenerConteo(): Promise<{ no_leidos: number }> {
    return fetchJson<{ no_leidos: number }>('/avisos/conteo');
  },

  listarAvisos(limite = 50): Promise<AvisosListaDto> {
    return fetchJson<AvisosListaDto>(`/avisos?limite=${encodeURIComponent(String(limite))}`);
  },

  crearAviso(payload: {
    areas_destino: AreaDestinoAviso[];
    mensaje: string;
    titulo?: string;
    orden_trabajo_id?: string | null;
    proyecto_id?: string | null;
  }): Promise<{ ok: boolean; creados: number; avisos: AvisoItemDto[] }> {
    return fetchJson('/avisos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  marcarLeido(avisoId: string): Promise<{ ok: boolean; aviso_id: string }> {
    return fetchJson(`/avisos/${encodeURIComponent(avisoId)}/leer`, {
      method: 'POST',
    });
  },

  marcarTodosLeidos(): Promise<{ ok: boolean; marcados: number }> {
    return fetchJson('/avisos/leer-todos', {
      method: 'POST',
    });
  },

  actualizarAreaMiembro(usuarioId: string, areaOperativa: AreaOperativa | null): Promise<{ ok: boolean; miembro: any }> {
    return fetchJson(`/equipo/${encodeURIComponent(usuarioId)}/area`, {
      method: 'PUT',
      body: JSON.stringify({ area_operativa: areaOperativa }),
    });
  },

  async listarEquiposActivos(): Promise<EquipoOpcionAviso[]> {
    const data = await fetchJson<any>('/ordenes-trabajo');
    const lista = Array.isArray(data) ? data : Array.isArray(data?.ordenes) ? data.ordenes : [];
    return lista
      .filter((o: any) => !o?.cancelada_el)
      .map((o: any) => ({
        id: String(o.id),
        nomenclatura_id: o.nomenclatura_id ?? null,
        etiqueta: o.etiqueta ?? null,
        modelo: o.modelo ?? null,
        proyecto_id: o.proyecto_id ?? null,
      }));
  },
};

import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import type { CarteraResponseDto, CarteraResumenLigeroDto, SeguimientoCobranzaDto } from '../../utils/cartera';

export const CARTERA_ACTUALIZADA_EVENT = 'remolques:cartera-actualizada';

export function notificarCarteraActualizada(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CARTERA_ACTUALIZADA_EVENT));
  }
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

export interface CarteraClienteDetalleDto {
  fecha_corte: string;
  cliente: {
    id: string;
    nombre_razon_social?: string | null;
    nombre_contacto?: string | null;
    telefono?: string | null;
    correo?: string | null;
  };
  resumen: {
    saldo_total: number;
    vencido: number;
    por_vencer: number;
    sin_fecha: number;
    bucket_1_30: number;
    bucket_31_60: number;
    bucket_61_90: number;
    bucket_91_mas: number;
  };
  cotizaciones: Array<{
    cotizacion_id: string;
    folio: string;
    estado: string;
    total: number;
    cobrado: number;
    saldo: number;
    vencido: number;
    por_vencer: number;
    sin_fecha: number;
    dias_desde_aprobacion: number;
    anomalia_plan_excede_saldo: boolean;
    origen: string;
    parcialidades: Array<{
      parcialidad_id: string;
      numero: number;
      fecha_vencimiento: string;
      monto: number;
      monto_cubierto: number;
      monto_pendiente: number;
      dias_vencido: number;
      bucket: string;
    }>;
    equipos: Array<{
      id: string;
      nomenclatura_id?: string | null;
      modelo?: string | null;
      tipo_equipo?: string | null;
    }>;
  }>;
  seguimientos: SeguimientoCobranzaDto[];
}

export const carteraApi = {
  obtenerResumen: () => fetchJson<CarteraResumenLigeroDto>('/cartera/resumen'),
  obtenerCartera: (params?: { solo_vencidos?: boolean; q?: string; bucket?: string }) => {
    const qs = new URLSearchParams();
    if (params?.solo_vencidos) qs.set('solo_vencidos', '1');
    if (params?.q) qs.set('q', params.q);
    if (params?.bucket) qs.set('bucket', params.bucket);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<CarteraResponseDto>(`/cartera${suffix}`);
  },
  obtenerCarteraCliente: (clienteId: string) =>
    fetchJson<CarteraClienteDetalleDto>(`/cartera/cliente/${encodeURIComponent(clienteId)}`),
  listarSeguimientos: (clienteId?: string) => {
    const suffix = clienteId ? `?cliente_id=${encodeURIComponent(clienteId)}` : '';
    return fetchJson<SeguimientoCobranzaDto[]>(`/cobranza/seguimientos${suffix}`);
  },
  registrarSeguimiento: async (payload: {
    cliente_id: string;
    fecha_contacto?: string;
    medio: string;
    contacto?: string | null;
    resultado: string;
    nota?: string | null;
    promesa_fecha?: string | null;
    promesa_monto?: number | null;
    proxima_accion?: string | null;
    proxima_accion_fecha?: string | null;
    cotizacion_id?: string | null;
    orden_trabajo_id?: string | null;
  }) => {
    const res = await fetchJson<SeguimientoCobranzaDto>('/cobranza/seguimientos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    notificarCarteraActualizada();
    return res;
  },
  anularSeguimiento: async (id: string, motivo: string) => {
    const res = await fetchJson<{ ya_anulado: boolean; seguimiento: SeguimientoCobranzaDto }>(
      `/cobranza/seguimientos/${encodeURIComponent(id)}/anular`,
      {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      },
    );
    notificarCarteraActualizada();
    return res;
  },
};

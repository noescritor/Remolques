import { BASE_URL } from './api';
import { supabase } from './supabase/client';

export interface AltaCuentaPayload {
  nombre: string;
  email: string;
  rol: 'admin' | 'usuario';
  area_operativa: string | null;
  password_temporal: string;
}

export interface ErrorCuentas extends Error {
  codigo?: string;
  status?: number;
}

async function enviar<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const res = await fetch(`${BASE_URL}${ruta}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify(cuerpo ?? {}),
  });
  const datos = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(datos?.error || `Error ${res.status}`) as ErrorCuentas;
    err.codigo = datos?.codigo;
    err.status = res.status;
    throw err;
  }
  return datos as T;
}

export const cuentasApi = {
  altaCuenta: (payload: AltaCuentaPayload) => enviar<{ success: boolean; usuario_id: string }>('/equipo/alta', payload),
  restablecerPassword: (usuarioId: string, passwordTemporal: string) =>
    enviar(`/equipo/${encodeURIComponent(usuarioId)}/restablecer-password`, { password_temporal: passwordTemporal }),
  desactivar: (usuarioId: string) => enviar(`/equipo/${encodeURIComponent(usuarioId)}/desactivar`, {}),
  reactivar: (usuarioId: string) => enviar(`/equipo/${encodeURIComponent(usuarioId)}/reactivar`, {}),
  cambiarPassword: (actual: string, nueva: string) => enviar('/cuenta/password', { actual, nueva }),
};

/**
 * Guardia global de cuenta: el API responde 403 con `codigo` = `cuenta_desactivada` o
 * `debe_cambiar_password` en cualquier ruta. Este módulo observa las respuestas del API y avisa
 * a la app con eventos del navegador, sin tocar cada llamada.
 */
export const EVENTO_CUENTA_DESACTIVADA = 'remolques:cuenta-desactivada';
export const EVENTO_DEBE_CAMBIAR_PASSWORD = 'remolques:debe-cambiar-password';
export const MENSAJE_CUENTA_DESACTIVADA = 'Tu cuenta está desactivada. Habla con el administrador.';
export const CLAVE_AVISO_LOGIN = 'remolques:aviso-login';

export type CodigoBloqueoCuenta = 'cuenta_desactivada' | 'debe_cambiar_password';

/** Devuelve el código de bloqueo si el status/cuerpo corresponden a uno; si no, null. */
export function codigoBloqueoCuenta(status: number, cuerpo: unknown): CodigoBloqueoCuenta | null {
  if (status !== 403) return null;
  const codigo = (cuerpo as { codigo?: unknown } | null)?.codigo;
  if (codigo === 'cuenta_desactivada' || codigo === 'debe_cambiar_password') return codigo;
  return null;
}

let instalada = false;

export function instalarGuardiaCuenta(baseUrl: string): void {
  if (instalada || typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  instalada = true;
  const fetchOriginal = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const respuesta = await fetchOriginal(input, init);
    try {
      if (respuesta.status === 403) {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith(baseUrl)) {
          const cuerpo = await respuesta.clone().json().catch(() => null);
          const codigo = codigoBloqueoCuenta(respuesta.status, cuerpo);
          if (codigo === 'cuenta_desactivada') window.dispatchEvent(new CustomEvent(EVENTO_CUENTA_DESACTIVADA));
          if (codigo === 'debe_cambiar_password') window.dispatchEvent(new CustomEvent(EVENTO_DEBE_CAMBIAR_PASSWORD));
        }
      }
    } catch {
      // La guardia nunca debe romper una llamada normal
    }
    return respuesta;
  };
}

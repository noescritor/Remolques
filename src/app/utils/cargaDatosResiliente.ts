export interface ErrorCargaRecurso {
  clave: string;
  etiqueta: string;
  mensaje: string;
}

export interface RecursoCargable<T = any> {
  clave: string;
  etiqueta: string;
  cargar: () => Promise<T>;
  onExito: (datos: T) => void;
}

/**
 * Ejecuta múltiples cargas de recursos en paralelo de forma independiente:
 * - Si un recurso falla, NO tumba el resto ni sobrescribe los datos previos de ese recurso.
 * - Devuelve la lista exacta de recursos que fallaron para mostrarlos con botón "Reintentar".
 */
export async function cargarRecursosIndependientes(
  recursos: RecursoCargable<any>[]
): Promise<ErrorCargaRecurso[]> {
  const resultados = await Promise.allSettled(recursos.map((r) => r.cargar()));
  const errores: ErrorCargaRecurso[] = [];

  resultados.forEach((res, idx) => {
    const recurso = recursos[idx];
    if (res.status === 'fulfilled') {
      recurso.onExito(res.value);
    } else {
      const reason = res.reason;
      const mensaje =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string' && reason.trim()
            ? reason
            : `No se pudo cargar ${recurso.etiqueta}`;
      errores.push({
        clave: recurso.clave,
        etiqueta: recurso.etiqueta,
        mensaje,
      });
    }
  });

  return errores;
}

/**
 * Actualiza el estado de errores de carga para un recurso específico:
 * - Si `error` es null, elimina cualquier error previo de esa clave.
 * - Si `error` está presente, inserta o reemplaza el error de esa clave.
 */
export function actualizarErrorRecurso(
  actuales: ErrorCargaRecurso[],
  clave: string,
  error: ErrorCargaRecurso | null
): ErrorCargaRecurso[] {
  const sinClave = actuales.filter((e) => e.clave !== clave);
  if (!error) return sinClave;
  return [...sinClave, error];
}

/**
 * Fusiona los resultados de un intento de carga parcial (reintento de algunos recursos)
 * conservando errores de otros recursos no reintentados y limpiando los que ya cargaron bien.
 */
export function combinarErroresTrasReintento(
  actuales: ErrorCargaRecurso[],
  clavesReintentadas: string[],
  nuevosErrores: ErrorCargaRecurso[]
): ErrorCargaRecurso[] {
  const setReintentadas = new Set(clavesReintentadas);
  const conservados = actuales.filter((e) => !setReintentadas.has(e.clave));
  return [...conservados, ...nuevosErrores];
}

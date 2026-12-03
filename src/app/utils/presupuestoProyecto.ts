/**
 * Helpers puros compartidos entre frontend y backend Deno para cruzar
 * presupuestos con cotizaciones/órdenes sin duplicar lógica.
 */

export interface PresupuestoRef {
  id: string;
  folio?: string | null;
  nomenclatura_id?: string | null;
  cotizacion_id?: string | null;
}

export function resolverPresupuestoDeOrden<T extends PresupuestoRef>(
  orden: {
    cotizacion_id?: string | null;
    nomenclatura_id?: string | null;
    cotizacion?: { folio?: string | null } | null;
  } | null | undefined,
  presupuestos: T[],
): T | null {
  if (!orden || !Array.isArray(presupuestos) || presupuestos.length === 0) return null;

  if (orden.cotizacion_id) {
    const porCotizacion = presupuestos.find((p) => p.cotizacion_id === orden.cotizacion_id);
    if (porCotizacion) return porCotizacion;
  }

  const folioCot = orden.cotizacion?.folio;
  if (folioCot) {
    const folioEsperado = `PRE-${folioCot}`;
    const porFolio = presupuestos.find((p) => p.folio === folioEsperado);
    if (porFolio) return porFolio;
  }

  if (orden.nomenclatura_id) {
    const porNom = presupuestos.find((p) => p.nomenclatura_id === orden.nomenclatura_id);
    if (porNom) return porNom;
  }

  return null;
}

export function resolverPresupuestosDeProyecto<T extends PresupuestoRef>(
  cotizaciones: Array<{ id?: string | null; folio?: string | null }>,
  equipos: Array<{ cotizacion_id?: string | null; nomenclatura_id?: string | null }>,
  presupuestos: T[],
): T[] {
  if (!Array.isArray(presupuestos) || presupuestos.length === 0) return [];
  const encontrados = new Map<string, T>();

  for (const cot of cotizaciones || []) {
    const match = resolverPresupuestoDeOrden(
      { cotizacion_id: cot.id || null, cotizacion: { folio: cot.folio || null } },
      presupuestos,
    );
    if (match) encontrados.set(String(match.id), match);
  }

  for (const eq of equipos || []) {
    const cot = (cotizaciones || []).find((c) => c.id && c.id === eq.cotizacion_id);
    const match = resolverPresupuestoDeOrden(
      {
        cotizacion_id: eq.cotizacion_id || null,
        nomenclatura_id: eq.nomenclatura_id || null,
        cotizacion: cot ? { folio: cot.folio || null } : null,
      },
      presupuestos,
    );
    if (match) encontrados.set(String(match.id), match);
  }

  return Array.from(encontrados.values());
}

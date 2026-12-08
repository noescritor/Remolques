/**
 * Funciones puras para calcular y resumir la fase de producción de un equipo
 * en el checklist de Almacén (Bloque N). Sin dependencias de React ni navegador.
 */

export type EtapaProduccionEquipo = 'por_entrar' | 'en_produccion';

export interface FaseProduccionResumen {
  id: string;
  orden: number;
  nombre: string;
  grupo: 'principal' | 'tina' | string;
  estado: 'pendiente' | 'en_proceso' | 'incompleta' | 'pausada' | 'terminada' | string;
  fecha_fin: string | null;
}

export interface FaseActualResumen {
  id: string;
  nombre: string;
  estado: string;
}

export interface EstadoProduccionEquipoDto {
  orden_id: string;
  etapa: EtapaProduccionEquipo;
  ingresada_el: string | null;
  fase_actual: FaseActualResumen | null;
  siguiente_fase: FaseActualResumen | null;
  fases: FaseProduccionResumen[];
}

export interface FranjaProduccionResumen {
  esPorEntrar: boolean;
  avisoPorEntrar: string | null;
  textoPrincipal: string;
  textoCortoModal: string;
  todasTerminadas: boolean;
  sinFases: boolean;
}

export function etiquetaEstadoFaseAlmacen(estado: string): string {
  switch (estado) {
    case 'en_proceso':
      return 'en proceso';
    case 'pausada':
      return 'pausada';
    case 'incompleta':
      return 'incompleta';
    case 'terminada':
      return 'terminada';
    case 'pendiente':
      return 'pendiente';
    default:
      return estado || 'pendiente';
  }
}

export function derivarEstadoProduccionDesdeFilas(input: {
  ordenId: string;
  etapa?: string | null;
  ingresadaEl?: string | null;
  faseActualId?: string | null;
  fasesLinea: Array<{ id: string; orden: number; nombre: string; grupo?: string | null }>;
  ordenFases: Array<{ fase_id: string; estado: string; fecha_fin?: string | null }>;
}): EstadoProduccionEquipoDto {
  const etapa: EtapaProduccionEquipo =
    input.etapa === 'por_entrar' ? 'por_entrar' : 'en_produccion';

  const mapaEstado = new Map<string, { estado: string; fecha_fin: string | null }>();
  for (const ofRow of input.ordenFases || []) {
    mapaEstado.set(String(ofRow.fase_id), {
      estado: String(ofRow.estado || 'pendiente'),
      fecha_fin: ofRow.fecha_fin ? String(ofRow.fecha_fin) : null,
    });
  }

  const fasesOrdenadas = [...(input.fasesLinea || [])]
    .sort((a, b) => {
      const ga = a.grupo === 'principal' || !a.grupo ? 0 : 1;
      const gb = b.grupo === 'principal' || !b.grupo ? 0 : 1;
      if (ga !== gb) return ga - gb;
      return (Number(a.orden) || 0) - (Number(b.orden) || 0);
    })
    .map((f): FaseProduccionResumen => {
      const est = mapaEstado.get(String(f.id));
      return {
        id: String(f.id),
        orden: Number(f.orden) || 0,
        nombre: String(f.nombre || ''),
        grupo: String(f.grupo || 'principal'),
        estado: est?.estado || 'pendiente',
        fecha_fin: est?.fecha_fin || null,
      };
    });

  let faseActual: FaseActualResumen | null = null;
  if (input.faseActualId) {
    const found = fasesOrdenadas.find((f) => f.id === String(input.faseActualId));
    if (found) {
      faseActual = { id: found.id, nombre: found.nombre, estado: found.estado };
    }
  }
  if (!faseActual) {
    const activa = fasesOrdenadas.find(
      (f) =>
        f.grupo === 'principal' &&
        (f.estado === 'en_proceso' || f.estado === 'incompleta' || f.estado === 'pausada')
    );
    if (activa) {
      faseActual = { id: activa.id, nombre: activa.nombre, estado: activa.estado };
    }
  }

  let siguienteFase: FaseActualResumen | null = null;
  if (!faseActual) {
    const pend =
      fasesOrdenadas.find((f) => f.grupo === 'principal' && f.estado === 'pendiente') ||
      fasesOrdenadas.find((f) => f.estado === 'pendiente');
    if (pend) {
      siguienteFase = { id: pend.id, nombre: pend.nombre, estado: pend.estado };
    }
  }

  return {
    orden_id: String(input.ordenId),
    etapa,
    ingresada_el: input.ingresadaEl ? String(input.ingresadaEl) : null,
    fase_actual: faseActual,
    siguiente_fase: siguienteFase,
    fases: fasesOrdenadas,
  };
}

export function resumirFranjaProduccion(dto: EstadoProduccionEquipoDto): FranjaProduccionResumen {
  const esPorEntrar = dto.etapa === 'por_entrar';
  const avisoPorEntrar = esPorEntrar ? 'Este equipo aún no entra a producción' : null;
  const prefijoEtapa = esPorEntrar ? 'Por entrar' : 'En producción';
  const fases = dto.fases || [];

  if (fases.length === 0) {
    return {
      esPorEntrar,
      avisoPorEntrar,
      textoPrincipal: `${prefijoEtapa} · Sin fases de producción registradas`,
      textoCortoModal: esPorEntrar
        ? 'Por entrar (aún no entra a producción)'
        : 'En producción · Sin fases registradas',
      todasTerminadas: false,
      sinFases: true,
    };
  }

  if (dto.fase_actual) {
    const estTxt = etiquetaEstadoFaseAlmacen(dto.fase_actual.estado);
    return {
      esPorEntrar,
      avisoPorEntrar,
      textoPrincipal: `${prefijoEtapa} · Fase actual: ${dto.fase_actual.nombre} (${estTxt})`,
      textoCortoModal: `${prefijoEtapa} · ${dto.fase_actual.nombre} (${estTxt})`,
      todasTerminadas: false,
      sinFases: false,
    };
  }

  const todasTerminadas = fases.every((f) => f.estado === 'terminada');
  if (todasTerminadas) {
    return {
      esPorEntrar,
      avisoPorEntrar,
      textoPrincipal: `${prefijoEtapa} · Todas las fases terminadas`,
      textoCortoModal: `${prefijoEtapa} · Todas las fases terminadas`,
      todasTerminadas: true,
      sinFases: false,
    };
  }

  if (dto.siguiente_fase) {
    return {
      esPorEntrar,
      avisoPorEntrar,
      textoPrincipal: `${prefijoEtapa} · Siguiente fase: ${dto.siguiente_fase.nombre}`,
      textoCortoModal: esPorEntrar
        ? `Por entrar · Siguiente fase: ${dto.siguiente_fase.nombre}`
        : `En producción · Siguiente fase: ${dto.siguiente_fase.nombre}`,
      todasTerminadas: false,
      sinFases: false,
    };
  }

  return {
    esPorEntrar,
    avisoPorEntrar,
    textoPrincipal: `${prefijoEtapa} · Sin fase en proceso`,
    textoCortoModal: `${prefijoEtapa} · Sin fase en proceso`,
    todasTerminadas: false,
    sinFases: false,
  };
}

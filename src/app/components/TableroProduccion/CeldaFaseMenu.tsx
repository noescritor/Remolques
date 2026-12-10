import React, { useState } from 'react';
import {
  calcularEstadoVisualCelda,
  extraerFechaIsoMexico,
  formatearFechaCorta,
  sumarDiasAFecha,
  obtenerHoyMexico,
  EstadoFase,
} from '../../utils/tableroProduccion';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  Check,
  Play,
  Pause,
  AlertTriangle,
  RotateCcw,
  Calendar,
  Plus,
  Minus,
  Ban,
} from 'lucide-react';
import { cn } from '../ui/utils';

interface CeldaFaseMenuProps {
  ordenId: string;
  etiquetaOrden: string;
  fase: {
    id: string;
    orden: number;
    nombre: string;
    grupo?: string;
    duracion_dias?: number;
  };
  celda?: {
    estado?: string | null;
    no_aplica?: boolean | null;
    fecha_propuesta?: string | null;
    fecha_fin?: string | null;
    nota?: string | null;
  } | null;
  hoy?: string;
  disabled?: boolean;
  onCambiarFase: (
    ordenId: string,
    faseId: string,
    cambio: {
      estado: EstadoFase;
      fecha_propuesta?: string | null;
      fecha_fin?: string | null;
      no_aplica?: boolean;
      nota?: string | null;
    }
  ) => Promise<void> | void;
}

export function CeldaFaseMenu({
  ordenId,
  etiquetaOrden,
  fase,
  celda,
  hoy = obtenerHoyMexico(),
  disabled = false,
  onCambiarFase,
}: CeldaFaseMenuProps) {
  const [abierto, setAbierto] = useState(false);
  const estadoVisual = calcularEstadoVisualCelda(celda, fase.nombre, hoy);

  const estadoActual = (celda?.estado || 'pendiente') as EstadoFase;
  const esNoAplica = estadoActual === 'terminada' && celda?.no_aplica === true;
  const duracion = fase.duracion_dias || 1;

  // Estados locales editables en el menú
  const [fechaPropuesta, setFechaPropuesta] = useState<string>(
    celda?.fecha_propuesta || ''
  );
  const [fechaFinInput, setFechaFinInput] = useState<string>(
    extraerFechaIsoMexico(celda?.fecha_fin) || hoy
  );
  const [eligiendoTerminada, setEligiendoTerminada] = useState<boolean>(false);
  const [nota, setNota] = useState<string>(celda?.nota || '');

  // Sincronizar al abrir el menú
  const handleOpenChange = (open: boolean) => {
    if (open) {
      setFechaPropuesta(celda?.fecha_propuesta || '');
      setFechaFinInput(extraerFechaIsoMexico(celda?.fecha_fin) || hoy);
      setEligiendoTerminada(false);
      setNota(celda?.nota || '');
    }
    setAbierto(open);
  };

  const ejecutarAccion = async (
    nuevoEstado: EstadoFase,
    propsExtra?: {
      fecha_propuesta?: string | null;
      fecha_fin?: string | null;
      no_aplica?: boolean;
      nota?: string | null;
    }
  ) => {
    setAbierto(false);

    const noAplica = propsExtra?.no_aplica === true;
    const estadoFinal: EstadoFase = noAplica ? 'terminada' : nuevoEstado;

    let fechaFin: string | null = null;
    if (noAplica) {
      fechaFin = null;
    } else if (estadoFinal === 'terminada') {
      fechaFin = propsExtra?.fecha_fin !== undefined ? propsExtra.fecha_fin : (fechaFinInput || hoy);
    } else {
      fechaFin = null;
    }

    let fProp = propsExtra?.fecha_propuesta !== undefined ? propsExtra.fecha_propuesta : (fechaPropuesta || null);
    if (estadoFinal === 'pendiente' || noAplica) {
      fProp = null;
    }

    const notaFinal = propsExtra?.nota !== undefined ? propsExtra.nota : (nota.trim() || null);

    await onCambiarFase(ordenId, fase.id, {
      estado: estadoFinal,
      fecha_propuesta: fProp,
      fecha_fin: fechaFin,
      no_aplica: noAplica,
      nota: notaFinal,
    });
  };

  const ajustarDiasFechaPropuesta = (deltaDias: number) => {
    const base = fechaPropuesta || hoy;
    const nueva = sumarDiasAFecha(base, deltaDias);
    setFechaPropuesta(nueva);
  };

  const guardarAjustesEnProceso = async () => {
    await ejecutarAccion('en_proceso', {
      fecha_propuesta: fechaPropuesta || null,
      nota: nota.trim() || null,
    });
  };

  const fechaFinEsFutura = Boolean(fechaFinInput && fechaFinInput > hoy);

  const renderBloqueFechaTermino = (etiquetaBoton: string) => (
    <div
      data-testid="bloque-fecha-termino"
      className="rounded-md border border-emerald-500/35 p-2 bg-emerald-500/5 space-y-1.5"
    >
      <Label
        htmlFor={`fecha-fin-${ordenId}-${fase.id}`}
        className="text-xs text-foreground flex items-center gap-1 font-medium"
      >
        <Calendar className="w-3.5 h-3.5 text-emerald-500" />
        Se terminó el
      </Label>
      <Input
        id={`fecha-fin-${ordenId}-${fase.id}`}
        aria-label="Se terminó el"
        type="date"
        max={hoy}
        value={fechaFinInput}
        onChange={(e) => setFechaFinInput(e.target.value)}
        className="h-7 text-xs px-2 py-0 font-mono bg-background"
      />
      {fechaFinEsFutura && (
        <p className="text-[11px] text-destructive">
          La fecha no puede ser posterior a hoy.
        </p>
      )}
      <Button
        type="button"
        variant="default"
        size="sm"
        disabled={!fechaFinInput || fechaFinEsFutura}
        className="w-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white h-7"
        onClick={() => ejecutarAccion('terminada', { fecha_fin: fechaFinInput, no_aplica: false })}
      >
        <Check className="w-3.5 h-3.5 mr-1.5" />
        {etiquetaBoton}
      </Button>
    </div>
  );

  return (
    <Popover open={abierto} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={estadoVisual.ariaLabel}
          className={cn(
            'min-w-[78px] min-h-[40px] px-2 py-1 text-xs rounded-md border font-medium flex items-center justify-center transition-colors focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-1 select-none',
            estadoVisual.claseColor,
            disabled && 'opacity-50 cursor-not-allowed'
          )}
        >
          <span className="truncate">{estadoVisual.texto}</span>
        </button>
      </PopoverTrigger>

      <PopoverContent className="w-80 p-3 bg-popover text-popover-foreground shadow-lg border border-border" align="center" side="bottom">
        {/* Cabecera del popover */}
        <div className="border-b border-border/50 pb-2 mb-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sm text-foreground truncate">
              {fase.orden}. {fase.nombre}
            </span>
            <span className={cn('text-[11px] px-2 py-0.5 rounded-full border font-medium shrink-0', estadoVisual.claseColor)}>
              {estadoVisual.texto}
            </span>
          </div>
          <p className="text-xs text-muted-foreground truncate mt-0.5" title={etiquetaOrden}>
            {etiquetaOrden}
          </p>
        </div>

        {/* Acciones contextuales según estado actual */}
        <div className="space-y-2">
          {/* CASO: PENDIENTE */}
          {estadoActual === 'pendiente' && (
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="default"
                size="sm"
                className="w-full justify-start text-xs bg-primary text-primary-foreground hover:bg-primary/90 h-8"
                onClick={() =>
                  ejecutarAccion('en_proceso', {
                    fecha_propuesta: sumarDiasAFecha(hoy, duracion),
                  })
                }
              >
                <Play className="w-3.5 h-3.5 mr-2" />
                Iniciar ({duracion} {duracion === 1 ? 'día' : 'días'})
              </Button>

              {eligiendoTerminada ? (
                renderBloqueFechaTermino('Confirmar terminada')
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs border-border/60 hover:bg-muted text-foreground h-8"
                  onClick={() => {
                    setFechaFinInput(hoy);
                    setEligiendoTerminada(true);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Terminada
                </Button>
              )}
            </div>
          )}

          {/* CASO: EN PROCESO */}
          {estadoActual === 'en_proceso' && (
            <div className="space-y-2">
              {eligiendoTerminada ? (
                renderBloqueFechaTermino('Confirmar terminada')
              ) : (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="w-full justify-start text-xs bg-emerald-600 hover:bg-emerald-700 text-white h-8"
                  onClick={() => {
                    setFechaFinInput(hoy);
                    setEligiendoTerminada(true);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-2" />
                  Terminada
                </Button>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-start text-xs border-destructive/40 text-destructive hover:bg-destructive/10 h-8"
                  onClick={() => ejecutarAccion('incompleta')}
                >
                  <AlertTriangle className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                  Falta material
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="justify-start text-xs border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 h-8"
                  onClick={() => ejecutarAccion('pausada')}
                >
                  <Pause className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                  Pausar
                </Button>
              </div>

              {/* Ajuste de fecha propuesta */}
              <div className="rounded-md border border-border/60 p-2 bg-muted/30 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground flex items-center gap-1 font-medium">
                    <Calendar className="w-3.5 h-3.5" />
                    Propuesta:
                  </span>
                  <span className="font-semibold text-foreground">
                    {fechaPropuesta ? formatearFechaCorta(fechaPropuesta) : 'Sin fecha'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[11px] border-border/60"
                    onClick={() => ajustarDiasFechaPropuesta(-1)}
                    title="Restar 1 día"
                  >
                    <Minus className="w-3 h-3 mr-0.5" /> 1d
                  </Button>
                  <Input
                    type="date"
                    value={fechaPropuesta}
                    onChange={(e) => setFechaPropuesta(e.target.value)}
                    className="h-7 text-xs px-2 py-0"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[11px] border-border/60"
                    onClick={() => ajustarDiasFechaPropuesta(1)}
                    title="Sumar 1 día"
                  >
                    <Plus className="w-3 h-3 mr-0.5" /> 1d
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* CASO: INCOMPLETA (MATERIAL) */}
          {estadoActual === 'incompleta' && (
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="default"
                size="sm"
                className="w-full justify-start text-xs bg-primary text-primary-foreground hover:bg-primary/90 h-8"
                onClick={() => ejecutarAccion('en_proceso')}
              >
                <Play className="w-3.5 h-3.5 mr-2" />
                Reanudar (en proceso)
              </Button>

              {eligiendoTerminada ? (
                renderBloqueFechaTermino('Confirmar terminada')
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs border-border/60 hover:bg-muted text-foreground h-8"
                  onClick={() => {
                    setFechaFinInput(hoy);
                    setEligiendoTerminada(true);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Terminada
                </Button>
              )}
            </div>
          )}

          {/* CASO: PAUSADA */}
          {estadoActual === 'pausada' && (
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="default"
                size="sm"
                className="w-full justify-start text-xs bg-primary text-primary-foreground hover:bg-primary/90 h-8"
                onClick={() => ejecutarAccion('en_proceso')}
              >
                <Play className="w-3.5 h-3.5 mr-2" />
                Reanudar (en proceso)
              </Button>

              {eligiendoTerminada ? (
                renderBloqueFechaTermino('Confirmar terminada')
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs border-border/60 hover:bg-muted text-foreground h-8"
                  onClick={() => {
                    setFechaFinInput(hoy);
                    setEligiendoTerminada(true);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Terminada
                </Button>
              )}
            </div>
          )}

          {/* CASO: TERMINADA (normal o No aplica) */}
          {estadoActual === 'terminada' && (
            <div className="space-y-2">
              {!esNoAplica ? (
                renderBloqueFechaTermino('Guardar fecha de término')
              ) : eligiendoTerminada ? (
                renderBloqueFechaTermino('Confirmar terminada')
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full justify-start text-xs border-border/60 hover:bg-muted text-foreground h-8"
                  onClick={() => {
                    setFechaFinInput(hoy);
                    setEligiendoTerminada(true);
                  }}
                >
                  <Check className="w-3.5 h-3.5 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Marcar como terminada
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start text-xs border-border/60 hover:bg-muted text-foreground h-8"
                onClick={() =>
                  ejecutarAccion('en_proceso', {
                    fecha_propuesta: sumarDiasAFecha(hoy, duracion),
                  })
                }
              >
                <RotateCcw className="w-3.5 h-3.5 mr-2 text-primary" />
                Reabrir (en proceso)
              </Button>
            </div>
          )}

          {/* Opción "No aplica" (disponible si todavía no es No aplica) */}
          {!esNoAplica && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start text-xs border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted h-8"
              onClick={() => ejecutarAccion('terminada', { no_aplica: true, fecha_fin: null })}
            >
              <Ban className="w-3.5 h-3.5 mr-2" />
              No aplica
            </Button>
          )}

          {/* Campo de nota opcional */}
          <div className="pt-1">
            <Input
              type="text"
              placeholder="Nota u observación..."
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              className="h-7 text-xs border-border/60"
            />
          </div>

          {/* Guardar si modificó fecha o nota en estado en_proceso */}
          {estadoActual === 'en_proceso' && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full text-xs h-7 mt-1"
              onClick={guardarAjustesEnProceso}
            >
              Guardar fecha / nota
            </Button>
          )}

          {/* Separador y opción Limpiar (disponible en cualquier estado) */}
          <div className="border-t border-border/50 pt-1.5 mt-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-start text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-7"
              onClick={() => ejecutarAccion('pendiente')}
            >
              <RotateCcw className="w-3 h-3 mr-2 text-muted-foreground" />
              Limpiar (volver a pendiente)
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

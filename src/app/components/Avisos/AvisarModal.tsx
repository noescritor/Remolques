import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, BellPlus, Loader2, Send } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Input } from '../ui/input';
import { toast } from 'sonner';
import {
  AREAS_OPERATIVAS,
  AREA_DESTINO_TODOS,
  AreaDestinoAviso,
  EquipoOpcionAviso,
  avisosApi,
  notificarAvisosActualizados,
} from './avisosApi';

export interface AvisarModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  areasIniciales?: AreaDestinoAviso[];
  ordenTrabajoIdInicial?: string | null;
  ordenTrabajoEtiqueta?: string | null;
  proyectoIdInicial?: string | null;
  tituloInicial?: string;
  mensajeInicial?: string;
  bloquearEquipo?: boolean;
  onEnviado?: () => void;
}

const MAX_MENSAJE = 500;

export const AvisarModal: React.FC<AvisarModalProps> = ({
  open,
  onOpenChange,
  areasIniciales,
  ordenTrabajoIdInicial = null,
  ordenTrabajoEtiqueta = null,
  proyectoIdInicial = null,
  tituloInicial = '',
  mensajeInicial = '',
  bloquearEquipo = false,
  onEnviado,
}) => {
  const [areas, setAreas] = useState<AreaDestinoAviso[]>(areasIniciales?.length ? areasIniciales : []);
  const [titulo, setTitulo] = useState(tituloInicial);
  const [mensaje, setMensaje] = useState(mensajeInicial);
  const [ordenId, setOrdenId] = useState<string>(ordenTrabajoIdInicial || '');
  const [equipos, setEquipos] = useState<EquipoOpcionAviso[]>([]);
  const [cargandoEquipos, setCargandoEquipos] = useState(false);
  const [errorEquipos, setErrorEquipos] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const enviandoRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setAreas(areasIniciales?.length ? areasIniciales : []);
    setTitulo(tituloInicial || '');
    setMensaje(mensajeInicial || '');
    setOrdenId(ordenTrabajoIdInicial || '');
    setErrorEnvio(null);

    if (!bloquearEquipo) {
      let activo = true;
      setCargandoEquipos(true);
      setErrorEquipos(null);
      avisosApi
        .listarEquiposActivos()
        .then((lista) => {
          if (activo) setEquipos(lista);
        })
        .catch((err: any) => {
          if (activo) setErrorEquipos(err?.message || 'No se pudo cargar la lista de equipos.');
        })
        .finally(() => {
          if (activo) setCargandoEquipos(false);
        });
      return () => {
        activo = false;
      };
    }
  }, [open, ordenTrabajoIdInicial, tituloInicial, mensajeInicial, bloquearEquipo]);

  const toggleArea = (area: AreaDestinoAviso) => {
    setErrorEnvio(null);
    if (area === AREA_DESTINO_TODOS) {
      setAreas((prev) => (prev.includes(AREA_DESTINO_TODOS) ? [] : [AREA_DESTINO_TODOS]));
      return;
    }
    setAreas((prev) => {
      const sinTodos = prev.filter((a) => a !== AREA_DESTINO_TODOS);
      if (sinTodos.includes(area)) {
        return sinTodos.filter((a) => a !== area);
      }
      return [...sinTodos, area];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviandoRef.current) return;

    if (areas.length === 0) {
      setErrorEnvio('Selecciona al menos un área de destino o "Todos".');
      return;
    }
    const msgLimpio = mensaje.trim();
    if (!msgLimpio) {
      setErrorEnvio('Escribe el mensaje del aviso.');
      return;
    }
    if (msgLimpio.length > MAX_MENSAJE) {
      setErrorEnvio(`El mensaje no puede pasar de ${MAX_MENSAJE} caracteres.`);
      return;
    }

    enviandoRef.current = true;
    setEnviando(true);
    setErrorEnvio(null);

    try {
      await avisosApi.crearAviso({
        areas_destino: areas,
        mensaje: msgLimpio,
        titulo: titulo.trim() || undefined,
        orden_trabajo_id: ordenId || null,
        proyecto_id: ordenId ? undefined : proyectoIdInicial || null,
      });
      toast.success('Aviso enviado correctamente');
      notificarAvisosActualizados();
      onEnviado?.();
      onOpenChange(false);
    } catch (err: any) {
      // Conservar lo escrito para que el usuario pueda reintentar sin perder datos
      setErrorEnvio(err?.message || 'No se pudo enviar el aviso. Intenta de nuevo.');
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const todosSeleccionado = areas.includes(AREA_DESTINO_TODOS);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-[520px] max-h-[92vh] overflow-y-auto bg-card border-border p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground">
            <BellPlus className="h-5 w-5 text-primary shrink-0" />
            Enviar aviso a un área
          </DialogTitle>
          <DialogDescription className="text-muted-foreground">
            El aviso aparecerá en la campana de las cuentas asignadas al área seleccionada.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div>
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Destinatarios ({areas.length === 0 ? 'ninguno' : areas.join(', ')})
            </Label>
            <div
              role="group"
              aria-label="Áreas de destino"
              className="mt-2 flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                aria-pressed={todosSeleccionado}
                onClick={() => toggleArea(AREA_DESTINO_TODOS)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  todosSeleccionado
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-muted/50 text-foreground border-border hover:bg-muted'
                }`}
              >
                Todos
              </button>
              {AREAS_OPERATIVAS.map((area) => {
                const activo = !todosSeleccionado && areas.includes(area);
                return (
                  <button
                    key={area}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => toggleArea(area)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      activo
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-background text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    {area}
                  </button>
                );
              })}
            </div>
          </div>

          {bloquearEquipo && ordenTrabajoEtiqueta ? (
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
              <span className="text-muted-foreground">Equipo ligado: </span>
              <span className="font-semibold font-mono">{ordenTrabajoEtiqueta}</span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="aviso-equipo-select" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Equipo (opcional)
              </Label>
              <select
                id="aviso-equipo-select"
                value={ordenId}
                onChange={(e) => setOrdenId(e.target.value)}
                disabled={cargandoEquipos}
                className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Sin equipo específico</option>
                {equipos.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nomenclatura_id || eq.etiqueta || eq.id.slice(0, 8)}
                    {eq.modelo ? ` — ${eq.modelo}` : ''}
                  </option>
                ))}
              </select>
              {errorEquipos && (
                <p className="text-xs text-destructive">{errorEquipos}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="aviso-titulo" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Asunto (opcional)
            </Label>
            <Input
              id="aviso-titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              maxLength={160}
              placeholder="Ej. Material listo en almacén"
              className="bg-background border-border text-foreground"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="aviso-mensaje" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Mensaje
              </Label>
              <span
                className={`text-xs font-mono ${
                  mensaje.length > MAX_MENSAJE ? 'text-destructive font-semibold' : 'text-muted-foreground'
                }`}
              >
                {mensaje.length}/{MAX_MENSAJE}
              </span>
            </div>
            <Textarea
              id="aviso-mensaje"
              value={mensaje}
              onChange={(e) => {
                setMensaje(e.target.value);
                setErrorEnvio(null);
              }}
              rows={4}
              maxLength={MAX_MENSAJE}
              placeholder="Escribe el detalle del aviso para el área..."
              className="bg-background border-border text-foreground resize-none"
              required
            />
          </div>

          {errorEnvio && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorEnvio}</span>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={enviando}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={enviando}>
              {enviando ? (
                <>
                  <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  Enviando...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-1.5" />
                  Enviar aviso
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

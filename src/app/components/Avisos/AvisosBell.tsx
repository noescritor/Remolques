import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BellPlus,
  CheckCheck,
  ExternalLink,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '../ui/sheet';
import { toast } from 'sonner';
import {
  AVISOS_ACTUALIZADOS_EVENT,
  AvisoItemDto,
  avisosApi,
  notificarAvisosActualizados,
} from './avisosApi';
import { AvisarModal } from './AvisarModal';

const POLL_MS = 60_000;

function formatearFechaHora(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AvisosBell: React.FC = () => {
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [modalAvisarOpen, setModalAvisarOpen] = useState(false);

  // Estado del conteo liviano (NUNCA mostrar "0" si falló la carga)
  const [noLeidos, setNoLeidos] = useState<number | null>(null);
  const [errorConteo, setErrorConteo] = useState<string | null>(null);

  // Estado del listado dentro del panel
  const [avisos, setAvisos] = useState<AvisoItemDto[]>([]);
  const [areaUsuario, setAreaUsuario] = useState<string | null>(null);
  const [cargandoLista, setCargandoLista] = useState(false);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [marcandoTodos, setMarcandoTodos] = useState(false);

  const cargarConteo = useCallback(async () => {
    try {
      const res = await avisosApi.obtenerConteo();
      const n = Number(res?.no_leidos);
      if (!Number.isFinite(n)) {
        throw new Error('Respuesta inválida del conteo de avisos');
      }
      setNoLeidos(n);
      setErrorConteo(null);
    } catch (err: any) {
      setNoLeidos(null);
      setErrorConteo(err?.message || 'No se pudieron consultar los avisos');
    }
  }, []);

  const cargarLista = useCallback(async () => {
    setCargandoLista(true);
    setErrorLista(null);
    try {
      const res = await avisosApi.listarAvisos(50);
      setAvisos(Array.isArray(res.avisos) ? res.avisos : []);
      setNoLeidos(Number(res.no_leidos ?? 0));
      setErrorConteo(null);
      setAreaUsuario(res.area_usuario ?? null);
    } catch (err: any) {
      setErrorLista(err?.message || 'Error al cargar la lista de avisos');
    } finally {
      setCargandoLista(false);
    }
  }, []);

  // Poll cada 60s, pausado cuando la pestaña no está visible
  useEffect(() => {
    let activo = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      if (!activo || document.hidden) return;
      cargarConteo();
    };

    const iniciar = () => {
      if (timer) clearInterval(timer);
      if (!document.hidden) {
        timer = setInterval(tick, POLL_MS);
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      } else {
        tick();
        iniciar();
      }
    };

    const onActualizados = () => {
      cargarConteo();
      if (open) cargarLista();
    };

    tick();
    iniciar();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(AVISOS_ACTUALIZADOS_EVENT, onActualizados);

    return () => {
      activo = false;
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(AVISOS_ACTUALIZADOS_EVENT, onActualizados);
    };
  }, [cargarConteo, cargarLista, open]);

  useEffect(() => {
    if (open) {
      cargarLista();
    }
  }, [open, cargarLista]);

  const handleAbrirAviso = async (aviso: AvisoItemDto) => {
    if (!aviso.leido) {
      try {
        await avisosApi.marcarLeido(aviso.id);
        setAvisos((prev) => prev.map((a) => (a.id === aviso.id ? { ...a, leido: true } : a)));
        setNoLeidos((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
        notificarAvisosActualizados();
      } catch (err: any) {
        toast.error(err?.message || 'No se pudo marcar el aviso como leído');
      }
    }

    if (aviso.orden_trabajo_id) {
      setOpen(false);
      navigate(`/expediente/${aviso.orden_trabajo_id}`);
    } else if (aviso.proyecto_id) {
      setOpen(false);
      navigate(`/proyectos/${aviso.proyecto_id}`);
    }
  };

  const handleMarcarTodos = async () => {
    if (marcandoTodos) return;
    setMarcandoTodos(true);
    try {
      await avisosApi.marcarTodosLeidos();
      setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
      setNoLeidos(0);
      setErrorConteo(null);
      notificarAvisosActualizados();
      toast.success('Todos los avisos marcados como leídos');
    } catch (err: any) {
      toast.error(err?.message || 'No se pudieron marcar los avisos como leídos');
    } finally {
      setMarcandoTodos(false);
    }
  };

  const ariaLabelCampana = errorConteo
    ? 'Avisos: error al consultar avisos'
    : noLeidos && noLeidos > 0
    ? `Avisos: ${noLeidos} sin leer`
    : 'Avisos';

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={ariaLabelCampana}
            title={ariaLabelCampana}
            data-testid="avisos-bell-button"
            className="relative h-9 w-9 rounded-full border border-border/60 bg-background text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Bell className="h-4 w-4" />
            {errorConteo ? (
              <span
                data-testid="avisos-bell-error-badge"
                aria-label="Error al cargar avisos"
                className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
              >
                !
              </span>
            ) : noLeidos !== null && noLeidos > 0 ? (
              <span
                data-testid="avisos-bell-count"
                className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-mono font-bold text-primary-foreground"
              >
                {noLeidos > 99 ? '99+' : noLeidos}
              </span>
            ) : null}
          </Button>
        </SheetTrigger>

        <SheetContent
          side="right"
          className="w-[100vw] sm:w-[420px] max-w-full bg-card border-l border-border p-0 flex flex-col"
        >
          <SheetHeader className="p-4 border-b border-border space-y-2 text-left">
            <div className="flex items-center justify-between gap-2 pr-6">
              <div>
                <SheetTitle className="text-foreground flex items-center gap-2 text-base">
                  <Bell className="h-4 w-4 text-primary" />
                  Avisos entre áreas
                </SheetTitle>
                <SheetDescription className="text-xs text-muted-foreground">
                  {areaUsuario ? `Tu área: ${areaUsuario}` : 'Avisos generales y de tu rol'}
                </SheetDescription>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setModalAvisarOpen(true)}
                data-testid="avisos-nuevo-btn"
                className="shrink-0"
              >
                <BellPlus className="h-3.5 w-3.5 mr-1.5" />
                Avisar
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={cargarLista}
                disabled={cargandoLista}
                className="text-xs h-7"
              >
                <RefreshCw className={`h-3 w-3 mr-1 ${cargandoLista ? 'animate-spin' : ''}`} />
                Actualizar
              </Button>
              {avisos.some((a) => !a.leido) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleMarcarTodos}
                  disabled={marcandoTodos}
                  data-testid="avisos-leer-todos-btn"
                  className="text-xs h-7 text-primary hover:text-primary"
                >
                  <CheckCheck className="h-3.5 w-3.5 mr-1" />
                  Marcar todo como leído
                </Button>
              )}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {(errorLista || errorConteo) && (
              <div
                role="alert"
                data-testid="avisos-error-banner"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">No se pudieron cargar los avisos</p>
                    <p className="opacity-90">{errorLista || errorConteo}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    cargarConteo();
                    cargarLista();
                  }}
                  className="h-7 text-xs border-destructive/40 text-destructive"
                >
                  Reintentar
                </Button>
              </div>
            )}

            {cargandoLista && avisos.length === 0 ? (
              <div className="flex items-center justify-center py-12 text-muted-foreground gap-2 text-sm">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando avisos...
              </div>
            ) : !errorLista && avisos.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                No tienes avisos registrados por el momento.
              </div>
            ) : (
              <ul className="space-y-2" aria-label="Lista de avisos">
                {avisos.map((aviso) => {
                  const destino = aviso.orden_nomenclatura || aviso.orden_etiqueta || aviso.proyecto_folio || aviso.proyecto_nombre;
                  const navegable = Boolean(aviso.orden_trabajo_id || aviso.proyecto_id);
                  return (
                    <li key={aviso.id}>
                      <button
                        type="button"
                        onClick={() => handleAbrirAviso(aviso)}
                        data-testid={`aviso-item-${aviso.id}`}
                        className={`w-full text-left rounded-lg border p-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          aviso.leido
                            ? 'bg-background/60 border-border/60 text-muted-foreground hover:bg-muted/40'
                            : 'bg-muted/50 border-primary/40 text-foreground hover:bg-muted'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!aviso.leido && (
                              <span
                                aria-label="Sin leer"
                                className="inline-block h-2 w-2 rounded-full bg-primary shrink-0"
                              />
                            )}
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border text-foreground">
                              {aviso.area_destino}
                            </Badge>
                            {aviso.tipo === 'automatico' && (
                              <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                Automático
                              </Badge>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground whitespace-nowrap shrink-0">
                            {formatearFechaHora(aviso.created_at)}
                          </span>
                        </div>

                        <p className="mt-1.5 text-sm font-semibold text-foreground break-words">
                          {aviso.titulo}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground break-words whitespace-pre-wrap">
                          {aviso.mensaje}
                        </p>

                        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground flex-wrap">
                          <span className="truncate">
                            De: <strong className="font-medium text-foreground">{aviso.autor_nombre || 'Sistema'}</strong>
                          </span>
                          {destino && (
                            <span className="inline-flex items-center gap-1 font-mono text-primary">
                              {destino}
                              {navegable && <ExternalLink className="h-3 w-3" />}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <AvisarModal
        open={modalAvisarOpen}
        onOpenChange={setModalAvisarOpen}
        onEnviado={() => {
          cargarConteo();
          if (open) cargarLista();
        }}
      />
    </>
  );
};

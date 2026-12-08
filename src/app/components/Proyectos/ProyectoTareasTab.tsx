import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit3,
  GripVertical,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../utils/supabase/client';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import {
  EstadoTareaProyecto,
  MiembroEquipoOrg,
  proyectosApi,
  ProyectoTareaItem,
} from './proyectosApi';

interface ProyectoTareasTabProps {
  proyectoId: string;
  proyectoEstado: string;
  equipos: Array<{ id: string; nomenclatura_id?: string | null; etiqueta?: string | null; modelo?: string | null }>;
}

const COLUMNAS: Array<{ id: EstadoTareaProyecto; titulo: string; claseBadge: string }> = [
  { id: 'pendiente', titulo: 'Pendiente', claseBadge: 'bg-muted text-foreground border-border' },
  { id: 'en_proceso', titulo: 'En proceso', claseBadge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30' },
  { id: 'bloqueada', titulo: 'Bloqueada', claseBadge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  { id: 'hecha', titulo: 'Hecha', claseBadge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
];

export function ProyectoTareasTab({ proyectoId, proyectoEstado, equipos }: ProyectoTareasTabProps) {
  const [tareas, setTareas] = useState<ProyectoTareaItem[]>([]);
  const [miembros, setMiembros] = useState<MiembroEquipoOrg[]>([]);
  const [miUsuarioId, setMiUsuarioId] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorMiembros, setErrorMiembros] = useState<string | null>(null);

  const [soloMias, setSoloMias] = useState(false);
  const [arrastrandoId, setArrastrandoId] = useState<string | null>(null);
  const [columnaHover, setColumnaHover] = useState<EstadoTareaProyecto | null>(null);
  const [moviendoId, setMoviendoId] = useState<string | null>(null);
  const [agregandoPlantilla, setAgregandoPlantilla] = useState(false);

  // Modal crear/editar tarea
  const [modalAbierto, setModalAbierto] = useState(false);
  const [tareaEditando, setTareaEditando] = useState<ProyectoTareaItem | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [responsableId, setResponsableId] = useState('ninguno');
  const [fechaLimite, setFechaLimite] = useState('');
  const [ordenTrabajoId, setOrdenTrabajoId] = useState('ninguno');
  const [guardando, setGuardando] = useState(false);

  const esBloqueado = proyectoEstado === 'cancelado' || proyectoEstado === 'fusionado';
  const esCerrado = proyectoEstado === 'cerrado';

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    setErrorMiembros(null);

    const { data: userRes } = await supabase.auth.getUser();
    setMiUsuarioId(userRes?.user?.id || null);

    const [tareasRes, miembrosRes] = await Promise.allSettled([
      proyectosApi.listarTareas(proyectoId),
      proyectosApi.listarMiembrosEquipo(),
    ]);

    if (tareasRes.status === 'fulfilled') {
      setTareas(tareasRes.value.items || []);
    } else {
      setError((tareasRes.reason as any)?.message || 'No se pudieron cargar las tareas del proyecto.');
    }

    if (miembrosRes.status === 'fulfilled') {
      setMiembros(Array.isArray(miembrosRes.value) ? miembrosRes.value : []);
    } else {
      setErrorMiembros((miembrosRes.reason as any)?.message || 'No se pudo cargar la lista de miembros.');
    }

    setCargando(false);
  }, [proyectoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const miembrosMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const mb of miembros) {
      m.set(mb.usuario_id, mb.nombre || mb.email || mb.usuario_id.slice(0, 8));
    }
    return m;
  }, [miembros]);

  const tareasFiltradas = useMemo(() => {
    if (!soloMias || !miUsuarioId) return tareas;
    return tareas.filter((t) => t.responsable_id === miUsuarioId);
  }, [tareas, soloMias, miUsuarioId]);

  const tareasPorColumna = useMemo(() => {
    const map: Record<EstadoTareaProyecto, ProyectoTareaItem[]> = {
      pendiente: [],
      en_proceso: [],
      bloqueada: [],
      hecha: [],
    };
    for (const t of tareasFiltradas) {
      if (map[t.estado]) map[t.estado].push(t);
    }
    for (const col of COLUMNAS) {
      map[col.id].sort((a, b) => a.posicion - b.posicion);
    }
    return map;
  }, [tareasFiltradas]);

  const abrirCrear = () => {
    setTareaEditando(null);
    setTitulo('');
    setDescripcion('');
    setResponsableId('ninguno');
    setFechaLimite('');
    setOrdenTrabajoId('ninguno');
    setModalAbierto(true);
  };

  const abrirEditar = (t: ProyectoTareaItem) => {
    setTareaEditando(t);
    setTitulo(t.titulo);
    setDescripcion(t.descripcion || '');
    setResponsableId(t.responsable_id || 'ninguno');
    setFechaLimite(t.fecha_limite || '');
    setOrdenTrabajoId(t.orden_trabajo_id || 'ninguno');
    setModalAbierto(true);
  };

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) {
      toast.error('Escribe el título de la tarea.');
      return;
    }
    setGuardando(true);
    try {
      const payload = {
        titulo: titulo.trim(),
        descripcion: descripcion.trim() || null,
        responsable_id: responsableId === 'ninguno' ? null : responsableId,
        fecha_limite: fechaLimite || null,
        orden_trabajo_id: ordenTrabajoId === 'ninguno' ? null : ordenTrabajoId,
      };
      if (tareaEditando) {
        await proyectosApi.actualizarTarea(tareaEditando.id, payload);
        toast.success('Tarea actualizada.');
      } else {
        await proyectosApi.crearTarea(proyectoId, payload);
        toast.success('Tarea creada.');
      }
      setModalAbierto(false);
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo guardar la tarea.');
    } finally {
      setGuardando(false);
    }
  };

  const handleMover = async (tareaId: string, nuevoEstado: EstadoTareaProyecto, nuevaPosicion?: number) => {
    setMoviendoId(tareaId);
    try {
      const pos = nuevaPosicion !== undefined ? nuevaPosicion : tareasPorColumna[nuevoEstado].length;
      await proyectosApi.moverTarea(tareaId, { estado: nuevoEstado, posicion: pos });
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo mover la tarea.');
    } finally {
      setMoviendoId(null);
      setArrastrandoId(null);
      setColumnaHover(null);
    }
  };

  const handleEliminar = async (t: ProyectoTareaItem) => {
    if (!window.confirm(`¿Eliminar la tarea "${t.titulo}"?`)) return;
    try {
      await proyectosApi.eliminarTarea(t.id);
      toast.success('Tarea eliminada.');
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo eliminar la tarea.');
    }
  };

  const handleAgregarPlantilla = async () => {
    setAgregandoPlantilla(true);
    try {
      const res = await proyectosApi.agregarTareasPlantilla(proyectoId);
      if (res.creadas > 0) {
        toast.success(`Se agregaron ${res.creadas} tarea(s) de la plantilla${res.omitidas > 0 ? ` (${res.omitidas} ya abiertas)` : ''}.`);
      } else {
        toast.info('Todas las tareas de la plantilla ya están abiertas en este proyecto.');
      }
      await cargar();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudieron agregar las tareas de plantilla.');
    } finally {
      setAgregandoPlantilla(false);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* Barra superior */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={soloMias ? 'default' : 'outline'}
            onClick={() => setSoloMias((v) => !v)}
            className="h-8 text-xs"
          >
            <User className="w-3.5 h-3.5 mr-1.5" />
            Solo mías
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={cargar} disabled={cargando} className="h-8 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${cargando ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
        </div>

        {!esBloqueado && !esCerrado && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAgregarPlantilla}
              disabled={agregandoPlantilla}
              className="h-8 text-xs"
            >
              {agregandoPlantilla ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <ListChecks className="w-3.5 h-3.5 mr-1.5" />
              )}
              Agregar tareas de plantilla
            </Button>
            <Button type="button" size="sm" onClick={abrirCrear} className="h-8 text-xs">
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              Nueva tarea
            </Button>
          </div>
        )}
      </div>

      {esBloqueado && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
          Este proyecto está <strong>{proyectoEstado}</strong>: las tareas son de solo lectura.
        </div>
      )}

      {esCerrado && (
        <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          Proyecto cerrado: solo se permite marcar tareas pendientes como <strong>Hecha</strong>.
        </div>
      )}

      {errorMiembros && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-foreground flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>No se pudo cargar la lista de responsables ({errorMiembros}).</span>
        </div>
      )}

      {error ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Error al cargar tareas</div>
              <div className="opacity-90">{error}</div>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={cargar} className="border-destructive/40 text-destructive">
            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Reintentar
          </Button>
        </div>
      ) : cargando ? (
        <div className="rounded-xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando tareas...
        </div>
      ) : (
        /* Kanban de 4 columnas con scroll horizontal interno en 375px (sin scroll de la página) */
        <div className="w-full overflow-x-auto pb-2">
          <div className="grid grid-cols-4 gap-3 min-w-[920px] lg:min-w-0">
            {COLUMNAS.map((col) => {
              const lista = tareasPorColumna[col.id];
              const esHover = columnaHover === col.id;
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => {
                    if (esBloqueado) return;
                    if (esCerrado && col.id !== 'hecha') return;
                    e.preventDefault();
                    setColumnaHover(col.id);
                  }}
                  onDragLeave={() => {
                    if (columnaHover === col.id) setColumnaHover(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const tid = e.dataTransfer.getData('text/plain') || arrastrandoId;
                    setColumnaHover(null);
                    if (tid && !esBloqueado && (!esCerrado || col.id === 'hecha')) {
                      handleMover(tid, col.id, lista.length);
                    }
                  }}
                  className={`rounded-xl border p-3 space-y-2.5 min-h-[260px] transition-colors ${
                    esHover ? 'border-primary bg-primary/5' : 'border-border bg-muted/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-border/60">
                    <span className="text-xs font-semibold text-foreground">{col.titulo}</span>
                    <Badge variant="outline" className={`text-[10px] font-mono ${col.claseBadge}`}>
                      {lista.length}
                    </Badge>
                  </div>

                  {lista.length === 0 ? (
                    <div className="py-6 text-center text-[11px] text-muted-foreground">
                      Sin tareas
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {lista.map((t) => {
                        const respNombre = t.responsable_id ? miembrosMap.get(t.responsable_id) || 'Miembro' : null;
                        const puedeArrastrar = !esBloqueado && !(esCerrado && t.estado === 'hecha');
                        return (
                          <div
                            key={t.id}
                            draggable={puedeArrastrar}
                            onDragStart={(e) => {
                              setArrastrandoId(t.id);
                              e.dataTransfer.setData('text/plain', t.id);
                            }}
                            onDragEnd={() => {
                              setArrastrandoId(null);
                              setColumnaHover(null);
                            }}
                            className={`rounded-lg border border-border bg-card p-3 space-y-2 shadow-xs transition-opacity ${
                              arrastrandoId === t.id || moviendoId === t.id ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="flex items-start gap-1.5 min-w-0">
                                {puedeArrastrar && (
                                  <GripVertical className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5 cursor-grab" />
                                )}
                                <div className="text-xs font-semibold text-foreground break-words">
                                  {t.titulo}
                                </div>
                              </div>
                              {!esBloqueado && (
                                <div className="flex items-center gap-0.5 shrink-0">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                                    onClick={() => abrirEditar(t)}
                                    title="Editar tarea"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                                    onClick={() => handleEliminar(t)}
                                    title="Eliminar tarea"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </Button>
                                </div>
                              )}
                            </div>

                            {t.descripcion && (
                              <p className="text-[11px] text-muted-foreground line-clamp-2 break-words">
                                {t.descripcion}
                              </p>
                            )}

                            <div className="flex flex-wrap gap-1.5 text-[11px]">
                              {t.equipo_label && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-foreground font-mono text-[10px]">
                                  <Wrench className="w-3 h-3 text-primary" />
                                  {t.equipo_label}
                                </span>
                              )}
                              {respNombre && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted/60 text-muted-foreground text-[10px]">
                                  <User className="w-3 h-3" />
                                  {respNombre}
                                </span>
                              )}
                              {t.fecha_limite && (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                    t.vencida
                                      ? 'bg-destructive/10 text-destructive font-semibold'
                                      : 'bg-muted/60 text-muted-foreground'
                                  }`}
                                >
                                  <Calendar className="w-3 h-3" />
                                  {t.fecha_limite}
                                  {t.vencida && <span>· vencida</span>}
                                </span>
                              )}
                              {t.estado === 'hecha' && t.completada_en && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Hecha
                                </span>
                              )}
                            </div>

                            {/* Menú accesible "Mover a..." para teclado y celular */}
                            {!esBloqueado && (
                              <div className="pt-1 border-t border-border/50">
                                <Select
                                  value={t.estado}
                                  disabled={moviendoId === t.id}
                                  onValueChange={(val) => handleMover(t.id, val as EstadoTareaProyecto)}
                                >
                                  <SelectTrigger className="h-7 text-[11px] bg-background border-border" aria-label={`Mover tarea ${t.titulo}`}>
                                    <SelectValue placeholder="Mover a..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {COLUMNAS.map((dest) => (
                                      <SelectItem
                                        key={dest.id}
                                        value={dest.id}
                                        disabled={esCerrado && dest.id !== 'hecha'}
                                      >
                                        Mover a: {dest.titulo}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Tarea */}
      <Dialog open={modalAbierto} onOpenChange={setModalAbierto}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ClipboardList className="w-4 h-4 text-primary" />
              {tareaEditando ? 'Editar tarea' : 'Nueva tarea de proyecto'}
            </DialogTitle>
            <DialogDescription>
              Tareas administrativas del pedido (trámites, pedidos de componentes, planos, entregas).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGuardar} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="tarea-titulo" className="text-xs">Título *</Label>
              <Input
                id="tarea-titulo"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                maxLength={200}
                placeholder="Ej. Pedir ejes y rines"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="tarea-desc" className="text-xs">Descripción</Label>
              <Textarea
                id="tarea-desc"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                rows={2}
                placeholder="Detalles opcionales..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Responsable</Label>
                <Select value={responsableId} onValueChange={setResponsableId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Sin asignar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno">Sin asignar</SelectItem>
                    {miembros.map((m) => (
                      <SelectItem key={m.usuario_id} value={m.usuario_id}>
                        {m.nombre || m.email || m.usuario_id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="tarea-fecha" className="text-xs">Fecha límite</Label>
                <Input
                  id="tarea-fecha"
                  type="date"
                  value={fechaLimite}
                  onChange={(e) => setFechaLimite(e.target.value)}
                />
              </div>
            </div>

            {equipos.length > 0 && (
              <div className="space-y-1">
                <Label className="text-xs">Equipo relacionado (opcional)</Label>
                <Select value={ordenTrabajoId} onValueChange={setOrdenTrabajoId}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Todo el proyecto" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno">Todo el proyecto</SelectItem>
                    {equipos.map((eq) => (
                      <SelectItem key={eq.id} value={eq.id}>
                        {eq.nomenclatura_id || eq.etiqueta || eq.modelo || eq.id.slice(0, 8)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalAbierto(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={guardando}>
                {guardando && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {tareaEditando ? 'Guardar cambios' : 'Crear tarea'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

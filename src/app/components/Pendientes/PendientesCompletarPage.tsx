import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FolderKanban,
  Loader2,
  Package,
  RefreshCw,
  Ruler,
  Search,
  UserX,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import {
  EquipoPendiente,
  ProductoSinCostoPendiente,
  ProyectoPorConfirmarPendiente,
  RespuestaPendientesCompletar,
  confirmarEquipoPorConfirmarApi,
  obtenerPendientesCompletarApi,
  quitarMarcaPorConfirmar,
} from '../../utils/pendientesApi';

type SeccionId =
  | 'proyectos_por_confirmar'
  | 'por_confirmar'
  | 'sin_cliente'
  | 'sin_fecha_pedido'
  | 'sin_fecha_compromiso'
  | 'sin_modelo_medida'
  | 'productos_sin_costo';

interface PendientesCompletarPageProps {
  session: any;
  onRecargarOrdenes?: () => Promise<void> | void;
}

const SECCIONES_META: Array<{
  id: SeccionId;
  titulo: string;
  descripcion: string;
  icono: React.ComponentType<{ className?: string }>;
  rutaEditar: string;
  textoEnlace: string;
}> = [
  {
    id: 'proyectos_por_confirmar',
    titulo: 'Proyectos por confirmar',
    descripcion: 'Proyectos activos agrupados sin fecha de pedido o marcados con "POR CONFIRMAR". Ábrelos para verificar equipos, fecha y nombre.',
    icono: FolderKanban,
    rutaEditar: '/proyectos',
    textoEnlace: 'Ir a Proyectos',
  },
  {
    id: 'por_confirmar',
    titulo: 'Equipos por confirmar',
    descripcion: 'Equipos marcados con "POR CONFIRMAR". Confirma aquí o revisa sus datos en Órdenes de trabajo.',
    icono: AlertTriangle,
    rutaEditar: '/ordenes-trabajo',
    textoEnlace: 'Ir a Órdenes de trabajo',
  },
  {
    id: 'sin_cliente',
    titulo: 'Sin cliente',
    descripcion: 'Equipos activos sin cliente asignado (inventario propio o pendiente de asignar).',
    icono: UserX,
    rutaEditar: '/ordenes-trabajo',
    textoEnlace: 'Asignar en Órdenes de trabajo',
  },
  {
    id: 'sin_fecha_pedido',
    titulo: 'Sin fecha de pedido',
    descripcion: 'Equipos activos sin fecha de pedido capturada.',
    icono: Calendar,
    rutaEditar: '/ordenes-trabajo',
    textoEnlace: 'Capturar en Órdenes de trabajo',
  },
  {
    id: 'sin_fecha_compromiso',
    titulo: 'Sin fecha compromiso',
    descripcion: 'Equipos activos sin fecha compromiso de entrega en el tablero.',
    icono: CalendarClock,
    rutaEditar: '/tablero-produccion',
    textoEnlace: 'Capturar en Tablero de producción',
  },
  {
    id: 'sin_modelo_medida',
    titulo: 'Sin modelo / medida',
    descripcion: 'Equipos activos sin modelo o medida registrada.',
    icono: Ruler,
    rutaEditar: '/ordenes-trabajo',
    textoEnlace: 'Editar en Órdenes de trabajo',
  },
  {
    id: 'productos_sin_costo',
    titulo: 'Productos sin costo',
    descripcion: 'Artículos del catálogo con costo vacío o igual a 0.',
    icono: Package,
    rutaEditar: '/productos',
    textoEnlace: 'Capturar en Productos',
  },
];

export function PendientesCompletarPage({
  session,
  onRecargarOrdenes,
}: PendientesCompletarPageProps) {
  const navigate = useNavigate();
  const token: string = session?.access_token || '';

  const [datos, setDatos] = useState<RespuestaPendientesCompletar | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [seccionActiva, setSeccionActiva] = useState<SeccionId>('por_confirmar');
  const [busqueda, setBusqueda] = useState<string>('');
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);

  const cargarPendientes = useCallback(async () => {
    if (!token) {
      setErrorCarga('Sesión no disponible. Inicia sesión nuevamente para consultar pendientes.');
      setCargando(false);
      return;
    }
    setCargando(true);
    setErrorCarga(null);
    try {
      const resp = await obtenerPendientesCompletarApi(token);
      setDatos(resp);
    } catch (err: any) {
      setDatos(null);
      setErrorCarga(
        err instanceof Error
          ? err.message
          : 'No se pudieron consultar los pendientes por completar.'
      );
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    cargarPendientes();
  }, [cargarPendientes]);

  const manejarConfirmar = async (equipo: EquipoPendiente) => {
    if (!token || confirmandoId) return;
    setConfirmandoId(equipo.id);
    try {
      await confirmarEquipoPorConfirmarApi(token, equipo.id, equipo.etiqueta);
      const nuevaEtiqueta = quitarMarcaPorConfirmar(equipo.etiqueta);
      toast.success('Equipo confirmado', {
        description: nuevaEtiqueta
          ? `Etiqueta actualizada a "${nuevaEtiqueta}".`
          : 'Se quitó la marca POR CONFIRMAR.',
      });
      await cargarPendientes();
      if (onRecargarOrdenes) {
        await onRecargarOrdenes();
      }
    } catch (err: any) {
      toast.error('No se pudo confirmar el equipo', {
        description: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setConfirmandoId(null);
    }
  };

  const metaActiva = useMemo(
    () => SECCIONES_META.find((s) => s.id === seccionActiva) || SECCIONES_META[0],
    [seccionActiva]
  );

  const terminoNorm = busqueda.trim().toLowerCase();

  const equiposFiltrados = useMemo<EquipoPendiente[]>(() => {
    if (
      !datos ||
      seccionActiva === 'productos_sin_costo' ||
      seccionActiva === 'proyectos_por_confirmar'
    ) {
      return [];
    }
    const lista = datos.secciones[seccionActiva] || [];
    if (!terminoNorm) return lista;
    return lista.filter((eq) =>
      [
        eq.nomenclatura_id,
        eq.etiqueta,
        eq.cliente_nombre,
        eq.modelo,
        eq.linea_nombre,
        eq.estado,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(terminoNorm))
    );
  }, [datos, seccionActiva, terminoNorm]);

  const proyectosFiltrados = useMemo<ProyectoPorConfirmarPendiente[]>(() => {
    if (!datos || seccionActiva !== 'proyectos_por_confirmar') return [];
    const lista = datos.secciones.proyectos_por_confirmar || [];
    if (!terminoNorm) return lista;
    return lista.filter((p) =>
      [p.folio, p.nombre, p.cliente_nombre, p.fecha_pedido, p.origen]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(terminoNorm))
    );
  }, [datos, seccionActiva, terminoNorm]);

  const productosFiltrados = useMemo<ProductoSinCostoPendiente[]>(() => {
    if (!datos || seccionActiva !== 'productos_sin_costo') return [];
    const lista = datos.secciones.productos_sin_costo || [];
    if (!terminoNorm) return lista;
    return lista.filter((p) =>
      [p.codigo, p.nombre, p.categoria, p.tipo_item]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(terminoNorm))
    );
  }, [datos, seccionActiva, terminoNorm]);

  const totalGeneral = datos
    ? (datos.contadores.proyectos_por_confirmar || 0) +
      datos.contadores.por_confirmar +
      datos.contadores.sin_cliente +
      datos.contadores.sin_fecha_pedido +
      datos.contadores.sin_fecha_compromiso +
      datos.contadores.sin_modelo_medida +
      datos.contadores.productos_sin_costo
    : 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 overflow-x-hidden">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-primary shrink-0" />
            <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">
              Pendientes por completar
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Revisa equipos marcados o con datos faltantes y productos sin costo. Los equipos cancelados no aparecen aquí.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={cargarPendientes}
          disabled={cargando}
          className="self-start sm:self-auto shrink-0"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${cargando ? 'animate-spin' : ''}`} />
          Actualizar
        </Button>
      </div>

      {/* Estado de error — NUNCA disfrazar como "sin pendientes" */}
      {errorCarga && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                No se pudieron cargar los pendientes
              </p>
              <p className="text-sm text-muted-foreground break-words mt-0.5">
                {errorCarga}
              </p>
            </div>
          </div>
          <Button
            variant="default"
            size="sm"
            onClick={cargarPendientes}
            disabled={cargando}
            className="self-start sm:self-auto shrink-0"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Reintentar
          </Button>
        </div>
      )}

      {/* Estado de carga inicial */}
      {cargando && !datos && !errorCarga && (
        <div className="rounded-xl border border-border bg-card p-8 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
          <p className="text-sm">Consultando equipos activos y catálogo de productos…</p>
        </div>
      )}

      {/* Contenido cuando la consulta sí respondió correctamente */}
      {datos && !errorCarga && (
        <>
          {/* Tarjetas resumen con contador por sección */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {SECCIONES_META.map((sec) => {
              const Icon = sec.icono;
              const count = datos.contadores[sec.id];
              const activa = seccionActiva === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setSeccionActiva(sec.id);
                    setBusqueda('');
                  }}
                  className={`text-left rounded-xl border p-4 transition-colors ${
                    activa
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                      : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          activa ? 'text-primary' : 'text-muted-foreground'
                        }`}
                      />
                      <span className="font-medium text-sm text-foreground truncate">
                        {sec.titulo}
                      </span>
                    </div>
                    <Badge
                      variant={count > 0 ? 'secondary' : 'outline'}
                      className="shrink-0 font-semibold"
                    >
                      {count}
                    </Badge>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Panel de la sección activa */}
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-border/60 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base sm:text-lg font-semibold text-foreground">
                      {metaActiva.titulo}
                    </h2>
                    <Badge variant="secondary">
                      {datos.contadores[metaActiva.id]}
                    </Badge>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                    {metaActiva.descripcion}
                  </p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate(metaActiva.rutaEditar)}
                  className="self-start sm:self-auto shrink-0"
                >
                  <ExternalLink className="h-4 w-4 mr-1.5" />
                  {metaActiva.textoEnlace}
                </Button>
              </div>

              <div className="relative w-full sm:max-w-sm">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Filtrar en esta sección..."
                  className="pl-9 bg-background"
                />
              </div>
            </div>

            {/* Lista de proyectos por confirmar */}
            {seccionActiva === 'proyectos_por_confirmar' && (
              <div className="divide-y divide-border/60">
                {proyectosFiltrados.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    {terminoNorm
                      ? 'Ningún proyecto coincide con el filtro.'
                      : 'No hay proyectos por confirmar.'}
                  </div>
                ) : (
                  proyectosFiltrados.map((proy) => (
                    <div
                      key={proy.id}
                      className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-muted/20"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted text-foreground">
                            {proy.folio || 'Sin folio'}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {proy.equipos_count}{' '}
                            {proy.equipos_count === 1 ? 'equipo' : 'equipos'}
                          </Badge>
                          {proy.origen && (
                            <Badge variant="secondary" className="text-xs">
                              {proy.origen}
                            </Badge>
                          )}
                        </div>

                        <p className="text-sm font-medium text-foreground break-words">
                          {proy.nombre}
                        </p>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>
                            Cliente:{' '}
                            <strong className="font-medium text-foreground">
                              {proy.cliente_nombre || 'Sin cliente'}
                            </strong>
                          </span>
                          <span>
                            Fecha de pedido:{' '}
                            <strong className="font-medium text-foreground">
                              {proy.fecha_pedido || 'Sin fecha'}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/proyectos/${proy.id}`)}
                        className="self-start sm:self-auto shrink-0"
                      >
                        <ExternalLink className="h-4 w-4 mr-1.5" />
                        Ver proyecto
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Lista de equipos */}
            {seccionActiva !== 'productos_sin_costo' &&
              seccionActiva !== 'proyectos_por_confirmar' && (
              <div className="divide-y divide-border/60">
                {equiposFiltrados.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    {terminoNorm
                      ? 'Ningún equipo coincide con el filtro.'
                      : totalGeneral === 0
                        ? 'No hay pendientes por completar.'
                        : 'Sin pendientes en esta sección.'}
                  </div>
                ) : (
                  equiposFiltrados.map((eq) => {
                    const estaConfirmando = confirmandoId === eq.id;
                    return (
                      <div
                        key={eq.id}
                        className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-muted/20"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted text-foreground">
                              {eq.nomenclatura_id || 'Sin folio'}
                            </span>
                            {eq.linea_nombre && (
                              <Badge variant="outline" className="text-xs">
                                {eq.linea_nombre}
                              </Badge>
                            )}
                            {eq.estado && (
                              <Badge variant="secondary" className="text-xs">
                                {eq.estado}
                              </Badge>
                            )}
                          </div>

                          <p className="text-sm font-medium text-foreground break-words">
                            {eq.etiqueta || eq.cliente_nombre || 'Sin etiqueta'}
                          </p>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            <span>
                              Cliente:{' '}
                              <strong className="font-medium text-foreground">
                                {eq.cliente_nombre || 'Sin cliente'}
                              </strong>
                            </span>
                            <span>
                              Modelo/Medida:{' '}
                              <strong className="font-medium text-foreground">
                                {eq.modelo || 'Sin definir'}
                              </strong>
                            </span>
                            <span>
                              Pedido:{' '}
                              <strong className="font-medium text-foreground">
                                {eq.fecha_pedido || 'Sin fecha'}
                              </strong>
                            </span>
                            <span>
                              Compromiso:{' '}
                              <strong className="font-medium text-foreground">
                                {eq.fecha_compromiso || 'Sin fecha'}
                              </strong>
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {seccionActiva === 'por_confirmar' && (
                            <Button
                              size="sm"
                              onClick={() => manejarConfirmar(eq)}
                              disabled={confirmandoId !== null}
                            >
                              {estaConfirmando ? (
                                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                              )}
                              Confirmar
                            </Button>
                          )}

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              navigate(
                                seccionActiva === 'sin_fecha_compromiso'
                                  ? '/tablero-produccion'
                                  : '/ordenes-trabajo'
                              )
                            }
                          >
                            <ExternalLink className="h-4 w-4 mr-1.5" />
                            Completar
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Lista de productos sin costo */}
            {seccionActiva === 'productos_sin_costo' && (
              <div className="divide-y divide-border/60">
                {productosFiltrados.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    {terminoNorm
                      ? 'Ningún producto coincide con el filtro.'
                      : 'Todos los productos tienen costo registrado.'}
                  </div>
                ) : (
                  productosFiltrados.map((prod) => (
                    <div
                      key={prod.id}
                      className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-muted/20"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {prod.codigo && (
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted text-foreground">
                              {prod.codigo}
                            </span>
                          )}
                          {prod.tipo_item && (
                            <Badge variant="outline" className="text-xs">
                              {prod.tipo_item}
                            </Badge>
                          )}
                          {prod.categoria && (
                            <Badge variant="secondary" className="text-xs">
                              {prod.categoria}
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm font-medium text-foreground break-words">
                          {prod.nombre}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Costo actual: {prod.costo === null ? 'Sin costo' : `$${prod.costo}`}
                          {prod.unidad ? ` · Unidad: ${prod.unidad}` : ''}
                        </p>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/productos')}
                        className="self-start sm:self-auto shrink-0"
                      >
                        <ExternalLink className="h-4 w-4 mr-1.5" />
                        Editar en Productos
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

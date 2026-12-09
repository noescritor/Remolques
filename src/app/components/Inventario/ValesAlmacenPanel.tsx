import { useState, useEffect, useCallback, useMemo } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Skeleton } from '../ui/skeleton';
import {
  Plus,
  Search,
  RefreshCw,
  Printer,
  Ban,
  Eye,
  Trash2,
  AlertTriangle,
  ArrowRight,
  Loader2,
  ClipboardList,
} from 'lucide-react';
import { toast } from 'sonner';
import { Producto } from '../../types';
import { supabase } from '../../utils/supabase/client';
import {
  AlmacenItem,
  EquipoOpcionVale,
  FaltanteValeItem,
  ResumenExistenciasProducto,
  TipoValeAlmacen,
  ValeAlmacenItem,
  cancelarValeAlmacenApi,
  crearValeAlmacenApi,
  fetchEquiposParaValeApi,
  fetchValesAlmacenApi,
  formatearCantidadStock,
} from '../../utils/almacenApi';
import { imprimirValeAlmacen } from './imprimirValeAlmacen';

interface ValesAlmacenPanelProps {
  almacenes: AlmacenItem[];
  productos: Producto[];
  existenciasPorProd: Record<string, ResumenExistenciasProducto>;
  onValeRegistradoOCancelado: () => Promise<void> | void;
}

const TIPO_LABEL: Record<TipoValeAlmacen, string> = {
  traspaso: 'Traspaso',
  salida: 'Salida a equipo',
  apartar: 'Apartar',
  liberar: 'Liberar',
};

const TIPO_BADGE_CLASS: Record<TipoValeAlmacen, string> = {
  traspaso: 'bg-primary/15 text-primary border-primary/30',
  salida: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  apartar: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  liberar: 'bg-muted text-muted-foreground border-border',
};

interface LineaForm {
  idLocal: string;
  producto_id: string;
  cantidad: string;
}

function fmtFechaCorta(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('es-MX', {
    timeZone: 'America/Mexico_City',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function ValesAlmacenPanel({
  almacenes,
  productos,
  existenciasPorProd,
  onValeRegistradoOCancelado,
}: ValesAlmacenPanelProps) {
  const [vales, setVales] = useState<ValeAlmacenItem[]>([]);
  const [estadoCarga, setEstadoCarga] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Filtros
  const [filtroTipo, setFiltroTipo] = useState<string>('todos');
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [filtroAlmacen, setFiltroAlmacen] = useState<string>('todos');
  const [busqueda, setBusqueda] = useState('');

  // Equipos para selector
  const [equipos, setEquipos] = useState<EquipoOpcionVale[]>([]);
  const [busquedaEquipo, setBusquedaEquipo] = useState('');

  // Detalle de vale
  const [valeDetalle, setValeDetalle] = useState<ValeAlmacenItem | null>(null);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [mostrandoCancelacion, setMostrandoCancelacion] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  // Modal Nuevo vale
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [tipo, setTipo] = useState<TipoValeAlmacen>('traspaso');
  const [origenId, setOrigenId] = useState('');
  const [destinoId, setDestinoId] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [solicitadoPor, setSolicitadoPor] = useState('');
  const [notas, setNotas] = useState('');
  const [lineas, setLineas] = useState<LineaForm[]>([
    { idLocal: 'l-1', producto_id: '', cantidad: '1' },
  ]);
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState<string | null>(null);

  // Flujo de faltante ("Ajustar y entregar")
  const [faltantes, setFaltantes] = useState<FaltanteValeItem[] | null>(null);
  const [motivoAjuste, setMotivoAjuste] = useState('');

  const almacenesActivos = useMemo(() => almacenes.filter((a) => a.activo), [almacenes]);
  const bienes = useMemo(() => productos.filter((p) => p.tipo === 'bien'), [productos]);

  const cargarVales = useCallback(async () => {
    setEstadoCarga('cargando');
    setErrorCarga(null);
    try {
      const data = await fetchValesAlmacenApi(supabase, {
        tipo: filtroTipo,
        estado: filtroEstado,
        almacen_id: filtroAlmacen,
      });
      setVales(Array.isArray(data?.vales) ? data.vales : []);
      setEstadoCarga('ok');
    } catch (err: any) {
      setErrorCarga(err?.message || 'No se pudieron cargar los vales de almacén.');
      setEstadoCarga('error');
    }
  }, [filtroTipo, filtroEstado, filtroAlmacen]);

  useEffect(() => {
    cargarVales();
  }, [cargarVales]);

  const cargarEquipos = useCallback(async () => {
    try {
      const list = await fetchEquiposParaValeApi(supabase);
      setEquipos(list);
    } catch (err) {
      console.warn('[ValesAlmacenPanel] Error cargando equipos:', err);
    }
  }, []);

  const abrirNuevoVale = () => {
    const prin = almacenesActivos.find((a) => a.es_principal) || almacenesActivos[0];
    const prod = almacenesActivos.find((a) => a.tipo === 'produccion' && a.id !== prin?.id)
      || almacenesActivos.find((a) => a.id !== prin?.id);
    setTipo('traspaso');
    setOrigenId(prin?.id || '');
    setDestinoId(prod?.id || '');
    setEquipoId('');
    setBusquedaEquipo('');
    setSolicitadoPor('');
    setNotas('');
    setLineas([{ idLocal: `l-${Date.now()}`, producto_id: '', cantidad: '1' }]);
    setErrorForm(null);
    setFaltantes(null);
    setMotivoAjuste('');
    setNuevoOpen(true);
    if (equipos.length === 0) {
      cargarEquipos();
    }
  };

  const equiposFiltrados = useMemo(() => {
    const q = busquedaEquipo.trim().toLowerCase();
    if (!q) return equipos.slice(0, 60);
    return equipos
      .filter((e) =>
        (e.nomenclatura_id || '').toLowerCase().includes(q)
        || (e.etiqueta || '').toLowerCase().includes(q)
        || (e.modelo || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [equipos, busquedaEquipo]);

  const valesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return vales;
    return vales.filter((v) =>
      v.folio.toLowerCase().includes(q)
      || (v.equipo_etiqueta || '').toLowerCase().includes(q)
      || (v.equipo_nomenclatura || '').toLowerCase().includes(q)
      || (v.almacen_origen_nombre || '').toLowerCase().includes(q)
      || (v.almacen_destino_nombre || '').toLowerCase().includes(q)
      || (v.solicitado_por_texto || '').toLowerCase().includes(q)
      || (v.lineas || []).some((l) => l.producto_nombre.toLowerCase().includes(q))
    );
  }, [vales, busqueda]);

  const obtenerDisponibilidadLinea = (prodId: string): { libre: number; apartadoEquipo: number } => {
    if (!prodId || !origenId) return { libre: 0, apartadoEquipo: 0 };
    const resumen = existenciasPorProd[prodId];
    if (!resumen) return { libre: 0, apartadoEquipo: 0 };
    const alm = resumen.por_almacen.find((a) => a.almacen_id === origenId);
    if (!alm) return { libre: 0, apartadoEquipo: 0 };
    const ap = equipoId
      ? alm.apartados
          .filter((x) => x.orden_trabajo_id === equipoId)
          .reduce((acc, x) => acc + Number(x.cantidad || 0), 0)
      : 0;
    return { libre: Number(alm.libre || 0), apartadoEquipo: ap };
  };

  const enviarVale = async (ajustarFaltante: boolean) => {
    if (guardando) return;
    setErrorForm(null);

    if (!origenId) {
      setErrorForm('Selecciona el almacén de origen.');
      return;
    }
    if (tipo === 'traspaso') {
      if (!destinoId) {
        setErrorForm('Selecciona el almacén destino.');
        return;
      }
      if (destinoId === origenId) {
        setErrorForm('El almacén origen y el almacén destino no pueden ser el mismo.');
        return;
      }
    }
    if (['salida', 'apartar', 'liberar'].includes(tipo) && !equipoId) {
      setErrorForm('Selecciona un equipo para este tipo de vale.');
      return;
    }

    const lineasValidas = lineas
      .map((l) => ({ producto_id: l.producto_id, cantidad: Number(l.cantidad) }))
      .filter((l) => l.producto_id && Number.isFinite(l.cantidad) && l.cantidad > 0);

    if (lineasValidas.length === 0) {
      setErrorForm('Agrega al menos un producto con cantidad mayor a cero.');
      return;
    }
    if (ajustarFaltante && !motivoAjuste.trim()) {
      setErrorForm('Escribe el motivo del ajuste por faltante para continuar.');
      return;
    }

    setGuardando(true);
    try {
      const res = await crearValeAlmacenApi(supabase, {
        tipo,
        almacen_origen_id: origenId,
        almacen_destino_id: tipo === 'traspaso' ? destinoId : null,
        orden_trabajo_id: equipoId || null,
        lineas: lineasValidas,
        ajustar_faltante: ajustarFaltante,
        motivo_ajuste: ajustarFaltante ? motivoAjuste.trim() : null,
        solicitado_por_texto: solicitadoPor.trim() || null,
        notas: notas.trim() || null,
      });

      toast.success(`Vale ${res.folio} registrado y entregado.`);
      setNuevoOpen(false);
      setFaltantes(null);
      setMotivoAjuste('');
      await Promise.all([cargarVales(), onValeRegistradoOCancelado()]);
    } catch (err: any) {
      if (err?.status === 409 && err?.codigo === 'existencia_insuficiente' && tipo !== 'liberar') {
        const listaFalt: FaltanteValeItem[] = Array.isArray(err.faltantes) && err.faltantes.length > 0
          ? err.faltantes
          : [];
        setFaltantes(listaFalt);
        setErrorForm(err.message || 'Existencia insuficiente en el almacén origen.');
      } else {
        setErrorForm(err?.message || 'No se pudo registrar el vale.');
      }
    } finally {
      setGuardando(false);
    }
  };

  const handleCancelarVale = async () => {
    if (!valeDetalle || cancelando) return;
    if (!motivoCancelacion.trim()) {
      toast.error('Indica el motivo de cancelación.');
      return;
    }
    setCancelando(true);
    try {
      await cancelarValeAlmacenApi(supabase, valeDetalle.id, motivoCancelacion.trim());
      toast.success(`Vale ${valeDetalle.folio} cancelado y existencias restauradas.`);
      setMostrandoCancelacion(false);
      setMotivoCancelacion('');
      setValeDetalle(null);
      await Promise.all([cargarVales(), onValeRegistradoOCancelado()]);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cancelar el vale.');
    } finally {
      setCancelando(false);
    }
  };

  return (
    <Card className="bg-card border-border">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-foreground">
            <ClipboardList className="w-5 h-5 text-primary" />
            Vales de almacén
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Traspasos entre almacenes, salidas a equipo, apartados y liberaciones.
          </p>
        </div>
        <Button onClick={abrirNuevoVale} className="gap-1.5 w-full sm:w-auto">
          <Plus className="w-4 h-4" />
          Nuevo vale
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Filtros */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar folio, equipo o producto..."
              className="pl-8 bg-background"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
          <select
            aria-label="Filtrar por tipo de vale"
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
            value={filtroTipo}
            onChange={(e) => setFiltroTipo(e.target.value)}
          >
            <option value="todos">Todos los tipos</option>
            <option value="traspaso">Traspaso</option>
            <option value="salida">Salida a equipo</option>
            <option value="apartar">Apartar</option>
            <option value="liberar">Liberar</option>
          </select>
          <select
            aria-label="Filtrar por estado de vale"
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value)}
          >
            <option value="todos">Todos los estados</option>
            <option value="entregado">Entregado</option>
            <option value="cancelado">Cancelado</option>
          </select>
          <select
            aria-label="Filtrar por almacén"
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
            value={filtroAlmacen}
            onChange={(e) => setFiltroAlmacen(e.target.value)}
          >
            <option value="todos">Todos los almacenes</option>
            {almacenes.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
          </select>
        </div>

        {/* Estados */}
        {estadoCarga === 'cargando' && (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}

        {estadoCarga === 'error' && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-4 flex flex-wrap items-center justify-between gap-2 text-sm text-destructive"
          >
            <span>{errorCarga}</span>
            <Button size="sm" variant="outline" onClick={cargarVales} className="gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" />
              Reintentar
            </Button>
          </div>
        )}

        {estadoCarga === 'ok' && valesFiltrados.length === 0 && (
          <div className="py-10 text-center text-sm text-muted-foreground border border-border rounded-lg">
            No hay vales de almacén con los filtros seleccionados.
          </div>
        )}

        {estadoCarga === 'ok' && valesFiltrados.length > 0 && (
          <>
            {/* Vista móvil (tarjetas < 640px, sin scroll horizontal) */}
            <div className="space-y-2.5 sm:hidden">
              {valesFiltrados.map((v) => (
                <div
                  key={v.id}
                  onClick={() => {
                    setValeDetalle(v);
                    setMostrandoCancelacion(false);
                    setMotivoCancelacion('');
                  }}
                  className="p-3 rounded-lg border border-border bg-muted/20 space-y-2 cursor-pointer active:bg-muted/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-sm text-foreground">{v.folio}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className={`text-[10px] uppercase ${TIPO_BADGE_CLASS[v.tipo]}`}>
                        {TIPO_LABEL[v.tipo]}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] uppercase ${
                          v.estado === 'cancelado'
                            ? 'bg-destructive/15 text-destructive border-destructive/30'
                            : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        }`}
                      >
                        {v.estado}
                      </Badge>
                    </div>
                  </div>
                  <div className="text-xs text-foreground flex items-center gap-1 flex-wrap">
                    <span>{v.almacen_origen_nombre}</span>
                    {v.almacen_destino_nombre && (
                      <>
                        <ArrowRight className="w-3 h-3 text-muted-foreground" />
                        <span>{v.almacen_destino_nombre}</span>
                      </>
                    )}
                  </div>
                  {v.equipo_etiqueta && (
                    <div className="text-xs text-muted-foreground">
                      Equipo: <span className="text-foreground">{v.equipo_etiqueta}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/50">
                    <span>{v.entregado_por_nombre || v.solicitado_por_texto || 'Almacén'}</span>
                    <span className="font-mono">{fmtFechaCorta(v.entregado_at || v.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Vista escritorio */}
            <div className="hidden sm:block rounded-md border border-border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Folio</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Origen → Destino</TableHead>
                    <TableHead>Equipo</TableHead>
                    <TableHead>Quién</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {valesFiltrados.map((v) => (
                    <TableRow
                      key={v.id}
                      className="cursor-pointer hover:bg-muted/30"
                      onClick={() => {
                        setValeDetalle(v);
                        setMostrandoCancelacion(false);
                        setMotivoCancelacion('');
                      }}
                    >
                      <TableCell className="font-mono font-semibold text-foreground">{v.folio}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[11px] uppercase ${TIPO_BADGE_CLASS[v.tipo]}`}>
                          {TIPO_LABEL[v.tipo]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">
                        <span className="inline-flex items-center gap-1">
                          {v.almacen_origen_nombre}
                          {v.almacen_destino_nombre && (
                            <>
                              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                              {v.almacen_destino_nombre}
                            </>
                          )}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {v.equipo_etiqueta || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        <div>{v.entregado_por_nombre || 'Almacén'}</div>
                        {v.solicitado_por_texto && (
                          <div className="text-[11px] opacity-75">Pidió: {v.solicitado_por_texto}</div>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {fmtFechaCorta(v.entregado_at || v.created_at)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`text-[11px] uppercase ${
                            v.estado === 'cancelado'
                              ? 'bg-destructive/15 text-destructive border-destructive/30'
                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          }`}
                        >
                          {v.estado}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2"
                            title="Ver detalle"
                            onClick={() => {
                              setValeDetalle(v);
                              setMostrandoCancelacion(false);
                              setMotivoCancelacion('');
                            }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2"
                            title="Imprimir vale"
                            onClick={() => {
                              if (!imprimirValeAlmacen(v)) {
                                toast.error('El navegador bloqueó la ventana de impresión.');
                              }
                            }}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>

      {/* Modal: Detalle de vale */}
      <Dialog
        open={Boolean(valeDetalle)}
        onOpenChange={(o) => {
          if (!o) {
            setValeDetalle(null);
            setMostrandoCancelacion(false);
            setMotivoCancelacion('');
          }
        }}
      >
        <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto bg-card border-border">
          {valeDetalle && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 text-foreground">
                  <span className="font-mono">{valeDetalle.folio}</span>
                  <Badge variant="outline" className={`text-[11px] uppercase ${TIPO_BADGE_CLASS[valeDetalle.tipo]}`}>
                    {TIPO_LABEL[valeDetalle.tipo]}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={`text-[11px] uppercase ${
                      valeDetalle.estado === 'cancelado'
                        ? 'bg-destructive/15 text-destructive border-destructive/30'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    {valeDetalle.estado}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {valeDetalle.almacen_origen_nombre}
                  {valeDetalle.almacen_destino_nombre ? ` → ${valeDetalle.almacen_destino_nombre}` : ''}
                  {valeDetalle.equipo_etiqueta ? ` · Equipo: ${valeDetalle.equipo_etiqueta}` : ''}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-md bg-muted/30 border border-border text-xs">
                  <div>
                    <span className="text-muted-foreground">Entregado por: </span>
                    <strong className="text-foreground">{valeDetalle.entregado_por_nombre || 'Almacén'}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Solicitado por: </span>
                    <strong className="text-foreground">{valeDetalle.solicitado_por_texto || '—'}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Fecha: </span>
                    <strong className="font-mono text-foreground">{fmtFechaCorta(valeDetalle.entregado_at || valeDetalle.created_at)}</strong>
                  </div>
                  {valeDetalle.notas && (
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">Notas: </span>
                      <span className="text-foreground">{valeDetalle.notas}</span>
                    </div>
                  )}
                  {valeDetalle.motivo_ajuste && (
                    <div className="sm:col-span-2 text-amber-400">
                      <span>Motivo de ajuste por faltante: </span>
                      <strong>{valeDetalle.motivo_ajuste}</strong>
                    </div>
                  )}
                  {valeDetalle.estado === 'cancelado' && (
                    <div className="sm:col-span-2 text-destructive">
                      <span>Cancelado: </span>
                      <strong>{valeDetalle.motivo_cancelacion || 'Sin motivo'}</strong>
                    </div>
                  )}
                </div>

                <div className="rounded-md border border-border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead className="text-right">Cantidad</TableHead>
                        <TableHead className="text-right">Ajuste +</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {valeDetalle.lineas.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell>
                            <div className="font-medium text-foreground">{l.producto_nombre}</div>
                            <div className="text-[11px] font-mono text-muted-foreground">{l.producto_unidad}</div>
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-foreground">
                            {formatearCantidadStock(l.cantidad)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-amber-400">
                            {l.ajuste_faltante > 0 ? `+${formatearCantidadStock(l.ajuste_faltante)}` : '—'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {mostrandoCancelacion && valeDetalle.estado === 'entregado' && !(valeDetalle.lineas || []).some((l) => Boolean(l.despiece_linea_id)) && (
                  <div className="p-3 rounded-md border border-destructive/40 bg-destructive/10 space-y-2">
                    <Label htmlFor="motivo-cancel-vale" className="text-xs text-destructive font-semibold">
                      Motivo de cancelación (obligatorio)
                    </Label>
                    <Input
                      id="motivo-cancel-vale"
                      placeholder="Ej. Error de captura, material devuelto..."
                      value={motivoCancelacion}
                      onChange={(e) => setMotivoCancelacion(e.target.value)}
                      className="bg-background"
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={() => setMostrandoCancelacion(false)} disabled={cancelando}>
                        No cancelar
                      </Button>
                      <Button size="sm" variant="destructive" onClick={handleCancelarVale} disabled={cancelando || !motivoCancelacion.trim()}>
                        {cancelando && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                        Confirmar cancelación
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const esValeDeDespiece = (valeDetalle.lineas || []).some((l) => Boolean(l.despiece_linea_id));
                return (
                  <div className="space-y-3">
                    {valeDetalle.estado === 'entregado' && esValeDeDespiece && (
                      <div
                        role="status"
                        data-testid="aviso-vale-despiece"
                        className="p-2.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-xs text-amber-300"
                      >
                        Este vale viene de una entrega de despiece; anúlala desde el checklist del equipo
                      </div>
                    )}
                    <DialogFooter className="gap-2 flex-wrap">
                      {valeDetalle.estado === 'entregado' && !mostrandoCancelacion && !esValeDeDespiece && (
                        <Button
                          variant="outline"
                          className="text-destructive border-destructive/40 hover:bg-destructive/10 gap-1.5 mr-auto"
                          onClick={() => setMostrandoCancelacion(true)}
                        >
                          <Ban className="w-4 h-4" />
                          Cancelar vale
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="gap-1.5"
                        onClick={() => {
                          if (!imprimirValeAlmacen(valeDetalle)) {
                            toast.error('El navegador bloqueó la ventana de impresión.');
                          }
                        }}
                      >
                        <Printer className="w-4 h-4" />
                        Imprimir vale
                      </Button>
                      <Button onClick={() => setValeDetalle(null)}>Cerrar</Button>
                    </DialogFooter>
                  </div>
                );
              })()}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Nuevo vale */}
      <Dialog
        open={nuevoOpen}
        onOpenChange={(o) => {
          if (!guardando) setNuevoOpen(o);
        }}
      >
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">Nuevo vale de almacén</DialogTitle>
            <DialogDescription>
              Registra un traspaso, salida a equipo, apartado o liberación. Queda entregado al guardar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vale-tipo">Tipo de vale</Label>
                <select
                  id="vale-tipo"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  value={tipo}
                  onChange={(e) => {
                    const next = e.target.value as TipoValeAlmacen;
                    setTipo(next);
                    setFaltantes(null);
                    setErrorForm(null);
                  }}
                >
                  <option value="traspaso">Traspaso entre almacenes</option>
                  <option value="salida">Salida a equipo</option>
                  <option value="apartar">Apartar para equipo</option>
                  <option value="liberar">Liberar apartado</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vale-origen">Almacén origen</Label>
                <select
                  id="vale-origen"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  value={origenId}
                  onChange={(e) => {
                    setOrigenId(e.target.value);
                    setFaltantes(null);
                  }}
                >
                  {almacenesActivos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
              </div>

              {tipo === 'traspaso' && (
                <div className="space-y-1.5">
                  <Label htmlFor="vale-destino">Almacén destino</Label>
                  <select
                    id="vale-destino"
                    className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                    value={destinoId}
                    onChange={(e) => setDestinoId(e.target.value)}
                  >
                    <option value="">Selecciona destino...</option>
                    {almacenesActivos
                      .filter((a) => a.id !== origenId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nombre}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="vale-equipo">
                  Equipo {tipo === 'traspaso' ? '(opcional — aparta en destino)' : '(obligatorio)'}
                </Label>
                <Input
                  placeholder="Filtrar equipo por nomenclatura o etiqueta..."
                  className="h-8 text-xs bg-background mb-1"
                  value={busquedaEquipo}
                  onChange={(e) => setBusquedaEquipo(e.target.value)}
                />
                <select
                  id="vale-equipo"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  value={equipoId}
                  onChange={(e) => {
                    setEquipoId(e.target.value);
                    setFaltantes(null);
                  }}
                >
                  <option value="">{tipo === 'traspaso' ? 'Sin equipo (libre en destino)' : 'Selecciona un equipo...'}</option>
                  {equiposFiltrados.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.etiqueta || eq.nomenclatura_id || eq.modelo || eq.id}
                      {eq.nomenclatura_id && eq.etiqueta && eq.nomenclatura_id !== eq.etiqueta ? ` (${eq.nomenclatura_id})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vale-solicito">Solicitado por (opcional)</Label>
                <Input
                  id="vale-solicito"
                  placeholder="Nombre del operario o responsable..."
                  value={solicitadoPor}
                  onChange={(e) => setSolicitadoPor(e.target.value)}
                  className="bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vale-notas">Notas (opcional)</Label>
                <Input
                  id="vale-notas"
                  placeholder="Observaciones del vale..."
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  className="bg-background"
                />
              </div>
            </div>

            {/* Líneas de producto */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Materiales</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    setLineas((prev) => [
                      ...prev,
                      { idLocal: `l-${Date.now()}-${prev.length}`, producto_id: '', cantidad: '1' },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar línea
                </Button>
              </div>

              <div className="space-y-2">
                {lineas.map((lin, idx) => {
                  const disp = obtenerDisponibilidadLinea(lin.producto_id);
                  return (
                    <div
                      key={lin.idLocal}
                      className="p-2.5 rounded-md border border-border bg-muted/20 space-y-1.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_36px] gap-2 items-center">
                        <select
                          aria-label={`Producto línea ${idx + 1}`}
                          className="w-full h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
                          value={lin.producto_id}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLineas((prev) =>
                              prev.map((x) => (x.idLocal === lin.idLocal ? { ...x, producto_id: val } : x)),
                            );
                            setFaltantes(null);
                          }}
                        >
                          <option value="">Selecciona producto...</option>
                          {bienes.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nombre} ({p.unidad})
                            </option>
                          ))}
                        </select>

                        <Input
                          aria-label={`Cantidad línea ${idx + 1}`}
                          type="number"
                          step="any"
                          min="0.0001"
                          value={lin.cantidad}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLineas((prev) =>
                              prev.map((x) => (x.idLocal === lin.idLocal ? { ...x, cantidad: val } : x)),
                            );
                            setFaltantes(null);
                          }}
                          className="h-9 font-mono text-right bg-background"
                        />

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-destructive"
                          disabled={lineas.length <= 1}
                          onClick={() => setLineas((prev) => prev.filter((x) => x.idLocal !== lin.idLocal))}
                          title="Quitar línea"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>

                      {lin.producto_id && (
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground pl-0.5">
                          <span>
                            Disponible libre en origen:{' '}
                            <strong className="font-mono text-foreground">{formatearCantidadStock(disp.libre)}</strong>
                          </span>
                          {equipoId && (
                            <span>
                              Apartado para este equipo:{' '}
                              <strong className="font-mono text-primary">{formatearCantidadStock(disp.apartadoEquipo)}</strong>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Aviso de faltante + Ajustar y entregar */}
            {faltantes !== null && (
              <div
                role="alert"
                className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 space-y-3"
              >
                <div className="flex items-start gap-2 text-amber-400">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <div className="font-semibold">Existencia insuficiente en el almacén origen</div>
                    <div className="text-foreground/90">
                      El inventario no puede quedar negativo. Puedes registrar un ajuste por el faltante y entregar en la misma operación.
                    </div>
                  </div>
                </div>

                {faltantes.length > 0 && (
                  <div className="rounded border border-amber-500/30 bg-background/60 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="p-1.5 text-left">Producto</th>
                          <th className="p-1.5 text-right">Disponible</th>
                          <th className="p-1.5 text-right">Pedido</th>
                          <th className="p-1.5 text-right text-amber-400">Faltante</th>
                        </tr>
                      </thead>
                      <tbody>
                        {faltantes.map((f) => (
                          <tr key={f.producto_id} className="border-b border-border/40 last:border-0">
                            <td className="p-1.5 text-foreground">{f.producto_nombre}</td>
                            <td className="p-1.5 text-right font-mono">{formatearCantidadStock(f.disponible)}</td>
                            <td className="p-1.5 text-right font-mono">{formatearCantidadStock(f.pedido)}</td>
                            <td className="p-1.5 text-right font-mono font-semibold text-amber-400">
                              +{formatearCantidadStock(f.faltante)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {faltantes.some((f) => Array.isArray(f.en_otros_almacenes) && f.en_otros_almacenes.length > 0) && (
                  <div
                    data-testid="faltante-otros-almacenes"
                    className="space-y-2 rounded-md border border-primary/35 bg-primary/10 p-2.5 text-xs"
                  >
                    {faltantes.flatMap((f) =>
                      (f.en_otros_almacenes || []).map((otro) => (
                        <div
                          key={`${f.producto_id}-${otro.almacen_id}`}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-foreground">
                            {faltantes.length > 1 ? <strong>{f.producto_nombre}: </strong> : null}
                            Hay <strong className="font-mono">{formatearCantidadStock(otro.disponible_libre)}</strong> en{' '}
                            <strong>{otro.almacen_nombre}</strong>. Haz un traspaso o cambia el almacén de salida
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-primary/40 text-primary hover:bg-primary/15 shrink-0"
                            onClick={() => {
                              setOrigenId(otro.almacen_id);
                              if (tipo === 'traspaso' && destinoId === otro.almacen_id) {
                                const alt = almacenesActivos.find((a) => a.id !== otro.almacen_id);
                                setDestinoId(alt?.id || '');
                              }
                              setFaltantes(null);
                              setErrorForm(null);
                              setMotivoAjuste('');
                            }}
                          >
                            Sacar de {otro.almacen_nombre}
                          </Button>
                        </div>
                      )),
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="vale-motivo-ajuste" className="text-xs text-foreground">
                    Motivo del ajuste por faltante (obligatorio)
                  </Label>
                  <Input
                    id="vale-motivo-ajuste"
                    placeholder="Ej. Material físico en piso pendiente de captura de factura..."
                    value={motivoAjuste}
                    onChange={(e) => setMotivoAjuste(e.target.value)}
                    className="bg-background"
                  />
                </div>
              </div>
            )}

            {errorForm && faltantes === null && (
              <div
                role="alert"
                className="p-2.5 rounded-md border border-destructive/40 bg-destructive/10 text-xs text-destructive"
              >
                {errorForm}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <DialogFooter className="gap-2 flex-wrap">
              <Button variant="outline" onClick={() => setNuevoOpen(false)} disabled={guardando}>
                Cancelar
              </Button>
              {faltantes !== null ? (
                <Button
                  onClick={() => enviarVale(true)}
                  disabled={guardando || !motivoAjuste.trim()}
                  className="bg-amber-500 text-black hover:bg-amber-400 gap-1.5"
                >
                  {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
                  Ajustar y entregar
                </Button>
              ) : (
                <Button onClick={() => enviarVale(false)} disabled={guardando} className="gap-1.5">
                  {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
                  Registrar y entregar
                </Button>
              )}
            </DialogFooter>
            {faltantes !== null && (
              <p className="text-[11px] text-muted-foreground text-right">
                Úsalo solo si el material está físicamente aquí y el sistema no lo tiene
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  DollarSign,
  Edit3,
  ExternalLink,
  Factory,
  FileCode2,
  FileText,
  FolderKanban,
  GitMerge,
  History,
  Loader2,
  Package,
  Plus,
  Receipt,
  RefreshCw,
  ShoppingCart,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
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
  BitacoraProyectoResponse,
  CobranzaMonedaResumen,
  CobranzaProyectoResumen,
  DetalleProyectoResponse,
  proyectosApi,
} from './proyectosApi';
import { ProyectoSelectorBuscable } from './ProyectoSelectorBuscable';
import { ProyectoTareasTab } from './ProyectoTareasTab';
import { ProyectoCostosTab } from './ProyectoCostosTab';

const ETIQUETA_SITUACION_DET: Record<string, { texto: string; clase: string }> = {
  sin_equipos: { texto: 'Sin equipos', clase: 'bg-muted text-muted-foreground border-border' },
  por_iniciar: { texto: 'Por iniciar', clase: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30' },
  en_produccion: { texto: 'En producción', clase: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30' },
  terminado: { texto: 'Terminado', clase: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
};

function extraerCobranzaLista(cob?: CobranzaProyectoResumen | null): CobranzaMonedaResumen[] {
  if (!cob || typeof cob !== 'object') return [];
  if ('moneda' in cob && typeof (cob as any).moneda === 'string') return [cob as CobranzaMonedaResumen];
  return Object.entries(cob)
    .filter(([k, v]) => k !== 'alertas' && v && typeof v === 'object' && !Array.isArray(v))
    .map(([, v]) => v as CobranzaMonedaResumen);
}

interface ProyectoDetallePageProps {
  clientes?: Array<{ id: string; nombre_razon_social?: string; nombre?: string; nombre_contacto?: string }>;
}

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  activo: {
    texto: 'Activo',
    clase: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  },
  cerrado: {
    texto: 'Cerrado',
    clase: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
  },
  cancelado: {
    texto: 'Cancelado',
    clase: 'bg-destructive/10 text-destructive border-destructive/30',
  },
  fusionado: {
    texto: 'Fusionado',
    clase: 'bg-muted text-muted-foreground border-border',
  },
};

function formatearMoneda(n: number | string | null | undefined, moneda = 'MXN'): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '$0.00';
  return num.toLocaleString('es-MX', { style: 'currency', currency: moneda === 'USD' ? 'USD' : 'MXN' });
}

function formatearFecha(iso?: string | null): string {
  if (!iso) return '—';
  const str = String(iso).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  const d = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date(str);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatearFechaHora(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProyectoDetallePage({ clientes = [] }: ProyectoDetallePageProps) {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [tabActiva, setTabActiva] = useState(() => searchParams.get('tab') || 'resumen');
  const [detalle, setDetalle] = useState<DetalleProyectoResponse | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bitácora
  const [bitacora, setBitacora] = useState<BitacoraProyectoResponse | null>(null);
  const [cargandoBitacora, setCargandoBitacora] = useState(false);
  const [errorBitacora, setErrorBitacora] = useState<string | null>(null);
  const [filtroBitTipo, setFiltroBitTipo] = useState('todos');
  const [filtroBitOrden, setFiltroBitOrden] = useState('todos');
  const [paginaBit, setPaginaBit] = useState(1);

  // Almacén desplegables
  const [fasesExpandidas, setFasesExpandidas] = useState<Record<string, boolean>>({});

  // Modal editar proyecto
  const [modalEditar, setModalEditar] = useState(false);
  const [editNombre, setEditNombre] = useState('');
  const [editClienteId, setEditClienteId] = useState('ninguno');
  const [editFecha, setEditFecha] = useState('');
  const [editNotas, setEditNotas] = useState('');
  const [guardandoEdit, setGuardandoEdit] = useState(false);

  // Modal cambiar estado
  const [modalEstado, setModalEstado] = useState(false);
  const [nuevoEstado, setNuevoEstado] = useState('cerrado');
  const [motivoEstado, setMotivoEstado] = useState('');
  const [guardandoEstado, setGuardandoEstado] = useState(false);

  // Modal fusionar
  const [modalFusion, setModalFusion] = useState(false);
  const [proyectoOrigenFusion, setProyectoOrigenFusion] = useState<string | null>(null);
  const [guardandoFusion, setGuardandoFusion] = useState(false);

  // Modal mover equipo
  const [equipoAMover, setEquipoAMover] = useState<any | null>(null);
  const [destinoMover, setDestinoMover] = useState<string | null>(null);
  const [motivoMover, setMotivoMover] = useState('');
  const [guardandoMover, setGuardandoMover] = useState(false);

  // Modal factura al cliente (XML o manual)
  const [modalFacturaCli, setModalFacturaCli] = useState(false);
  const [modoFacturaCli, setModoFacturaCli] = useState<'xml' | 'manual'>('xml');
  const [fcXmlTexto, setFcXmlTexto] = useState('');
  const [fcXmlNombre, setFcXmlNombre] = useState('');
  const [fcOrdenId, setFcOrdenId] = useState('ninguno');
  const [fcUuid, setFcUuid] = useState('');
  const [fcSerie, setFcSerie] = useState('');
  const [fcFolio, setFcFolio] = useState('');
  const [fcFecha, setFcFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [fcTipo, setFcTipo] = useState('I');
  const [fcMoneda, setFcMoneda] = useState('MXN');
  const [fcSubtotal, setFcSubtotal] = useState('');
  const [fcIva, setFcIva] = useState('');
  const [fcTotal, setFcTotal] = useState('');
  const [fcRfcReceptor, setFcRfcReceptor] = useState('');
  const [fcNombreReceptor, setFcNombreReceptor] = useState('');
  const [fcNotas, setFcNotas] = useState('');
  const [guardandoFc, setGuardandoFc] = useState(false);
  const [advertenciasFc, setAdvertenciasFc] = useState<string[]>([]);

  // Modal cancelar factura cliente
  const [facturaACancelar, setFacturaACancelar] = useState<any | null>(null);
  const [motivoCancelFc, setMotivoCancelFc] = useState('');
  const [guardandoCancelFc, setGuardandoCancelFc] = useState(false);

  const cargarDetalle = useCallback(async () => {
    if (!id) return;
    setCargando(true);
    setError(null);
    try {
      const data = await proyectosApi.obtenerDetalle(id);
      setDetalle(data);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cargar el detalle del proyecto.');
    } finally {
      setCargando(false);
    }
  }, [id]);

  const cargarBitacora = useCallback(async () => {
    if (!id) return;
    setCargandoBitacora(true);
    setErrorBitacora(null);
    try {
      const res = await proyectosApi.obtenerBitacora(id, {
        tipo: filtroBitTipo === 'todos' ? undefined : filtroBitTipo,
        orden_trabajo_id: filtroBitOrden === 'todos' ? undefined : filtroBitOrden,
        pagina: paginaBit,
        limite: 30,
      });
      setBitacora(res);
    } catch (err: any) {
      setErrorBitacora(err?.message || 'No se pudo cargar la bitácora del proyecto.');
    } finally {
      setCargandoBitacora(false);
    }
  }, [id, filtroBitTipo, filtroBitOrden, paginaBit]);

  useEffect(() => {
    cargarDetalle();
  }, [cargarDetalle]);

  useEffect(() => {
    if (tabActiva === 'bitacora') {
      cargarBitacora();
    }
  }, [tabActiva, cargarBitacora]);

  const abrirEditar = () => {
    if (!detalle) return;
    setEditNombre(detalle.proyecto.nombre || '');
    setEditClienteId(detalle.proyecto.cliente_id || 'ninguno');
    setEditFecha(detalle.proyecto.fecha_pedido || '');
    setEditNotas(detalle.proyecto.notas || '');
    setModalEditar(true);
  };

  const guardarEdicion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setGuardandoEdit(true);
    try {
      await proyectosApi.actualizar(id, {
        nombre: editNombre.trim(),
        cliente_id: editClienteId === 'ninguno' ? null : editClienteId,
        fecha_pedido: editFecha || null,
        notas: editNotas.trim() || null,
      });
      toast.success('Proyecto actualizado.');
      setModalEditar(false);
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo actualizar el proyecto.');
    } finally {
      setGuardandoEdit(false);
    }
  };

  const guardarCambioEstado = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    if (!motivoEstado.trim()) {
      toast.error('Debes capturar el motivo del cambio de estado.');
      return;
    }
    setGuardandoEstado(true);
    try {
      await proyectosApi.cambiarEstado(id, { estado: nuevoEstado, motivo: motivoEstado.trim() });
      toast.success(`Proyecto marcado como ${nuevoEstado}.`);
      setModalEstado(false);
      setMotivoEstado('');
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cambiar el estado del proyecto.');
    } finally {
      setGuardandoEstado(false);
    }
  };

  const ejecutarFusion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !proyectoOrigenFusion) return;
    setGuardandoFusion(true);
    try {
      await proyectosApi.fusionar(id, { proyecto_origen_id: proyectoOrigenFusion });
      toast.success('Proyectos fusionados correctamente.');
      setModalFusion(false);
      setProyectoOrigenFusion(null);
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudieron fusionar los proyectos.');
    } finally {
      setGuardandoFusion(false);
    }
  };

  const ejecutarMoverEquipo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!equipoAMover || !destinoMover) return;
    setGuardandoMover(true);
    try {
      await proyectosApi.moverEquipo(destinoMover, {
        orden_trabajo_id: equipoAMover.id,
        motivo: motivoMover.trim() || undefined,
      });
      toast.success('Equipo movido al proyecto seleccionado.');
      setEquipoAMover(null);
      setDestinoMover(null);
      setMotivoMover('');
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo mover el equipo.');
    } finally {
      setGuardandoMover(false);
    }
  };

  const handleArchivoXml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const texto = await file.text();
      setFcXmlTexto(texto);
      setFcXmlNombre(file.name);
    } catch {
      toast.error('No se pudo leer el archivo XML.');
    }
  };

  const guardarFacturaCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setGuardandoFc(true);
    setAdvertenciasFc([]);
    try {
      const payload =
        modoFacturaCli === 'xml'
          ? {
              xml_contenido: fcXmlTexto,
              orden_trabajo_id: fcOrdenId === 'ninguno' ? null : fcOrdenId,
              notas: fcNotas.trim() || null,
            }
          : {
              orden_trabajo_id: fcOrdenId === 'ninguno' ? null : fcOrdenId,
              uuid_fiscal: fcUuid.trim(),
              serie: fcSerie.trim() || null,
              folio: fcFolio.trim() || null,
              fecha_emision: fcFecha,
              tipo_comprobante: fcTipo,
              moneda: fcMoneda,
              subtotal: fcSubtotal ? Number(fcSubtotal) : null,
              iva: fcIva ? Number(fcIva) : null,
              total: Number(fcTotal),
              rfc_receptor: fcRfcReceptor.trim() || null,
              nombre_receptor: fcNombreReceptor.trim() || null,
              notas: fcNotas.trim() || null,
            };

      const res = await proyectosApi.registrarFacturaCliente(id, payload);
      if (res.advertencias?.length) {
        setAdvertenciasFc(res.advertencias);
        toast.warning('Factura registrada con avisos: ' + res.advertencias.join(' '));
      } else {
        toast.success('Factura al cliente registrada.');
      }
      setModalFacturaCli(false);
      setFcXmlTexto('');
      setFcXmlNombre('');
      setFcUuid('');
      setFcSerie('');
      setFcFolio('');
      setFcTotal('');
      setFcSubtotal('');
      setFcIva('');
      setFcNotas('');
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo registrar la factura al cliente.');
    } finally {
      setGuardandoFc(false);
    }
  };

  const ejecutarCancelarFacturaCli = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facturaACancelar) return;
    if (!motivoCancelFc.trim()) {
      toast.error('Indica el motivo de cancelación.');
      return;
    }
    setGuardandoCancelFc(true);
    try {
      await proyectosApi.cancelarFacturaCliente(facturaACancelar.id, { motivo: motivoCancelFc.trim() });
      toast.success('Factura al cliente marcada como cancelada.');
      setFacturaACancelar(null);
      setMotivoCancelFc('');
      await cargarDetalle();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cancelar la factura.');
    } finally {
      setGuardandoCancelFc(false);
    }
  };

  if (cargando && !detalle) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <div className="rounded-xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando proyecto...
        </div>
      </div>
    );
  }

  if (error && !detalle) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-4">
        <Button variant="outline" size="sm" onClick={() => navigate('/proyectos')}>
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Volver a Proyectos
        </Button>
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 text-destructive flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Error al cargar el proyecto</div>
              <div className="text-xs opacity-90">{error}</div>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  if (!detalle) return null;

  const { proyecto, permisos, resumen } = detalle;
  const est = ETIQUETA_ESTADO[proyecto.estado] || { texto: proyecto.estado, clase: 'bg-muted text-foreground border-border' };
  const clienteNombre =
    proyecto.cliente?.nombre_razon_social ||
    proyecto.cliente?.nombre_contacto ||
    'Sin cliente asignado';

  return (
    <div className="space-y-4 max-w-full overflow-x-hidden">
      {/* Encabezado */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Button variant="outline" size="sm" onClick={() => navigate('/proyectos')} className="shrink-0">
              <ArrowLeft className="w-4 h-4 mr-1" />
              Proyectos
            </Button>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <FolderKanban className="w-4 h-4 text-primary shrink-0" />
                <span className="font-mono text-xs font-semibold text-primary">{proyecto.folio}</span>
                <Badge variant="outline" className={`text-[11px] ${est.clase}`}>
                  {est.texto}
                </Badge>
                <Badge variant="secondary" className="text-[11px] capitalize">
                  {proyecto.origen.replace('_', ' ')}
                </Badge>
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-foreground break-words">{proyecto.nombre}</h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>Cliente: <strong className="text-foreground">{clienteNombre}</strong></span>
                {proyecto.fecha_pedido && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    Pedido: {formatearFecha(proyecto.fecha_pedido)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={cargarDetalle} disabled={cargando}>
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${cargando ? 'animate-spin' : ''}`} />
              Actualizar
            </Button>
            {proyecto.estado !== 'fusionado' && (
              <Button variant="outline" size="sm" onClick={abrirEditar}>
                <Edit3 className="w-3.5 h-3.5 mr-1" />
                Editar
              </Button>
            )}
            {permisos.puede_administrar && proyecto.estado === 'activo' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalFusion(true)}
              >
                <GitMerge className="w-3.5 h-3.5 mr-1" />
                Fusionar
              </Button>
            )}
            {permisos.puede_administrar && proyecto.estado !== 'fusionado' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNuevoEstado(proyecto.estado === 'activo' ? 'cerrado' : 'activo');
                  setModalEstado(true);
                }}
              >
                Cambiar estado
              </Button>
            )}
          </div>
        </div>

        {proyecto.fusionado_en_detalle && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground flex flex-wrap items-center justify-between gap-2">
            <span>
              Este proyecto fue fusionado en{' '}
              <strong className="font-mono">{proyecto.fusionado_en_detalle.folio}</strong> ({proyecto.fusionado_en_detalle.nombre}).
            </span>
            <Link
              to={`/proyectos/${proyecto.fusionado_en_detalle.id}`}
              className="text-primary underline font-medium inline-flex items-center gap-1"
            >
              Ir al proyecto destino <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {detalle.secciones_con_error?.length > 0 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Algunas secciones tuvieron error al cargar ({detalle.secciones_con_error.join(', ')})
              </div>
              {Object.entries(detalle.errores_secciones || {}).map(([sec, msg]) => (
                <div key={sec} className="opacity-90">
                  <strong className="capitalize">{sec}:</strong> {msg}
                </div>
              ))}
            </div>
            <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              Reintentar
            </Button>
          </div>
        )}

        {advertenciasFc.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground space-y-1">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Avisos de la última factura registrada
            </div>
            {advertenciasFc.map((av, idx) => (
              <div key={idx}>{av}</div>
            ))}
          </div>
        )}
      </div>

      {/* Pestañas */}
      <Tabs value={tabActiva} onValueChange={setTabActiva} className="w-full">
        <div className="overflow-x-auto pb-1">
          <TabsList className="inline-flex w-max min-w-full sm:w-auto bg-muted border border-border">
            <TabsTrigger value="resumen" className="text-xs sm:text-sm whitespace-nowrap">Resumen</TabsTrigger>
            <TabsTrigger value="equipos" className="text-xs sm:text-sm whitespace-nowrap">
              Equipos ({resumen.equipos})
            </TabsTrigger>
            <TabsTrigger value="cotizaciones" className="text-xs sm:text-sm whitespace-nowrap">
              Cotizaciones ({resumen.cotizaciones})
            </TabsTrigger>
            <TabsTrigger value="compras" className="text-xs sm:text-sm whitespace-nowrap">
              Compras y Fact. Prov. ({resumen.compras + resumen.facturas_proveedor})
            </TabsTrigger>
            <TabsTrigger value="facturas-cliente" className="text-xs sm:text-sm whitespace-nowrap">
              Facturas al cliente ({resumen.facturas_cliente})
            </TabsTrigger>
            <TabsTrigger value="cobros" className="text-xs sm:text-sm whitespace-nowrap">
              Cobros ({detalle.cobranza_detalle?.cotizaciones?.length ?? 0})
            </TabsTrigger>
            <TabsTrigger value="tareas" className="text-xs sm:text-sm whitespace-nowrap">
              Tareas
            </TabsTrigger>
            <TabsTrigger value="almacen" className="text-xs sm:text-sm whitespace-nowrap">
              Almacén ({resumen.avance_almacen.porcentaje !== null ? `${resumen.avance_almacen.porcentaje}%` : '—'})
            </TabsTrigger>
            <TabsTrigger value="calidad" className="text-xs sm:text-sm whitespace-nowrap">
              Calidad y cambios ({resumen.calidad_inspecciones + resumen.cambios})
            </TabsTrigger>
            <TabsTrigger value="bitacora" className="text-xs sm:text-sm whitespace-nowrap">
              Bitácora
            </TabsTrigger>
            {permisos.puede_ver_costos && (
              <TabsTrigger value="costos" className="text-xs sm:text-sm whitespace-nowrap">
                Costos
              </TabsTrigger>
            )}
          </TabsList>
        </div>

        {/* 1. RESUMEN / SEGUIMIENTO Y ÁRBOL DOCUMENTAL */}
        <TabsContent value="resumen" className="mt-4 space-y-4">
          {/* Tarjetas de seguimiento operativo y cobranza (Proyectos B1) */}
          {resumen.seguimiento && (() => {
            const seg = resumen.seguimiento;
            const sitInfo = ETIQUETA_SITUACION_DET[seg.situacion] || ETIQUETA_SITUACION_DET.sin_equipos;
            const cobs = extraerCobranzaLista(resumen.cobranza ?? detalle.cobranza);
            const cobPrincipal = cobs[0] || null;
            const proximaParc = cobs.map((c) => c.proxima_parcialidad).filter(Boolean).sort((a, b) => a!.fecha.localeCompare(b!.fecha))[0] || null;
            const totalVencidas = cobs.reduce((acc, c) => acc + Number(c.parcialidades_vencidas || 0), 0);
            const equiposActivos = (detalle.equipos || []).filter((e: any) => !e.cancelada_el && String(e.estado || '').toLowerCase() !== 'cancelada' && String(e.estado || '').toLowerCase() !== 'cancelado');

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {/* Avance de producción */}
                  <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Factory className="w-4 h-4 text-primary" /> Avance producción
                      </span>
                      <Badge variant="outline" className={`text-[10px] ${sitInfo.clase}`}>{sitInfo.texto}</Badge>
                    </div>
                    <div className="text-2xl font-bold font-mono text-foreground">
                      {seg.avance_produccion.porcentaje !== null ? `${seg.avance_produccion.porcentaje}%` : '—'}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${seg.avance_produccion.porcentaje ?? 0}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {seg.avance_produccion.fases_totales > 0
                        ? `${seg.avance_produccion.fases_terminadas} de ${seg.avance_produccion.fases_totales} fases principales`
                        : 'Sin fases registradas'}
                    </div>
                  </div>

                  {/* Equipos por estado */}
                  <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Wrench className="w-4 h-4 text-primary" /> Equipos por estado
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      <div className="rounded-md bg-muted/40 px-2 py-1 flex justify-between">
                        <span className="text-muted-foreground">Pend.</span>
                        <strong className="font-mono text-foreground">{seg.equipos_por_estado.pendiente}</strong>
                      </div>
                      <div className="rounded-md bg-muted/40 px-2 py-1 flex justify-between">
                        <span className="text-muted-foreground">Prod.</span>
                        <strong className="font-mono text-foreground">{seg.equipos_por_estado.en_produccion}</strong>
                      </div>
                      <div className="rounded-md bg-muted/40 px-2 py-1 flex justify-between">
                        <span className="text-muted-foreground">Term.</span>
                        <strong className="font-mono text-foreground">{seg.equipos_por_estado.terminado}</strong>
                      </div>
                      <div className="rounded-md bg-muted/40 px-2 py-1 flex justify-between">
                        <span className="text-muted-foreground">Lib.</span>
                        <strong className="font-mono text-foreground">{seg.equipos_por_estado.liberado}</strong>
                      </div>
                    </div>
                    {seg.equipos_por_entrar > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                        {seg.equipos_por_entrar} por entrar a producción
                      </div>
                    )}
                  </div>

                  {/* Cobrado contra saldo */}
                  <button
                    type="button"
                    onClick={() => setTabActiva('cobros')}
                    className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <DollarSign className="w-4 h-4 text-primary" /> Cobrado vs Saldo
                      </span>
                    </div>
                    {detalle.errores_secciones?.cobranza ? (
                      <div className="text-xs text-destructive font-medium">Error al cargar cobranza</div>
                    ) : cobs.length > 1 ? (
                      <div className="space-y-1 text-xs">
                        {cobs.map((c) => (
                          <div key={c.moneda} className="flex justify-between gap-2 font-mono">
                            <span className="text-muted-foreground">{c.moneda}</span>
                            <span className="text-foreground font-semibold">{formatearMoneda(c.saldo, c.moneda)}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div className="text-lg font-bold font-mono text-foreground">
                          {formatearMoneda(cobPrincipal?.cobrado ?? 0, cobPrincipal?.moneda || 'MXN')}
                        </div>
                        <div className="text-[11px] text-muted-foreground font-mono">
                          Saldo: <strong className="text-foreground">{formatearMoneda(cobPrincipal?.saldo ?? 0, cobPrincipal?.moneda || 'MXN')}</strong>
                        </div>
                      </>
                    )}
                  </button>

                  {/* Próxima parcialidad */}
                  <button
                    type="button"
                    onClick={() => setTabActiva('cobros')}
                    className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Calendar className="w-4 h-4 text-primary" /> Próxima parcialidad
                      </span>
                    </div>
                    {proximaParc ? (
                      <>
                        <div className="text-base font-bold font-mono text-foreground">
                          {formatearMoneda(proximaParc.monto, cobPrincipal?.moneda || 'MXN')}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Vence: <strong className="text-foreground">{formatearFecha(proximaParc.fecha)}</strong>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-muted-foreground pt-1">Sin parcialidad próxima</div>
                    )}
                    {totalVencidas > 0 && (
                      <div className="text-[11px] font-semibold text-destructive">
                        {totalVencidas} parcialidad(es) vencida(s)
                      </div>
                    )}
                  </button>

                  {/* Días para el compromiso */}
                  <div className={`rounded-xl border p-4 space-y-1.5 ${seg.atrasado ? 'border-destructive/50 bg-destructive/5' : 'border-border bg-card'}`}>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Clock className={`w-4 h-4 ${seg.atrasado ? 'text-destructive' : 'text-primary'}`} /> Compromiso
                      </span>
                      {seg.atrasado && (
                        <Badge variant="outline" className="text-[10px] border-destructive/40 bg-destructive/10 text-destructive">
                          Atrasado
                        </Badge>
                      )}
                    </div>
                    <div className={`text-base font-bold ${seg.atrasado ? 'text-destructive' : 'text-foreground'}`}>
                      {seg.fecha_compromiso ? formatearFecha(seg.fecha_compromiso) : 'Sin fecha'}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {seg.dias_para_compromiso === null
                        ? 'Sin fecha compromiso definida'
                        : seg.atrasado
                          ? `Atrasado por ${Math.abs(seg.dias_para_compromiso)} día(s)`
                          : seg.dias_para_compromiso === 0
                            ? 'Compromiso hoy'
                            : `Faltan ${seg.dias_para_compromiso} día(s)`}
                    </div>
                  </div>
                </div>

                {/* Línea de tiempo por equipo */}
                {equiposActivos.length > 0 && (
                  <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <Factory className="w-3.5 h-3.5 text-primary" /> Línea de tiempo por equipo
                      </div>
                      <span className="text-[11px] text-muted-foreground">{equiposActivos.length} equipo(s) activo(s)</span>
                    </div>
                    <div className="space-y-3">
                      {equiposActivos.map((eq: any) => {
                        const fasesP: Array<{ id: string; nombre: string; estado: string }> = eq.fases_principales || [];
                        return (
                          <div key={eq.id} className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="font-mono text-xs font-semibold text-primary">{eq.nomenclatura_id || eq.id.slice(0, 8)}</span>
                                <span className="text-xs font-medium text-foreground truncate">{eq.etiqueta || eq.modelo || eq.tipo_equipo || 'Equipo'}</span>
                                {eq.etapa === 'por_entrar' && (
                                  <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
                                    Por entrar
                                  </Badge>
                                )}
                              </div>
                              <Link
                                to={eq.expediente_url || `/expediente/${eq.id}`}
                                className="text-xs text-primary hover:underline inline-flex items-center gap-1 shrink-0"
                              >
                                Ver expediente <ExternalLink className="w-3 h-3" />
                              </Link>
                            </div>
                            {fasesP.length === 0 ? (
                              <div className="text-[11px] text-muted-foreground">Sin fases principales registradas</div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {fasesP.map((f) => {
                                  const clase =
                                    f.estado === 'terminada'
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                      : f.estado === 'en_proceso' || f.estado === 'pausada' || f.estado === 'incompleta'
                                        ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40 font-semibold'
                                        : 'bg-muted/60 text-muted-foreground border-border/60';
                                  const etiqueta =
                                    f.estado === 'terminada'
                                      ? 'Terminada'
                                      : f.estado === 'en_proceso'
                                        ? 'En curso'
                                        : f.estado === 'pausada'
                                          ? 'Pausada'
                                          : f.estado === 'incompleta'
                                            ? 'Incompleta'
                                            : 'Pendiente';
                                  return (
                                    <span
                                      key={f.id}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] ${clase}`}
                                      title={`${f.nombre}: ${etiqueta}`}
                                    >
                                      {f.estado === 'terminada' && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                                      <span>{f.nombre}</span>
                                    </span>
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
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setTabActiva('equipos')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><Wrench className="w-4 h-4 text-primary" /> Equipos en producción</span>
                <span className="text-lg font-bold text-foreground">{resumen.equipos}</span>
              </div>
              <p className="text-xs text-muted-foreground">Órdenes de trabajo y expedientes individuales</p>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('cotizaciones')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><FileText className="w-4 h-4 text-primary" /> Cotizaciones y presupuestos</span>
                <span className="text-lg font-bold text-foreground">{resumen.cotizaciones} / {resumen.presupuestos}</span>
              </div>
              <p className="text-xs text-muted-foreground">Versiones de cotización y presupuestos ligados</p>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('compras')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><ShoppingCart className="w-4 h-4 text-primary" /> Compras y Fact. Proveedor</span>
                <span className="text-lg font-bold text-foreground">{resumen.compras} / {resumen.facturas_proveedor}</span>
              </div>
              <p className="text-xs text-muted-foreground">Órdenes de compra y facturas de proveedor</p>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('facturas-cliente')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><Receipt className="w-4 h-4 text-primary" /> Facturas al cliente</span>
                <span className="text-lg font-bold text-foreground">{resumen.facturas_cliente}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Vigentes ({resumen.facturas_cliente_canceladas} canceladas)
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('almacen')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><Package className="w-4 h-4 text-primary" /> Entregas de almacén</span>
                <span className="text-lg font-bold text-foreground">
                  {resumen.avance_almacen.porcentaje !== null ? `${resumen.avance_almacen.porcentaje}%` : '—'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                {resumen.avance_almacen.partidas_completas} de {resumen.avance_almacen.total_partidas} partidas completas
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTabActiva('calidad')}
              className="text-left rounded-xl border border-border bg-card p-4 hover:border-primary/40 transition-colors space-y-1"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium"><ClipboardCheck className="w-4 h-4 text-primary" /> Calidad y cambios</span>
                <span className="text-lg font-bold text-foreground">{resumen.calidad_inspecciones} / {resumen.cambios}</span>
              </div>
              <p className="text-xs text-muted-foreground">Inspecciones de calidad y modificaciones</p>
            </button>
          </div>

          {proyecto.notas && (
            <div className="rounded-xl border border-border bg-card p-4 space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notas del proyecto</div>
              <p className="text-sm text-foreground whitespace-pre-wrap">{proyecto.notas}</p>
            </div>
          )}
        </TabsContent>

        {/* 1B. COBROS DEL PROYECTO (Proyectos B1) */}
        <TabsContent value="cobros" className="mt-4 space-y-4">
          {detalle.errores_secciones?.cobranza ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Error al cargar cobranza del proyecto</div>
                  <div className="opacity-90">{detalle.errores_secciones.cobranza}</div>
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
                <RefreshCw className="w-3.5 h-3.5 mr-1" /> Reintentar
              </Button>
            </div>
          ) : (
            <>
              {(detalle.cobranza_detalle?.alertas || []).includes('versiones_aprobadas_duplicadas') && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Versiones aprobadas duplicadas detectadas:</span> una cotización raíz tiene más de una versión aprobada/pagada; se sumó únicamente la versión más reciente para evitar doble conteo.
                  </div>
                </div>
              )}

              {(!detalle.cobranza_detalle?.cotizaciones || detalle.cobranza_detalle.cotizaciones.length === 0) ? (
                <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                  No hay cotizaciones aprobadas o pagadas con cobranza en este proyecto.
                </div>
              ) : (
                <div className="space-y-4">
                  {detalle.cobranza_detalle.cotizaciones.map((cot) => (
                    <div key={cot.cotizacion_id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-primary">{cot.folio}</span>
                          <Badge variant="outline" className="text-[11px]">v{cot.version}</Badge>
                          <Badge variant="secondary" className="text-[11px]">{cot.estado}</Badge>
                          <Badge variant="outline" className="text-[10px] font-mono">{cot.moneda}</Badge>
                        </div>
                        {cot.ultimo_cobro_fecha && (
                          <span className="text-xs text-muted-foreground">
                            Último cobro: {formatearFecha(cot.ultimo_cobro_fecha)} ({cot.num_cobros})
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="rounded-lg bg-muted/40 p-2.5">
                          <div className="text-muted-foreground">Total venta</div>
                          <div className="font-mono font-bold text-foreground mt-0.5">{formatearMoneda(cot.total, cot.moneda)}</div>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-2.5">
                          <div className="text-muted-foreground">Cobrado</div>
                          <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">{formatearMoneda(cot.cobrado, cot.moneda)}</div>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-2.5">
                          <div className="text-muted-foreground">Saldo pendiente</div>
                          <div className="font-mono font-bold text-foreground mt-0.5">{formatearMoneda(cot.saldo, cot.moneda)}</div>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-2.5">
                          <div className="text-muted-foreground">Saldo a favor</div>
                          <div className="font-mono font-bold text-foreground mt-0.5">{formatearMoneda(cot.saldo_a_favor, cot.moneda)}</div>
                        </div>
                      </div>

                      {cot.parcialidades.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-border/60">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/40 text-muted-foreground border-b border-border/60">
                              <tr>
                                <th className="text-left px-3 py-2 font-medium">#</th>
                                <th className="text-left px-3 py-2 font-medium">Vencimiento</th>
                                <th className="text-right px-3 py-2 font-medium">Monto</th>
                                <th className="text-right px-3 py-2 font-medium">Cubierto</th>
                                <th className="text-right px-3 py-2 font-medium">Pendiente</th>
                                <th className="text-left px-3 py-2 font-medium">Estatus</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/50">
                              {cot.parcialidades.map((p) => (
                                <tr key={p.parcialidad_id}>
                                  <td className="px-3 py-2 font-mono">{p.numero}</td>
                                  <td className="px-3 py-2 whitespace-nowrap">{formatearFecha(p.fecha_vencimiento)}</td>
                                  <td className="px-3 py-2 text-right font-mono">{formatearMoneda(p.monto, cot.moneda)}</td>
                                  <td className="px-3 py-2 text-right font-mono">{formatearMoneda(p.monto_cubierto, cot.moneda)}</td>
                                  <td className="px-3 py-2 text-right font-mono font-semibold">{formatearMoneda(p.monto_pendiente, cot.moneda)}</td>
                                  <td className="px-3 py-2">
                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] ${
                                        p.estatus === 'vencida'
                                          ? 'border-destructive/40 bg-destructive/10 text-destructive'
                                          : p.estatus === 'cubierta' || p.estatus === 'pagada'
                                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                                            : 'border-border bg-muted/40 text-foreground'
                                      }`}
                                    >
                                      {p.estatus}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </TabsContent>

        {/* 1C. TAREAS DE OFICINA DEL PROYECTO (Proyectos B1) */}
        <TabsContent value="tareas" className="mt-4">
          <ProyectoTareasTab
            proyectoId={proyecto.id}
            proyectoEstado={proyecto.estado}
            equipos={detalle.equipos || []}
          />
        </TabsContent>

        {/* 2. EQUIPOS */}
        <TabsContent value="equipos" className="mt-4 space-y-3">
          {detalle.equipos.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Este proyecto no tiene equipos asignados todavía.
            </div>
          ) : (
            <div className="space-y-2.5">
              {detalle.equipos.map((eq) => (
                <div
                  key={eq.id}
                  className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{eq.nomenclatura_id || eq.id}</span>
                      <Badge variant="secondary" className="text-[11px]">{eq.estado || 'Pendiente'}</Badge>
                      {eq.fase_actual_nombre && (
                        <Badge variant="outline" className="text-[11px] border-primary/40 text-primary">
                          Fase: {eq.fase_actual_nombre}
                        </Badge>
                      )}
                    </div>
                    <div className="text-sm font-medium text-foreground break-words">
                      {eq.etiqueta || eq.modelo || eq.tipo_equipo || 'Equipo'}
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span>Fases: {eq.avance_fases.terminadas}/{eq.avance_fases.total}</span>
                      <span>
                        Almacén:{' '}
                        {eq.avance_almacen.porcentaje !== null ? `${eq.avance_almacen.porcentaje}%` : 'Sin despiece'}
                      </span>
                      {eq.fecha_compromiso && <span>Compromiso: {formatearFecha(eq.fecha_compromiso)}</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/expediente/${eq.id}`}>
                        Expediente <ExternalLink className="w-3.5 h-3.5 ml-1" />
                      </Link>
                    </Button>
                    {permisos.puede_administrar && !eq.cotizacion_id && proyecto.estado === 'activo' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEquipoAMover(eq)}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5 mr-1" />
                        Mover
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 3. COTIZACIONES Y PRESUPUESTOS */}
        <TabsContent value="cotizaciones" className="mt-4 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Cotizaciones y versiones</div>
            {detalle.cotizaciones_arbol.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hay cotizaciones ligadas a este proyecto.</p>
            ) : (
              <div className="space-y-3">
                {detalle.cotizaciones_arbol.map((cot) => (
                  <div key={cot.id} className="rounded-lg border border-border bg-background p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-primary">{cot.folio || cot.id}</span>
                        <Badge variant="outline" className="text-[11px]">v{cot.version || 1}</Badge>
                        <Badge variant="secondary" className="text-[11px]">{cot.estado || 'borrador'}</Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">{formatearFecha(cot.fecha)}</span>
                    </div>
                    {cot.descripcion && <p className="text-xs text-muted-foreground">{cot.descripcion}</p>}
                    {cot.versiones?.length > 0 && (
                      <div className="pl-3 border-l-2 border-border space-y-1.5">
                        {cot.versiones.map((v: any) => (
                          <div key={v.id} className="flex flex-wrap items-center justify-between text-xs gap-2">
                            <span className="font-mono text-foreground">{v.folio || v.id} (v{v.version})</span>
                            <Badge variant="outline" className="text-[10px]">{v.estado || 'borrador'}</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Presupuestos vinculados</div>
            {detalle.errores_secciones?.presupuestos ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between gap-2">
                <span>{detalle.errores_secciones.presupuestos}</span>
                <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
                  Reintentar
                </Button>
              </div>
            ) : detalle.presupuestos.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hay presupuestos vinculados.</p>
            ) : (
              <div className="space-y-2">
                {detalle.presupuestos.map((pre) => (
                  <div key={pre.id} className="rounded-lg border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">{pre.folio || pre.id}</span>
                        {pre.fecha && <span className="text-muted-foreground">{formatearFecha(pre.fecha)}</span>}
                      </div>
                      {pre.concepto && <div className="text-muted-foreground">{pre.concepto}</div>}
                    </div>
                    {permisos.puede_ver_costos && (
                      <div className="flex items-center gap-3 text-muted-foreground">
                        {pre.total_costo !== undefined && (
                          <span>Costo: <strong className="text-foreground">{formatearMoneda(pre.total_costo)}</strong></span>
                        )}
                        {pre.precio_venta !== undefined && (
                          <span>Venta: <strong className="text-foreground">{formatearMoneda(pre.precio_venta)}</strong></span>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 4. COMPRAS Y FACTURAS DE PROVEEDOR */}
        <TabsContent value="compras" className="mt-4 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Órdenes de compra</div>
            {detalle.compras.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hay órdenes de compra ligadas a este proyecto.</p>
            ) : (
              <div className="space-y-2">
                {detalle.compras.map((cp) => (
                  <div key={cp.id} className="rounded-lg border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-primary">{cp.folio || cp.id}</span>
                        <Badge variant="secondary" className="text-[11px]">{cp.estado || 'Pendiente'}</Badge>
                        {cp.cotizacion_id && (
                          <Badge
                            variant="outline"
                            className="text-[10px]"
                            title="Esta compra viene de una cotización del proyecto. Para quitarla, quita la cotización de la orden de compra."
                          >
                            Por cotización
                          </Badge>
                        )}
                      </div>
                      <div className="text-muted-foreground">
                        Proveedor: {cp.proveedor?.nombre || '—'} · Partidas: {(cp.items || []).length}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {permisos.puede_ver_costos && cp.total !== undefined && (
                        <div className="font-semibold text-foreground">{formatearMoneda(cp.total)}</div>
                      )}
                      {proyecto.estado === 'activo' && !cp.cotizacion_id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs text-muted-foreground hover:text-destructive"
                          onClick={async () => {
                            try {
                              await proyectosApi.asociarCompra(proyecto.id, { compra_id: cp.id, desasociar: true });
                              toast.success(`Compra ${cp.folio || ''} desasociada del proyecto.`);
                              await cargarDetalle();
                            } catch (err: any) {
                              toast.error(err?.message || 'No se pudo desasociar la compra.');
                            }
                          }}
                        >
                          Desasociar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Facturas de proveedor</div>
            {detalle.facturas_proveedor.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hay facturas de proveedor ligadas a este proyecto.</p>
            ) : (
              <div className="space-y-2">
                {detalle.facturas_proveedor.map((fp) => (
                  <div key={fp.id} className="rounded-lg border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {fp.folio || fp.uuid_fiscal || fp.id}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {fp.origen_vinculo === 'compra' ? 'Vía compra' : 'Directa'}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">{fp.estado || 'activa'}</Badge>
                      </div>
                      <div className="text-muted-foreground">
                        Proveedor: {fp.proveedor?.nombre || '—'} · Emisión: {formatearFecha(fp.fecha_emision)}
                      </div>
                    </div>
                    {permisos.puede_ver_costos && fp.importe !== undefined && (
                      <div className="font-semibold text-foreground">
                        {formatearMoneda(fp.importe, fp.moneda || 'MXN')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 5. FACTURAS AL CLIENTE */}
        <TabsContent value="facturas-cliente" className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Facturas emitidas al cliente</h2>
              <p className="text-xs text-muted-foreground">
                Sube el XML emitido por la empresa o captura manualmente el UUID fiscal.
              </p>
            </div>
            {proyecto.estado === 'activo' && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setModoFacturaCli('xml');
                    setModalFacturaCli(true);
                  }}
                >
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                  Subir XML
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setModoFacturaCli('manual');
                    setModalFacturaCli(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Capturar UUID
                </Button>
              </div>
            )}
          </div>

          {detalle.facturas_cliente.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Aún no hay facturas al cliente registradas en este proyecto.
            </div>
          ) : (
            <div className="space-y-2.5">
              {detalle.facturas_cliente.map((fc) => (
                <div
                  key={fc.id}
                  className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-primary shrink-0" />
                      <span className="font-mono text-xs font-semibold text-foreground break-all">
                        {fc.uuid_fiscal}
                      </span>
                      <Badge
                        variant="outline"
                        className={
                          fc.estado === 'cancelada'
                            ? 'bg-destructive/10 text-destructive border-destructive/30 text-[11px]'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px]'
                        }
                      >
                        {fc.estado === 'cancelada' ? 'Cancelada' : 'Vigente'}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        Tipo {fc.tipo_comprobante} · {fc.origen === 'xml' ? 'XML' : 'Manual'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                      {(fc.serie || fc.folio) && (
                        <span>Folio: {[fc.serie, fc.folio].filter(Boolean).join('-')}</span>
                      )}
                      <span>Emisión: {formatearFecha(fc.fecha_emision)}</span>
                      {fc.rfc_receptor && <span className="font-mono">Receptor: {fc.rfc_receptor}</span>}
                    </div>
                    {fc.estado === 'cancelada' && fc.motivo_cancelacion && (
                      <div className="text-xs text-destructive">Motivo cancelación: {fc.motivo_cancelacion}</div>
                    )}
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right">
                      <div className="text-sm font-bold text-foreground">
                        {formatearMoneda(fc.total, fc.moneda || 'MXN')}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{fc.moneda || 'MXN'}</div>
                    </div>
                    {permisos.puede_administrar && fc.estado === 'vigente' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setFacturaACancelar(fc)}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" />
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 6. ALMACÉN */}
        <TabsContent value="almacen" className="mt-4 space-y-4">
          {detalle.errores_secciones?.almacen ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive flex items-center justify-between gap-2">
              <span>{detalle.errores_secciones.almacen}</span>
              <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
                Reintentar
              </Button>
            </div>
          ) : detalle.almacen.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
              No hay equipos con despiece o entregas registradas en almacén.
            </div>
          ) : (
            detalle.almacen.map((eqAlm) => (
              <div key={eqAlm.orden_trabajo_id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-semibold text-primary">{eqAlm.nomenclatura_id}</div>
                    <div className="text-sm font-medium text-foreground">{eqAlm.etiqueta || eqAlm.modelo || 'Equipo'}</div>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {eqAlm.resumen.porcentaje !== null
                      ? `${eqAlm.resumen.porcentaje}% (${eqAlm.resumen.partidas_completas}/${eqAlm.resumen.total_partidas})`
                      : 'Sin despiece'}
                  </Badge>
                </div>

                {eqAlm.fases.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Sin partidas ni entregas registradas.</p>
                ) : (
                  <div className="space-y-2">
                    {eqAlm.fases.map((fase: any) => {
                      const key = `${eqAlm.orden_trabajo_id}-${fase.fase_clave}`;
                      const abierta = !!fasesExpandidas[key];
                      return (
                        <div key={key} className="rounded-lg border border-border bg-background overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setFasesExpandidas((prev) => ({ ...prev, [key]: !prev[key] }))}
                            className="w-full px-3 py-2 flex items-center justify-between text-xs hover:bg-muted/40 transition-colors"
                          >
                            <div className="flex items-center gap-2 font-medium text-foreground">
                              {abierta ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              <span>Fase: {fase.fase_clave}</span>
                            </div>
                            <span className="text-muted-foreground">
                              {fase.resumen.partidas_completas}/{fase.resumen.total_partidas} completas
                              {fase.resumen.porcentaje !== null ? ` (${fase.resumen.porcentaje}%)` : ''} ·{' '}
                              {fase.entregas.length} entregas
                            </span>
                          </button>

                          {abierta && (
                            <div className="border-t border-border p-3 space-y-3 text-xs">
                              {fase.lineas.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-muted-foreground">Despiece requerido</div>
                                  {fase.lineas.map((l: any) => (
                                    <div key={l.id} className="flex items-center justify-between gap-2 py-0.5">
                                      <span className="text-foreground truncate">{l.descripcion}</span>
                                      <span className="font-mono text-muted-foreground shrink-0">
                                        {l.cantidad_entregada ?? 0} / {l.cantidad_requerida ?? 0} {l.unidad || ''}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              {fase.entregas.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-muted-foreground">Entregas registradas</div>
                                  {fase.entregas.map((ent: any) => (
                                    <div
                                      key={ent.id}
                                      className={`flex flex-wrap items-center justify-between gap-2 py-1 border-t border-border/50 ${
                                        ent.anulada ? 'line-through opacity-60' : ''
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <span className="text-foreground">
                                          {ent.cantidad} {ent.unidad || ''} {ent.descripcion_material || 'Material'}
                                        </span>
                                        {ent.es_reposicion && (
                                          <Badge variant="outline" className="ml-1.5 text-[10px]">Reposición</Badge>
                                        )}
                                        {ent.anulada && (
                                          <Badge variant="destructive" className="ml-1.5 text-[10px]">Anulada</Badge>
                                        )}
                                      </div>
                                      <div className="text-muted-foreground shrink-0">
                                        {ent.operario ? `${ent.operario} · ` : ''}
                                        {formatearFechaHora(ent.created_at)}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}
        </TabsContent>

        {/* 7. CALIDAD Y CAMBIOS */}
        <TabsContent value="calidad" className="mt-4 space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Inspecciones de calidad</div>
            {detalle.errores_secciones?.calidad ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between gap-2">
                <span>{detalle.errores_secciones.calidad}</span>
                <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
                  Reintentar
                </Button>
              </div>
            ) : detalle.calidad.inspecciones.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sin inspecciones de calidad registradas.</p>
            ) : (
              <div className="space-y-2">
                {detalle.calidad.inspecciones.map((insp) => (
                  <div key={insp.id} className="rounded-lg border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-medium text-foreground flex flex-wrap items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                        <span className="font-mono">{insp.folio || insp.formato || 'Inspección'}</span>
                        {insp.formato && <Badge variant="outline" className="text-[10px]">{insp.formato}</Badge>}
                        <Badge variant="secondary" className="text-[10px]">{insp.estado || 'registrada'}</Badge>
                      </div>
                      {insp.nota && <p className="text-muted-foreground">{insp.nota}</p>}
                    </div>
                    <div className="text-muted-foreground text-right">
                      {insp.evaluado_por ? <div>Evaluó: {insp.evaluado_por}</div> : null}
                      <div>
                        {insp.fecha_liberacion
                          ? `Liberada: ${formatearFechaHora(insp.fecha_liberacion)}`
                          : formatearFechaHora(insp.fecha_inicio || insp.created_at)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="text-sm font-semibold text-foreground">Cambios en órdenes de trabajo</div>
            {detalle.errores_secciones?.cambios ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between gap-2">
                <span>{detalle.errores_secciones.cambios}</span>
                <Button size="sm" variant="outline" onClick={cargarDetalle} className="border-destructive/40 text-destructive">
                  Reintentar
                </Button>
              </div>
            ) : detalle.cambios.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sin cambios registrados en los equipos de este proyecto.</p>
            ) : (
              <div className="space-y-2">
                {detalle.cambios.map((chg) => (
                  <div key={chg.id} className="rounded-lg border border-border bg-background p-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[10px]">{chg.accion || 'Cambio'}</Badge>
                      <span className="text-muted-foreground">{formatearFechaHora(chg.creado_el)}</span>
                    </div>
                    {chg.motivo && <div className="text-foreground">{chg.motivo}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* 8. BITÁCORA */}
        <TabsContent value="bitacora" className="mt-4 space-y-3">
          <div className="rounded-xl border border-border bg-card p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Select
              value={filtroBitTipo}
              onValueChange={(v) => {
                setFiltroBitTipo(v);
                setPaginaBit(1);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filtrar por módulo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los eventos</SelectItem>
                <SelectItem value="proyecto">Proyecto</SelectItem>
                <SelectItem value="cotizacion">Cotizaciones</SelectItem>
                <SelectItem value="produccion">Producción</SelectItem>
                <SelectItem value="almacen">Almacén</SelectItem>
                <SelectItem value="compras">Compras</SelectItem>
                <SelectItem value="facturas_cliente">Facturas al cliente</SelectItem>
                <SelectItem value="calidad">Calidad</SelectItem>
                <SelectItem value="cambios">Cambios</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={filtroBitOrden}
              onValueChange={(v) => {
                setFiltroBitOrden(v);
                setPaginaBit(1);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Filtrar por equipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los equipos</SelectItem>
                {detalle.equipos.map((eq) => (
                  <SelectItem key={eq.id} value={eq.id}>
                    {eq.nomenclatura_id || eq.etiqueta || eq.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {errorBitacora && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive flex items-center justify-between gap-2 text-xs">
              <span>{errorBitacora}</span>
              <Button size="sm" variant="outline" onClick={cargarBitacora} className="border-destructive/40 text-destructive">
                Reintentar
              </Button>
            </div>
          )}

          {cargandoBitacora ? (
            <div className="rounded-xl border border-border bg-card p-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              Cargando bitácora...
            </div>
          ) : bitacora && bitacora.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
              No hay eventos para los filtros seleccionados.
            </div>
          ) : bitacora ? (
            <>
              <div className="space-y-2">
                {bitacora.items.map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-border bg-card p-3 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <History className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="font-semibold text-foreground">{ev.titulo}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">{ev.tipo.replace('_', ' ')}</Badge>
                        {ev.equipo_label && <Badge variant="secondary" className="text-[10px] font-mono">{ev.equipo_label}</Badge>}
                      </div>
                      <span className="text-muted-foreground">{formatearFechaHora(ev.fecha)}</span>
                    </div>
                    {ev.descripcion && <p className="text-muted-foreground pl-5">{ev.descripcion}</p>}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Página {bitacora.pagina} de {bitacora.total_paginas} ({bitacora.total} eventos)
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={paginaBit <= 1}
                    onClick={() => setPaginaBit((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={paginaBit >= bitacora.total_paginas}
                    onClick={() => setPaginaBit((p) => Math.min(bitacora.total_paginas, p + 1))}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </TabsContent>

        {/* 9. COSTOS (solo propietario y admin; el API vuelve a validar el rol) */}
        {permisos.puede_ver_costos && (
          <TabsContent value="costos" className="mt-4">
            {tabActiva === 'costos' && <ProyectoCostosTab proyectoId={proyecto.id} proyectoEstado={proyecto.estado} />}
          </TabsContent>
        )}
      </Tabs>

      {/* MODAL EDITAR PROYECTO */}
      <Dialog open={modalEditar} onOpenChange={setModalEditar}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Editar proyecto</DialogTitle>
            <DialogDescription>Actualiza los datos generales de {proyecto.folio}.</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarEdicion} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Nombre *</Label>
              <Input value={editNombre} onChange={(e) => setEditNombre(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Cliente</Label>
              <Select value={editClienteId} onValueChange={setEditClienteId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Sin cliente</SelectItem>
                  {clientes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nombre_razon_social || c.nombre || c.nombre_contacto || c.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Fecha de pedido</Label>
              <Input type="date" value={editFecha} onChange={(e) => setEditFecha(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Textarea value={editNotas} onChange={(e) => setEditNotas(e.target.value)} rows={3} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalEditar(false)}>Cancelar</Button>
              <Button type="submit" disabled={guardandoEdit}>
                {guardandoEdit && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL CAMBIAR ESTADO */}
      <Dialog open={modalEstado} onOpenChange={setModalEstado}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Cambiar estado del proyecto</DialogTitle>
            <DialogDescription>Indica el nuevo estado y el motivo para la bitácora.</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarCambioEstado} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Nuevo estado</Label>
              <Select value={nuevoEstado} onValueChange={setNuevoEstado}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="activo">Activo</SelectItem>
                  <SelectItem value="cerrado">Cerrado</SelectItem>
                  <SelectItem value="cancelado">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Motivo *</Label>
              <Textarea
                value={motivoEstado}
                onChange={(e) => setMotivoEstado(e.target.value)}
                placeholder="Explica por qué cambia el estado..."
                rows={3}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalEstado(false)}>Cancelar</Button>
              <Button type="submit" disabled={guardandoEstado}>
                {guardandoEstado && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Confirmar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL FUSIONAR */}
      <Dialog open={modalFusion} onOpenChange={setModalFusion}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Fusionar proyecto en {proyecto.folio}</DialogTitle>
            <DialogDescription>
              Todos los equipos, cotizaciones, compras y facturas del proyecto origen pasarán a este proyecto. El proyecto origen quedará marcado como fusionado.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={ejecutarFusion} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Proyecto origen a absorber *</Label>
              <ProyectoSelectorBuscable
                value={proyectoOrigenFusion}
                onChange={(pid) => setProyectoOrigenFusion(pid)}
                excluirId={id || null}
                placeholder="Buscar proyecto activo por folio, nombre o cliente..."
                etiquetaNinguno="Ninguno"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalFusion(false)}>Cancelar</Button>
              <Button type="submit" disabled={guardandoFusion || !proyectoOrigenFusion}>
                {guardandoFusion && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Fusionar aquí
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL MOVER EQUIPO */}
      <Dialog open={!!equipoAMover} onOpenChange={(o) => !o && setEquipoAMover(null)}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Mover equipo a otro proyecto</DialogTitle>
            <DialogDescription>
              Equipo: <span className="font-mono">{equipoAMover?.nomenclatura_id}</span>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={ejecutarMoverEquipo} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Proyecto destino *</Label>
              <ProyectoSelectorBuscable
                value={destinoMover}
                onChange={(pid) => setDestinoMover(pid)}
                excluirId={id || null}
                placeholder="Buscar proyecto destino por folio, nombre o cliente..."
                etiquetaNinguno="Ninguno"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Motivo (opcional)</Label>
              <Input value={motivoMover} onChange={(e) => setMotivoMover(e.target.value)} placeholder="Ej. Mismo pedido del cliente" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEquipoAMover(null)}>Cancelar</Button>
              <Button type="submit" disabled={guardandoMover || !destinoMover}>
                {guardandoMover && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Mover equipo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL REGISTRAR FACTURA AL CLIENTE */}
      <Dialog open={modalFacturaCli} onOpenChange={setModalFacturaCli}>
        <DialogContent className="sm:max-w-lg bg-card text-card-foreground border-border max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{modoFacturaCli === 'xml' ? 'Subir XML de factura al cliente' : 'Capturar factura al cliente por UUID'}</DialogTitle>
            <DialogDescription>
              Solo se aceptan comprobantes de Ingreso (I) o Egreso (E) emitidos por la empresa.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarFacturaCliente} className="space-y-3">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={modoFacturaCli === 'xml' ? 'default' : 'outline'}
                onClick={() => setModoFacturaCli('xml')}
              >
                Subir XML
              </Button>
              <Button
                type="button"
                size="sm"
                variant={modoFacturaCli === 'manual' ? 'default' : 'outline'}
                onClick={() => setModoFacturaCli('manual')}
              >
                Capturar UUID manual
              </Button>
            </div>

            {modoFacturaCli === 'xml' ? (
              <div className="space-y-2">
                <Label className="text-xs">Archivo XML CFDI *</Label>
                <Input type="file" accept=".xml,text/xml,application/xml" onChange={handleArchivoXml} />
                {fcXmlNombre && <div className="text-xs text-muted-foreground">Archivo cargado: {fcXmlNombre}</div>}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">UUID Fiscal (36 caracteres) *</Label>
                  <Input
                    value={fcUuid}
                    onChange={(e) => setFcUuid(e.target.value)}
                    placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"
                    className="font-mono text-xs"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Serie</Label>
                    <Input value={fcSerie} onChange={(e) => setFcSerie(e.target.value)} placeholder="A" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Folio</Label>
                    <Input value={fcFolio} onChange={(e) => setFcFolio(e.target.value)} placeholder="1024" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Fecha emisión *</Label>
                    <Input type="date" value={fcFecha} onChange={(e) => setFcFecha(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tipo</Label>
                    <Select value={fcTipo} onValueChange={setFcTipo}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="I">Ingreso (I)</SelectItem>
                        <SelectItem value="E">Egreso (E)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Moneda</Label>
                    <Select value={fcMoneda} onValueChange={setFcMoneda}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="MXN">MXN</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Subtotal</Label>
                    <Input type="number" step="0.01" value={fcSubtotal} onChange={(e) => setFcSubtotal(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">IVA</Label>
                    <Input type="number" step="0.01" value={fcIva} onChange={(e) => setFcIva(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Total *</Label>
                    <Input type="number" step="0.01" value={fcTotal} onChange={(e) => setFcTotal(e.target.value)} required />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">RFC Receptor</Label>
                    <Input value={fcRfcReceptor} onChange={(e) => setFcRfcReceptor(e.target.value)} className="font-mono text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Nombre Receptor</Label>
                    <Input value={fcNombreReceptor} onChange={(e) => setFcNombreReceptor(e.target.value)} />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Asociar a equipo específico (opcional)</Label>
              <Select value={fcOrdenId} onValueChange={setFcOrdenId}>
                <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Nivel proyecto (todos los equipos)</SelectItem>
                  {detalle.equipos.map((eq) => (
                    <SelectItem key={eq.id} value={eq.id}>
                      {eq.nomenclatura_id} — {eq.etiqueta || eq.modelo || 'Equipo'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Input value={fcNotas} onChange={(e) => setFcNotas(e.target.value)} placeholder="Observaciones opcionales..." />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalFacturaCli(false)}>Cancelar</Button>
              <Button type="submit" disabled={guardandoFc || (modoFacturaCli === 'xml' && !fcXmlTexto)}>
                {guardandoFc && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Registrar factura
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL CANCELAR FACTURA AL CLIENTE */}
      <Dialog open={!!facturaACancelar} onOpenChange={(o) => !o && setFacturaACancelar(null)}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Cancelar factura al cliente</DialogTitle>
            <DialogDescription>
              UUID: <span className="font-mono">{facturaACancelar?.uuid_fiscal}</span>. La factura permanecerá en el historial como cancelada.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={ejecutarCancelarFacturaCli} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Motivo de cancelación *</Label>
              <Textarea
                value={motivoCancelFc}
                onChange={(e) => setMotivoCancelFc(e.target.value)}
                placeholder="Ej. Sustituida por refacturación..."
                rows={3}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFacturaACancelar(null)}>Volver</Button>
              <Button type="submit" variant="destructive" disabled={guardandoCancelFc}>
                {guardandoCancelFc && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Marcar como cancelada
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

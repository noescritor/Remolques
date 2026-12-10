import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  fetchMatrizProduccion,
  fetchPorEntrarProduccion,
  cambiarEtapaOrden,
  marcarSalidaOrden,
  deshacerSalidaOrden,
  actualizarFaseOrden,
  actualizarPlaneacionOrden,
  sembrarTableroProduccion,
  MatrizRespuesta,
  FilaMatriz,
  OrdenPorEntrar,
} from '../../utils/tableroApi';
import { calidadApi } from '../Calidad/calidadApi';
import { avisosAlLiberar } from '../Calidad/calidadUtils';
import { notificarAvisosActualizados } from '../Avisos/avisosApi';
import {
  obtenerHoyMexico,
  formatearFechaHoyCompleta,
  filtrarFilasMatriz,
  aplicarCambioOptimistaFase,
  FiltroChip,
  EstadoFase,
} from '../../utils/tableroProduccion';
import { MatrizProduccionView } from './MatrizProduccionView';
import { OrdenTrabajoDetalleSheet } from './OrdenTrabajoDetalleSheet';
import { VistaPorFase } from './VistaPorFase';
import { PorEntrarView, EstadoCargaPorEntrar } from './PorEntrarView';
import { NuevoEquipoModal } from './NuevoEquipoModal';
import { descargarOCompartirPdfTablero } from './TableroProduccionPDF';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Search,
  RefreshCw,
  Plus,
  LayoutGrid,
  Kanban,
  AlertTriangle,
  Clock,
  PackageX,
  PauseCircle,
  Database,
  Inbox,
  Printer,
  Share2,
  Truck,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../ui/utils';

interface TableroProduccionPageProps {
  session?: any;
  ajustes?: any;
}

const LINEAS_TABLERO = [
  { clave: 'plataforma', nombre: 'Plataforma' },
  { clave: 'gondola', nombre: 'Góndola' },
  { clave: 'dolly', nombre: 'Dolly' },
  { clave: 'traila', nombre: 'Traila' },
];

export function TableroProduccionPage({ session, ajustes }: TableroProduccionPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  // Línea activa sincronizada con URL (?linea=plataforma|gondola|dolly|traila)
  const lineaUrl = searchParams.get('linea')?.toLowerCase() || 'plataforma';
  const lineaActiva = LINEAS_TABLERO.some((l) => l.clave === lineaUrl)
    ? lineaUrl
    : 'plataforma';

  // Vista activa sincronizada con URL (?vista=matriz|fase|por_entrar)
  const vistaUrl = searchParams.get('vista')?.toLowerCase() || 'matriz';
  const vistaActiva: 'matriz' | 'fase' | 'por_entrar' =
    vistaUrl === 'fase' ? 'fase' : vistaUrl === 'por_entrar' ? 'por_entrar' : 'matriz';

  // Filtro de chips, búsqueda e interruptor "Ver salidos" (no se persiste: al recargar vuelve apagado)
  const [filtroChip, setFiltroChip] = useState<FiltroChip>('todos');
  const [busqueda, setBusqueda] = useState<string>('');
  const [verSalidos, setVerSalidos] = useState<boolean>(false);

  // Diálogos de salida ("Ya salió") y deshacer ("Regresar al tablero")
  const [avisoCalidadSalida, setAvisoCalidadSalida] = useState<{ fila: FilaMatriz; mensajes: string[] } | null>(null);
  const [confirmarSalidaFila, setConfirmarSalidaFila] = useState<FilaMatriz | null>(null);
  const [confirmarRegresarFila, setConfirmarRegresarFila] = useState<FilaMatriz | null>(null);
  const [procesandoSalida, setProcesandoSalida] = useState<boolean>(false);

  // Datos de la matriz
  const [datosMatriz, setDatosMatriz] = useState<MatrizRespuesta | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);
  const [refrescando, setRefrescando] = useState<boolean>(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Datos "Por entrar" (estados explícitos cargando | error | ok, sin .catch(() => []))
  const [estadoPorEntrar, setEstadoPorEntrar] = useState<EstadoCargaPorEntrar>('cargando');
  const [errorPorEntrar, setErrorPorEntrar] = useState<string | null>(null);
  const [ordenesPorEntrar, setOrdenesPorEntrar] = useState<OrdenPorEntrar[]>([]);
  // N4: contador de petición para descartar respuestas viejas al cambiar de línea
  const porEntrarReqIdRef = useRef<number>(0);

  // Orden seleccionada para panel de detalle (Bloque 2 paso 3)
  const [ordenSeleccionada, setOrdenSeleccionada] = useState<FilaMatriz | null>(null);
  // Modal nuevo equipo (Bloque 2 paso 4)
  const [modalNuevoEquipoAbierto, setModalNuevoEquipoAbierto] = useState<boolean>(false);
  const [calidadRefreshKey, setCalidadRefreshKey] = useState<number>(0);
  const [generandoPdf, setGenerandoPdf] = useState<boolean>(false);

  const hoy = useMemo(() => obtenerHoyMexico(), []);
  const fechaHoyFormateada = useMemo(() => formatearFechaHoyCompleta(hoy), [hoy]);

  // Cambiar línea en URL
  const cambiarLinea = (nuevaLinea: string) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('linea', nuevaLinea);
        return p;
      },
      { replace: true }
    );
  };

  // Cambiar vista en URL
  const cambiarVista = (nuevaVista: 'matriz' | 'fase' | 'por_entrar') => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('vista', nuevaVista);
        return p;
      },
      { replace: true }
    );
  };

  // Carga de "Por entrar" (independiente, nunca disfraza error como 0; descarta respuestas viejas)
  const cargarPorEntrar = useCallback(
    async (silent: boolean = false) => {
      const reqId = ++porEntrarReqIdRef.current;
      try {
        if (!silent) setEstadoPorEntrar('cargando');
        setErrorPorEntrar(null);
        const res = await fetchPorEntrarProduccion(lineaActiva, session?.access_token);
        if (reqId !== porEntrarReqIdRef.current) return;
        setOrdenesPorEntrar(Array.isArray(res.ordenes) ? res.ordenes : []);
        setEstadoPorEntrar('ok');
      } catch (err: any) {
        if (reqId !== porEntrarReqIdRef.current) return;
        console.error('[TableroProduccionPage] Error al cargar Por entrar:', err);
        setErrorPorEntrar(err?.message || 'Error al consultar equipos por entrar');
        setEstadoPorEntrar('error');
      }
    },
    [lineaActiva, session?.access_token]
  );

  // Carga de datos
  const cargarMatriz = useCallback(
    async (silent: boolean = false) => {
      try {
        if (!silent) setCargando(true);
        else setRefrescando(true);
        setErrorCarga(null);

        const res = await fetchMatrizProduccion(lineaActiva, session?.access_token, { verSalidos });
        setDatosMatriz(res);
      } catch (err: any) {
        console.error('[TableroProduccionPage] Error al cargar matriz:', err);
        setErrorCarga(err.message || 'Error al conectar con el servidor de producción');
        if (silent) {
          toast.error('No se pudo refrescar el tablero', { description: err.message });
        }
      } finally {
        setCargando(false);
        setRefrescando(false);
      }
    },
    [lineaActiva, session?.access_token, verSalidos]
  );

  // Carga al montar o cambiar línea
  useEffect(() => {
    cargarMatriz(false);
    cargarPorEntrar(false);
  }, [cargarMatriz, cargarPorEntrar]);

  // Refresco automático: cada 60s y al recuperar foco en ventana
  useEffect(() => {
    const handleFocus = () => {
      if (!document.hidden) {
        cargarMatriz(true);
        cargarPorEntrar(true);
      }
    };

    window.addEventListener('focus', handleFocus);

    const timer = setInterval(() => {
      if (!document.hidden) {
        cargarMatriz(true);
        cargarPorEntrar(true);
      }
    }, 60000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      clearInterval(timer);
    };
  }, [cargarMatriz, cargarPorEntrar]);

  const handleIngresarProduccion = async (orden: OrdenPorEntrar) => {
    await cambiarEtapaOrden(orden.orden_id, 'en_produccion', session?.access_token);
    notificarAvisosActualizados();
    await Promise.all([cargarMatriz(true), cargarPorEntrar(true)]);
  };

  const handleRegresarPorEntrar = async (ordenId: string) => {
    await cambiarEtapaOrden(ordenId, 'por_entrar', session?.access_token);
    await Promise.all([cargarMatriz(true), cargarPorEntrar(true)]);
  };

  // Flujo "Ya salió": primero consulta avisos de calidad (reutilizando avisosAlLiberar), luego confirmación
  const handleSolicitarSalida = async (fila: FilaMatriz) => {
    try {
      const insps = await calidadApi.listarInspecciones({ orden_trabajo_id: fila.orden_id });
      const mensajes = avisosAlLiberar(insps || []);
      if (mensajes.length > 0) {
        setAvisoCalidadSalida({ fila, mensajes });
        return;
      }
    } catch {
      // No bloqueante: si la consulta de calidad falla, continuar a confirmación
    }
    setConfirmarSalidaFila(fila);
  };

  const ejecutarDeshacerSalida = async (ordenId: string, etiqueta: string) => {
    try {
      await deshacerSalidaOrden(ordenId, session?.access_token);
      toast.success(`${etiqueta} regresó al tablero`);
      await cargarMatriz(true);
    } catch (err: any) {
      toast.error('No se pudo regresar el equipo al tablero', { description: err?.message });
    }
  };

  const handleConfirmarSalida = async () => {
    if (!confirmarSalidaFila || procesandoSalida) return;
    const fila = confirmarSalidaFila;
    setProcesandoSalida(true);
    try {
      await marcarSalidaOrden(fila.orden_id, session?.access_token);
      setConfirmarSalidaFila(null);
      setDatosMatriz((prev) =>
        prev
          ? {
              ...prev,
              filas: prev.filas.filter((f) => f.orden_id !== fila.orden_id),
              resumen: {
                ...prev.resumen,
                en_planta: Math.max(0, (prev.resumen?.en_planta ?? prev.filas.length) - 1),
              },
            }
          : null
      );
      toast.success(`${fila.etiqueta} marcado como entregado`, {
        duration: 8000,
        action: {
          label: 'Deshacer',
          onClick: () => {
            void ejecutarDeshacerSalida(fila.orden_id, fila.etiqueta);
          },
        },
      });
      void cargarMatriz(true);
    } catch (err: any) {
      toast.error('No se pudo marcar la salida', { description: err?.message });
    } finally {
      setProcesandoSalida(false);
    }
  };

  const handleConfirmarRegresarAlTablero = async () => {
    if (!confirmarRegresarFila || procesandoSalida) return;
    const fila = confirmarRegresarFila;
    setProcesandoSalida(true);
    try {
      await deshacerSalidaOrden(fila.orden_id, session?.access_token);
      setConfirmarRegresarFila(null);
      setDatosMatriz((prev) =>
        prev
          ? {
              ...prev,
              filas: prev.filas.filter((f) => f.orden_id !== fila.orden_id),
              resumen: {
                ...prev.resumen,
                en_planta: Math.max(0, (prev.resumen?.en_planta ?? prev.filas.length) - 1),
              },
            }
          : null
      );
      toast.success(`${fila.etiqueta} regresó al tablero`);
      void cargarMatriz(true);
    } catch (err: any) {
      toast.error('No se pudo regresar el equipo al tablero', { description: err?.message });
    } finally {
      setProcesandoSalida(false);
    }
  };

  const handleExportarPdf = async (modo: 'descargar' | 'compartir') => {
    if (verSalidos || !datosMatriz || generandoPdf) return;
    setGenerandoPdf(true);
    try {
      const lineaObj = LINEAS_TABLERO.find((l) => l.clave === lineaActiva);
      const res = await descargarOCompartirPdfTablero(
        {
          lineaClave: lineaActiva,
          lineaNombre: datosMatriz.linea?.nombre || lineaObj?.nombre || lineaActiva,
          fechaIso: hoy,
          empresaNombre: ajustes?.nombre_empresa || ajustes?.empresa || 'Armadora Leolca',
          fases: datosMatriz.fases,
          filas: datosMatriz.filas,
        },
        modo
      );
      if (res === 'compartido') {
        toast.success('Tablero PDF compartido');
      } else {
        toast.success('Tablero PDF descargado');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      console.error('[TableroProduccionPage] Error generando PDF:', err);
      toast.error('No se pudo generar el PDF del tablero', { description: err?.message });
    } finally {
      setGenerandoPdf(false);
    }
  };

  // Sembrar líneas si la base está limpia
  const handleSembrar = async () => {
    try {
      setCargando(true);
      await sembrarTableroProduccion(session?.access_token);
      toast.success('Tablero configurado con 4 líneas y 55 fases');
      await cargarMatriz(false);
    } catch (err: any) {
      toast.error('Error al sembrar líneas', { description: err.message });
      setCargando(false);
    }
  };

  // Actualización de celda de fase con optimismo y rollback
  const handleCambiarFase = async (
    ordenId: string,
    faseId: string,
    cambio: {
      estado: EstadoFase;
      fecha_propuesta?: string | null;
      fecha_fin?: string | null;
      no_aplica?: boolean;
      nota?: string | null;
    }
  ) => {
    if (!datosMatriz) return;

    // 1. Aplicación optimista en memoria
    const { filasActualizadas, filaAnterior } = aplicarCambioOptimistaFase(
      datosMatriz.filas,
      ordenId,
      faseId,
      cambio,
      datosMatriz.fases,
      hoy
    );

    setDatosMatriz((prev) => (prev ? { ...prev, filas: filasActualizadas } : null));

    try {
      // 2. Llamada real al API
      const resp = await actualizarFaseOrden(
        ordenId,
        faseId,
        cambio,
        session?.access_token
      );

      // Sincronizar fecha_inicio y fase guardada desde el servidor
      if (resp?.orden || resp?.fase) {
        setDatosMatriz((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            filas: prev.filas.map((f) => {
              if (f.orden_id !== ordenId) return f;
              const celdasSync = { ...f.celdas };
              if (resp.fase) {
                celdasSync[faseId] = {
                  ...celdasSync[faseId],
                  estado: resp.fase.estado,
                  no_aplica: Boolean(resp.fase.no_aplica),
                  fecha_propuesta: resp.fase.fecha_propuesta ?? null,
                  fecha_fin: resp.fase.fecha_fin ?? null,
                  nota: resp.fase.nota ?? null,
                };
              }
              return {
                ...f,
                fecha_inicio: resp.orden?.fecha_inicio !== undefined ? resp.orden.fecha_inicio : f.fecha_inicio,
                estado: resp.orden?.estado ?? f.estado,
                estado_kanban: resp.orden?.estado_kanban ?? f.estado_kanban,
                celdas: celdasSync,
              };
            }),
          };
        });
      }

      // Si el servidor emitió avisos (e.g. subproceso tina), mostrarlos en toast warning
      if (resp.avisos && resp.avisos.length > 0) {
        for (const aviso of resp.avisos) {
          toast.warning(aviso, { duration: 6000 });
        }
      }
    } catch (err: any) {
      // 3. Rollback en caso de error
      console.error('[TableroProduccionPage] Error al actualizar fase:', err);
      if (filaAnterior) {
        setDatosMatriz((prev) => {
          if (!prev) return null;
          const revertidas = prev.filas.map((f) =>
            f.orden_id === ordenId ? filaAnterior : f
          );
          return { ...prev, filas: revertidas };
        });
      }
      toast.error('Error al actualizar fase', { description: err.message });
    }
  };

  // Guardar planeación (material faltante, compromiso, etc.)
  const handleGuardarPlaneacion = async (
    ordenId: string,
    cambios: {
      fecha_compromiso?: string | null;
      fecha_pedido?: string | null;
      etiqueta?: string | null;
      material_faltante?: string | null;
    }
  ) => {
    if (!datosMatriz) return;

    // Optimista
    const filaPrevia = datosMatriz.filas.find((f) => f.orden_id === ordenId);
    setDatosMatriz((prev) => {
      if (!prev) return null;
      const actualizadas = prev.filas.map((f) =>
        f.orden_id === ordenId ? { ...f, ...cambios } : f
      );
      return { ...prev, filas: actualizadas };
    });

    try {
      await actualizarPlaneacionOrden(ordenId, cambios, session?.access_token);
    } catch (err: any) {
      // Rollback
      if (filaPrevia) {
        setDatosMatriz((prev) => {
          if (!prev) return null;
          const revertidas = prev.filas.map((f) =>
            f.orden_id === ordenId ? filaPrevia : f
          );
          return { ...prev, filas: revertidas };
        });
      }
      toast.error('Error al guardar planeación', { description: err.message });
    }
  };

  // Filas filtradas por chips y buscador de texto
  const filasFiltradas = useMemo(() => {
    if (!datosMatriz) return [];
    return filtrarFilasMatriz(datosMatriz.filas, filtroChip, busqueda);
  }, [datosMatriz, filtroChip, busqueda]);

  const resumen = datosMatriz?.resumen || {
    en_planta: 0,
    atrasados: 0,
    con_material: 0,
    con_pausa: 0,
    wip_por_fase: {},
  };

  // Callback al crear nuevo equipo en planta
  const handleEquipoCreado = async (orden: any) => {
    // Recargar datos actualizados (matriz y por-entrar)
    await Promise.all([cargarMatriz(false), cargarPorEntrar(true)]);
    if (orden?.etapa === 'por_entrar') {
      cambiarVista('por_entrar');
      return;
    }

    // Abrir de inmediato su panel de detalle para capturar notas o fechas
    setOrdenSeleccionada({
      orden_id: orden.id,
      etiqueta: orden.etiqueta || 'Nuevo equipo',
      cliente_nombre: orden.cliente?.nombre || orden.etiqueta || 'Inventario',
      cotizacion_folio: orden.cotizacion?.folio || null,
      modelo: orden.modelo,
      tipo_equipo: orden.tipo_equipo,
      origen: 'manual',
      fecha_compromiso: orden.fecha_compromiso,
      fecha_inicio: orden.fecha_inicio,
      material_faltante: orden.material_faltante,
      estado: orden.estado || 'Pendiente',
      estado_kanban: 'pendiente',
      semaforo: 'en_tiempo',
      avance: { terminadas: 0, total: 12 },
      tina: orden.tipo_equipo === '03' ? { terminadas: 0, total: 10 } : null,
      celdas: {},
    });
  };

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6 min-h-[calc(100vh-80px)] max-w-full">
      {/* 1. CABECERA SUPERIOR */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-border/60">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Tablero de producción
            </h1>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              onClick={() => {
                cargarMatriz(true);
                cargarPorEntrar(true);
              }}
              disabled={refrescando || cargando}
              title="Refrescar tablero"
            >
              <RefreshCw
                className={cn('w-4 h-4', (refrescando || cargando) && 'animate-spin text-primary')}
              />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {fechaHoyFormateada}
          </p>
        </div>

        {/* Buscador y Botón Nuevo Equipo */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Buscar cliente o folio..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-8 h-9 text-xs"
            />
          </div>

          <span
            title={verSalidos ? 'El PDF solo incluye equipos en producción' : undefined}
            className="inline-flex"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleExportarPdf('descargar')}
              disabled={verSalidos || generandoPdf || cargando || !datosMatriz}
              data-testid="tablero-pdf-btn"
              title={verSalidos ? 'El PDF solo incluye equipos en producción' : 'Descargar PDF del tablero'}
              className="h-9 text-xs font-medium"
            >
              <Printer className="w-4 h-4 mr-1.5" />
              {generandoPdf ? 'Generando...' : 'Imprimir / PDF'}
            </Button>
          </span>

          <span
            title={verSalidos ? 'El PDF solo incluye equipos en producción' : undefined}
            className="inline-flex"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleExportarPdf('compartir')}
              disabled={verSalidos || generandoPdf || cargando || !datosMatriz}
              data-testid="tablero-compartir-pdf-btn"
              className="h-9 text-xs font-medium"
              title={
                verSalidos
                  ? 'El PDF solo incluye equipos en producción'
                  : 'Compartir PDF (o descargar si el navegador no soporta compartir archivos)'
              }
            >
              <Share2 className="w-4 h-4 mr-1.5" />
              Compartir
            </Button>
          </span>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setModalNuevoEquipoAbierto(true)}
            className="h-9 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Nuevo equipo en planta
          </Button>
        </div>
      </div>

      {/* 2. BARRA DE CONTROL: PESTAÑAS DE LÍNEA, SELECTOR DE VISTA Y CHIPS */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-wrap">
          {/* Pestañas de Línea */}
          <div className="flex items-center gap-1.5 p-1 bg-muted/50 rounded-lg border border-border/60 overflow-x-auto">
            {LINEAS_TABLERO.map((l) => (
              <button
                key={l.clave}
                type="button"
                onClick={() => cambiarLinea(l.clave)}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0',
                  lineaActiva === l.clave
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-card/50'
                )}
              >
                {l.nombre}
              </button>
            ))}
          </div>

          {/* Selector de vista: Matriz / Por fase / Por entrar */}
          <div className="flex items-center gap-1 p-1 bg-muted/50 rounded-lg border border-border/60 overflow-x-auto">
            <button
              type="button"
              onClick={() => cambiarVista('matriz')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0',
                vistaActiva === 'matriz'
                  ? 'bg-card text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Matriz
            </button>

            <button
              type="button"
              onClick={() => cambiarVista('fase')}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0',
                vistaActiva === 'fase'
                  ? 'bg-card text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Kanban className="w-3.5 h-3.5" />
              Por fase
            </button>

            <button
              type="button"
              onClick={() => cambiarVista('por_entrar')}
              data-testid="tab-por-entrar"
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer shrink-0',
                vistaActiva === 'por_entrar'
                  ? 'bg-card text-foreground shadow-xs font-semibold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Inbox className="w-3.5 h-3.5" />
              Por entrar
              {estadoPorEntrar === 'error' ? (
                <Badge variant="destructive" className="px-1.5 py-0 text-[10px] h-4">
                  !
                </Badge>
              ) : estadoPorEntrar === 'ok' ? (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] h-4">
                  {ordenesPorEntrar.length}
                </Badge>
              ) : null}
            </button>
          </div>
        </div>

        {/* Chips de filtro */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setFiltroChip('todos')}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer',
              filtroChip === 'todos'
                ? 'bg-primary text-primary-foreground border-primary font-semibold'
                : 'bg-card text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
            )}
          >
            Todos
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px] h-4">
              {resumen.en_planta}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setFiltroChip('atrasados')}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer',
              filtroChip === 'atrasados'
                ? 'bg-destructive text-destructive-foreground border-destructive font-semibold'
                : resumen.atrasados > 0
                ? 'bg-destructive/10 text-destructive border-destructive/30 hover:bg-destructive/20'
                : 'bg-card text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
            )}
          >
            <Clock className="w-3 h-3" />
            Atrasados
            <Badge
              variant="secondary"
              className={cn(
                'px-1.5 py-0 text-[10px] h-4',
                resumen.atrasados > 0 && 'bg-destructive/20 text-destructive'
              )}
            >
              {resumen.atrasados}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setFiltroChip('con_material')}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer',
              filtroChip === 'con_material'
                ? 'bg-destructive text-destructive-foreground border-destructive font-semibold'
                : resumen.con_material > 0
                ? 'bg-destructive/10 text-destructive border-destructive/30 hover:bg-destructive/20'
                : 'bg-card text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
            )}
          >
            <PackageX className="w-3 h-3" />
            Con material
            <Badge
              variant="secondary"
              className={cn(
                'px-1.5 py-0 text-[10px] h-4',
                resumen.con_material > 0 && 'bg-destructive/20 text-destructive'
              )}
            >
              {resumen.con_material}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setFiltroChip('con_pausa')}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer',
              filtroChip === 'con_pausa'
                ? 'bg-amber-500 text-white border-amber-500 font-semibold'
                : resumen.con_pausa > 0
                ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                : 'bg-card text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
            )}
          >
            <PauseCircle className="w-3 h-3" />
            Con pausa
            <Badge
              variant="secondary"
              className={cn(
                'px-1.5 py-0 text-[10px] h-4',
                resumen.con_pausa > 0 && 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
              )}
            >
              {resumen.con_pausa}
            </Badge>
          </button>

          {/* Interruptor "Ver salidos" (no se guarda: al recargar vuelve apagado) */}
          <button
            type="button"
            role="switch"
            aria-checked={verSalidos}
            data-testid="toggle-ver-salidos"
            onClick={() => {
              setVerSalidos((v) => !v);
              setFiltroChip('todos');
            }}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 cursor-pointer ml-auto sm:ml-1',
              verSalidos
                ? 'bg-emerald-600 text-white border-emerald-600 font-semibold shadow-xs'
                : 'bg-card text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
            )}
          >
            <Truck className="w-3 h-3" />
            Ver salidos
            <span
              className={cn(
                'inline-block w-2 h-2 rounded-full transition-colors',
                verSalidos ? 'bg-white' : 'bg-muted-foreground/40'
              )}
            />
          </button>
        </div>
      </div>

      {/* 3. CONTENIDO PRINCIPAL */}
      {vistaActiva === 'por_entrar' ? (
        <PorEntrarView
          lineaNombre={LINEAS_TABLERO.find((l) => l.clave === lineaActiva)?.nombre || lineaActiva}
          estado={estadoPorEntrar}
          error={errorPorEntrar}
          ordenes={ordenesPorEntrar}
          busquedaGlobal={busqueda}
          onReintentar={() => cargarPorEntrar(false)}
          onIngresarProduccion={handleIngresarProduccion}
        />
      ) : cargando ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3 bg-card/40 rounded-xl border border-border/50">
          <RefreshCw className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Cargando tablero de producción...</p>
        </div>
      ) : errorCarga ? (
        <div className="p-8 text-center bg-card rounded-xl border border-destructive/30 space-y-3">
          <AlertTriangle className="w-10 h-10 mx-auto text-destructive" />
          <h3 className="text-base font-semibold text-foreground">
            Error al consultar la línea de producción
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">{errorCarga}</p>
          <div className="pt-2 flex justify-center gap-2">
            <Button size="sm" variant="outline" onClick={() => cargarMatriz(false)}>
              Reintentar
            </Button>
            <Button size="sm" variant="default" onClick={handleSembrar}>
              <Database className="w-3.5 h-3.5 mr-1.5" />
              Preparar tablero
            </Button>
          </div>
        </div>
      ) : !datosMatriz || datosMatriz.fases.length === 0 ? (
        <div className="p-12 text-center bg-card rounded-xl border border-border space-y-4">
          <Database className="w-12 h-12 mx-auto text-muted-foreground" />
          <div>
            <h3 className="text-base font-bold text-foreground">Tablero no configurado</h3>
            <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
              No se encontraron líneas de producto ni fases sembradas en la organización.
            </p>
          </div>
          <Button size="sm" variant="default" onClick={handleSembrar}>
            <Database className="w-4 h-4 mr-1.5" />
            Preparar tablero (Sembrar catálogo)
          </Button>
        </div>
      ) : vistaActiva === 'fase' ? (
        <VistaPorFase
          filas={filasFiltradas}
          fases={datosMatriz.fases}
          hoy={hoy}
          onCambiarFase={handleCambiarFase}
          onSeleccionarOrden={(fila) => setOrdenSeleccionada(fila)}
        />
      ) : (
        <MatrizProduccionView
          lineaClave={lineaActiva}
          fases={datosMatriz.fases}
          filas={filasFiltradas}
          resumen={resumen}
          hoy={hoy}
          calidadRefreshKey={calidadRefreshKey}
          verSalidos={verSalidos}
          onMarcarSalida={handleSolicitarSalida}
          onRegresarAlTablero={(fila) => setConfirmarRegresarFila(fila)}
          onCambiarFase={handleCambiarFase}
          onGuardarPlaneacion={handleGuardarPlaneacion}
          onSeleccionarOrden={(fila) => setOrdenSeleccionada(fila)}
        />
      )}

      {/* Panel lateral de detalle del equipo e historial */}
      <OrdenTrabajoDetalleSheet
        fila={ordenSeleccionada}
        open={!!ordenSeleccionada}
        onOpenChange={(abierto) => {
          if (!abierto) setOrdenSeleccionada(null);
        }}
        token={session?.access_token}
        lineaClave={lineaActiva}
        ajustes={ajustes}
        onCalidadActualizada={() => setCalidadRefreshKey((k) => k + 1)}
        onRegresarPorEntrar={handleRegresarPorEntrar}
        onGuardarPlaneacion={handleGuardarPlaneacion}
      />

      {/* Modal para registrar nuevo equipo en planta */}
      <NuevoEquipoModal
        open={modalNuevoEquipoAbierto}
        onOpenChange={setModalNuevoEquipoAbierto}
        lineaDefecto={lineaActiva}
        token={session?.access_token}
        onEquipoCreado={handleEquipoCreado}
      />

      {/* Diálogo no bloqueante de avisos de calidad antes de marcar salida */}
      <Dialog
        open={!!avisoCalidadSalida}
        onOpenChange={(open) => {
          if (!open) setAvisoCalidadSalida(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              Avisos de calidad pendientes
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {avisoCalidadSalida?.fila.etiqueta} tiene observaciones de calidad antes de liberarse:
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-1.5 text-xs text-foreground list-disc pl-5 py-1">
            {(avisoCalidadSalida?.mensajes || []).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAvisoCalidadSalida(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => {
                const fila = avisoCalidadSalida?.fila || null;
                setAvisoCalidadSalida(null);
                if (fila) setConfirmarSalidaFila(fila);
              }}
            >
              Continuar de todos modos
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación: "Ya salió" */}
      <Dialog
        open={!!confirmarSalidaFila}
        onOpenChange={(open) => {
          if (!open && !procesandoSalida) setConfirmarSalidaFila(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Truck className="w-4 h-4 text-emerald-500 shrink-0" />
              Confirmar salida del tablero
            </DialogTitle>
            <DialogDescription className="text-sm text-foreground pt-2">
              {confirmarSalidaFila
                ? `¿Marcar a ${confirmarSalidaFila.etiqueta} como entregado? Dejará de verse en el tablero y en el PDF.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={procesandoSalida}
              onClick={() => setConfirmarSalidaFila(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={procesandoSalida}
              onClick={handleConfirmarSalida}
            >
              {procesandoSalida ? 'Marcando...' : 'Sí, ya salió'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación: "Regresar al tablero" (en vista Ver salidos) */}
      <Dialog
        open={!!confirmarRegresarFila}
        onOpenChange={(open) => {
          if (!open && !procesandoSalida) setConfirmarRegresarFila(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="text-base">Regresar equipo al tablero</DialogTitle>
            <DialogDescription className="text-sm text-foreground pt-2">
              {confirmarRegresarFila
                ? `¿Regresar a ${confirmarRegresarFila.etiqueta} al tablero de producción? Volverá a aparecer como Terminado.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={procesandoSalida}
              onClick={() => setConfirmarRegresarFila(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={procesandoSalida}
              onClick={handleConfirmarRegresarAlTablero}
            >
              {procesandoSalida ? 'Regresando...' : 'Regresar al tablero'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

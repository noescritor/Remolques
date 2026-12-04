import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { pdf } from '@react-pdf/renderer';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CopyPlus,
  DollarSign,
  Factory,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { formatearMoneda } from '../../utils/calculations';
import {
  calcularCotizacionReparacion,
  ETIQUETA_ESTADO_COTIZACION_REP,
  ETIQUETA_ESTATUS_REPARACION,
  redondear2,
  traducirErrorReparaciones,
  TRANSICIONES_ESTADO_COTIZACION_REP,
  TRANSICIONES_ESTATUS_REPARACION,
  type ConceptoReparacionInput,
  type EstadoCotizacionReparacion,
  type EstatusReparacion,
  type ManoObraInput,
  type TipoConceptoReparacion,
} from '../../utils/reparacionesCalc';
import {
  reparacionesApi,
  type ReparacionCotizacionDto,
  type ReparacionDetalleDto,
} from './reparacionesApi';
import { ReparacionCotizacionPDF } from './ReparacionCotizacionPDF';

interface ManoObraRow extends ManoObraInput {
  key: string;
}

interface ConceptoRow extends ConceptoReparacionInput {
  key: string;
}

const makeKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

export function ReparacionDetallePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [estadoCarga, setEstadoCarga] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<ReparacionDetalleDto | null>(null);
  const [operarios, setOperarios] = useState<Array<{ id: string; nombre: string }>>([]);

  // Estado del editor de cotización
  const [cotSeleccionadaId, setCotSeleccionadaId] = useState<string | 'nueva'>('nueva');
  const [utilidadPct, setUtilidadPct] = useState<number>(30);
  const [ivaPct, setIvaPct] = useState<number>(16);
  const [validaHasta, setValidaHasta] = useState<string>('');
  const [notasCot, setNotasCot] = useState<string>('');
  const [manoObra, setManoObra] = useState<ManoObraRow[]>([]);
  const [conceptos, setConceptos] = useState<ConceptoRow[]>([]);
  const [errorCot, setErrorCot] = useState<string | null>(null);
  const [guardandoCot, setGuardandoCot] = useState(false);
  const guardandoCotRef = useRef(false);

  // Cancelación
  const [cancelarOpen, setCancelarOpen] = useState(false);
  const [motivoCancelacion, setMotivoCancelacion] = useState('');
  const [cancelando, setCancelando] = useState(false);

  // Fecha de salida / estatus
  const [fechaSalidaEdit, setFechaSalidaEdit] = useState('');
  const [guardandoResumen, setGuardandoResumen] = useState(false);
  const [enviandoPlanta, setEnviandoPlanta] = useState(false);
  const [generandoPdf, setGenerandoPdf] = useState(false);

  const cargarEnEditor = useCallback((cot: ReparacionCotizacionDto | null) => {
    setErrorCot(null);
    if (!cot) {
      setCotSeleccionadaId('nueva');
      setUtilidadPct(30);
      setIvaPct(16);
      setValidaHasta('');
      setNotasCot('');
      setManoObra([]);
      setConceptos([]);
      return;
    }
    setCotSeleccionadaId(cot.id);
    setUtilidadPct(cot.utilidad_pct);
    setIvaPct(cot.iva_pct);
    setValidaHasta(cot.valida_hasta || '');
    setNotasCot(cot.notas || '');
    setManoObra(
      (cot.mano_obra || []).map((m) => ({
        key: m.id || makeKey(),
        trabajador: m.trabajador || '',
        operario_id: m.operario_id ?? null,
        descripcion: m.descripcion ?? '',
        horas: Number(m.horas),
        tarifa_hora: Number(m.tarifa_hora),
      })),
    );
    setConceptos(
      (cot.conceptos || []).map((c) => ({
        key: c.id || makeKey(),
        tipo: (c.tipo || 'pza') as TipoConceptoReparacion,
        descripcion: c.descripcion || '',
        cantidad: Number(c.cantidad),
        unidad: c.unidad ?? '',
        precio_unitario: Number(c.precio_unitario),
      })),
    );
  }, []);

  const cargarDetalle = useCallback(async (esRefresco = false) => {
    if (!id) return;
    if (!esRefresco) setEstadoCarga('cargando');
    setErrorCarga(null);

    const [detRes, opRes] = await Promise.allSettled([
      reparacionesApi.obtenerDetalle(id),
      reparacionesApi.listarOperariosActivos(),
    ]);

    if (detRes.status === 'fulfilled') {
      const d = detRes.value;
      setDetalle(d);
      setFechaSalidaEdit(d.reparacion.fecha_salida || '');
      cargarEnEditor(d.cotizacion_vigente || d.cotizaciones[0] || null);
      setEstadoCarga('ok');
    } else {
      setErrorCarga(traducirErrorReparaciones(detRes.reason));
      if (!esRefresco) setEstadoCarga('error');
    }

    if (opRes.status === 'fulfilled') {
      setOperarios(opRes.value);
    }
  }, [id, cargarEnEditor]);

  useEffect(() => {
    cargarDetalle(false);
  }, [cargarDetalle]);

  const cotActual = useMemo(() => {
    if (!detalle || cotSeleccionadaId === 'nueva') return null;
    return detalle.cotizaciones.find((c) => c.id === cotSeleccionadaId) || null;
  }, [detalle, cotSeleccionadaId]);

  const esSoloLectura = cotActual?.estado === 'aprobada' || cotActual?.estado === 'cancelada';

  const vistaPrevia = useMemo(() => {
    try {
      const res = calcularCotizacionReparacion(manoObra, conceptos, utilidadPct, ivaPct);
      return { ok: true as const, data: res };
    } catch (e) {
      return { ok: false as const, error: traducirErrorReparaciones(e) };
    }
  }, [manoObra, conceptos, utilidadPct, ivaPct]);

  const handleCambiarEstatus = async (nuevoEstatus: EstatusReparacion) => {
    if (!detalle || guardandoResumen) return;
    if (nuevoEstatus === 'cancelada') {
      setCancelarOpen(true);
      return;
    }
    setGuardandoResumen(true);
    try {
      await reparacionesApi.actualizarReparacion(detalle.reparacion.id, {
        estatus: nuevoEstatus,
        fecha_salida: fechaSalidaEdit || null,
      });
      toast.success(`Estatus actualizado a ${ETIQUETA_ESTATUS_REPARACION[nuevoEstatus]}`);
      await cargarDetalle(true);
    } catch (err) {
      toast.error(traducirErrorReparaciones(err));
    } finally {
      setGuardandoResumen(false);
    }
  };

  const handleGuardarFechaSalida = async () => {
    if (!detalle || guardandoResumen) return;
    setGuardandoResumen(true);
    try {
      await reparacionesApi.actualizarReparacion(detalle.reparacion.id, {
        fecha_salida: fechaSalidaEdit || null,
      });
      toast.success('Fecha de salida actualizada');
      await cargarDetalle(true);
    } catch (err) {
      toast.error(traducirErrorReparaciones(err));
    } finally {
      setGuardandoResumen(false);
    }
  };

  const handleConfirmarCancelar = async () => {
    if (!detalle || cancelando) return;
    if (!motivoCancelacion.trim()) {
      toast.error('El motivo de cancelación es obligatorio.');
      return;
    }
    setCancelando(true);
    try {
      await reparacionesApi.cancelarReparacion(detalle.reparacion.id, motivoCancelacion.trim());
      toast.success(`Reparación ${detalle.reparacion.folio} cancelada`);
      setCancelarOpen(false);
      setMotivoCancelacion('');
      await cargarDetalle(true);
    } catch (err) {
      toast.error(traducirErrorReparaciones(err));
    } finally {
      setCancelando(false);
    }
  };

  const handleGuardarCotizacion = async () => {
    if (!detalle || guardandoCotRef.current || esSoloLectura) return;
    setErrorCot(null);
    if (!vistaPrevia.ok) {
      setErrorCot(vistaPrevia.error);
      return;
    }

    guardandoCotRef.current = true;
    setGuardandoCot(true);
    try {
      const payload = {
        utilidad_pct: utilidadPct,
        iva_pct: ivaPct,
        notas: notasCot.trim() || null,
        valida_hasta: validaHasta || null,
        mano_obra: manoObra.map(({ key: _k, ...rest }) => rest),
        conceptos: conceptos.map(({ key: _k, ...rest }) => rest),
      };

      const saved =
        cotSeleccionadaId === 'nueva'
          ? await reparacionesApi.crearCotizacion(detalle.reparacion.id, payload)
          : await reparacionesApi.actualizarCotizacion(detalle.reparacion.id, cotSeleccionadaId, payload);

      toast.success(`Cotización v${saved.numero} guardada`);
      await cargarDetalle(true);
      setCotSeleccionadaId(saved.id);
    } catch (err) {
      setErrorCot(traducirErrorReparaciones(err));
    } finally {
      guardandoCotRef.current = false;
      setGuardandoCot(false);
    }
  };

  const handleCambiarEstadoCot = async (nuevoEstado: EstadoCotizacionReparacion) => {
    if (!detalle || !cotActual || guardandoCotRef.current) return;
    guardandoCotRef.current = true;
    setGuardandoCot(true);
    setErrorCot(null);
    try {
      await reparacionesApi.cambiarEstadoCotizacion(detalle.reparacion.id, cotActual.id, nuevoEstado);
      toast.success(`Cotización v${cotActual.numero} marcada como ${ETIQUETA_ESTADO_COTIZACION_REP[nuevoEstado]}`);
      await cargarDetalle(true);
    } catch (err) {
      setErrorCot(traducirErrorReparaciones(err));
    } finally {
      guardandoCotRef.current = false;
      setGuardandoCot(false);
    }
  };

  const handleNuevaVersionDesdeActual = () => {
    // Copia mano de obra y conceptos actuales a un nuevo borrador editable
    setCotSeleccionadaId('nueva');
    setErrorCot(null);
    toast.info('Editando nueva versión en borrador. Haz clic en "Guardar versión" para registrarla.');
  };

  const handleDescargarPdf = async () => {
    if (!detalle || !cotActual || generandoPdf) return;
    setGenerandoPdf(true);
    try {
      const blob = await pdf(
        <ReparacionCotizacionPDF detalle={detalle} cotizacion={cotActual} />,
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Cotizacion_${detalle.reparacion.folio}_v${cotActual.numero}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      toast.error(`No se pudo generar el PDF: ${traducirErrorReparaciones(err)}`);
    } finally {
      setGenerandoPdf(false);
    }
  };

  const handleEnviarAPlanta = async () => {
    if (!detalle || enviandoPlanta) return;
    setEnviandoPlanta(true);
    try {
      const primerTrabajo = detalle.equipos[0]?.trabajo || 'Reparación';
      const tipoUnidad = detalle.equipos[0]?.equipo?.tipo || 'Remolque';
      const res = await reparacionesApi.enviarAPlanta({
        cliente_id: detalle.reparacion.cliente_id,
        etiqueta: `${detalle.reparacion.folio} · ${primerTrabajo}`,
        tipo_equipo: tipoUnidad,
        modelo: `Reparación ${tipoUnidad}`,
        fecha_pedido: detalle.reparacion.fecha_entrada,
      });
      const folioOrden = res?.orden?.nomenclatura_id || res?.nomenclatura_id || 'creada';
      toast.success(`Orden manual enviada al tablero de producción (${folioOrden})`);
    } catch (err) {
      toast.error(traducirErrorReparaciones(err));
    } finally {
      setEnviandoPlanta(false);
    }
  };

  if (estadoCarga === 'cargando' && !detalle) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
        Cargando detalle de reparación...
      </div>
    );
  }

  if (estadoCarga === 'error' || !detalle) {
    return (
      <div className="rounded-xl border border-destructive/50 bg-card p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
        <div className="text-sm font-medium text-foreground">No se pudo cargar la reparación</div>
        <p className="text-xs text-muted-foreground">{errorCarga}</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/reparaciones')}>
            Volver
          </Button>
          <Button size="sm" onClick={() => cargarDetalle(false)}>
            Reintentar
          </Button>
        </div>
      </div>
    );
  }

  const { reparacion, cliente, equipos, reparacion_origen } = detalle;
  const transicionesRep = TRANSICIONES_ESTATUS_REPARACION[reparacion.estatus] || [];
  const transicionesCot = cotActual ? TRANSICIONES_ESTADO_COTIZACION_REP[cotActual.estado] || [] : [];

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="ghost" size="sm" onClick={() => navigate('/reparaciones')}>
              <ArrowLeft className="w-4 h-4 mr-1" />
              Reparaciones
            </Button>
            <h1 className="text-2xl font-bold font-mono text-foreground">{reparacion.folio}</h1>
            <Badge variant={reparacion.estatus === 'cancelada' ? 'destructive' : 'default'}>
              {ETIQUETA_ESTATUS_REPARACION[reparacion.estatus] || reparacion.estatus}
            </Badge>
            {reparacion.es_garantia && (
              <Badge variant="secondary" className="flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Garantía
              </Badge>
            )}
            {reparacion.sin_cobro && <Badge variant="outline">No se cobra</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">
            {cliente?.nombre_razon_social || 'Cliente sin nombre'} · Entrada: {reparacion.fecha_entrada}
            {reparacion.fecha_salida ? ` · Salida: ${reparacion.fecha_salida}` : ''}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => cargarDetalle(true)}>
          <RefreshCw className="w-4 h-4 mr-1.5" />
          Actualizar
        </Button>
      </div>

      {errorCarga && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-2.5 flex items-center justify-between text-sm text-destructive">
          <span>{errorCarga}</span>
          <Button size="sm" variant="outline" onClick={() => cargarDetalle(true)}>
            Reintentar
          </Button>
        </div>
      )}

      <Tabs defaultValue="resumen" className="space-y-4">
        <TabsList>
          <TabsTrigger value="resumen" className="flex items-center gap-1.5">
            <Wrench className="w-4 h-4" />
            Resumen
          </TabsTrigger>
          <TabsTrigger value="cotizacion" className="flex items-center gap-1.5">
            <FileText className="w-4 h-4" />
            Cotización ({detalle.cotizaciones.length})
          </TabsTrigger>
          <TabsTrigger value="cobranza" className="flex items-center gap-1.5">
            <DollarSign className="w-4 h-4" />
            Cobranza
          </TabsTrigger>
        </TabsList>

        {/* PESTAÑA RESUMEN */}
        <TabsContent value="resumen" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">Unidades y trabajos</h2>
              <div className="space-y-2.5">
                {equipos.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border bg-background p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-medium text-foreground">
                        {idx + 1}. {item.trabajo}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {item.equipo
                          ? `${item.equipo.tipo}${item.equipo.placas ? ` · Placas ${item.equipo.placas}` : ''}${item.equipo.niv ? ` · NIV ${item.equipo.niv}` : ''}${item.equipo.color ? ` · ${item.equipo.color}` : ''}`
                          : 'Unidad sin datos'}
                      </div>
                    </div>
                    <Badge variant="outline">{item.estatus}</Badge>
                  </div>
                ))}
              </div>

              {reparacion.observacion && (
                <div className="pt-2 border-t border-border">
                  <div className="text-xs text-muted-foreground mb-1">Observación</div>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{reparacion.observacion}</p>
                </div>
              )}

              {reparacion.sin_cobro && reparacion.motivo_sin_cobro && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
                  <strong>Motivo sin cobro:</strong> {reparacion.motivo_sin_cobro}
                </div>
              )}

              {reparacion_origen && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-foreground">
                  <strong>Garantía de reparación previa:</strong>{' '}
                  <button
                    type="button"
                    className="underline font-mono"
                    onClick={() => navigate(`/reparaciones/${reparacion_origen.id}`)}
                  >
                    {reparacion_origen.folio}
                  </button>{' '}
                  ({reparacion_origen.fecha_entrada})
                </div>
              )}

              {reparacion.estatus === 'cancelada' && reparacion.motivo_cancelacion && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  <strong>Cancelada:</strong> {reparacion.motivo_cancelacion}
                </div>
              )}
            </div>

            {/* Acciones y transiciones */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-4">
              <h2 className="text-sm font-semibold text-foreground">Gestión de la orden</h2>

              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Fecha de salida</Label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={fechaSalidaEdit}
                    disabled={reparacion.estatus === 'cancelada'}
                    onChange={(e) => setFechaSalidaEdit(e.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={guardandoResumen || reparacion.estatus === 'cancelada'}
                    onClick={handleGuardarFechaSalida}
                  >
                    Guardar
                  </Button>
                </div>
              </div>

              {transicionesRep.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-border">
                  <Label className="text-xs text-muted-foreground">Cambiar estatus a:</Label>
                  <div className="flex flex-wrap gap-2">
                    {transicionesRep.map((st) => (
                      <Button
                        key={st}
                        size="sm"
                        variant={st === 'cancelada' ? 'destructive' : 'outline'}
                        disabled={guardandoResumen}
                        onClick={() => handleCambiarEstatus(st)}
                      >
                        {st === 'cancelada' && <Ban className="w-3.5 h-3.5 mr-1" />}
                        {ETIQUETA_ESTATUS_REPARACION[st]}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {(reparacion.estatus === 'aprobada' || reparacion.estatus === 'en_proceso') && (
                <div className="pt-2 border-t border-border space-y-2">
                  <Label className="text-xs text-muted-foreground">Tablero de producción (opcional)</Label>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    disabled={enviandoPlanta}
                    onClick={handleEnviarAPlanta}
                  >
                    <Factory className="w-4 h-4 mr-1.5" />
                    {enviandoPlanta ? 'Enviando...' : 'Enviar a planta'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* PESTAÑA COTIZACIÓN */}
        <TabsContent value="cotizacion" className="space-y-4">
          {/* Barra de versiones y acciones */}
          <div className="rounded-xl border border-border bg-card p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Label className="text-xs text-muted-foreground">Versión:</Label>
              <Select
                value={cotSeleccionadaId}
                onValueChange={(v) => {
                  if (v === 'nueva') cargarEnEditor(null);
                  else {
                    const found = detalle.cotizaciones.find((c) => c.id === v) || null;
                    cargarEnEditor(found);
                  }
                }}
              >
                <SelectTrigger className="w-[210px]">
                  <SelectValue placeholder="Versión" />
                </SelectTrigger>
                <SelectContent>
                  {detalle.cotizaciones.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      v{c.numero} · {ETIQUETA_ESTADO_COTIZACION_REP[c.estado]} · {formatearMoneda(c.total)}
                    </SelectItem>
                  ))}
                  <SelectItem value="nueva">+ Nueva versión (borrador)</SelectItem>
                </SelectContent>
              </Select>

              {cotActual && (
                <Badge variant={cotActual.estado === 'aprobada' ? 'default' : 'secondary'}>
                  {ETIQUETA_ESTADO_COTIZACION_REP[cotActual.estado]}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {esSoloLectura && (
                <Button size="sm" variant="outline" onClick={handleNuevaVersionDesdeActual}>
                  <CopyPlus className="w-4 h-4 mr-1.5" />
                  Nueva versión
                </Button>
              )}
              {cotActual && (
                <Button size="sm" variant="outline" disabled={generandoPdf} onClick={handleDescargarPdf}>
                  <Printer className="w-4 h-4 mr-1.5" />
                  {generandoPdf ? 'Generando PDF...' : 'Imprimir / PDF'}
                </Button>
              )}
              {!esSoloLectura && (
                <Button size="sm" disabled={guardandoCot} onClick={handleGuardarCotizacion}>
                  <Save className="w-4 h-4 mr-1.5" />
                  {guardandoCot
                    ? 'Guardando...'
                    : cotSeleccionadaId === 'nueva'
                      ? 'Guardar versión'
                      : 'Guardar cambios'}
                </Button>
              )}
            </div>
          </div>

          {esSoloLectura && (
            <div className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs text-foreground">
              Esta cotización está en estado <strong>{ETIQUETA_ESTADO_COTIZACION_REP[cotActual!.estado]}</strong> y es de solo lectura. Para modificar montos o conceptos, haz clic en <strong>Nueva versión</strong>.
            </div>
          )}

          {errorCot && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-2.5 text-sm text-destructive flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorCot}</span>
            </div>
          )}

          {/* Transiciones de estado de cotización */}
          {cotActual && transicionesCot.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Cambiar estado de v{cotActual.numero}:</span>
              {transicionesCot.map((st) => (
                <Button
                  key={st}
                  size="sm"
                  variant={st === 'aprobada' ? 'default' : st === 'cancelada' ? 'destructive' : 'outline'}
                  disabled={guardandoCot}
                  onClick={() => handleCambiarEstadoCot(st)}
                >
                  {ETIQUETA_ESTADO_COTIZACION_REP[st]}
                </Button>
              ))}
            </div>
          )}

          {/* Mano de obra */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Mano de obra (por trabajador)</h3>
              {!esSoloLectura && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setManoObra((prev) => [
                      ...prev,
                      { key: makeKey(), trabajador: '', operario_id: null, descripcion: '', horas: 1, tarifa_hora: 0 },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Agregar trabajador
                </Button>
              )}
            </div>

            <datalist id="operarios-activos-sugeridos">
              {operarios.map((op) => (
                <option key={op.id} value={op.nombre} />
              ))}
            </datalist>

            {manoObra.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sin renglones de mano de obra.</p>
            ) : (
              <div className="space-y-2">
                {manoObra.map((row, idx) => {
                  const imp = redondear2((Number(row.horas) || 0) * (Number(row.tarifa_hora) || 0));
                  return (
                    <div key={row.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4">
                        <Input
                          list="operarios-activos-sugeridos"
                          disabled={esSoloLectura}
                          value={row.trabajador || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const match = operarios.find((o) => o.nombre === val);
                            setManoObra((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, trabajador: val, operario_id: match?.id ?? null } : x,
                              ),
                            );
                          }}
                          placeholder="Trabajador *"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <Input
                          disabled={esSoloLectura}
                          value={row.descripcion || ''}
                          onChange={(e) =>
                            setManoObra((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)),
                            )
                          }
                          placeholder="Descripción (opcional)"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <Input
                          type="number"
                          step="0.5"
                          min="0.1"
                          disabled={esSoloLectura}
                          value={row.horas}
                          onChange={(e) =>
                            setManoObra((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, horas: parseFloat(e.target.value) || 0 } : x)),
                            )
                          }
                          placeholder="Hrs"
                          className="text-right font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={esSoloLectura}
                          value={row.tarifa_hora}
                          onChange={(e) =>
                            setManoObra((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, tarifa_hora: parseFloat(e.target.value) || 0 } : x,
                              ),
                            )
                          }
                          placeholder="Tarifa/hr"
                          className="text-right font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1 text-right font-mono text-xs font-semibold text-foreground">
                        {formatearMoneda(imp)}
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {!esSoloLectura && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setManoObra((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Materiales y servicios */}
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Materiales y servicios</h3>
              {!esSoloLectura && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setConceptos((prev) => [
                      ...prev,
                      { key: makeKey(), tipo: 'pza', descripcion: '', cantidad: 1, unidad: 'PZA', precio_unitario: 0 },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Agregar concepto
                </Button>
              )}
            </div>

            {conceptos.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sin materiales ni servicios capturados.</p>
            ) : (
              <div className="space-y-2">
                {conceptos.map((row, idx) => {
                  const imp = redondear2((Number(row.cantidad) || 0) * (Number(row.precio_unitario) || 0));
                  return (
                    <div key={row.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-2">
                        <Select
                          disabled={esSoloLectura}
                          value={String(row.tipo || 'pza')}
                          onValueChange={(v) =>
                            setConceptos((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, tipo: v as TipoConceptoReparacion } : x)),
                            )
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pza">PZA (Material)</SelectItem>
                            <SelectItem value="serv">SERV (Servicio)</SelectItem>
                            <SelectItem value="litro">LITRO</SelectItem>
                            <SelectItem value="metro">METRO</SelectItem>
                            <SelectItem value="otro">OTRO</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="sm:col-span-5">
                        <Input
                          disabled={esSoloLectura}
                          value={row.descripcion || ''}
                          onChange={(e) =>
                            setConceptos((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)),
                            )
                          }
                          placeholder="Descripción del material o servicio *"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <Input
                          type="number"
                          step="0.25"
                          min="0.01"
                          disabled={esSoloLectura}
                          value={row.cantidad}
                          onChange={(e) =>
                            setConceptos((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, cantidad: parseFloat(e.target.value) || 0 } : x)),
                            )
                          }
                          placeholder="Cant."
                          className="text-right font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={esSoloLectura}
                          value={row.precio_unitario}
                          onChange={(e) =>
                            setConceptos((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, precio_unitario: parseFloat(e.target.value) || 0 } : x,
                              ),
                            )
                          }
                          placeholder="P. Unit."
                          className="text-right font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1 text-right font-mono text-xs font-semibold text-foreground">
                        {formatearMoneda(imp)}
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {!esSoloLectura && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setConceptos((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Parámetros y vista previa en vivo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground">Utilidad (%)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    disabled={esSoloLectura}
                    value={utilidadPct}
                    onChange={(e) => setUtilidadPct(parseFloat(e.target.value) || 0)}
                    className="font-mono text-right"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">IVA (%)</Label>
                  <Input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    disabled={esSoloLectura}
                    value={ivaPct}
                    onChange={(e) => setIvaPct(parseFloat(e.target.value) || 0)}
                    className="font-mono text-right"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">Válida hasta</Label>
                  <Input
                    type="date"
                    disabled={esSoloLectura}
                    value={validaHasta}
                    onChange={(e) => setValidaHasta(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground">Notas de la cotización</Label>
                <Textarea
                  disabled={esSoloLectura}
                  value={notasCot}
                  onChange={(e) => setNotasCot(e.target.value)}
                  rows={2}
                  placeholder="Condiciones, tiempos estimados..."
                />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-2 text-sm">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                Resumen en vivo
              </h3>
              {vistaPrevia.ok ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Mano de obra:</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.subtotal_mano_obra)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Materiales:</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.subtotal_materiales)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Servicios:</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.subtotal_servicios)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Utilidad ({utilidadPct}%):</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.utilidad)}</span>
                  </div>
                  <div className="flex justify-between font-medium pt-1 border-t border-border">
                    <span className="text-foreground">Subtotal:</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">IVA ({ivaPct}%):</span>
                    <span className="font-mono text-foreground">{formatearMoneda(vistaPrevia.data.iva)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold pt-2 border-t border-border">
                    <span className="text-foreground">Total:</span>
                    <span className="font-mono text-primary">{formatearMoneda(vistaPrevia.data.total)}</span>
                  </div>
                </>
              ) : (
                <div className="text-xs text-destructive">{vistaPrevia.error}</div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* PESTAÑA COBRANZA (D2) */}
        <TabsContent value="cobranza">
          <div className="rounded-xl border border-border bg-card p-8 text-center space-y-2">
            <DollarSign className="w-8 h-8 text-muted-foreground mx-auto" />
            <h3 className="text-base font-semibold text-foreground">Cobranza de reparaciones</h3>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              El registro de cobros, abonos y comprobantes de reparaciones llega con el bloque D2.
            </p>
          </div>
        </TabsContent>
      </Tabs>

      {/* Modal de cancelación */}
      <Dialog open={cancelarOpen} onOpenChange={(v) => !cancelando && setCancelarOpen(v)}>
        <DialogContent className="bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">Cancelar reparación {reparacion.folio}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-foreground">Motivo de cancelación *</Label>
            <Textarea
              value={motivoCancelacion}
              onChange={(e) => setMotivoCancelacion(e.target.value)}
              rows={3}
              placeholder="Indica por qué se cancela esta reparación..."
            />
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={cancelando} onClick={() => setCancelarOpen(false)}>
              Cerrar
            </Button>
            <Button variant="destructive" disabled={cancelando} onClick={handleConfirmarCancelar}>
              {cancelando ? 'Cancelando...' : 'Confirmar cancelación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

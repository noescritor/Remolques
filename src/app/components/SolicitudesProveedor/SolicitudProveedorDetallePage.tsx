import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import {
  ArrowLeft,
  FileText,
  MessageSquare,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Link2,
  ShoppingCart,
  Copy,
  Send,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { Proveedor } from '../../types';
import {
  solicitudesProveedorApi,
  SolicitudDetalleDto,
  SolicitudInvitadoDto,
  ComparativoRespuestaDto,
  SugerenciaProveedorDto,
  ProductoCatalogoItem,
} from '../../utils/solicitudesProveedorApi';
import {
  construirDatosPdfSolicitud,
  construirMensajeWhatsAppSolicitud,
  construirUrlWhatsAppSolicitud,
  normalizarTelefonoWhatsAppMx,
} from '../../utils/solicitudesProveedorUtils';
import { descargarPdfSolicitudProveedor } from './SolicitudProveedorPDF';
import { BuscadorProductoCatalogo } from './BuscadorProductoCatalogo';

interface SolicitudProveedorDetallePageProps {
  proveedores: Proveedor[];
}

function fmtMoney(n: number | null | undefined, moneda = 'MXN'): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return `${moneda === 'USD' ? 'US$' : '$'}${Number(n).toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SolicitudProveedorDetallePage({ proveedores }: SolicitudProveedorDetallePageProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'partidas' | 'proveedores' | 'comparativo'>('partidas');
  const [detalle, setDetalle] = useState<SolicitudDetalleDto | null>(null);
  const [comparativo, setComparativo] = useState<ComparativoRespuestaDto | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Edición de partidas
  const [partidasEdit, setPartidasEdit] = useState<SolicitudDetalleDto['partidas']>([]);
  const [guardandoPartidas, setGuardandoPartidas] = useState(false);

  // Modal Invitar proveedores
  const [modalInvitar, setModalInvitar] = useState(false);
  const [sugerencias, setSugerencias] = useState<SugerenciaProveedorDto[]>([]);
  const [cargandoSug, setCargandoSug] = useState(false);
  const [busqProv, setBusqProv] = useState('');
  const [seleccionProvs, setSeleccionProvs] = useState<Set<string>>(new Set());
  const [invitando, setInvitando] = useState(false);

  // Modal Vista previa WhatsApp (útil para copiar o revisar sin abrir WhatsApp)
  const [waPreview, setWaPreview] = useState<{ invitado: SolicitudInvitadoDto; mensaje: string; url: string | null } | null>(null);

  // Modal Capturar respuesta
  const [invCapturando, setInvCapturando] = useState<SolicitudInvitadoDto | null>(null);
  const [respForm, setRespForm] = useState<{
    dias_entrega: string;
    vigencia_hasta: string;
    moneda: 'MXN' | 'USD';
    condiciones_pago: string;
    notas: string;
    precios: Record<string, { precio_unitario: string; no_lo_maneja: boolean; clave_proveedor: string }>;
  }>({
    dias_entrega: '',
    vigencia_hasta: '',
    moneda: 'MXN',
    condiciones_pago: '',
    notas: '',
    precios: {},
  });
  const [guardandoResp, setGuardandoResp] = useState(false);

  // Modal Ligar a producto (en comparativo)
  const [partidaLigando, setPartidaLigando] = useState<string | null>(null);

  // Modal Confirmación generar compras + resultado
  const [modalConfirmarCompras, setModalConfirmarCompras] = useState(false);
  const [generandoCompras, setGenerandoCompras] = useState(false);
  const [comprasGeneradas, setComprasGeneradas] = useState<Array<{ compra_id: string; folio: string; proveedor_id: string; total: number }> | null>(null);

  const cargarTodo = useCallback(async () => {
    if (!id) return;
    setCargando(true);
    setErrorCarga(null);
    try {
      const [det, comp] = await Promise.all([
        solicitudesProveedorApi.obtener(id),
        solicitudesProveedorApi.obtenerComparativo(id),
      ]);
      setDetalle(det);
      setPartidasEdit(det.partidas || []);
      setComparativo(comp);
    } catch (err: any) {
      setErrorCarga(err?.message || 'No se pudo cargar la solicitud.');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const esEditable = detalle && (detalle.estado === 'Borrador' || detalle.estado === 'Enviada');

  // Guardar partidas editadas
  const handleGuardarPartidas = async () => {
    if (!detalle) return;
    setGuardandoPartidas(true);
    try {
      const act = await solicitudesProveedorApi.actualizar(detalle.id, {
        partidas: partidasEdit.map((p) => ({
          id: p.id.startsWith('tmp-') ? undefined : p.id,
          producto_id: p.producto_id,
          descripcion: p.descripcion,
          cantidad: Number(p.cantidad),
          unidad: p.unidad,
          nota: p.nota,
        })),
      });
      setDetalle(act);
      setPartidasEdit(act.partidas || []);
      const comp = await solicitudesProveedorApi.obtenerComparativo(detalle.id);
      setComparativo(comp);
      toast.success('Partidas guardadas');
    } catch (err: any) {
      toast.error('No se pudieron guardar las partidas', { description: err?.message });
    } finally {
      setGuardandoPartidas(false);
    }
  };

  // Abrir modal Invitar proveedores y cargar sugerencias de la primera partida
  const abrirModalInvitar = async () => {
    if (!detalle) return;
    setModalInvitar(true);
    setSeleccionProvs(new Set());
    setBusqProv('');
    setCargandoSug(true);
    try {
      const primera = detalle.partidas[0];
      if (primera) {
        const sugs = await solicitudesProveedorApi.sugerencias({
          producto_id: primera.producto_id || undefined,
          texto: primera.descripcion,
        });
        setSugerencias(sugs);
      } else {
        setSugerencias([]);
      }
    } catch {
      setSugerencias([]);
    } finally {
      setCargandoSug(false);
    }
  };

  const yaInvitadosIds = useMemo(
    () => new Set((detalle?.invitados || []).map((i) => i.proveedor_id)),
    [detalle?.invitados],
  );

  const proveedoresDisponibles = useMemo(() => {
    const q = busqProv.trim().toLowerCase();
    return (proveedores || [])
      .filter((p) => p.activo !== false && !yaInvitadosIds.has(p.id))
      .filter((p) => !q || p.nombre.toLowerCase().includes(q) || (p.contacto || '').toLowerCase().includes(q));
  }, [proveedores, yaInvitadosIds, busqProv]);

  const handleConfirmarInvitar = async () => {
    if (!detalle || seleccionProvs.size === 0) return;
    setInvitando(true);
    try {
      await solicitudesProveedorApi.agregarInvitados(detalle.id, Array.from(seleccionProvs));
      toast.success(`${seleccionProvs.size} proveedor(es) invitado(s)`);
      setModalInvitar(false);
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudieron invitar los proveedores', { description: err?.message });
    } finally {
      setInvitando(false);
    }
  };

  const handleDescargarPdf = async (inv: SolicitudInvitadoDto) => {
    if (!detalle) return;
    try {
      const datosPdf = construirDatosPdfSolicitud(detalle, inv);
      await descargarPdfSolicitudProveedor(datosPdf);
      toast.success(`PDF descargado para ${datosPdf.proveedor_nombre}`);
    } catch (err: any) {
      toast.error('No se pudo generar el PDF', { description: err?.message });
    }
  };

  const handleEnviarWhatsApp = async (inv: SolicitudInvitadoDto) => {
    if (!detalle) return;
    const url = construirUrlWhatsAppSolicitud(inv.proveedor?.telefono, {
      folio: detalle.folio,
      fecha_limite: detalle.fecha_limite,
      proveedor_nombre: inv.proveedor?.nombre,
      partidas: detalle.partidas,
    });
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
    try {
      await solicitudesProveedorApi.marcarEnviada(detalle.id, inv.id);
      await cargarTodo();
    } catch {
      // no bloquear
    }
  };

  const abrirCapturarRespuesta = (inv: SolicitudInvitadoDto) => {
    if (!detalle) return;
    const preciosInit: typeof respForm.precios = {};
    for (const part of detalle.partidas) {
      const ex = detalle.precios.find((pr) => pr.invitado_id === inv.id && pr.partida_id === part.id);
      preciosInit[part.id] = {
        precio_unitario: ex && ex.precio_unitario !== null ? String(ex.precio_unitario) : '',
        no_lo_maneja: Boolean(ex?.no_lo_maneja),
        clave_proveedor: ex?.clave_proveedor || '',
      };
    }
    setRespForm({
      dias_entrega: inv.dias_entrega !== null && inv.dias_entrega !== undefined ? String(inv.dias_entrega) : '',
      vigencia_hasta: inv.vigencia_hasta || '',
      moneda: inv.moneda || 'MXN',
      condiciones_pago: inv.condiciones_pago || inv.proveedor?.condiciones_pago || '',
      notas: inv.notas || '',
      precios: preciosInit,
    });
    setInvCapturando(inv);
  };

  const handleGuardarRespuesta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detalle || !invCapturando) return;
    const preciosPayload = detalle.partidas.map((part) => {
      const row = respForm.precios[part.id] || { precio_unitario: '', no_lo_maneja: false, clave_proveedor: '' };
      return {
        partida_id: part.id,
        precio_unitario: row.no_lo_maneja ? null : Number(row.precio_unitario),
        no_lo_maneja: row.no_lo_maneja,
        clave_proveedor: row.clave_proveedor.trim() || null,
      };
    });
    if (preciosPayload.some((p) => !p.no_lo_maneja && (p.precio_unitario === null || !Number.isFinite(p.precio_unitario) || p.precio_unitario < 0))) {
      toast.error('Captura el precio unitario o marca "No lo maneja" en cada partida');
      return;
    }

    setGuardandoResp(true);
    try {
      await solicitudesProveedorApi.capturarRespuesta(detalle.id, invCapturando.id, {
        dias_entrega: respForm.dias_entrega !== '' ? Number(respForm.dias_entrega) : null,
        vigencia_hasta: respForm.vigencia_hasta || null,
        moneda: respForm.moneda,
        condiciones_pago: respForm.condiciones_pago.trim() || null,
        notas: respForm.notas.trim() || null,
        precios: preciosPayload,
      });
      toast.success('Respuesta guardada');
      setInvCapturando(null);
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudo guardar la respuesta', { description: err?.message });
    } finally {
      setGuardandoResp(false);
    }
  };

  const handleMarcarNoCotizo = async (inv: SolicitudInvitadoDto) => {
    if (!detalle) return;
    try {
      await solicitudesProveedorApi.marcarNoCotizo(detalle.id, inv.id);
      toast.success(`${inv.proveedor?.nombre || 'Proveedor'} marcado como "No cotizó"`);
      await cargarTodo();
    } catch (err: any) {
      toast.error('Error al actualizar estado', { description: err?.message });
    }
  };

  const handleElegirGanador = async (partidaId: string, invitadoId: string | null) => {
    if (!detalle) return;
    try {
      await solicitudesProveedorApi.guardarGanadores(detalle.id, [{ partida_id: partidaId, invitado_id: invitadoId }]);
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudo asignar el ganador', { description: err?.message });
    }
  };

  const handleTodoAProveedor = async (invitadoId: string) => {
    if (!detalle || !comparativo) return;
    const asignaciones = comparativo.partidas
      .filter((p) => !p.compra_id)
      .filter((p) => {
        const pr = p.precios[invitadoId];
        return pr && !pr.no_lo_maneja && pr.precio_unitario !== null;
      })
      .map((p) => ({ partida_id: p.partida_id, invitado_id: invitadoId }));
    if (asignaciones.length === 0) {
      toast.error('Este proveedor no tiene precios disponibles en partidas pendientes');
      return;
    }
    try {
      await solicitudesProveedorApi.guardarGanadores(detalle.id, asignaciones);
      toast.success('Proveedor seleccionado en todas sus partidas cotizadas');
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudieron asignar ganadores', { description: err?.message });
    }
  };

  const handleLigarProducto = async (partidaId: string, prod: ProductoCatalogoItem) => {
    if (!detalle) return;
    try {
      await solicitudesProveedorApi.actualizar(detalle.id, {
        partidas: detalle.partidas.map((p) => ({
          id: p.id,
          producto_id: p.id === partidaId ? prod.id : p.producto_id,
          descripcion: p.descripcion,
          cantidad: p.cantidad,
          unidad: p.unidad || prod.unidad,
          nota: p.nota,
        })),
      });
      setPartidaLigando(null);
      toast.success(`Partida ligada a "${prod.nombre}"`);
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudo ligar el producto', { description: err?.message });
    }
  };

  // Resumen previo para generar órdenes de compra
  const resumenComprasPendientes = useMemo(() => {
    if (!comparativo) return { grupos: [], haySinProducto: false, hayUsd: false, totalPartidas: 0 };
    const pendientes = comparativo.partidas.filter((p) => p.ganador_invitado_id && !p.compra_id);
    const haySinProducto = pendientes.some((p) => !p.producto_id);
    const invMap = new Map(comparativo.invitados.map((i) => [i.id, i]));
    let hayUsd = false;
    const porProv = new Map<string, { proveedor_id: string; proveedor_nombre: string; partidas: number; total: number; moneda: string }>();

    for (const p of pendientes) {
      const inv = invMap.get(p.ganador_invitado_id!);
      if (!inv) continue;
      if (inv.moneda === 'USD') hayUsd = true;
      const pr = p.precios[inv.id];
      const sub = pr && pr.precio_unitario !== null ? pr.precio_unitario * p.cantidad : 0;
      const cur = porProv.get(inv.proveedor_id) || {
        proveedor_id: inv.proveedor_id,
        proveedor_nombre: inv.proveedor_nombre,
        partidas: 0,
        total: 0,
        moneda: inv.moneda,
      };
      cur.partidas += 1;
      cur.total = Math.round((cur.total + sub) * 100) / 100;
      porProv.set(inv.proveedor_id, cur);
    }

    return {
      grupos: Array.from(porProv.values()),
      haySinProducto,
      hayUsd,
      totalPartidas: pendientes.length,
    };
  }, [comparativo]);

  const handleGenerarCompras = async () => {
    if (!detalle || generandoCompras) return;
    setGenerandoCompras(true);
    try {
      const res = await solicitudesProveedorApi.generarCompras(detalle.id);
      setModalConfirmarCompras(false);
      setComprasGeneradas(res.compras || []);
      toast.success(`Se generaron ${res.compras?.length || 0} orden(es) de compra`);
      await cargarTodo();
    } catch (err: any) {
      toast.error('No se pudieron generar las compras', { description: err?.message });
    } finally {
      setGenerandoCompras(false);
    }
  };

  if (cargando) {
    return <div className="p-8 text-center text-sm text-muted-foreground">Cargando solicitud...</div>;
  }
  if (errorCarga || !detalle) {
    return (
      <div className="p-6 space-y-3">
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {errorCarga || 'Solicitud no encontrada.'}
        </div>
        <Button variant="outline" size="sm" onClick={() => navigate('/solicitudes-proveedor')}>
          <ArrowLeft className="w-4 h-4 mr-1.5" /> Volver
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 p-4 md:p-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => navigate('/solicitudes-proveedor')}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-xl font-bold font-mono text-foreground">{detalle.folio}</h1>
            <Badge variant={detalle.estado === 'Cerrada' ? 'default' : detalle.estado === 'Cancelada' ? 'destructive' : 'secondary'}>
              {detalle.estado}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground pl-10">
            Fecha: <span className="font-mono">{detalle.fecha}</span> · Fecha límite:{' '}
            <span className="font-mono">{detalle.fecha_limite || '—'}</span>
            {detalle.notas ? ` · ${detalle.notas}` : ''}
          </p>
        </div>

        {esEditable && !detalle.partidas.some((p) => p.compra_id) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="text-destructive border-destructive/30 hover:bg-destructive/10"
            onClick={async () => {
              if (!window.confirm(`¿Cancelar la solicitud ${detalle.folio}?`)) return;
              try {
                await solicitudesProveedorApi.cancelar(detalle.id);
                toast.success('Solicitud cancelada');
                await cargarTodo();
              } catch (err: any) {
                toast.error('No se pudo cancelar', { description: err?.message });
              }
            }}
          >
            <XCircle className="w-4 h-4 mr-1.5" />
            Cancelar solicitud
          </Button>
        )}
      </div>

      {/* Pestañas: Partidas / Proveedores / Comparativo */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="space-y-4">
        <TabsList>
          <TabsTrigger value="partidas">Partidas ({detalle.partidas.length})</TabsTrigger>
          <TabsTrigger value="proveedores">Proveedores ({detalle.invitados.length})</TabsTrigger>
          <TabsTrigger value="comparativo">Comparativo</TabsTrigger>
        </TabsList>

        {/* TAB 1: PARTIDAS */}
        <TabsContent value="partidas" className="space-y-4">
          {esEditable && (
            <Card className="bg-card border-border/60">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-xs uppercase text-muted-foreground">Agregar pieza</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <BuscadorProductoCatalogo
                  onSeleccionarProducto={(prod) =>
                    setPartidasEdit((prev) => [
                      ...prev,
                      {
                        id: `tmp-${Date.now()}`,
                        solicitud_id: detalle.id,
                        producto_id: prod.id,
                        descripcion: prod.nombre,
                        cantidad: 1,
                        unidad: prod.unidad || 'pza',
                        nota: null,
                        orden: prev.length + 1,
                        ganador_invitado_id: null,
                        compra_id: null,
                        producto: prod,
                      },
                    ])
                  }
                  onTextoLibre={(desc) =>
                    setPartidasEdit((prev) => [
                      ...prev,
                      {
                        id: `tmp-${Date.now()}`,
                        solicitud_id: detalle.id,
                        producto_id: null,
                        descripcion: desc,
                        cantidad: 1,
                        unidad: 'pza',
                        nota: null,
                        orden: prev.length + 1,
                        ganador_invitado_id: null,
                        compra_id: null,
                        producto: null,
                      },
                    ])
                  }
                />
              </CardContent>
            </Card>
          )}

          <Card className="bg-card border-border/60 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                    <th className="py-2.5 px-3 w-10">#</th>
                    <th className="py-2.5 px-3">Clave</th>
                    <th className="py-2.5 px-3">Descripción</th>
                    <th className="py-2.5 px-3 w-24 text-center">Cantidad</th>
                    <th className="py-2.5 px-3 w-24">Unidad</th>
                    <th className="py-2.5 px-3">Nota</th>
                    <th className="py-2.5 px-3 w-24 text-center">Estado</th>
                    {esEditable && <th className="py-2.5 px-3 w-10"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {partidasEdit.map((p, idx) => {
                    const bloqueada = Boolean(p.compra_id) || !esEditable;
                    return (
                      <tr key={p.id}>
                        <td className="py-2 px-3 font-mono text-muted-foreground">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono text-muted-foreground">
                          {p.producto?.clave_contpaqi || '—'}
                        </td>
                        <td className="py-2 px-3">
                          {bloqueada ? (
                            <span className="text-foreground font-medium">{p.descripcion}</span>
                          ) : (
                            <Input
                              value={p.descripcion}
                              onChange={(e) =>
                                setPartidasEdit((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)),
                                )
                              }
                              className="h-7 text-xs bg-background"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {bloqueada ? (
                            <span className="font-mono block text-center">{p.cantidad}</span>
                          ) : (
                            <Input
                              type="number"
                              step="any"
                              min="0.01"
                              value={p.cantidad}
                              onChange={(e) =>
                                setPartidasEdit((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, cantidad: Number(e.target.value) } : x)),
                                )
                              }
                              className="h-7 text-xs font-mono text-center bg-background"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {bloqueada ? (
                            <span className="font-mono">{p.unidad || 'pza'}</span>
                          ) : (
                            <Input
                              value={p.unidad || ''}
                              onChange={(e) =>
                                setPartidasEdit((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, unidad: e.target.value } : x)),
                                )
                              }
                              className="h-7 text-xs bg-background"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {bloqueada ? (
                            <span className="text-muted-foreground">{p.nota || '—'}</span>
                          ) : (
                            <Input
                              value={p.nota || ''}
                              onChange={(e) =>
                                setPartidasEdit((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, nota: e.target.value } : x)),
                                )
                              }
                              className="h-7 text-xs bg-background"
                            />
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {p.compra_id ? (
                            <Badge variant="default" className="text-[10px]">Comprada</Badge>
                          ) : !p.producto_id ? (
                            <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40">
                              Sin catálogo
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[10px]">Pendiente</Badge>
                          )}
                        </td>
                        {esEditable && (
                          <td className="py-2 px-3 text-center">
                            {!p.compra_id && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                onClick={() => setPartidasEdit((prev) => prev.filter((_, i) => i !== idx))}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {esEditable && (
              <div className="p-3 border-t border-border/50 flex justify-end">
                <Button type="button" size="sm" onClick={handleGuardarPartidas} disabled={guardandoPartidas}>
                  {guardandoPartidas ? 'Guardando...' : 'Guardar cambios de partidas'}
                </Button>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* TAB 2: PROVEEDORES */}
        <TabsContent value="proveedores" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              Envía la solicitud por PDF o WhatsApp y captura las cotizaciones recibidas.
            </p>
            {esEditable && (
              <Button type="button" size="sm" onClick={abrirModalInvitar} data-testid="btn-invitar-proveedores">
                <UserPlus className="w-4 h-4 mr-1.5" />
                Invitar proveedores
              </Button>
            )}
          </div>

          {detalle.invitados.length === 0 ? (
            <Card className="bg-card border-border/60 p-8 text-center text-xs text-muted-foreground">
              Aún no hay proveedores invitados. Haz clic en &quot;Invitar proveedores&quot; para comenzar.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {detalle.invitados.map((inv) => {
                const telValido = Boolean(normalizarTelefonoWhatsAppMx(inv.proveedor?.telefono));
                const msgWa = construirMensajeWhatsAppSolicitud({
                  folio: detalle.folio,
                  fecha_limite: detalle.fecha_limite,
                  proveedor_nombre: inv.proveedor?.nombre,
                  partidas: detalle.partidas,
                });
                const urlWa = construirUrlWhatsAppSolicitud(inv.proveedor?.telefono, {
                  folio: detalle.folio,
                  fecha_limite: detalle.fecha_limite,
                  proveedor_nombre: inv.proveedor?.nombre,
                  partidas: detalle.partidas,
                });
                return (
                  <Card key={inv.id} className="bg-card border-border/60">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-sm text-foreground">
                            {inv.proveedor?.nombre || 'Proveedor'}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {inv.proveedor?.contacto ? `Contacto: ${inv.proveedor.contacto}` : 'Sin contacto'} ·{' '}
                            {inv.proveedor?.telefono || 'Sin teléfono'}
                          </div>
                        </div>
                        <Badge
                          variant={
                            inv.estado === 'Respondió'
                              ? 'default'
                              : inv.estado === 'No cotizó'
                              ? 'destructive'
                              : 'secondary'
                          }
                        >
                          {inv.estado}
                        </Badge>
                      </div>

                      {inv.estado === 'Respondió' && (
                        <div className="text-xs text-muted-foreground bg-muted/40 rounded-md p-2 flex flex-wrap gap-3">
                          <span>Moneda: <strong className="text-foreground font-mono">{inv.moneda}</strong></span>
                          <span>Entrega: <strong className="text-foreground font-mono">{inv.dias_entrega ?? '—'} días</strong></span>
                          {inv.vigencia_hasta && <span>Vigencia: <strong className="text-foreground font-mono">{inv.vigencia_hasta}</strong></span>}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => handleDescargarPdf(inv)}>
                          <FileText className="w-3.5 h-3.5 mr-1.5" />
                          PDF
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          disabled={!telValido}
                          title={!telValido ? 'Proveedor sin teléfono válido' : 'Enviar solicitud por WhatsApp'}
                          onClick={() => handleEnviarWhatsApp(inv)}
                        >
                          <Send className="w-3.5 h-3.5 mr-1.5" />
                          {telValido ? 'WhatsApp' : 'Proveedor sin teléfono válido'}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setWaPreview({ invitado: inv, mensaje: msgWa, url: urlWa })}
                          data-testid={`btn-ver-wa-${inv.id}`}
                        >
                          <MessageSquare className="w-3.5 h-3.5 mr-1" />
                          Ver mensaje
                        </Button>

                        {esEditable && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => abrirCapturarRespuesta(inv)}
                              data-testid={`btn-capturar-resp-${inv.id}`}
                            >
                              Capturar respuesta
                            </Button>

                            {inv.estado !== 'Respondió' && inv.estado !== 'No cotizó' && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 text-xs text-muted-foreground"
                                onClick={() => handleMarcarNoCotizo(inv)}
                              >
                                No cotizó
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: COMPARATIVO */}
        <TabsContent value="comparativo" className="space-y-4">
          {!comparativo || comparativo.invitados.length === 0 ? (
            <Card className="bg-card border-border/60 p-8 text-center text-xs text-muted-foreground">
              Aún no hay proveedores que hayan respondido. Captura al menos una respuesta en la pestaña &quot;Proveedores&quot;.
            </Card>
          ) : (
            <>
              <Card className="bg-card border-border/60 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                        <th className="py-2.5 px-3 min-w-[220px]">Partida</th>
                        <th className="py-2.5 px-3 text-center w-20">Cant.</th>
                        <th className="py-2.5 px-3 text-right min-w-[125px]">Último pagado</th>
                        {comparativo.invitados.map((inv) => (
                          <th key={inv.id} className="py-2.5 px-3 text-right min-w-[165px]">
                            <div className="font-semibold text-foreground">{inv.proveedor_nombre}</div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {inv.moneda} · {inv.dias_entrega ?? '—'} días
                            </div>
                            {esEditable && (
                              <button
                                type="button"
                                onClick={() => handleTodoAProveedor(inv.id)}
                                className="mt-1 text-[10px] text-primary hover:underline font-medium cursor-pointer"
                              >
                                Todo a este proveedor
                              </button>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {comparativo.partidas.map((part) => (
                        <tr key={part.partida_id} className="hover:bg-muted/20">
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-foreground">{part.descripcion}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {part.producto?.clave_contpaqi && (
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  {part.producto.clave_contpaqi}
                                </span>
                              )}
                              {part.compra_id && (
                                <Badge variant="default" className="text-[10px]">Comprada</Badge>
                              )}
                              {!part.producto_id && (
                                <button
                                  type="button"
                                  onClick={() => setPartidaLigando(part.partida_id)}
                                  className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 cursor-pointer"
                                  data-testid={`btn-ligar-producto-${part.partida_id}`}
                                >
                                  <Link2 className="w-3 h-3" />
                                  Ligar a producto
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono">
                            {part.cantidad} {part.unidad || ''}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {part.ultimo_pagado ? (
                              <div>
                                <div className="text-foreground">{fmtMoney(part.ultimo_pagado.precio, 'MXN')}</div>
                                {part.diferencia_pct !== null && (
                                  <div
                                    className={`text-[10px] inline-flex items-center gap-0.5 ${
                                      part.diferencia_pct > 0
                                        ? 'text-destructive'
                                        : part.diferencia_pct < 0
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-muted-foreground'
                                    }`}
                                  >
                                    {part.diferencia_pct > 0 ? (
                                      <ArrowUp className="w-3 h-3" />
                                    ) : part.diferencia_pct < 0 ? (
                                      <ArrowDown className="w-3 h-3" />
                                    ) : null}
                                    {part.diferencia_pct > 0 ? '+' : ''}
                                    {part.diferencia_pct}%
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          {comparativo.invitados.map((inv) => {
                            const celda = part.precios[inv.id];
                            const esGanador = part.ganador_invitado_id === inv.id;
                            const puedeElegir = Boolean(celda && !celda.no_lo_maneja && celda.precio_unitario !== null && !part.compra_id && esEditable);
                            return (
                              <td
                                key={inv.id}
                                className={`py-2.5 px-3 text-right font-mono ${
                                  celda?.es_mas_bajo
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                                    : ''
                                }`}
                              >
                                {!celda || celda.no_lo_maneja || celda.precio_unitario === null ? (
                                  <span className="text-[11px] text-muted-foreground italic">
                                    {celda?.no_lo_maneja ? 'No lo maneja' : '—'}
                                  </span>
                                ) : (
                                  <label className="inline-flex items-center justify-end gap-2 cursor-pointer">
                                    <input
                                      type="radio"
                                      name={`ganador-${part.partida_id}`}
                                      checked={esGanador}
                                      disabled={!puedeElegir}
                                      onChange={() => handleElegirGanador(part.partida_id, inv.id)}
                                      className="accent-primary cursor-pointer"
                                    />
                                    <span>{fmtMoney(celda.precio_unitario, inv.moneda)}</span>
                                  </label>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-muted/30 border-t border-border font-semibold">
                      <tr>
                        <td colSpan={3} className="py-2.5 px-3 text-right text-muted-foreground">
                          Total cotizado
                        </td>
                        {comparativo.invitados.map((inv) => (
                          <td key={inv.id} className="py-2.5 px-3 text-right font-mono text-foreground">
                            {fmtMoney(inv.total, inv.moneda)}
                          </td>
                        ))}
                      </tr>
                      <tr className="border-t border-border/50 text-muted-foreground font-normal">
                        <td colSpan={3} className="py-2 px-3 text-right">
                          Días de entrega
                        </td>
                        {comparativo.invitados.map((inv) => (
                          <td key={inv.id} className="py-2 px-3 text-right font-mono">
                            {inv.dias_entrega !== null ? `${inv.dias_entrega} días` : '—'}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border/60 rounded-xl p-4">
                <div className="space-y-1 text-xs">
                  {resumenComprasPendientes.haySinProducto && (
                    <div className="text-amber-600 dark:text-amber-400 flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Liga todas las partidas ganadoras a un producto del catálogo antes de generar las órdenes de compra.
                    </div>
                  )}
                  {resumenComprasPendientes.hayUsd && (
                    <div className="text-destructive flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Hay un ganador en USD. Las órdenes de compra solo manejan pesos (MXN).
                    </div>
                  )}
                  {!resumenComprasPendientes.haySinProducto && !resumenComprasPendientes.hayUsd && (
                    <span className="text-muted-foreground">
                      {resumenComprasPendientes.totalPartidas > 0
                        ? `${resumenComprasPendientes.totalPartidas} partida(s) listas en ${resumenComprasPendientes.grupos.length} orden(es) de compra.`
                        : 'Elige al proveedor ganador en cada partida para generar órdenes de compra.'}
                    </span>
                  )}
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={
                    resumenComprasPendientes.totalPartidas === 0 ||
                    resumenComprasPendientes.haySinProducto ||
                    resumenComprasPendientes.hayUsd
                  }
                  onClick={() => setModalConfirmarCompras(true)}
                  data-testid="btn-generar-compras"
                >
                  <ShoppingCart className="w-4 h-4 mr-1.5" />
                  Generar órdenes de compra
                </Button>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* MODAL: INVITAR PROVEEDORES (con sugerencias) */}
      <Dialog open={modalInvitar} onOpenChange={setModalInvitar}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Invitar proveedores</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Sugerencias basadas en historial de compras y facturas, o busca cualquier proveedor.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Sugerencias */}
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Sugeridos por historial</Label>
              {cargandoSug ? (
                <div className="text-xs text-muted-foreground">Buscando sugerencias...</div>
              ) : sugerencias.length === 0 ? (
                <div className="text-xs text-muted-foreground italic">Sin sugerencias previas para estas piezas.</div>
              ) : (
                <div className="space-y-1.5">
                  {sugerencias
                    .filter((s) => !yaInvitadosIds.has(s.proveedor_id))
                    .map((s) => {
                      const sel = seleccionProvs.has(s.proveedor_id);
                      return (
                        <label
                          key={s.proveedor_id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            sel ? 'border-primary bg-primary/10' : 'border-border bg-background hover:bg-muted/40'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={sel}
                            onChange={() =>
                              setSeleccionProvs((prev) => {
                                const next = new Set(prev);
                                if (next.has(s.proveedor_id)) next.delete(s.proveedor_id);
                                else next.add(s.proveedor_id);
                                return next;
                              })
                            }
                            className="mt-0.5 accent-primary"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-foreground">{s.proveedor_nombre}</span>
                              <Badge variant={s.tipo === 'exacto' ? 'default' : 'outline'} className="text-[10px]">
                                {s.tipo === 'exacto' ? 'Ya le compramos' : 'Parecido en facturas'}
                              </Badge>
                            </div>
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {s.precio !== null && <span className="font-mono">{fmtMoney(s.precio, s.moneda)}</span>}
                              {s.fecha && <span> · {s.fecha}</span>}
                              {s.descripcion_encontrada && (
                                <span className="block truncate">Factura: {s.descripcion_encontrada}</span>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Todos los proveedores */}
            <div className="space-y-2 border-t border-border pt-3">
              <Label className="text-xs font-semibold">Buscar cualquier proveedor</Label>
              <Input
                value={busqProv}
                onChange={(e) => setBusqProv(e.target.value)}
                placeholder="Filtrar proveedor..."
                className="h-8 text-xs bg-background"
              />
              <div className="max-h-44 overflow-y-auto space-y-1">
                {proveedoresDisponibles.map((p) => {
                  const sel = seleccionProvs.has(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded hover:bg-muted/40 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={sel}
                        onChange={() =>
                          setSeleccionProvs((prev) => {
                            const next = new Set(prev);
                            if (next.has(p.id)) next.delete(p.id);
                            else next.add(p.id);
                            return next;
                          })
                        }
                        className="accent-primary"
                      />
                      <span className="font-medium text-foreground">{p.nombre}</span>
                      {p.telefono && <span className="text-muted-foreground font-mono text-[11px] ml-auto">{p.telefono}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setModalInvitar(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={seleccionProvs.size === 0 || invitando} onClick={handleConfirmarInvitar}>
              {invitando ? 'Invitando...' : `Invitar (${seleccionProvs.size})`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: MENSAJE WHATSAPP (vista previa / copiar) */}
      <Dialog open={!!waPreview} onOpenChange={(o) => !o && setWaPreview(null)}>
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Mensaje de WhatsApp</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Destinatario: {waPreview?.invitado.proveedor?.nombre} ({waPreview?.invitado.proveedor?.telefono || 'Sin teléfono'})
            </DialogDescription>
          </DialogHeader>
          <pre className="whitespace-pre-wrap text-xs bg-muted/50 border border-border rounded-lg p-3 font-sans text-foreground">
            {waPreview?.mensaje}
          </pre>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (waPreview?.mensaje) {
                  navigator.clipboard?.writeText(waPreview.mensaje);
                  toast.success('Mensaje copiado');
                }
              }}
            >
              <Copy className="w-3.5 h-3.5 mr-1.5" />
              Copiar texto
            </Button>
            {waPreview?.url && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (waPreview.invitado) handleEnviarWhatsApp(waPreview.invitado);
                  setWaPreview(null);
                }}
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                Abrir WhatsApp
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CAPTURAR RESPUESTA DEL PROVEEDOR */}
      <Dialog open={!!invCapturando} onOpenChange={(o) => !o && setInvCapturando(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Capturar respuesta — {invCapturando?.proveedor?.nombre}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Captura el precio unitario por pieza o marca &quot;No lo maneja&quot;.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleGuardarRespuesta} className="space-y-4">
            <div className="border border-border rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="p-2">Pieza</th>
                    <th className="p-2 w-28 text-right">Precio unit.</th>
                    <th className="p-2 w-28 text-center">No lo maneja</th>
                    <th className="p-2 w-32">Clave proveedor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {detalle.partidas.map((part) => {
                    const row = respForm.precios[part.id] || { precio_unitario: '', no_lo_maneja: false, clave_proveedor: '' };
                    return (
                      <tr key={part.id}>
                        <td className="p-2">
                          <div className="font-medium text-foreground">{part.descripcion}</div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {part.cantidad} {part.unidad || 'pza'}
                          </div>
                        </td>
                        <td className="p-2">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            disabled={row.no_lo_maneja}
                            value={row.no_lo_maneja ? '' : row.precio_unitario}
                            onChange={(e) =>
                              setRespForm((prev) => ({
                                ...prev,
                                precios: {
                                  ...prev.precios,
                                  [part.id]: { ...row, precio_unitario: e.target.value },
                                },
                              }))
                            }
                            placeholder="0.00"
                            className="h-8 text-xs font-mono text-right bg-background"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.no_lo_maneja}
                            onChange={(e) =>
                              setRespForm((prev) => ({
                                ...prev,
                                precios: {
                                  ...prev.precios,
                                  [part.id]: { ...row, no_lo_maneja: e.target.checked },
                                },
                              }))
                            }
                            className="accent-primary"
                          />
                        </td>
                        <td className="p-2">
                          <Input
                            type="text"
                            value={row.clave_proveedor}
                            onChange={(e) =>
                              setRespForm((prev) => ({
                                ...prev,
                                precios: {
                                  ...prev.precios,
                                  [part.id]: { ...row, clave_proveedor: e.target.value },
                                },
                              }))
                            }
                            placeholder="Opcional"
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Días de entrega</Label>
                <Input
                  type="number"
                  min="0"
                  value={respForm.dias_entrega}
                  onChange={(e) => setRespForm({ ...respForm, dias_entrega: e.target.value })}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Vigencia hasta</Label>
                <Input
                  type="date"
                  value={respForm.vigencia_hasta}
                  onChange={(e) => setRespForm({ ...respForm, vigencia_hasta: e.target.value })}
                  className="h-8 text-xs font-mono bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Moneda</Label>
                <select
                  value={respForm.moneda}
                  onChange={(e) => setRespForm({ ...respForm, moneda: e.target.value as 'MXN' | 'USD' })}
                  className="h-8 w-full rounded border border-border bg-background px-2 text-xs font-mono"
                >
                  <option value="MXN">MXN</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label className="text-xs">Condiciones de pago</Label>
                <Input
                  value={respForm.condiciones_pago}
                  onChange={(e) => setRespForm({ ...respForm, condiciones_pago: e.target.value })}
                  placeholder="Ej. Crédito 30 días"
                  className="h-8 text-xs bg-background"
                />
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label className="text-xs">Notas</Label>
                <Input
                  value={respForm.notas}
                  onChange={(e) => setRespForm({ ...respForm, notas: e.target.value })}
                  placeholder="Observaciones de la cotización..."
                  className="h-8 text-xs bg-background"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setInvCapturando(null)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={guardandoResp}>
                {guardandoResp ? 'Guardando...' : 'Guardar respuesta'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: LIGAR PARTIDA A PRODUCTO DEL CATÁLOGO */}
      <Dialog open={!!partidaLigando} onOpenChange={(o) => !o && setPartidaLigando(null)}>
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Ligar partida a producto del catálogo</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Selecciona el producto del catálogo para poder generar la orden de compra.
            </DialogDescription>
          </DialogHeader>
          <BuscadorProductoCatalogo
            permitirTextoLibre={false}
            onSeleccionarProducto={(prod) => {
              if (partidaLigando) handleLigarProducto(partidaLigando, prod);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFIRMAR GENERACIÓN DE ÓRDENES DE COMPRA */}
      <Dialog open={modalConfirmarCompras} onOpenChange={setModalConfirmarCompras}>
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Confirmar órdenes de compra</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Se generará una orden de compra en estado Pendiente por cada proveedor ganador:
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            {resumenComprasPendientes.grupos.map((g) => (
              <div
                key={g.proveedor_id}
                className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/30 text-xs"
              >
                <div>
                  <div className="font-semibold text-foreground">{g.proveedor_nombre}</div>
                  <div className="text-muted-foreground">{g.partidas} partida(s)</div>
                </div>
                <div className="font-mono font-bold text-foreground">{fmtMoney(g.total, g.moneda)}</div>
              </div>
            ))}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setModalConfirmarCompras(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={generandoCompras} onClick={handleGenerarCompras}>
              {generandoCompras ? 'Generando...' : 'Generar órdenes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: ÓRDENES GENERADAS CON ENLACE A COMPRAS */}
      <Dialog open={!!comprasGeneradas} onOpenChange={(o) => !o && setComprasGeneradas(null)}>
        <DialogContent className="sm:max-w-md bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              Órdenes de compra generadas
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Las órdenes quedaron registradas en estado Pendiente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            {(comprasGeneradas || []).map((c) => {
              const provNombre =
                detalle.invitados.find((i) => i.proveedor_id === c.proveedor_id)?.proveedor?.nombre || 'Proveedor';
              return (
                <div
                  key={c.compra_id}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-foreground">{c.folio}</div>
                    <div className="text-muted-foreground">{provNombre}</div>
                  </div>
                  <div className="font-mono font-semibold text-foreground">{fmtMoney(c.total, 'MXN')}</div>
                </div>
              );
            })}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setComprasGeneradas(null)}>
              Cerrar
            </Button>
            <Button asChild size="sm">
              <Link to="/compras">Ir a Compras</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

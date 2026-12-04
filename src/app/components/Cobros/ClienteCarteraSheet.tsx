import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  Calendar,
  Clock,
  DollarSign,
  ExternalLink,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../ui/sheet';
import { formatearMoneda } from '../../utils/calculations';
import {
  type EstadoPromesa,
  type ResultadoSeguimiento,
  traducirErrorCobranza,
} from '../../utils/cartera';
import { expedienteApi } from '../Expediente/expedienteApi';
import { carteraApi, type CarteraClienteDetalleDto } from './carteraApi';
import { RegistrarCobroModal } from './RegistrarCobroModal';
import { RegistrarSeguimientoModal } from './RegistrarSeguimientoModal';

interface ClienteCarteraSheetProps {
  clienteId: string | null;
  onOpenChange: (open: boolean) => void;
  onCarteraActualizada: () => Promise<void>;
}

const ETIQUETA_RESULTADO: Record<ResultadoSeguimiento, string> = {
  sin_respuesta: 'Sin respuesta',
  contactado: 'Contactado',
  promesa_pago: 'Promesa de pago',
  solicita_prorroga: 'Solicita prórroga',
  rechaza_pago: 'Rechaza pago',
  pagado: 'Reporta pagado',
  otro: 'Otro',
};

const BADGE_PROMESA: Record<EstadoPromesa, { label: string; variant: 'default' | 'secondary' | 'destructive' }> = {
  cumplida: { label: 'Promesa cumplida', variant: 'default' },
  vigente: { label: 'Promesa vigente', variant: 'secondary' },
  incumplida: { label: 'Promesa incumplida', variant: 'destructive' },
};

export function ClienteCarteraSheet({
  clienteId,
  onOpenChange,
  onCarteraActualizada,
}: ClienteCarteraSheetProps) {
  const [estado, setEstado] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [error, setError] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<CarteraClienteDetalleDto | null>(null);
  const [modalSegOpen, setModalSegOpen] = useState(false);
  const [cotParaCobro, setCotParaCobro] = useState<CarteraClienteDetalleDto['cotizaciones'][number] | null>(null);
  const [anulandoId, setAnulandoId] = useState<string | null>(null);
  const [motivoAnular, setMotivoAnular] = useState('');
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [guardandoAnulacion, setGuardandoAnulacion] = useState(false);

  const cargar = useCallback(
    async (silencioso = false) => {
      if (!clienteId) return;
      if (!silencioso) {
        setEstado('cargando');
        setError(null);
      }
      try {
        const data = await carteraApi.obtenerCarteraCliente(clienteId);
        setDetalle(data);
        setEstado('ok');
        setError(null);
      } catch (err) {
        if (!silencioso) {
          setError(traducirErrorCobranza(err));
          setEstado('error');
        } else {
          setErrorAccion(traducirErrorCobranza(err));
        }
      }
    },
    [clienteId],
  );

  useEffect(() => {
    if (clienteId) {
      setDetalle(null);
      setAnulandoId(null);
      setMotivoAnular('');
      setErrorAccion(null);
      cargar(false);
    }
  }, [clienteId, cargar]);

  const confirmarAnulacion = async (segId: string) => {
    if (guardandoAnulacion) return;
    if (!motivoAnular.trim()) {
      setErrorAccion('Debes indicar el motivo de anulación.');
      return;
    }
    setErrorAccion(null);
    setGuardandoAnulacion(true);
    try {
      await carteraApi.anularSeguimiento(segId, motivoAnular.trim());
      setAnulandoId(null);
      setMotivoAnular('');
      await Promise.allSettled([cargar(true), onCarteraActualizada()]);
    } catch (err) {
      setErrorAccion(traducirErrorCobranza(err));
    } finally {
      setGuardandoAnulacion(false);
    }
  };

  return (
    <>
      <Sheet open={Boolean(clienteId)} onOpenChange={onOpenChange}>
        <SheetContent className="w-full sm:max-w-2xl bg-background text-foreground border-border flex flex-col p-0 overflow-hidden">
          <SheetHeader className="px-6 pt-5 pb-3 border-b border-border shrink-0">
            <SheetTitle className="text-lg font-bold truncate pr-6">
              {detalle?.cliente.nombre_razon_social || 'Detalle de cartera'}
            </SheetTitle>
            {detalle && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                {detalle.cliente.nombre_contacto && <span>Contacto: {detalle.cliente.nombre_contacto}</span>}
                {detalle.cliente.telefono && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3" /> {detalle.cliente.telefono}
                  </span>
                )}
                {detalle.cliente.correo && (
                  <span className="flex items-center gap-1">
                    <Mail className="w-3 h-3" /> {detalle.cliente.correo}
                  </span>
                )}
              </div>
            )}
          </SheetHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {estado === 'cargando' ? (
              <div className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Cargando detalle de cartera del cliente...
              </div>
            ) : estado === 'error' ? (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-sm text-destructive">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error || 'No se pudo cargar la cartera del cliente.'}</span>
                </div>
                <Button size="sm" variant="outline" onClick={() => cargar(false)}>
                  <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Reintentar
                </Button>
              </div>
            ) : detalle ? (
              <>
                {errorAccion && (
                  <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      {errorAccion}
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => setErrorAccion(null)}>
                      Cerrar
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-xs text-muted-foreground">Saldo total</div>
                    <div className="font-mono font-bold text-sm mt-0.5">
                      {formatearMoneda(detalle.resumen.saldo_total)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-xs text-muted-foreground">Vencido</div>
                    <div className="font-mono font-bold text-sm text-destructive mt-0.5">
                      {formatearMoneda(detalle.resumen.vencido)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-xs text-muted-foreground">Por vencer</div>
                    <div className="font-mono font-bold text-sm mt-0.5">
                      {formatearMoneda(detalle.resumen.por_vencer)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-xs text-muted-foreground">Sin fecha pactada</div>
                    <div className="font-mono font-bold text-sm mt-0.5">
                      {formatearMoneda(detalle.resumen.sin_fecha)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button onClick={() => setModalSegOpen(true)}>
                    <MessageSquare className="w-4 h-4 mr-1.5" />
                    Registrar seguimiento
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => cargar(false)}>
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Actualizar
                  </Button>
                </div>

                {/* Desglose por cotización y equipo */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-foreground">
                    Cotizaciones con saldo ({detalle.cotizaciones.length})
                  </h3>
                  {detalle.cotizaciones.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                      Este cliente no tiene cotizaciones con saldo pendiente.
                    </div>
                  ) : (
                    detalle.cotizaciones.map((cot) => (
                      <div key={cot.cotizacion_id} className="rounded-xl border border-border bg-card p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-sm">{cot.folio}</span>
                              <Badge variant="outline">{cot.estado}</Badge>
                              {cot.anomalia_plan_excede_saldo && (
                                <Badge variant="destructive" className="text-xs">
                                  <AlertTriangle className="w-3 h-3 mr-1" /> Plan excede saldo
                                </Badge>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              Total: {formatearMoneda(cot.total)} · Cobrado: {formatearMoneda(cot.cobrado)} · Saldo:{' '}
                              <span className="font-mono font-semibold text-foreground">
                                {formatearMoneda(cot.saldo)}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button size="sm" variant="outline" asChild>
                              <Link to={`/cotizaciones/${cot.cotizacion_id}`}>
                                <ExternalLink className="w-3.5 h-3.5 mr-1" /> Cotización
                              </Link>
                            </Button>
                            <Button size="sm" onClick={() => setCotParaCobro(cot)}>
                              <DollarSign className="w-3.5 h-3.5 mr-1" /> Registrar cobro
                            </Button>
                          </div>
                        </div>

                        {cot.equipos.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {cot.equipos.map((eq) => (
                              <Button key={eq.id} size="sm" variant="secondary" className="h-7 text-xs" asChild>
                                <Link to={`/expediente/${eq.id}?tab=cobranza`}>
                                  {eq.nomenclatura_id || eq.modelo || eq.id.slice(0, 8)}
                                  <ExternalLink className="w-3 h-3 ml-1" />
                                </Link>
                              </Button>
                            ))}
                          </div>
                        )}

                        {cot.parcialidades.length > 0 && (
                          <div className="divide-y divide-border/60 rounded-lg border border-border/70 bg-muted/20 px-3">
                            {cot.parcialidades.map((p) => {
                              const vencida = p.dias_vencido > 0;
                              return (
                                <div key={p.parcialidad_id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-muted-foreground">#{p.numero}</span>
                                    <span>{String(p.fecha_vencimiento).slice(0, 10)}</span>
                                    {vencida ? (
                                      <Badge variant="destructive" className="text-[11px]">
                                        <AlertTriangle className="w-3 h-3 mr-1" />
                                        Vencida ({p.dias_vencido} d)
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-[11px]">
                                        Por vencer
                                      </Badge>
                                    )}
                                  </div>
                                  <span className="font-mono font-semibold text-foreground">
                                    {formatearMoneda(p.monto_pendiente)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {cot.sin_fecha > 0.005 && (
                          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5" />
                              Sin fecha pactada ({cot.dias_desde_aprobacion} días desde aprobación)
                            </span>
                            <span className="font-mono font-semibold text-foreground">
                              {formatearMoneda(cot.sin_fecha)}
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Bitácora de seguimiento */}
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary" />
                    Bitácora de seguimiento ({detalle.seguimientos.length})
                  </h3>

                  {detalle.seguimientos.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
                      Aún no hay seguimientos registrados para este cliente.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {detalle.seguimientos.map((s) => {
                        const anulado = s.estado === 'anulado';
                        const badgeProm = s.estatus_promesa ? BADGE_PROMESA[s.estatus_promesa] : null;
                        return (
                          <div
                            key={s.id}
                            className={`rounded-xl border border-border bg-card p-3.5 text-sm space-y-1.5 ${
                              anulado ? 'opacity-65' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="outline" className="capitalize">
                                  {s.medio}
                                </Badge>
                                <Badge variant="secondary" className={anulado ? 'line-through' : ''}>
                                  {ETIQUETA_RESULTADO[s.resultado] || s.resultado}
                                </Badge>
                                {badgeProm && <Badge variant={badgeProm.variant}>{badgeProm.label}</Badge>}
                                {anulado && <Badge variant="destructive">Anulado</Badge>}
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="text-xs font-mono text-muted-foreground">
                                  {String(s.fecha_contacto).slice(0, 16).replace('T', ' ')}
                                </span>
                                {!anulado && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    aria-label="Anular seguimiento"
                                    title="Anular seguimiento"
                                    onClick={() => {
                                      setAnulandoId(s.id);
                                      setMotivoAnular('');
                                      setErrorAccion(null);
                                    }}
                                  >
                                    <Ban className="w-3.5 h-3.5 text-destructive" />
                                  </Button>
                                )}
                              </div>
                            </div>

                            {s.contacto && (
                              <div className="text-xs text-muted-foreground">Contacto: {s.contacto}</div>
                            )}
                            {s.nota && (
                              <p className={`text-sm ${anulado ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                                {s.nota}
                              </p>
                            )}
                            {s.resultado === 'promesa_pago' && s.promesa_fecha && s.promesa_monto != null && (
                              <div className="text-xs font-mono bg-muted/40 rounded px-2 py-1 inline-block">
                                Promesa: {formatearMoneda(Number(s.promesa_monto))} para el{' '}
                                {String(s.promesa_fecha).slice(0, 10)}
                              </div>
                            )}
                            {s.proxima_accion && (
                              <div className="text-xs text-muted-foreground">
                                Próxima acción: <span className="text-foreground">{s.proxima_accion}</span>
                                {s.proxima_accion_fecha ? ` (${String(s.proxima_accion_fecha).slice(0, 10)})` : ''}
                              </div>
                            )}
                            {anulado && s.motivo_anulacion && (
                              <div className="text-xs text-destructive">
                                Motivo anulación: {s.motivo_anulacion}
                              </div>
                            )}

                            {anulandoId === s.id && (
                              <div className="pt-2 border-t border-border/60 flex flex-wrap items-center gap-2">
                                <Input
                                  value={motivoAnular}
                                  onChange={(e) => setMotivoAnular(e.target.value)}
                                  placeholder="Motivo de anulación (obligatorio)..."
                                  className="flex-1 min-w-[180px] h-8 text-xs"
                                />
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => confirmarAnulacion(s.id)}
                                  disabled={guardandoAnulacion}
                                >
                                  Confirmar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setAnulandoId(null)}
                                  disabled={guardandoAnulacion}
                                >
                                  Cancelar
                                </Button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      {detalle && (
        <RegistrarSeguimientoModal
          open={modalSegOpen}
          onOpenChange={setModalSegOpen}
          clienteId={detalle.cliente.id}
          clienteNombre={detalle.cliente.nombre_razon_social || 'Cliente'}
          contactoSugerido={detalle.cliente.nombre_contacto}
          montoVencidoSugerido={detalle.resumen.vencido}
          cotizacionesCliente={detalle.cotizaciones.map((c) => ({
            cotizacion_id: c.cotizacion_id,
            folio: c.folio,
          }))}
          onGuardar={async (payload) => {
            await carteraApi.registrarSeguimiento(payload);
            await Promise.allSettled([cargar(true), onCarteraActualizada()]);
          }}
        />
      )}

      {cotParaCobro && (
        <RegistrarCobroModal
          open={Boolean(cotParaCobro)}
          onOpenChange={(open) => {
            if (!open) setCotParaCobro(null);
          }}
          cotizacionId={cotParaCobro.cotizacion_id}
          cotizacionFolio={cotParaCobro.folio}
          saldoPendiente={cotParaCobro.saldo}
          equipos={cotParaCobro.equipos.map((e) => ({
            orden_trabajo_id: e.id,
            nomenclatura_id: e.nomenclatura_id,
            modelo: e.modelo,
            tipo_equipo: e.tipo_equipo,
            cobrado_asignado: 0,
          }))}
          onGuardar={async (payload) => {
            await expedienteApi.registrarCobro(payload);
            await Promise.allSettled([cargar(true), onCarteraActualizada()]);
          }}
        />
      )}
    </>
  );
}

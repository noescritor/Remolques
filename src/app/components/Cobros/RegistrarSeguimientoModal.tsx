import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, MessageSquare } from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import {
  type MedioSeguimiento,
  type ResultadoSeguimiento,
  traducirErrorCobranza,
} from '../../utils/cartera';
import { hoyMexicoIso, redondear2 } from '../../utils/cobros';

interface RegistrarSeguimientoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clienteId: string;
  clienteNombre: string;
  contactoSugerido?: string | null;
  montoVencidoSugerido?: number;
  cotizacionesCliente: Array<{ cotizacion_id: string; folio: string }>;
  onGuardar: (payload: {
    cliente_id: string;
    fecha_contacto: string;
    medio: MedioSeguimiento;
    contacto?: string | null;
    resultado: ResultadoSeguimiento;
    nota?: string | null;
    promesa_fecha?: string | null;
    promesa_monto?: number | null;
    proxima_accion?: string | null;
    proxima_accion_fecha?: string | null;
    cotizacion_id?: string | null;
  }) => Promise<void>;
}

function ahoraMexicoInput(): string {
  const now = new Date();
  const fecha = hoyMexicoIso(now);
  const hora = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return `${fecha}T${hora}`;
}

export function RegistrarSeguimientoModal({
  open,
  onOpenChange,
  clienteId,
  clienteNombre,
  contactoSugerido,
  montoVencidoSugerido = 0,
  cotizacionesCliente,
  onGuardar,
}: RegistrarSeguimientoModalProps) {
  const [fechaHora, setFechaHora] = useState(ahoraMexicoInput());
  const [medio, setMedio] = useState<MedioSeguimiento>('llamada');
  const [contacto, setContacto] = useState('');
  const [resultado, setResultado] = useState<ResultadoSeguimiento>('contactado');
  const [cotizacionId, setCotizacionId] = useState<string>('ninguna');
  const [nota, setNota] = useState('');
  const [promesaFecha, setPromesaFecha] = useState(hoyMexicoIso());
  const [promesaMonto, setPromesaMonto] = useState('');
  const [proximaAccion, setProximaAccion] = useState('');
  const [proximaAccionFecha, setProximaAccionFecha] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFechaHora(ahoraMexicoInput());
      setMedio('llamada');
      setContacto(contactoSugerido || '');
      setResultado('contactado');
      setCotizacionId('ninguna');
      setNota('');
      setPromesaFecha(hoyMexicoIso());
      setPromesaMonto(montoVencidoSugerido > 0 ? String(redondear2(montoVencidoSugerido)) : '');
      setProximaAccion('');
      setProximaAccionFecha('');
      setError(null);
      setGuardando(false);
      guardandoRef.current = false;
    }
  }, [open, contactoSugerido, montoVencidoSugerido]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardandoRef.current || guardando) return;
    setError(null);

    if (resultado === 'promesa_pago') {
      const m = redondear2(Number(promesaMonto) || 0);
      if (!promesaFecha || m <= 0) {
        setError('Para una promesa de pago debes indicar fecha y monto mayor a cero.');
        return;
      }
    }

    guardandoRef.current = true;
    setGuardando(true);
    try {
      const fechaIso = fechaHora.length === 16 ? `${fechaHora}:00-06:00` : fechaHora;
      await onGuardar({
        cliente_id: clienteId,
        fecha_contacto: fechaIso,
        medio,
        contacto: contacto.trim() || null,
        resultado,
        nota: nota.trim() || null,
        promesa_fecha: resultado === 'promesa_pago' ? promesaFecha : null,
        promesa_monto: resultado === 'promesa_pago' ? redondear2(Number(promesaMonto) || 0) : null,
        proxima_accion: proximaAccion.trim() || null,
        proxima_accion_fecha: proximaAccionFecha || null,
        cotizacion_id: cotizacionId === 'ninguna' ? null : cotizacionId,
      });
      onOpenChange(false);
    } catch (err) {
      setError(traducirErrorCobranza(err));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !guardando && onOpenChange(next)}>
      <DialogContent
        className="bg-card text-foreground border-border max-w-xl max-h-[90vh] flex flex-col p-0 overflow-hidden"
        onInteractOutside={(e) => {
          if (nota.trim() || proximaAccion.trim() || resultado === 'promesa_pago') {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <MessageSquare className="w-5 h-5 text-primary" />
            Registrar seguimiento · {clienteNombre}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="seg-fecha">Fecha y hora de contacto</Label>
                <Input
                  id="seg-fecha"
                  type="datetime-local"
                  value={fechaHora}
                  onChange={(e) => setFechaHora(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seg-medio">Medio</Label>
                <Select value={medio} onValueChange={(v) => setMedio(v as MedioSeguimiento)}>
                  <SelectTrigger id="seg-medio">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="llamada">Llamada</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="correo">Correo</SelectItem>
                    <SelectItem value="visita">Visita</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="seg-contacto">Con quién se habló</Label>
                <Input
                  id="seg-contacto"
                  value={contacto}
                  onChange={(e) => setContacto(e.target.value)}
                  placeholder="Nombre del contacto"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seg-resultado">Resultado</Label>
                <Select value={resultado} onValueChange={(v) => setResultado(v as ResultadoSeguimiento)}>
                  <SelectTrigger id="seg-resultado">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sin_respuesta">Sin respuesta</SelectItem>
                    <SelectItem value="contactado">Contactado</SelectItem>
                    <SelectItem value="promesa_pago">Promesa de pago</SelectItem>
                    <SelectItem value="solicita_prorroga">Solicita prórroga</SelectItem>
                    <SelectItem value="rechaza_pago">Rechaza pago</SelectItem>
                    <SelectItem value="pagado">Reporta pagado</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {resultado === 'promesa_pago' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3">
                <div className="space-y-1.5">
                  <Label htmlFor="seg-promesa-fecha">Fecha prometida *</Label>
                  <Input
                    id="seg-promesa-fecha"
                    type="date"
                    value={promesaFecha}
                    onChange={(e) => setPromesaFecha(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="seg-promesa-monto">Monto prometido *</Label>
                  <Input
                    id="seg-promesa-monto"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={promesaMonto}
                    onChange={(e) => setPromesaMonto(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>
              </div>
            )}

            {cotizacionesCliente.length > 0 && (
              <div className="space-y-1.5">
                <Label htmlFor="seg-cotizacion">Cotización relacionada (opcional)</Label>
                <Select value={cotizacionId} onValueChange={setCotizacionId}>
                  <SelectTrigger id="seg-cotizacion">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguna">General del cliente</SelectItem>
                    {cotizacionesCliente.map((c) => (
                      <SelectItem key={c.cotizacion_id} value={c.cotizacion_id}>
                        {c.folio}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="seg-nota">Nota / comentarios</Label>
              <Textarea
                id="seg-nota"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                placeholder="Resumen de la llamada o acuerdo..."
                rows={3}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="seg-prox-accion">Próxima acción (opcional)</Label>
                <Input
                  id="seg-prox-accion"
                  value={proximaAccion}
                  onChange={(e) => setProximaAccion(e.target.value)}
                  placeholder="Ej. Volver a llamar, confirmar SPEI"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="seg-prox-fecha">Fecha próxima acción</Label>
                <Input
                  id="seg-prox-fecha"
                  type="date"
                  value={proximaAccionFecha}
                  onChange={(e) => setProximaAccionFecha(e.target.value)}
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <DialogFooter className="px-6 py-3 border-t border-border bg-muted/20 shrink-0 gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              {guardando ? 'Guardando...' : 'Guardar seguimiento'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

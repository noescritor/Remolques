import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, DollarSign, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { CostoHoraOperario, CostosApiError, costosApi } from '../Proyectos/proyectoCostosApi';

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function hoyISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Costos por hora de los operarios. Solo admin y propietario los reciben: el API responde 403 a los
 * demás y entonces `puedeVer` queda en false (la columna ni se pinta).
 */
export function useCostosHora() {
  const [costos, setCostos] = useState<CostoHoraOperario[]>([]);
  const [puedeVer, setPuedeVer] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const recargar = useCallback(async () => {
    try {
      const r = await costosApi.listarCostosHora();
      setCostos(r.costos);
      setPuedeVer(true);
      setErrorCarga(null);
    } catch (err: any) {
      setCostos([]);
      if (err instanceof CostosApiError && err.status === 403) {
        setPuedeVer(false);
        setErrorCarga(null);
      } else {
        setPuedeVer(true);
        setErrorCarga(err?.message || 'No se pudieron cargar los costos por hora.');
      }
    }
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const porOperario = useMemo(() => {
    const m = new Map<string, CostoHoraOperario[]>();
    for (const c of costos) {
      if (!m.has(c.operario_id)) m.set(c.operario_id, []);
      m.get(c.operario_id)!.push(c);
    }
    for (const lista of m.values()) lista.sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde));
    return m;
  }, [costos]);

  return { costos, porOperario, puedeVer, errorCarga, recargar };
}

/** El costo vigente hoy: la vigente_desde más reciente que no sea futura. */
export function costoVigenteHoy(historial: CostoHoraOperario[] | undefined): CostoHoraOperario | null {
  const hoy = hoyISO();
  return (historial || []).find((c) => c.vigente_desde <= hoy) ?? null;
}

export function CeldaCostoHora({ historial, onAbrir, nombre }: { historial: CostoHoraOperario[] | undefined; onAbrir: () => void; nombre: string }) {
  const vigente = costoVigenteHoy(historial);
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0">
        {vigente ? (
          <>
            <span className="font-mono font-semibold">{mxn.format(vigente.costo_hora)}</span>
            <span className="block text-[10px] text-muted-foreground">desde {vigente.vigente_desde}</span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1 text-amber-600">
            <AlertTriangle className="w-3 h-3" aria-hidden="true" /> Sin costo por hora
          </span>
        )}
      </div>
      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onAbrir} title={`Costo por hora de ${nombre}`} aria-label={`Costo por hora de ${nombre}`}>
        <DollarSign className="w-3.5 h-3.5" />
      </Button>
    </div>
  );
}

interface DialogCostoHoraProps {
  operario: { id: string; nombre: string } | null;
  historial: CostoHoraOperario[];
  onCerrar: () => void;
  onCambio: () => Promise<void>;
}

export function DialogCostoHora({ operario, historial, onCerrar, onCambio }: DialogCostoHoraProps) {
  const [costo, setCosto] = useState('');
  const [desde, setDesde] = useState(hoyISO());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (operario) {
      setCosto('');
      setDesde(hoyISO());
      setError(null);
    }
  }, [operario?.id]);

  if (!operario) return null;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const n = Number(costo);
    if (!Number.isFinite(n) || n <= 0) return setError('El costo por hora debe ser mayor a 0.');
    setGuardando(true);
    try {
      await costosApi.crearCostoHora(operario.id, { costo_hora: n, vigente_desde: desde });
      toast.success('Costo por hora guardado.');
      setCosto('');
      await onCambio();
    } catch (err: any) {
      setError(err?.message || 'No se pudo guardar el costo por hora.');
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (id: string) => {
    if (!confirm('¿Eliminar este costo por hora? Las horas ya trabajadas se recalcularán con el costo anterior vigente.')) return;
    try {
      await costosApi.eliminarCostoHora(id);
      toast.success('Costo eliminado.');
      await onCambio();
    } catch (err: any) {
      setError(err?.message || 'No se pudo eliminar el costo.');
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-md bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">Costo por hora: {operario.nombre}</DialogTitle>
          <DialogDescription className="text-xs">
            A cada tarea se le aplica el costo de la vigencia más reciente que no pase de su fecha. Solo lo ven propietarios y administradores.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-xs">
          <div>
            <h4 className="font-semibold mb-1">Historial</h4>
            {historial.length === 0 ? (
              <p className="text-muted-foreground italic">Sin costos capturados: las horas de este operario cuentan 0 en el costo real.</p>
            ) : (
              <ul className="space-y-1">
                {historial.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 rounded border border-border/60 px-2 py-1.5">
                    <span>
                      <span className="font-mono font-semibold">{mxn.format(c.costo_hora)}</span>{' '}
                      <span className="text-muted-foreground">desde {c.vigente_desde}</span>
                    </span>
                    <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive" onClick={() => void borrar(c.id)} aria-label={`Eliminar costo desde ${c.vigente_desde}`}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form onSubmit={guardar} className="space-y-2 border-t border-border/60 pt-3">
            <h4 className="font-semibold">Nuevo costo desde…</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <Label htmlFor="costo-hora-monto" className="text-xs">Costo por hora (MXN)</Label>
                <Input id="costo-hora-monto" type="number" inputMode="decimal" min="0.01" step="0.01" value={costo} onChange={(e) => setCosto(e.target.value)} className="mt-1 text-xs" required />
              </div>
              <div>
                <Label htmlFor="costo-hora-desde" className="text-xs">Vigente desde</Label>
                <Input id="costo-hora-desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="mt-1 text-xs" required />
              </div>
            </div>
            {error && (
              <div className="text-destructive flex items-start gap-1.5" role="alert">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" /> {error}
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onCerrar} className="text-xs h-8">Cerrar</Button>
              <Button type="submit" size="sm" disabled={guardando} className="text-xs h-8">{guardando ? 'Guardando...' : 'Guardar costo'}</Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}

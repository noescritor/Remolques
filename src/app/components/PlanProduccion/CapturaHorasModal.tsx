import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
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
import { OperarioRef, PlanTarea, sugerirHorasOperario } from '../../utils/planProduccion';
import { costosApi } from '../Proyectos/proyectoCostosApi';
import { supabase } from '../../utils/supabase/client';
import { BASE_URL } from '../../utils/api';

interface CapturaHorasModalProps {
  tarea: PlanTarea | null;
  onCerrar: () => void;
  /** Se llama tras guardar para refrescar la cuadrícula */
  onGuardado: () => Promise<void> | void;
}

async function leerJornada(): Promise<number> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${BASE_URL}/ajustes`, { headers: { Authorization: `Bearer ${session?.access_token}` } });
    if (!res.ok) return 9;
    const aj = await res.json();
    const j = Number(aj?.jornada_horas);
    return j > 0 && j <= 24 ? j : 9;
  } catch {
    return 9;
  }
}

function nombreDe(op: OperarioRef | string): { id: string; nombre: string } {
  return typeof op === 'string' ? { id: op, nombre: op } : { id: op.id, nombre: op.nombre || op.id };
}

/**
 * Pide las horas reales de cada operario al terminar una tarea. Cualquier usuario puede capturarlas
 * (no son dato sensible); sin captura, el costo real las estima con inicio y fin de la tarea.
 */
export function CapturaHorasModal({ tarea, onCerrar, onGuardado }: CapturaHorasModalProps) {
  const [valores, setValores] = useState<Record<string, string>>({});
  const [jornada, setJornada] = useState(9);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tarea) return;
    let vivo = true;
    setError(null);
    void leerJornada().then((j) => {
      if (!vivo) return;
      setJornada(j);
      const inicial: Record<string, string> = {};
      for (const o of tarea.operarios || []) {
        const { id } = nombreDe(o);
        const previa = tarea.horas_por_operario?.[id];
        const sugerida = previa ?? sugerirHorasOperario(tarea.inicio_real, tarea.fin_real, j);
        inicial[id] = sugerida === null || sugerida === undefined ? '' : String(sugerida);
      }
      setValores(inicial);
    });
    return () => { vivo = false; };
  }, [tarea?.id]);

  if (!tarea) return null;
  const operarios = (tarea.operarios || []).map(nombreDe);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload: Array<{ operario_id: string; horas: number | null }> = [];
    for (const o of operarios) {
      const txt = (valores[o.id] ?? '').trim();
      if (txt === '') {
        payload.push({ operario_id: o.id, horas: null });
        continue;
      }
      const n = Number(txt);
      if (!Number.isFinite(n) || n <= 0 || n > 24) return setError(`Las horas de ${o.nombre} deben ser mayores a 0 y de máximo 24.`);
      payload.push({ operario_id: o.id, horas: n });
    }
    setGuardando(true);
    try {
      await costosApi.capturarHoras(tarea.id, payload);
      toast.success('Horas guardadas.');
      await onGuardado();
      onCerrar();
    } catch (err: any) {
      setError(err?.message || 'No se pudieron guardar las horas.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-md bg-card border-border text-foreground">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" /> Horas trabajadas
          </DialogTitle>
          <DialogDescription className="text-xs">
            {tarea.descripcion || 'Tarea'}. Captura las horas reales de cada operario (la sugerencia sale de inicio y fin, con tope de {jornada} h por jornada).
            Si las dejas vacías, el costo real las estimará con esos tiempos.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="space-y-3 text-xs">
          {operarios.length === 0 ? (
            <p className="text-muted-foreground italic">La tarea no tiene operarios asignados: asígnalos para poder capturar horas.</p>
          ) : (
            <ul className="space-y-2">
              {operarios.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3">
                  <Label htmlFor={`horas-${o.id}`} className="text-xs font-medium break-words min-w-0">{o.nombre}</Label>
                  <Input
                    id={`horas-${o.id}`}
                    type="number"
                    inputMode="decimal"
                    min="0.25"
                    max="24"
                    step="0.25"
                    value={valores[o.id] ?? ''}
                    onChange={(e) => setValores((v) => ({ ...v, [o.id]: e.target.value }))}
                    className="w-24 text-xs text-right font-mono"
                    aria-label={`Horas de ${o.nombre}`}
                  />
                </li>
              ))}
            </ul>
          )}
          {error && (
            <div className="text-destructive flex items-start gap-1.5" role="alert">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onCerrar} disabled={guardando} className="text-xs h-8">Omitir por ahora</Button>
            <Button type="submit" size="sm" disabled={guardando || operarios.length === 0} className="text-xs h-8">{guardando ? 'Guardando...' : 'Guardar horas'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

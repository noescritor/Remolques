import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { fraccionAPorcentaje, margenVigente, porcentajeAFraccion, textoFormulaPrecio } from '../../utils/precioVenta';
import { guardarMargenVenta, obtenerParametroMargenVenta, recalcularPreciosVentaApi } from '../../utils/precioVentaApi';

/**
 * Margen de venta de piezas (%) sobre el costo, sin IVA. Al guardar pregunta
 * si se recalculan ahora los precios de los productos no manuales.
 */
export function MargenVentaCard({ canEdit }: { canEdit: boolean }) {
  const [estado, setEstado] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [errorCarga, setErrorCarga] = useState('');
  const [texto, setTexto] = useState('35');
  const [guardando, setGuardando] = useState(false);
  const [preguntarRecalculo, setPreguntarRecalculo] = useState(false);
  const [margenGuardado, setMargenGuardado] = useState<number | null>(null);
  const [recalculando, setRecalculando] = useState(false);

  const cargar = useCallback(async () => {
    setEstado('cargando');
    setErrorCarga('');
    try {
      const p = await obtenerParametroMargenVenta();
      setTexto(String(fraccionAPorcentaje(margenVigente(p))));
      setEstado('ok');
    } catch (e: any) {
      setErrorCarga(e?.message || 'Error desconocido');
      setEstado('error');
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!canEdit || guardando) return;
    const pct = Number(texto);
    if (texto.trim() === '' || !Number.isFinite(pct) || pct < 0 || pct > 1000) {
      toast.error('El margen debe ser un número entre 0 y 1000');
      return;
    }
    const fraccion = porcentajeAFraccion(pct);
    setGuardando(true);
    try {
      await guardarMargenVenta(fraccion);
      setMargenGuardado(fraccion);
      toast.success('Margen de venta guardado');
      setPreguntarRecalculo(true);
    } catch (e: any) {
      toast.error('No se pudo guardar el margen', { description: e?.message });
    } finally {
      setGuardando(false);
    }
  };

  const recalcular = async () => {
    if (recalculando) return;
    setRecalculando(true);
    try {
      const n = await recalcularPreciosVentaApi();
      toast.success(`${n} precios actualizados`);
      setPreguntarRecalculo(false);
    } catch (e: any) {
      toast.error('No se pudieron recalcular los precios', { description: e?.message });
    } finally {
      setRecalculando(false);
    }
  };

  const margenActual = Number.isFinite(Number(texto)) && texto.trim() !== '' ? porcentajeAFraccion(Number(texto)) : null;

  return (
    <Card className="border-border/60 max-w-2xl">
      <CardHeader className="py-4 px-6 border-b border-border/40">
        <CardTitle className="text-lg font-semibold text-foreground">Margen de venta de piezas</CardTitle>
        <CardDescription className="text-sm">
          Precio de venta de cada producto = {textoFormulaPrecio(margenActual ?? undefined)}, sin IVA. Se aplica solo
          cada vez que cambia el costo; los productos con "Precio manual" no se tocan.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6 space-y-4">
        {estado === 'cargando' && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando margen...
          </div>
        )}
        {estado === 'error' && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-sm text-red-700 dark:text-red-400" role="alert">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="flex-1">No se pudo cargar el margen. {errorCarga}</span>
            <Button size="sm" variant="outline" onClick={cargar}>
              <RefreshCw className="h-4 w-4 mr-2" /> Reintentar
            </Button>
          </div>
        )}
        {estado === 'ok' && (
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="margen-venta" className="text-xs font-medium">Margen de venta de piezas (%)</Label>
              <Input
                id="margen-venta"
                type="number"
                step="0.5"
                min="0"
                disabled={!canEdit || guardando}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                className="font-mono text-base w-40"
              />
            </div>
            <Button onClick={guardar} disabled={!canEdit || guardando}>
              {guardando ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Guardando...
                </>
              ) : (
                'Guardar margen'
              )}
            </Button>
          </div>
        )}
      </CardContent>

      <AlertDialog open={preguntarRecalculo} onOpenChange={(o) => { if (!recalculando) setPreguntarRecalculo(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Recalcular los precios ahora?</AlertDialogTitle>
            <AlertDialogDescription>
              El margen quedó en {margenGuardado != null ? fraccionAPorcentaje(margenGuardado) : ''}%. Si recalculas, todos los
              productos con costo y sin "Precio manual" tendrán precio {textoFormulaPrecio(margenGuardado ?? undefined)}.
              Si no, solo cambiarán cuando se modifique su costo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={recalculando}>Ahora no</AlertDialogCancel>
            <AlertDialogAction
              disabled={recalculando}
              onClick={(e) => {
                e.preventDefault(); // se cierra solo si el recálculo sale bien
                recalcular();
              }}
            >
              {recalculando ? 'Recalculando...' : 'Recalcular precios'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

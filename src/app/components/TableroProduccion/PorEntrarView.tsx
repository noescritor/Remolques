import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightCircle,
  Calendar,
  ExternalLink,
  Loader2,
  PackageX,
  RefreshCw,
  Search,
} from 'lucide-react';
import { OrdenPorEntrar } from '../../utils/tableroApi';
import { formatearFechaCorta, normalizarTextoBusqueda } from '../../utils/tableroProduccion';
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
import { toast } from 'sonner';

export type EstadoCargaPorEntrar = 'cargando' | 'error' | 'ok';

interface PorEntrarViewProps {
  lineaNombre: string;
  estado: EstadoCargaPorEntrar;
  error: string | null;
  ordenes: OrdenPorEntrar[];
  busquedaGlobal?: string;
  onReintentar: () => void;
  onIngresarProduccion: (orden: OrdenPorEntrar) => Promise<void>;
}

export function PorEntrarView({
  lineaNombre,
  estado,
  error,
  ordenes,
  busquedaGlobal = '',
  onReintentar,
  onIngresarProduccion,
}: PorEntrarViewProps) {
  const [busquedaLocal, setBusquedaLocal] = useState('');
  const [ordenConfirmar, setOrdenConfirmar] = useState<OrdenPorEntrar | null>(null);
  const [ingresando, setIngresando] = useState(false);
  const [errorIngreso, setErrorIngreso] = useState<string | null>(null);
  const enviandoRef = useRef(false);

  const termino = (busquedaLocal || busquedaGlobal).trim();

  const ordenesFiltradas = useMemo(() => {
    if (!termino) return ordenes;
    const q = normalizarTextoBusqueda(termino);
    return ordenes.filter((o) => {
      const campos = [
        o.cliente_nombre,
        o.etiqueta,
        o.nomenclatura_id,
        o.proyecto_folio,
        o.proyecto_nombre,
        o.modelo,
        o.material_faltante,
      ]
        .filter(Boolean)
        .join(' ');
      return normalizarTextoBusqueda(campos).includes(q);
    });
  }, [ordenes, termino]);

  const confirmarIngreso = async () => {
    if (!ordenConfirmar || enviandoRef.current) return;
    enviandoRef.current = true;
    setIngresando(true);
    setErrorIngreso(null);
    try {
      await onIngresarProduccion(ordenConfirmar);
      toast.success(`"${ordenConfirmar.etiqueta}" ingresó a producción`);
      setOrdenConfirmar(null);
    } catch (err: any) {
      const msg = err?.message || 'No se pudo ingresar el equipo a producción. Intenta de nuevo.';
      setErrorIngreso(msg);
      toast.error('No se pudo ingresar a producción', { description: msg });
    } finally {
      enviandoRef.current = false;
      setIngresando(false);
    }
  };

  if (estado === 'cargando') {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 bg-card/40 rounded-xl border border-border/50">
        <RefreshCw className="w-7 h-7 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Cargando equipos por entrar de {lineaNombre}...</p>
      </div>
    );
  }

  if (estado === 'error') {
    return (
      <div
        role="alert"
        data-testid="por-entrar-error"
        className="p-8 text-center bg-card rounded-xl border border-destructive/30 space-y-3"
      >
        <AlertTriangle className="w-9 h-9 mx-auto text-destructive" />
        <h3 className="text-base font-semibold text-foreground">
          No se pudo cargar la lista "Por entrar"
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          {error || 'Error de conexión al consultar los equipos por entrar.'}
        </p>
        <Button size="sm" variant="outline" onClick={onReintentar}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="por-entrar-panel">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-card p-3 rounded-xl border border-border/60">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Equipos por entrar — {lineaNombre}
          </h2>
          <p className="text-xs text-muted-foreground">
            Equipos registrados pendientes de ingresar a la fase 1 de producción según disponibilidad de material.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            type="search"
            value={busquedaLocal}
            onChange={(e) => setBusquedaLocal(e.target.value)}
            placeholder="Filtrar por cliente, etiqueta o PRY-..."
            data-testid="por-entrar-search"
            className="pl-8 h-8 text-xs"
          />
        </div>
      </div>

      {ordenesFiltradas.length === 0 ? (
        <div className="py-16 text-center bg-card rounded-xl border border-border/60 space-y-1.5">
          <p className="text-sm font-medium text-foreground">
            {ordenes.length === 0
              ? `No hay equipos por entrar en ${lineaNombre}`
              : 'Sin coincidencias para tu búsqueda'}
          </p>
          <p className="text-xs text-muted-foreground">
            {ordenes.length === 0
              ? 'Los equipos nuevos de cotización o creados sin ingreso inmediato aparecerán aquí.'
              : 'Prueba con otro nombre de cliente, etiqueta o folio.'}
          </p>
        </div>
      ) : (
        <div className="bg-card rounded-xl border border-border/60 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-border/60 bg-muted/40 text-muted-foreground uppercase text-[11px] tracking-wider">
                  <th className="py-2.5 px-3 font-semibold">Cliente / Equipo</th>
                  <th className="py-2.5 px-3 font-semibold">Proyecto</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Pedido</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Compromiso</th>
                  <th className="py-2.5 px-3 font-semibold">Material faltante</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {ordenesFiltradas.map((ord) => (
                  <tr
                    key={ord.orden_id}
                    data-testid={`por-entrar-row-${ord.orden_id}`}
                    className="hover:bg-muted/30 transition-colors"
                  >
                    <td className="py-2.5 px-3 align-top">
                      <div className="font-semibold text-foreground">{ord.etiqueta}</div>
                      <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2">
                        <span>{ord.cliente_nombre}</span>
                        {ord.nomenclatura_id && (
                          <span className="font-mono text-[10px]">{ord.nomenclatura_id}</span>
                        )}
                        {ord.modelo && <span>· {ord.modelo}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap">
                      {ord.proyecto_folio && ord.proyecto_id ? (
                        <Link
                          to={`/proyectos/${ord.proyecto_id}`}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                        >
                          {ord.proyecto_folio}
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap text-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-muted-foreground" />
                        {ord.fecha_pedido ? formatearFechaCorta(ord.fecha_pedido) : '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 align-top whitespace-nowrap text-foreground">
                      {ord.fecha_compromiso ? formatearFechaCorta(ord.fecha_compromiso) : '—'}
                    </td>
                    <td className="py-2.5 px-3 align-top max-w-xs">
                      {ord.material_faltante ? (
                        <Badge
                          variant="outline"
                          className="text-[11px] border-destructive/40 bg-destructive/10 text-destructive font-normal whitespace-normal text-left gap-1"
                        >
                          <PackageX className="w-3 h-3 shrink-0" />
                          <span>{ord.material_faltante}</span>
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">Sin faltantes reportados</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        data-testid={`ingresar-btn-${ord.orden_id}`}
                        onClick={() => {
                          setErrorIngreso(null);
                          setOrdenConfirmar(ord);
                        }}
                        className="h-7 text-xs gap-1.5"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        Ingresar a producción
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog
        open={!!ordenConfirmar}
        onOpenChange={(open) => {
          if (!open && !ingresando) {
            setOrdenConfirmar(null);
            setErrorIngreso(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">Ingresar equipo a producción</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {ordenConfirmar
                ? `¿Confirmas ingresar "${ordenConfirmar.etiqueta}" (${ordenConfirmar.cliente_nombre}) al tablero de producción de ${lineaNombre}? Se enviará un aviso a Almacén y Producción.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {ordenConfirmar?.material_faltante && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Material faltante registrado:</p>
                <p className="text-muted-foreground">{ordenConfirmar.material_faltante}</p>
              </div>
            </div>
          )}

          {errorIngreso && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {errorIngreso}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={ingresando}
              onClick={() => {
                setOrdenConfirmar(null);
                setErrorIngreso(null);
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={ingresando}
              data-testid="confirmar-ingresar-btn"
              onClick={confirmarIngreso}
            >
              {ingresando ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Ingresando...
                </>
              ) : (
                <>
                  <ArrowRightCircle className="w-4 h-4 mr-1.5" />
                  Confirmar ingreso
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

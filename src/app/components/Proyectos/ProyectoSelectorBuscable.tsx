import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, ChevronsUpDown, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { proyectosApi, ProyectoResumenItem } from './proyectosApi';

interface ProyectoSelectorBuscableProps {
  value: string | null;
  onChange: (proyectoId: string | null, proyecto?: ProyectoResumenItem | null) => void;
  placeholder?: string;
  etiquetaNinguno?: string;
  excluirId?: string | null;
  disabled?: boolean;
}

export function ProyectoSelectorBuscable({
  value,
  onChange,
  placeholder = 'Seleccionar proyecto...',
  etiquetaNinguno = 'Sin proyecto asignado',
  excluirId = null,
  disabled = false,
}: ProyectoSelectorBuscableProps) {
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [items, setItems] = useState<ProyectoResumenItem[]>([]);
  const [seleccionado, setSeleccionado] = useState<ProyectoResumenItem | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(
    async (termino: string) => {
      setCargando(true);
      setError(null);
      try {
        const res = await proyectosApi.listar({
          estado: 'activo',
          busqueda: termino.trim() || undefined,
          pagina: 1,
          limite: 30,
        });
        const lista = (res.items || []).filter((p) => !excluirId || p.id !== excluirId);
        setItems(lista);
        if (value) {
          const match = lista.find((p) => p.id === value);
          if (match) setSeleccionado(match);
        }
      } catch (err: any) {
        setError(err?.message || 'No se pudieron cargar los proyectos activos.');
      } finally {
        setCargando(false);
      }
    },
    [excluirId, value],
  );

  useEffect(() => {
    if (!abierto) return;
    const t = setTimeout(() => {
      cargar(busqueda);
    }, 220);
    return () => clearTimeout(t);
  }, [abierto, busqueda, cargar]);

  useEffect(() => {
    if (!value) {
      setSeleccionado(null);
    }
  }, [value]);

  return (
    <div className="space-y-1">
      <Popover open={abierto} onOpenChange={setAbierto}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            disabled={disabled}
            className="w-full justify-between h-9 text-xs font-normal bg-background border-border"
          >
            <span className="truncate text-left">
              {seleccionado
                ? `${seleccionado.folio} — ${seleccionado.nombre}`
                : value
                ? value
                : placeholder}
            </span>
            <ChevronsUpDown className="w-3.5 h-3.5 opacity-60 shrink-0 ml-2" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[340px] max-w-[90vw] p-2 bg-card border-border space-y-2" align="start">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por folio, nombre o cliente..."
              className="h-8 pl-8 text-xs"
              autoFocus
            />
          </div>

          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive space-y-2">
              <div className="flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => cargar(busqueda)}
                className="h-7 text-xs border-destructive/40 text-destructive"
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                Reintentar
              </Button>
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setSeleccionado(null);
                  onChange(null, null);
                  setAbierto(false);
                }}
                className={`w-full text-left px-2 py-1.5 rounded text-xs flex items-center justify-between hover:bg-muted/60 ${
                  !value ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground'
                }`}
              >
                <span className="truncate">{etiquetaNinguno}</span>
                {!value && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
              </button>

              {cargando ? (
                <div className="py-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Buscando proyectos...
                </div>
              ) : items.length === 0 ? (
                <div className="py-3 text-center text-xs text-muted-foreground">
                  Sin proyectos activos que coincidan.
                </div>
              ) : (
                items.map((p) => {
                  const activo = value === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSeleccionado(p);
                        onChange(p.id, p);
                        setAbierto(false);
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded text-xs flex items-start justify-between gap-2 hover:bg-muted/60 ${
                        activo ? 'bg-primary/10 text-foreground' : 'text-foreground'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-semibold text-primary">{p.folio}</div>
                        <div className="truncate">{p.nombre}</div>
                        {p.cliente_nombre && (
                          <div className="text-[11px] text-muted-foreground truncate">{p.cliente_nombre}</div>
                        )}
                      </div>
                      {activo && <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </PopoverContent>
      </Popover>

      {value && (
        <button
          type="button"
          onClick={() => {
            setSeleccionado(null);
            onChange(null, null);
          }}
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <X className="w-3 h-3" /> Quitar proyecto seleccionado
        </button>
      )}
    </div>
  );
}

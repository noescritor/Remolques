import React, { useState, useEffect } from 'react';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Search, Plus, Package } from 'lucide-react';
import { ProductoCatalogoItem, solicitudesProveedorApi } from '../../utils/solicitudesProveedorApi';

interface BuscadorProductoCatalogoProps {
  onSeleccionarProducto: (prod: ProductoCatalogoItem) => void;
  onTextoLibre?: (descripcion: string) => void;
  placeholder?: string;
  permitirTextoLibre?: boolean;
}

export function BuscadorProductoCatalogo({
  onSeleccionarProducto,
  onTextoLibre,
  placeholder = 'Buscar por nombre o clave CONTPAQi...',
  permitirTextoLibre = true,
}: BuscadorProductoCatalogoProps) {
  const [query, setQuery] = useState('');
  const [resultados, setResultados] = useState<ProductoCatalogoItem[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [abierto, setAbierto] = useState(false);

  useEffect(() => {
    let cancelado = false;
    const t = setTimeout(async () => {
      setBuscando(true);
      try {
        const items = await solicitudesProveedorApi.buscarProductos(query);
        if (!cancelado) setResultados(items);
      } catch {
        if (!cancelado) setResultados([]);
      } finally {
        if (!cancelado) setBuscando(false);
      }
    }, 200);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [query]);

  return (
    <div className="relative space-y-1.5">
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="text"
          value={query}
          onFocus={() => setAbierto(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setAbierto(true);
          }}
          placeholder={placeholder}
          className="pl-8 h-9 text-xs bg-background"
          data-testid="buscador-catalogo-input"
        />
      </div>

      {abierto && (
        <div className="border border-border rounded-lg bg-card shadow-md max-h-56 overflow-y-auto divide-y divide-border/50">
          {buscando ? (
            <div className="p-3 text-xs text-muted-foreground text-center">Buscando en catálogo...</div>
          ) : resultados.length === 0 ? (
            <div className="p-3 text-xs text-muted-foreground text-center">
              No se encontraron piezas en el catálogo.
            </div>
          ) : (
            resultados.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onClick={() => {
                  onSeleccionarProducto(prod);
                  setQuery('');
                  setAbierto(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-muted/60 transition-colors flex items-center justify-between gap-2 text-xs cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">{prod.nombre}</span>
                  </div>
                  {prod.clave_contpaqi && (
                    <div className="text-[11px] font-mono text-muted-foreground mt-0.5">
                      Clave: {prod.clave_contpaqi}
                    </div>
                  )}
                </div>
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                  {prod.unidad || 'pza'}
                </span>
              </button>
            ))
          )}

          {permitirTextoLibre && onTextoLibre && (
            <div className="p-2 bg-muted/30">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-8 text-xs justify-start gap-1.5"
                onClick={() => {
                  onTextoLibre(query.trim() || 'Pieza personalizada');
                  setQuery('');
                  setAbierto(false);
                }}
                data-testid="btn-pieza-texto-libre"
              >
                <Plus className="w-3.5 h-3.5" />
                Escribir pieza que no está en el catálogo
                {query.trim() ? `: "${query.trim()}"` : ''}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

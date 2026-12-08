import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Download, Loader2, RefreshCw, Search, Upload } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { formatearMoneda } from '../../utils/calculations';
import {
  ENCABEZADOS_PENDIENTES,
  analizarSubidaCostos,
  construirFilasPendientesExcel,
  filtrarPendientes,
  validarCostoCaptura,
  type FilaSubidaAnalizada,
  type ProductoPendienteCosto,
} from '../../utils/precioVenta';
import {
  guardarCostoProducto,
  listarCategoriasProducto,
  listarProductosSinCosto,
} from '../../utils/precioVentaApi';

type EstadoCarga = 'cargando' | 'error' | 'ok';
interface Captura {
  texto: string;
  estado: 'idle' | 'guardando' | 'error';
  error?: string;
}

const NOMBRE_TIPO: Record<string, string> = {
  materia_prima: 'Materia prima',
  producto_terminado: 'Producto terminado',
};

export function PendientesCostoTab({ canEdit }: { canEdit: boolean }) {
  const [estado, setEstado] = useState<EstadoCarga>('cargando');
  const [errorCarga, setErrorCarga] = useState('');
  const [productos, setProductos] = useState<ProductoPendienteCosto[]>([]);
  const [categorias, setCategorias] = useState<Map<string, string>>(new Map());
  const [busqueda, setBusqueda] = useState('');
  const [capturas, setCapturas] = useState<Record<string, Captura>>({});
  const enVuelo = useRef<Set<string>>(new Set());

  // Subida de Excel con vista previa
  const inputArchivo = useRef<HTMLInputElement>(null);
  const [vistaPrevia, setVistaPrevia] = useState<null | {
    nombreArchivo: string;
    filas: FilaSubidaAnalizada[];
    actualizan: number;
    errores: number;
    omitidas: number;
  }>(null);
  const [aplicando, setAplicando] = useState(false);
  const [resultadoAplicar, setResultadoAplicar] = useState<null | { ok: number; fallos: Array<{ id: string; error: string }> }>(null);

  const cargar = useCallback(async () => {
    setEstado('cargando');
    setErrorCarga('');
    try {
      const [prods, cats] = await Promise.all([listarProductosSinCosto(), listarCategoriasProducto()]);
      setProductos(prods);
      setCategorias(new Map(cats.map((c) => [c.id, c.nombre])));
      setEstado('ok');
    } catch (e: any) {
      setErrorCarga(e?.message || 'Error desconocido');
      setEstado('error');
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const nombreCategoria = useCallback(
    (id: string | null | undefined) => (id ? categorias.get(id) || 'Sin categoría' : 'Sin categoría'),
    [categorias],
  );

  const visibles = useMemo(
    () => filtrarPendientes(productos, busqueda, nombreCategoria),
    [productos, busqueda, nombreCategoria],
  );

  const setCaptura = (id: string, c: Captura) => setCapturas((prev) => ({ ...prev, [id]: c }));

  const quitarRenglon = (id: string) => {
    setProductos((prev) => prev.filter((p) => p.id !== id));
    setCapturas((prev) => {
      const { [id]: _quitado, ...resto } = prev;
      return resto;
    });
  };

  const guardarRenglon = async (id: string) => {
    if (!canEdit || enVuelo.current.has(id)) return; // doble Enter / doble clic no duplica
    const texto = capturas[id]?.texto ?? '';
    const v = validarCostoCaptura(texto);
    if (!v.ok) {
      setCaptura(id, { texto, estado: 'error', error: v.error });
      return;
    }
    enVuelo.current.add(id);
    setCaptura(id, { texto, estado: 'guardando' });
    try {
      const r = await guardarCostoProducto(id, v.valor);
      if (!(Number(r?.costo) > 0)) throw new Error('El servidor no confirmó el costo guardado');
      quitarRenglon(id);
      toast.success('Costo guardado', {
        description: r.precio_unitario != null ? `Precio de venta: ${formatearMoneda(Number(r.precio_unitario))}` : undefined,
      });
    } catch (e: any) {
      // Se conserva lo capturado y el renglón marca el error
      setCaptura(id, { texto, estado: 'error', error: e?.message || 'No se pudo guardar' });
    } finally {
      enVuelo.current.delete(id);
    }
  };

  const descargarExcel = () => {
    const filas = construirFilasPendientesExcel(productos);
    const ws = XLSX.utils.json_to_sheet(filas, { header: [...ENCABEZADOS_PENDIENTES] });
    ws['!cols'] = [{ wch: 38 }, { wch: 60 }, { wch: 10 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Pendientes de costo');
    const hoy = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Pendientes_de_costo_${hoy}.xlsx`);
  };

  const alElegirArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    try {
      const buf = await archivo.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const hoja = wb.Sheets[wb.SheetNames[0]];
      if (!hoja) throw new Error('El archivo no tiene hojas');
      const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '' });
      const r = analizarSubidaCostos(filas, productos);
      setResultadoAplicar(null);
      setVistaPrevia({ nombreArchivo: archivo.name, ...r });
    } catch (err: any) {
      toast.error('No se pudo leer el archivo', { description: err?.message });
    }
  };

  const confirmarSubida = async () => {
    if (!vistaPrevia || aplicando || !canEdit) return;
    setAplicando(true);
    let ok = 0;
    const fallos: Array<{ id: string; error: string }> = [];
    for (const f of vistaPrevia.filas) {
      if (f.estado !== 'actualiza' || f.costo == null) continue;
      if (enVuelo.current.has(f.id)) continue;
      enVuelo.current.add(f.id);
      try {
        const r = await guardarCostoProducto(f.id, f.costo);
        if (!(Number(r?.costo) > 0)) throw new Error('El servidor no confirmó el costo guardado');
        quitarRenglon(f.id);
        ok += 1;
      } catch (e: any) {
        fallos.push({ id: f.id, error: e?.message || 'No se pudo guardar' });
      } finally {
        enVuelo.current.delete(f.id);
      }
    }
    setResultadoAplicar({ ok, fallos });
    setAplicando(false);
    if (fallos.length === 0) toast.success(`${ok} costos guardados`);
    else toast.error(`${ok} guardados, ${fallos.length} con error`);
  };

  if (estado === 'cargando') {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" /> Cargando productos sin costo...
      </div>
    );
  }

  if (estado === 'error') {
    return (
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300 text-sm" role="alert">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <div className="flex-1">
          <span className="font-semibold">No se pudo cargar la lista.</span> {errorCarga}
        </div>
        <Button size="sm" variant="outline" onClick={cargar}>
          <RefreshCw className="h-4 w-4 mr-2" /> Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="border-border/60">
        <CardHeader className="py-4 px-6 border-b border-border/40">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-semibold text-foreground flex items-center gap-3">
                Pendientes de costo
                <Badge variant="outline" className="font-mono" data-testid="contador-faltan">
                  Faltan {productos.length}
                </Badge>
              </CardTitle>
              <CardDescription className="text-sm">
                Escribe el costo y presiona Enter o Guardar. El precio de venta se calcula solo y el producto sale de esta lista.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={descargarExcel} disabled={productos.length === 0}>
                <Download className="h-4 w-4 mr-2" /> Descargar Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!canEdit || productos.length === 0}
                onClick={() => inputArchivo.current?.click()}
              >
                <Upload className="h-4 w-4 mr-2" /> Subir Excel
              </Button>
              <input
                ref={inputArchivo}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={alElegirArchivo}
                aria-label="Subir Excel de costos"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-4 space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre, unidad o categoría..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
          {busqueda.trim() && (
            <p className="text-xs text-muted-foreground">
              Mostrando {visibles.length} de {productos.length}
            </p>
          )}

          {productos.length === 0 ? (
            <div className="flex items-center gap-2 p-6 text-sm text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" /> Todos los productos tienen costo.
            </div>
          ) : visibles.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground text-center">Ningún producto coincide con la búsqueda.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground border-b border-border">
                    <th className="py-2 pr-3 font-medium">Producto</th>
                    <th className="py-2 pr-3 font-medium">Unidad</th>
                    <th className="py-2 pr-3 font-medium">Categoría</th>
                    <th className="py-2 pr-3 font-medium">Tipo</th>
                    <th className="py-2 font-medium min-w-[16rem]">Costo (MXN)</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((p) => {
                    const c = capturas[p.id];
                    const guardando = c?.estado === 'guardando';
                    return (
                      <tr key={p.id} className="border-b border-border/40 align-top">
                        <td className="py-2 pr-3 text-foreground">{p.nombre}</td>
                        <td className="py-2 pr-3 font-mono text-xs">{p.unidad || '-'}</td>
                        <td className="py-2 pr-3 text-xs text-muted-foreground">{nombreCategoria(p.categoria_id)}</td>
                        <td className="py-2 pr-3 text-xs text-muted-foreground">
                          {p.tipo_item ? NOMBRE_TIPO[p.tipo_item] || p.tipo_item : '-'}
                        </td>
                        <td className="py-2">
                          <div className="flex items-center gap-2">
                            <Input
                              inputMode="decimal"
                              aria-label={`Costo de ${p.nombre}`}
                              aria-invalid={c?.estado === 'error'}
                              disabled={!canEdit || guardando}
                              value={c?.texto ?? ''}
                              placeholder="0.00"
                              onChange={(e) => setCaptura(p.id, { texto: e.target.value, estado: 'idle' })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  guardarRenglon(p.id);
                                }
                              }}
                              className="h-8 w-32 font-mono text-sm"
                            />
                            <Button
                              size="sm"
                              className="h-8"
                              disabled={!canEdit || guardando || !(c?.texto ?? '').trim()}
                              onClick={() => guardarRenglon(p.id)}
                            >
                              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}
                            </Button>
                          </div>
                          {c?.estado === 'error' && (
                            <p className="mt-1 text-xs text-red-600 dark:text-red-400" role="alert">
                              {c.error}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Vista previa de la subida: no guarda nada hasta confirmar */}
      <Dialog open={!!vistaPrevia} onOpenChange={(o) => { if (!o && !aplicando) setVistaPrevia(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Vista previa de costos</DialogTitle>
            <DialogDescription>
              {vistaPrevia?.nombreArchivo} — todavía no se guardó nada.
            </DialogDescription>
          </DialogHeader>
          {vistaPrevia && (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline" className="font-mono">Se actualizan: {vistaPrevia.actualizan}</Badge>
                <Badge variant="outline" className="font-mono">Con error: {vistaPrevia.errores}</Badge>
                <Badge variant="outline" className="font-mono">Sin costo (omitidas): {vistaPrevia.omitidas}</Badge>
              </div>
              {vistaPrevia.errores > 0 && (
                <ul className="max-h-48 overflow-y-auto text-xs space-y-1 border border-border rounded p-2">
                  {vistaPrevia.filas.filter((f) => f.estado === 'error').map((f) => (
                    <li key={`${f.fila}-${f.id}`} className="text-red-700 dark:text-red-400">
                      Fila {f.fila}{f.id ? ` (${f.id})` : ''}: {f.error}
                    </li>
                  ))}
                </ul>
              )}
              {resultadoAplicar && (
                <div className="text-xs space-y-1" role="status">
                  <p>Guardados: {resultadoAplicar.ok}. Con error al guardar: {resultadoAplicar.fallos.length}.</p>
                  {resultadoAplicar.fallos.map((f) => (
                    <p key={f.id} className="text-red-700 dark:text-red-400">{f.id}: {f.error}</p>
                  ))}
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={aplicando} onClick={() => setVistaPrevia(null)}>
              {resultadoAplicar ? 'Cerrar' : 'Cancelar'}
            </Button>
            {!resultadoAplicar && (
              <Button disabled={aplicando || !vistaPrevia || vistaPrevia.actualizan === 0} onClick={confirmarSubida}>
                {aplicando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                Guardar {vistaPrevia?.actualizan ?? 0} costos
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

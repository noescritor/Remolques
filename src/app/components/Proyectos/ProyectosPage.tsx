import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { proyectosApi, ProyectoResumenItem } from './proyectosApi';

interface ProyectosPageProps {
  clientes?: Array<{ id: string; nombre_razon_social?: string; nombre?: string; nombre_contacto?: string }>;
}

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  activo: {
    texto: 'Activo',
    clase: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  },
  cerrado: {
    texto: 'Cerrado',
    clase: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30',
  },
  cancelado: {
    texto: 'Cancelado',
    clase: 'bg-destructive/10 text-destructive border-destructive/30',
  },
  fusionado: {
    texto: 'Fusionado',
    clase: 'bg-muted text-muted-foreground border-border',
  },
};

const ETIQUETA_ORIGEN: Record<string, string> = {
  cotizacion: 'Cotización',
  manual: 'Manual',
  migracion: 'Migración',
  carga_inicial: 'Carga inicial',
};

export function ProyectosPage({ clientes = [] }: ProyectosPageProps) {
  const navigate = useNavigate();

  const [items, setItems] = useState<ProyectoResumenItem[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [totalPaginas, setTotalPaginas] = useState(1);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filtros
  const [busqueda, setBusqueda] = useState('');
  const [busquedaAplicada, setBusquedaAplicada] = useState('');
  const [estado, setEstado] = useState('activo');
  const [origen, setOrigen] = useState('todos');
  const [clienteId, setClienteId] = useState('todos');

  // Modal nuevo proyecto
  const [modalNuevo, setModalNuevo] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoClienteId, setNuevoClienteId] = useState('ninguno');
  const [nuevaFecha, setNuevaFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [nuevasNotas, setNuevasNotas] = useState('');
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await proyectosApi.listar({
        estado: estado === 'todos' ? undefined : estado,
        origen: origen === 'todos' ? undefined : origen,
        cliente_id: clienteId === 'todos' ? undefined : clienteId,
        busqueda: busquedaAplicada || undefined,
        pagina,
        limite: 30,
        incluir_fusionados: estado === 'fusionado' || estado === 'todos',
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPaginas(res.total_paginas || 1);
    } catch (err: any) {
      setError(err?.message || 'No se pudieron cargar los proyectos.');
    } finally {
      setCargando(false);
    }
  }, [estado, origen, clienteId, busquedaAplicada, pagina]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const handleBuscar = (e: React.FormEvent) => {
    e.preventDefault();
    setPagina(1);
    setBusquedaAplicada(busqueda.trim());
  };

  const handleCrearProyecto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevoNombre.trim()) {
      toast.error('Ingresa el nombre del proyecto.');
      return;
    }
    setGuardandoNuevo(true);
    try {
      const creado = await proyectosApi.crear({
        nombre: nuevoNombre.trim(),
        cliente_id: nuevoClienteId === 'ninguno' ? null : nuevoClienteId,
        fecha_pedido: nuevaFecha || null,
        notas: nuevasNotas.trim() || null,
      });
      toast.success(`Proyecto ${creado.folio} creado.`);
      setModalNuevo(false);
      setNuevoNombre('');
      setNuevoClienteId('ninguno');
      setNuevasNotas('');
      navigate(`/proyectos/${creado.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo crear el proyecto.');
    } finally {
      setGuardandoNuevo(false);
    }
  };

  return (
    <div className="space-y-4 max-w-full overflow-x-hidden">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-primary shrink-0" />
            <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">Proyectos</h1>
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Trazabilidad por pedido: equipos, cotizaciones, compras, facturas, almacén y bitácora.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={cargar} disabled={cargando}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${cargando ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button size="sm" onClick={() => setModalNuevo(true)}>
            <Plus className="w-4 h-4 mr-1.5" />
            Nuevo proyecto
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-border bg-card p-3 sm:p-4 space-y-3">
        <form onSubmit={handleBuscar} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por folio, nombre, cliente, equipo, cotización o UUID..."
              className="pl-9 text-sm"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm" className="shrink-0">
            Buscar
          </Button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Select
            value={estado}
            onValueChange={(v) => {
              setEstado(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="activo">Estado: Activos</SelectItem>
              <SelectItem value="cerrado">Estado: Cerrados</SelectItem>
              <SelectItem value="cancelado">Estado: Cancelados</SelectItem>
              <SelectItem value="fusionado">Estado: Fusionados</SelectItem>
              <SelectItem value="todos">Estado: Todos</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={origen}
            onValueChange={(v) => {
              setOrigen(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Origen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Origen: Todos</SelectItem>
              <SelectItem value="cotizacion">Cotización</SelectItem>
              <SelectItem value="manual">Manual</SelectItem>
              <SelectItem value="migracion">Migración</SelectItem>
              <SelectItem value="carga_inicial">Carga inicial</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={clienteId}
            onValueChange={(v) => {
              setClienteId(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Cliente" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Cliente: Todos</SelectItem>
              {clientes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nombre_razon_social || c.nombre || c.nombre_contacto || c.id}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Estado de error */}
      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Error al cargar proyectos</div>
              <div className="text-xs opacity-90">{error}</div>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={cargar} className="border-destructive/40 text-destructive">
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Reintentar
          </Button>
        </div>
      )}

      {/* Lista / Tabla */}
      {cargando ? (
        <div className="rounded-xl border border-border bg-card p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando proyectos...
        </div>
      ) : !error && items.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center space-y-2">
          <div className="text-sm font-medium text-foreground">No hay proyectos con estos filtros</div>
          <p className="text-xs text-muted-foreground">
            Ajusta los filtros o crea un proyecto nuevo para agrupar equipos y documentos.
          </p>
        </div>
      ) : !error ? (
        <>
          {/* Vista móvil (tarjetas < md, sin scroll horizontal) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {items.map((p) => {
              const est = ETIQUETA_ESTADO[p.estado] || { texto: p.estado, clase: 'bg-muted text-foreground border-border' };
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate(`/proyectos/${p.id}`)}
                  className="text-left rounded-xl border border-border bg-card p-4 space-y-2 hover:border-primary/40 transition-colors w-full"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">{p.folio}</span>
                    <Badge variant="outline" className={`text-[11px] ${est.clase}`}>
                      {est.texto}
                    </Badge>
                  </div>
                  <div className="font-semibold text-sm text-foreground break-words">{p.nombre}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    Cliente: {p.cliente_nombre || 'Sin cliente'}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-muted-foreground">
                    <span>Equipos: <strong className="text-foreground">{p.conteos.equipos}</strong></span>
                    <span>Cotiz.: <strong className="text-foreground">{p.conteos.cotizaciones}</strong></span>
                    <span>Compras: <strong className="text-foreground">{p.conteos.compras}</strong></span>
                    <span>Fact. cliente: <strong className="text-foreground">{p.conteos.facturas_cliente}</strong></span>
                    <span>
                      Almacén:{' '}
                      <strong className="text-foreground">
                        {p.avance_almacen.porcentaje !== null ? `${p.avance_almacen.porcentaje}%` : '—'}
                      </strong>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Vista escritorio (tabla >= md) */}
          <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Folio</th>
                  <th className="text-left px-4 py-3 font-medium">Proyecto</th>
                  <th className="text-left px-4 py-3 font-medium">Cliente</th>
                  <th className="text-left px-4 py-3 font-medium">Estado</th>
                  <th className="text-left px-4 py-3 font-medium">Origen</th>
                  <th className="text-center px-3 py-3 font-medium">Equipos</th>
                  <th className="text-center px-3 py-3 font-medium">Cotiz.</th>
                  <th className="text-center px-3 py-3 font-medium">Compras</th>
                  <th className="text-center px-3 py-3 font-medium">Fact. Cli.</th>
                  <th className="text-center px-3 py-3 font-medium">Almacén</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => {
                  const est = ETIQUETA_ESTADO[p.estado] || { texto: p.estado, clase: 'bg-muted text-foreground border-border' };
                  return (
                    <tr
                      key={p.id}
                      onClick={() => navigate(`/proyectos/${p.id}`)}
                      className="hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {p.folio}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{p.nombre}</div>
                        {p.fecha_pedido && (
                          <div className="text-xs text-muted-foreground">Pedido: {p.fecha_pedido}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-foreground">
                        {p.cliente_nombre || <span className="text-muted-foreground">Sin cliente</span>}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={`text-[11px] ${est.clase}`}>
                          {est.texto}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {ETIQUETA_ORIGEN[p.origen] || p.origen}
                      </td>
                      <td className="px-3 py-3 text-center font-medium text-foreground">{p.conteos.equipos}</td>
                      <td className="px-3 py-3 text-center text-muted-foreground">{p.conteos.cotizaciones}</td>
                      <td className="px-3 py-3 text-center text-muted-foreground">{p.conteos.compras}</td>
                      <td className="px-3 py-3 text-center text-muted-foreground">{p.conteos.facturas_cliente}</td>
                      <td className="px-3 py-3 text-center text-xs font-medium text-foreground">
                        {p.avance_almacen.porcentaje !== null ? `${p.avance_almacen.porcentaje}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginación */}
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
            <span>
              Mostrando {items.length} de {total} proyectos (página {pagina} de {totalPaginas})
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={pagina <= 1}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pagina >= totalPaginas}
                onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </>
      ) : null}

      {/* Modal Nuevo Proyecto */}
      <Dialog open={modalNuevo} onOpenChange={setModalNuevo}>
        <DialogContent className="sm:max-w-md bg-card text-card-foreground border-border">
          <DialogHeader>
            <DialogTitle>Nuevo proyecto</DialogTitle>
            <DialogDescription>
              Crea un pedido para agrupar equipos, cotizaciones, compras y facturas.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCrearProyecto} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="proy-nombre" className="text-xs">Nombre del proyecto *</Label>
              <Input
                id="proy-nombre"
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value)}
                placeholder="Ej. Transportes Norte — 2 Plataformas 40 ft"
                required
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Cliente (opcional)</Label>
              <Select value={nuevoClienteId} onValueChange={setNuevoClienteId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Sin cliente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguno">Sin cliente asignado</SelectItem>
                  {clientes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nombre_razon_social || c.nombre || c.nombre_contacto || c.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="proy-fecha" className="text-xs">Fecha de pedido</Label>
              <Input
                id="proy-fecha"
                type="date"
                value={nuevaFecha}
                onChange={(e) => setNuevaFecha(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="proy-notas" className="text-xs">Notas</Label>
              <Textarea
                id="proy-notas"
                value={nuevasNotas}
                onChange={(e) => setNuevasNotas(e.target.value)}
                placeholder="Observaciones generales del pedido..."
                rows={3}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalNuevo(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={guardandoNuevo}>
                {guardandoNuevo && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Crear proyecto
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

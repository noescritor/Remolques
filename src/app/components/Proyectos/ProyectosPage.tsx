import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { CobranzaMonedaResumen, CobranzaProyectoResumen, proyectosApi, ProyectoResumenItem } from './proyectosApi';
import { MargenProyectoResumen, obtenerMargenesProyectos } from './proyectoCostosApi';

const ETIQUETA_SITUACION: Record<string, { texto: string; clase: string }> = {
  sin_equipos: {
    texto: 'Sin equipos',
    clase: 'bg-muted text-muted-foreground border-border',
  },
  por_iniciar: {
    texto: 'Por iniciar',
    clase: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
  },
  en_produccion: {
    texto: 'En producción',
    clase: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30',
  },
  terminado: {
    texto: 'Terminado',
    clase: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
  },
};

function formatearMonedaLista(n: number | null | undefined, moneda = 'MXN'): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return '$0.00';
  return num.toLocaleString('es-MX', { style: 'currency', currency: moneda === 'USD' ? 'USD' : 'MXN' });
}

function extraerResumenesCobranza(cob?: CobranzaProyectoResumen | null): CobranzaMonedaResumen[] {
  if (!cob || typeof cob !== 'object') return [];
  if ('moneda' in cob && typeof (cob as any).moneda === 'string') {
    return [cob as CobranzaMonedaResumen];
  }
  const lista: CobranzaMonedaResumen[] = [];
  for (const [k, v] of Object.entries(cob)) {
    if (k === 'alertas' || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    lista.push(v as CobranzaMonedaResumen);
  }
  return lista;
}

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
  const [puedeVerCostos, setPuedeVerCostos] = useState(false);
  const [margenes, setMargenes] = useState<Record<string, MargenProyectoResumen>>({});
  const [cargandoMargenes, setCargandoMargenes] = useState(false);
  const [errorMargenes, setErrorMargenes] = useState<string | null>(null);
  const margenesReqRef = useRef(0);

  // Filtros
  const [busqueda, setBusqueda] = useState('');
  const [busquedaAplicada, setBusquedaAplicada] = useState('');
  const [estado, setEstado] = useState('activo');
  const [origen, setOrigen] = useState('todos');
  const [clienteId, setClienteId] = useState('todos');
  const [situacion, setSituacion] = useState('todas');
  const [soloAtrasados, setSoloAtrasados] = useState(false);
  const [soloConSaldo, setSoloConSaldo] = useState(false);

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
        situacion: situacion === 'todas' ? undefined : situacion,
        atrasado: soloAtrasados || undefined,
        con_saldo: soloConSaldo || undefined,
        busqueda: busquedaAplicada || undefined,
        pagina,
        limite: 30,
        incluir_fusionados: estado === 'fusionado' || estado === 'todos',
      });
      const listaItems = res.items || [];
      const verCostos = Boolean(res.permisos?.puede_ver_costos);
      setItems(listaItems);
      setTotal(res.total || 0);
      setTotalPaginas(res.total_paginas || 1);
      setPuedeVerCostos(verCostos);

      const reqId = ++margenesReqRef.current;
      if (verCostos && listaItems.length > 0) {
        setCargandoMargenes(true);
        setErrorMargenes(null);
        setMargenes({});
        obtenerMargenesProyectos(listaItems.map((it) => it.id))
          .then((resMargenes) => {
            if (margenesReqRef.current !== reqId) return;
            setMargenes(resMargenes.margenes || {});
          })
          .catch((errMargen: any) => {
            if (margenesReqRef.current !== reqId) return;
            setErrorMargenes(errMargen?.message || 'No se pudieron cargar los márgenes reales.');
          })
          .finally(() => {
            if (margenesReqRef.current !== reqId) return;
            setCargandoMargenes(false);
          });
      } else {
        setCargandoMargenes(false);
        setErrorMargenes(null);
        setMargenes({});
      }
    } catch (err: any) {
      setError(err?.message || 'No se pudieron cargar los proyectos.');
    } finally {
      setCargando(false);
    }
  }, [estado, origen, clienteId, situacion, soloAtrasados, soloConSaldo, busquedaAplicada, pagina]);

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

  const renderMargenReal = (proyectoId: string) => {
    if (cargandoMargenes) {
      return <span className="font-mono text-muted-foreground/50">—</span>;
    }
    if (errorMargenes) {
      return (
        <span className="text-destructive font-medium" title={errorMargenes}>
          Error
        </span>
      );
    }
    const m = margenes[proyectoId];
    if (!m || m.margen_real_pct === null || m.margen_real_pct === undefined) {
      return <span className="font-mono text-muted-foreground">—</span>;
    }
    const notas: string[] = [];
    if (m.parcial) notas.push('Proyecto en proceso: el costo aún no está completo');
    if (m.avisos > 0) {
      notas.push(`${m.avisos} ${m.avisos === 1 ? 'aviso' : 'avisos'}: ver pestaña Costos`);
    }
    const titulo = notas.length > 0 ? notas.join(' · ') : undefined;
    const texto = `${m.margen_real_pct.toFixed(1)}%`;

    if (m.margen_real_pct < 0) {
      return (
        <span className="font-mono font-semibold" style={{ color: '#FF919F' }} title={titulo}>
          {texto}
        </span>
      );
    }
    if (m.parcial || m.avisos > 0) {
      return (
        <span className="font-mono font-semibold" style={{ color: '#FFD391' }} title={titulo}>
          {texto}
        </span>
      );
    }
    return (
      <span className="font-mono font-semibold text-foreground" title={titulo}>
        {texto}
      </span>
    );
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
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
            value={situacion}
            onValueChange={(v) => {
              setSituacion(v);
              setPagina(1);
            }}
          >
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Situación" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Situación: Todas</SelectItem>
              <SelectItem value="sin_equipos">Sin equipos</SelectItem>
              <SelectItem value="por_iniciar">Por iniciar</SelectItem>
              <SelectItem value="en_produccion">En producción</SelectItem>
              <SelectItem value="terminado">Terminado</SelectItem>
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

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={soloAtrasados ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => {
              setSoloAtrasados((v) => !v);
              setPagina(1);
            }}
          >
            Solo atrasados
          </Button>
          <Button
            type="button"
            size="sm"
            variant={soloConSaldo ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => {
              setSoloConSaldo((v) => !v);
              setPagina(1);
            }}
          >
            Con saldo pendiente
          </Button>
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
              const seg = p.seguimiento;
              const sitInfo = seg ? ETIQUETA_SITUACION[seg.situacion] : null;
              const cobs = extraerResumenesCobranza(p.cobranza);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate(`/proyectos/${p.id}`)}
                  className="text-left rounded-xl border border-border bg-card p-4 space-y-2.5 hover:border-primary/40 transition-colors w-full min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-primary">{p.folio}</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {sitInfo && (
                        <Badge variant="outline" className={`text-[10px] ${sitInfo.clase}`}>
                          {sitInfo.texto}
                        </Badge>
                      )}
                      <Badge variant="outline" className={`text-[10px] ${est.clase}`}>
                        {est.texto}
                      </Badge>
                    </div>
                  </div>
                  <div className="font-semibold text-sm text-foreground break-words">{p.nombre}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    Cliente: {p.cliente_nombre || 'Sin cliente'}
                  </div>

                  {/* Barra de avance de producción */}
                  {seg && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-muted-foreground">Avance producción</span>
                        <span className="font-mono font-semibold text-foreground">
                          {seg.avance_produccion.porcentaje !== null ? `${seg.avance_produccion.porcentaje}%` : '—'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all"
                          style={{ width: `${seg.avance_produccion.porcentaje ?? 0}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                    <div className="text-muted-foreground">
                      Compromiso:{' '}
                      <strong className={seg?.atrasado ? 'text-destructive' : 'text-foreground'}>
                        {seg?.fecha_compromiso || '—'}
                      </strong>
                      {seg?.atrasado && (
                        <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-semibold text-[10px]">
                          Atrasado
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground">
                      Saldo:{' '}
                      <strong className="font-mono text-foreground">
                        {cobs.length > 0
                          ? cobs.map((c) => `${formatearMonedaLista(c.saldo, c.moneda)}${cobs.length > 1 ? ` ${c.moneda}` : ''}`).join(' / ')
                          : '—'}
                      </strong>
                    </div>
                    {puedeVerCostos && (
                      <div className="text-muted-foreground">
                        Margen real: {renderMargenReal(p.id)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1 border-t border-border/50 text-[11px] text-muted-foreground">
                    <span>Equipos: <strong className="text-foreground">{p.conteos.equipos}</strong></span>
                    <span>Almacén: <strong className="text-foreground">{p.avance_almacen.porcentaje !== null ? `${p.avance_almacen.porcentaje}%` : '—'}</strong></span>
                    {p.tareas_resumen && (
                      <span>
                        Tareas: <strong className="text-foreground">{p.tareas_resumen.abiertas}</strong>
                        {p.tareas_resumen.vencidas > 0 && (
                          <span className="text-destructive font-semibold ml-1">({p.tareas_resumen.vencidas} venc.)</span>
                        )}
                      </span>
                    )}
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
                  <th className="text-left px-3 py-3 font-medium">Folio</th>
                  <th className="text-left px-3 py-3 font-medium">Proyecto</th>
                  <th className="text-left px-3 py-3 font-medium">Cliente</th>
                  <th className="text-left px-3 py-3 font-medium">Situación</th>
                  <th className="text-left px-3 py-3 font-medium">Avance</th>
                  <th className="text-left px-3 py-3 font-medium">Compromiso</th>
                  <th className="text-right px-3 py-3 font-medium">Saldo</th>
                  {puedeVerCostos && (
                    <th className="text-right px-3 py-3 font-medium whitespace-nowrap">Margen real</th>
                  )}
                  <th className="text-center px-3 py-3 font-medium">Equipos</th>
                  <th className="text-center px-3 py-3 font-medium">Tareas</th>
                  <th className="text-center px-3 py-3 font-medium">Almacén</th>
                  <th className="text-left px-3 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => {
                  const est = ETIQUETA_ESTADO[p.estado] || { texto: p.estado, clase: 'bg-muted text-foreground border-border' };
                  const seg = p.seguimiento;
                  const sitInfo = seg ? ETIQUETA_SITUACION[seg.situacion] : null;
                  const cobs = extraerResumenesCobranza(p.cobranza);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => navigate(`/proyectos/${p.id}`)}
                      className="hover:bg-muted/40 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-3 font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {p.folio}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-foreground">{p.nombre}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {ETIQUETA_ORIGEN[p.origen] || p.origen}
                          {p.fecha_pedido ? ` · Pedido: ${p.fecha_pedido}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-foreground">
                        {p.cliente_nombre || <span className="text-muted-foreground">Sin cliente</span>}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {sitInfo ? (
                          <Badge variant="outline" className={`text-[11px] ${sitInfo.clase}`}>
                            {sitInfo.texto}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 min-w-[115px]">
                        {seg ? (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono font-semibold text-foreground">
                                {seg.avance_produccion.porcentaje !== null ? `${seg.avance_produccion.porcentaje}%` : '—'}
                              </span>
                              {seg.avance_produccion.fases_totales > 0 && (
                                <span className="text-[10px] text-muted-foreground">
                                  {seg.avance_produccion.fases_terminadas}/{seg.avance_produccion.fases_totales}
                                </span>
                              )}
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                              <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${seg.avance_produccion.porcentaje ?? 0}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-xs">
                        {seg?.fecha_compromiso ? (
                          <div className="flex flex-col gap-0.5">
                            <span className={seg.atrasado ? 'font-semibold text-destructive' : 'text-foreground'}>
                              {seg.fecha_compromiso}
                            </span>
                            {seg.atrasado && (
                              <span className="inline-flex w-fit items-center px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-semibold text-[10px]">
                                Atrasado
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs whitespace-nowrap">
                        {cobs.length > 0 ? (
                          <div className="space-y-0.5">
                            {cobs.map((c) => (
                              <div
                                key={c.moneda}
                                className={c.saldo > 0.005 ? 'font-semibold text-foreground' : 'text-muted-foreground'}
                              >
                                {formatearMonedaLista(c.saldo, c.moneda)}
                                {cobs.length > 1 ? ` ${c.moneda}` : ''}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      {puedeVerCostos && (
                        <td className="px-3 py-3 text-right text-xs whitespace-nowrap">
                          {renderMargenReal(p.id)}
                        </td>
                      )}
                      <td className="px-3 py-3 text-center font-medium text-foreground">{p.conteos.equipos}</td>
                      <td className="px-3 py-3 text-center text-xs whitespace-nowrap">
                        {p.tareas_resumen ? (
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="font-mono font-medium text-foreground">{p.tareas_resumen.abiertas}</span>
                            {p.tareas_resumen.vencidas > 0 && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-destructive/10 text-destructive font-semibold text-[10px]">
                                {p.tareas_resumen.vencidas} venc.
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center text-xs font-medium text-foreground">
                        {p.avance_almacen.porcentaje !== null ? `${p.avance_almacen.porcentaje}%` : '—'}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <Badge variant="outline" className={`text-[11px] ${est.clase}`}>
                          {est.texto}
                        </Badge>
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

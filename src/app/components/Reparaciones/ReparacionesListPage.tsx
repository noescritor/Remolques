import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { formatearMoneda } from '../../utils/calculations';
import {
  ETIQUETA_ESTATUS_REPARACION,
  traducirErrorReparaciones,
  type EstatusReparacion,
} from '../../utils/reparacionesCalc';
import {
  reparacionesApi,
  type ClienteBasicoDto,
  type ReparacionListaItemDto,
  type ReparacionTipoDto,
} from './reparacionesApi';
import { NuevaReparacionModal } from './NuevaReparacionModal';

const ESTATUS_LISTA: EstatusReparacion[] = [
  'recibida',
  'en_revision',
  'cotizada',
  'aprobada',
  'en_proceso',
  'terminada',
  'entregada',
  'cancelada',
];

function varianteEstatus(estatus: EstatusReparacion): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (estatus === 'cancelada') return 'destructive';
  if (estatus === 'aprobada' || estatus === 'terminada' || estatus === 'entregada') return 'default';
  if (estatus === 'cotizada' || estatus === 'en_proceso') return 'secondary';
  return 'outline';
}

export function ReparacionesListPage() {
  const navigate = useNavigate();

  const [estadoCarga, setEstadoCarga] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [reparaciones, setReparaciones] = useState<ReparacionListaItemDto[]>([]);
  const [clientes, setClientes] = useState<ClienteBasicoDto[]>([]);
  const [tipos, setTipos] = useState<ReparacionTipoDto[]>([]);
  const [avisoAuxiliar, setAvisoAuxiliar] = useState<string | null>(null);

  const [filtroEstatus, setFiltroEstatus] = useState<string>('todos');
  const [filtroCliente, setFiltroCliente] = useState<string>('todos');
  const [soloGarantias, setSoloGarantias] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [modalNuevaOpen, setModalNuevaOpen] = useState(false);

  const cargarTodo = useCallback(async (esRefresco = false) => {
    if (!esRefresco) setEstadoCarga('cargando');
    setErrorCarga(null);
    setAvisoAuxiliar(null);

    const [repRes, cliRes, tipRes] = await Promise.allSettled([
      reparacionesApi.listarReparaciones({
        estatus: filtroEstatus === 'todos' ? undefined : filtroEstatus,
        cliente_id: filtroCliente === 'todos' ? undefined : filtroCliente,
        garantia: soloGarantias || undefined,
        q: busqueda.trim() || undefined,
      }),
      reparacionesApi.listarClientes(),
      reparacionesApi.listarTipos(),
    ]);

    if (repRes.status === 'fulfilled') {
      setReparaciones(repRes.value);
      setEstadoCarga('ok');
    } else {
      setErrorCarga(traducirErrorReparaciones(repRes.reason));
      // Si es refresco y ya teníamos datos, conservamos la lista anterior y mostramos aviso
      if (!esRefresco) setEstadoCarga('error');
    }

    const auxErrors: string[] = [];
    if (cliRes.status === 'fulfilled') setClientes(cliRes.value);
    else auxErrors.push('catálogo de clientes');

    if (tipRes.status === 'fulfilled') setTipos(tipRes.value);
    else auxErrors.push('catálogo de tipos');

    if (auxErrors.length > 0) {
      setAvisoAuxiliar(`No se pudo cargar: ${auxErrors.join(' y ')}.`);
    }
  }, [filtroEstatus, filtroCliente, soloGarantias, busqueda]);

  useEffect(() => {
    const timer = setTimeout(() => {
      cargarTodo(reparaciones.length > 0);
    }, 180);
    return () => clearTimeout(timer);
  }, [cargarTodo]);

  return (
    <div className="space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Wrench className="w-6 h-6 text-primary" />
            Reparaciones
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Órdenes de reparación, garantías y cotizaciones de equipos de clientes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => cargarTodo(true)}>
            <RefreshCw className="w-4 h-4 mr-1.5" />
            Actualizar
          </Button>
          <Button size="sm" onClick={() => setModalNuevaOpen(true)}>
            <Plus className="w-4 h-4 mr-1.5" />
            Nueva reparación
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por folio, cliente, placas o NIV..."
              className="pl-8"
            />
          </div>

          <Select value={filtroEstatus} onValueChange={setFiltroEstatus}>
            <SelectTrigger className="w-full sm:w-[175px]">
              <SelectValue placeholder="Estatus" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los estatus</SelectItem>
              {ESTATUS_LISTA.map((st) => (
                <SelectItem key={st} value={st}>
                  {ETIQUETA_ESTATUS_REPARACION[st]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filtroCliente} onValueChange={setFiltroCliente}>
            <SelectTrigger className="w-full sm:w-[210px]">
              <SelectValue placeholder="Cliente" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los clientes</SelectItem>
              {clientes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.nombre_razon_social}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer px-2 py-1 rounded-md border border-border bg-background">
            <input
              type="checkbox"
              checked={soloGarantias}
              onChange={(e) => setSoloGarantias(e.target.checked)}
              className="rounded border-border"
            />
            <ShieldCheck className="w-4 h-4 text-primary" />
            Solo garantías
          </label>
        </div>
      </div>

      {/* Aviso de error en refresco (conserva datos previos) o error auxiliar */}
      {errorCarga && estadoCarga === 'ok' && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            No se pudo actualizar la lista: {errorCarga}
          </span>
          <Button size="sm" variant="outline" onClick={() => cargarTodo(true)}>
            Reintentar
          </Button>
        </div>
      )}

      {avisoAuxiliar && (
        <div className="rounded-xl border border-amber-500/40 bg-card px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-foreground">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
            {avisoAuxiliar}
          </span>
          <Button size="sm" variant="ghost" onClick={() => cargarTodo(true)}>
            Reintentar
          </Button>
        </div>
      )}

      {/* Estado principal: cargando | error | vacío | ok */}
      {estadoCarga === 'cargando' && reparaciones.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          Cargando reparaciones...
        </div>
      ) : estadoCarga === 'error' ? (
        <div className="rounded-xl border border-destructive/50 bg-card p-8 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto" />
          <div className="text-sm font-medium text-foreground">Error al cargar las reparaciones</div>
          <p className="text-xs text-muted-foreground">{errorCarga}</p>
          <Button size="sm" variant="outline" onClick={() => cargarTodo(false)}>
            Reintentar
          </Button>
        </div>
      ) : reparaciones.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center space-y-2">
          <Wrench className="w-8 h-8 text-muted-foreground mx-auto" />
          <div className="text-sm font-medium text-foreground">No hay reparaciones con los filtros actuales</div>
          <p className="text-xs text-muted-foreground">
            Crea una nueva orden de reparación o limpia los filtros de búsqueda.
          </p>
        </div>
      ) : (
        <>
          {/* Tabla escritorio / tableta */}
          <div className="hidden md:block rounded-xl border border-border bg-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="py-2.5 px-3 font-medium">Folio</th>
                  <th className="py-2.5 px-3 font-medium">Cliente</th>
                  <th className="py-2.5 px-3 font-medium">Unidades</th>
                  <th className="py-2.5 px-3 font-medium">Trabajo</th>
                  <th className="py-2.5 px-3 font-medium">Entrada</th>
                  <th className="py-2.5 px-3 font-medium">Salida</th>
                  <th className="py-2.5 px-3 font-medium">Estatus</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total vigente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {reparaciones.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => navigate(`/reparaciones/${r.id}`)}
                    className="hover:bg-muted/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono font-semibold text-foreground whitespace-nowrap">
                      <div>{r.folio}</div>
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {r.es_garantia && <Badge variant="secondary" className="text-[10px]">Garantía</Badge>}
                        {r.sin_cobro && <Badge variant="outline" className="text-[10px]">No se cobra</Badge>}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-foreground font-medium">{r.cliente_nombre}</td>
                    <td className="py-2.5 px-3 text-muted-foreground text-xs">
                      {r.unidades.length === 0
                        ? '—'
                        : r.unidades
                            .map((u) => `${u.tipo}${u.placas ? ` (${u.placas})` : ''}`)
                            .join(', ')}
                    </td>
                    <td className="py-2.5 px-3 text-foreground text-xs max-w-[260px] truncate">
                      {r.trabajos.map((t) => t.trabajo).join(' · ') || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {r.fecha_entrada}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground whitespace-nowrap">
                      {r.fecha_salida || '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <Badge variant={varianteEstatus(r.estatus)}>
                        {ETIQUETA_ESTATUS_REPARACION[r.estatus] || r.estatus}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-right text-foreground whitespace-nowrap">
                      {r.sin_cobro ? (
                        'Sin cobro'
                      ) : r.total_vigente !== null ? (
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <span>{formatearMoneda(r.total_vigente)}</span>
                          {r.cotizacion_vigente?.estado === 'borrador' && (
                            <Badge variant="outline" className="text-[10px] font-sans px-1.5 py-0">
                              Borrador
                            </Badge>
                          )}
                        </span>
                      ) : (
                        'Sin cotizar'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tarjetas móvil (< 768px) */}
          <div className="md:hidden space-y-2.5">
            {reparaciones.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => navigate(`/reparaciones/${r.id}`)}
                className="w-full text-left rounded-xl border border-border bg-card p-3.5 space-y-2 hover:bg-muted/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-foreground">{r.folio}</span>
                  <Badge variant={varianteEstatus(r.estatus)}>
                    {ETIQUETA_ESTATUS_REPARACION[r.estatus] || r.estatus}
                  </Badge>
                </div>
                <div className="text-sm font-medium text-foreground">{r.cliente_nombre}</div>
                <div className="text-xs text-muted-foreground">
                  {r.unidades.map((u) => `${u.tipo}${u.placas ? ` (${u.placas})` : ''}`).join(', ') || 'Sin unidad'}
                </div>
                <div className="text-xs text-foreground line-clamp-2">
                  {r.trabajos.map((t) => t.trabajo).join(' · ') || '—'}
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-border/60 text-xs">
                  <span className="font-mono text-muted-foreground">
                    Ent: {r.fecha_entrada}
                    {r.fecha_salida ? ` · Sal: ${r.fecha_salida}` : ''}
                  </span>
                  <span className="font-mono font-semibold text-foreground inline-flex items-center gap-1.5">
                    {r.sin_cobro ? (
                      'Sin cobro'
                    ) : r.total_vigente !== null ? (
                      <>
                        <span>{formatearMoneda(r.total_vigente)}</span>
                        {r.cotizacion_vigente?.estado === 'borrador' && (
                          <Badge variant="outline" className="text-[10px] font-sans px-1.5 py-0">
                            Borrador
                          </Badge>
                        )}
                      </>
                    ) : (
                      'Sin cotizar'
                    )}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <NuevaReparacionModal
        open={modalNuevaOpen}
        onOpenChange={setModalNuevaOpen}
        clientes={clientes}
        tipos={tipos}
        onClienteCreado={(cli) => setClientes((prev) => [cli, ...prev])}
        onTipoCreado={(tp) => setTipos((prev) => [...prev, tp])}
        onCreada={async (newId) => {
          await cargarTodo(true);
          navigate(`/reparaciones/${newId}`);
        }}
      />
    </div>
  );
}

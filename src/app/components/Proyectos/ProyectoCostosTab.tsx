import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Ban, Loader2, Plus, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  CategoriaGasto,
  CostosApiError,
  costosApi,
  CostosProyecto,
  FacturaCxpResumen,
  FilaComparativo,
  GastoProyecto,
  PartidaCxpResumen,
} from './proyectoCostosApi';

const CATEGORIAS: Array<{ valor: CategoriaGasto; etiqueta: string }> = [
  { valor: 'servicio_externo', etiqueta: 'Servicio externo / maquila' },
  { valor: 'flete', etiqueta: 'Flete' },
  { valor: 'tramite', etiqueta: 'Trámite / placas' },
  { valor: 'viaticos', etiqueta: 'Viáticos' },
  { valor: 'otro', etiqueta: 'Otro' },
];
const etiquetaCategoria = (c: string) => CATEGORIAS.find((x) => x.valor === c)?.etiqueta || c;

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : mxn.format(n));
const fmtDif = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${mxn.format(n)}`);
const fmtPct = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${n}%`);

function hoyISO() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Texto de la diferencia: la alerta nunca depende solo del color. */
function TextoDiferencia({ fila }: { fila: FilaComparativo }) {
  if (fila.diferencia === null) return <span className="text-muted-foreground">—</span>;
  if (fila.sobre_presupuesto && fila.porcentaje !== null) {
    return (
      <span className="inline-flex flex-col items-end text-destructive font-semibold">
        <span>{fmtDif(fila.diferencia)}</span>
        <span className="inline-flex items-center gap-1 text-xs">
          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
          +{fila.porcentaje}% sobre presupuesto
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-end">
      <span>{fmtDif(fila.diferencia)}</span>
      {fila.porcentaje !== null && <span className="text-xs text-muted-foreground">{fmtPct(fila.porcentaje)}</span>}
    </span>
  );
}

interface ProyectoCostosTabProps {
  proyectoId: string;
  /** cancelado o fusionado: no admite gastos nuevos */
  proyectoEstado?: string | null;
}

export function ProyectoCostosTab({ proyectoId, proyectoEstado }: ProyectoCostosTabProps) {
  const [costos, setCostos] = useState<CostosProyecto | null>(null);
  const [gastos, setGastos] = useState<GastoProyecto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [c, g] = await Promise.all([costosApi.obtener(proyectoId), costosApi.listarGastos(proyectoId)]);
      setCostos(c);
      setGastos(g.gastos);
    } catch (err: any) {
      setCostos(null);
      setError(
        err instanceof CostosApiError && err.status === 403
          ? 'Solo propietarios y administradores pueden ver costos, sueldos y margen.'
          : err?.message || 'No se pudieron cargar los costos del proyecto.',
      );
    } finally {
      setCargando(false);
    }
  }, [proyectoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // ── Alta de gasto ──
  const [modalGasto, setModalGasto] = useState(false);
  const [categoria, setCategoria] = useState<CategoriaGasto>('servicio_externo');
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(hoyISO());
  const [equipoId, setEquipoId] = useState('proyecto');
  const [busquedaFactura, setBusquedaFactura] = useState('');
  const [facturas, setFacturas] = useState<FacturaCxpResumen[]>([]);
  const [buscandoFacturas, setBuscandoFacturas] = useState(false);
  const [facturaSel, setFacturaSel] = useState<FacturaCxpResumen | null>(null);
  const [partidas, setPartidas] = useState<PartidaCxpResumen[]>([]);
  const [partidaId, setPartidaId] = useState('ninguna');
  const [guardando, setGuardando] = useState(false);
  const [errorGasto, setErrorGasto] = useState<string | null>(null);

  const abrirGasto = () => {
    setCategoria('servicio_externo');
    setConcepto('');
    setMonto('');
    setFecha(hoyISO());
    setEquipoId('proyecto');
    setBusquedaFactura('');
    setFacturas([]);
    setFacturaSel(null);
    setPartidas([]);
    setPartidaId('ninguna');
    setErrorGasto(null);
    setModalGasto(true);
  };

  const buscarFacturas = async () => {
    setBuscandoFacturas(true);
    setErrorGasto(null);
    try {
      const r = await costosApi.buscarFacturasCxp(busquedaFactura);
      setFacturas(r.facturas || []);
    } catch (err: any) {
      setErrorGasto(err?.message || 'No se pudieron buscar facturas.');
    } finally {
      setBuscandoFacturas(false);
    }
  };

  const elegirFactura = async (f: FacturaCxpResumen) => {
    setFacturaSel(f);
    setPartidaId('ninguna');
    setPartidas([]);
    setErrorGasto(null);
    try {
      const r = await costosApi.partidasFacturaCxp(f.id);
      setPartidas((r.partidas || []).filter((p) => p.tipo === 'concepto'));
    } catch (err: any) {
      setErrorGasto(err?.message || 'No se pudieron cargar las partidas de la factura.');
    }
  };

  const guardarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorGasto(null);
    const montoNum = Number(monto);
    if (!concepto.trim()) return setErrorGasto('Captura el concepto del gasto.');
    if (!Number.isFinite(montoNum) || montoNum <= 0) return setErrorGasto('El monto debe ser mayor a 0 (MXN, sin IVA).');
    setGuardando(true);
    try {
      await costosApi.crearGasto(proyectoId, {
        categoria,
        concepto: concepto.trim(),
        monto: montoNum,
        fecha,
        orden_trabajo_id: equipoId === 'proyecto' ? null : equipoId,
        factura_proveedor_id: facturaSel?.id ?? null,
        partida_id: partidaId === 'ninguna' ? null : partidaId,
      });
      toast.success('Gasto registrado.');
      setModalGasto(false);
      await cargar();
    } catch (err: any) {
      setErrorGasto(err?.message || 'No se pudo registrar el gasto.');
    } finally {
      setGuardando(false);
    }
  };

  // ── Anulación ──
  const [gastoAnular, setGastoAnular] = useState<GastoProyecto | null>(null);
  const [motivo, setMotivo] = useState('');
  const [anulando, setAnulando] = useState(false);
  const [errorAnular, setErrorAnular] = useState<string | null>(null);

  const confirmarAnular = async () => {
    if (!gastoAnular) return;
    if (!motivo.trim()) return setErrorAnular('El motivo es obligatorio.');
    setAnulando(true);
    setErrorAnular(null);
    try {
      await costosApi.anularGasto(gastoAnular.id, motivo.trim());
      toast.success('Gasto anulado.');
      setGastoAnular(null);
      await cargar();
    } catch (err: any) {
      setErrorAnular(err?.message || 'No se pudo anular el gasto.');
    } finally {
      setAnulando(false);
    }
  };

  if (cargando && !costos) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center" role="status">
        <Loader2 className="w-4 h-4 animate-spin" /> Calculando costos...
      </div>
    );
  }

  if (error || !costos) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm space-y-3" role="alert">
        <div className="flex items-start gap-2 text-destructive">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error || 'No se pudieron cargar los costos del proyecto.'}</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => void cargar()} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" /> Reintentar
        </Button>
      </div>
    );
  }

  const admiteGastos = proyectoEstado !== 'cancelado' && proyectoEstado !== 'fusionado';
  const equiposVivos = costos.por_equipo.filter((e) => !e.cancelado);
  const nombreEquipo = (id: string | null) => {
    if (!id) return 'Del proyecto';
    const e = costos.por_equipo.find((x) => x.orden_trabajo_id === id);
    return e ? e.etiqueta || e.nomenclatura_id || 'Equipo' : 'Equipo';
  };

  return (
    <div className="space-y-5">
      {/* Avance */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-muted-foreground">
          Equipos terminados: <span className="font-semibold text-foreground">{costos.avance.equipos_terminados} de {costos.avance.equipos}</span>
          {' · '}Importes en MXN, sin IVA.
        </div>
        <Button size="sm" variant="outline" onClick={() => void cargar()} disabled={cargando} className="gap-1.5">
          <RefreshCw className={`w-3.5 h-3.5 ${cargando ? 'animate-spin' : ''}`} /> Actualizar
        </Button>
      </div>
      {costos.avance.parcial && costos.avance.nota && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm flex items-start gap-2" role="status">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{costos.avance.nota} El real seguirá creciendo.</span>
        </div>
      )}

      {/* Comparativo: tabla en pantallas medianas, tarjetas en celular */}
      <section aria-labelledby="costos-comparativo" className="space-y-2">
        <h3 id="costos-comparativo" className="text-sm font-semibold">Cotizado contra real</h3>
        <div className="hidden md:block rounded-xl border border-border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="text-left font-medium px-3 py-2">Concepto</th>
                <th scope="col" className="text-right font-medium px-3 py-2">Cotizado</th>
                <th scope="col" className="text-right font-medium px-3 py-2">Real</th>
                <th scope="col" className="text-right font-medium px-3 py-2">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {costos.filas.map((f) => (
                <tr key={f.clave} className={`border-t border-border/60 ${f.clave === 'costo_total' ? 'font-bold bg-muted/20' : ''}`}>
                  <td className={`px-3 py-2 ${f.clave === 'reposiciones' ? 'pl-6 text-muted-foreground' : ''}`}>
                    {f.concepto}
                    {f.clave === 'indirectos' && costos.indirectos_tasa_pct !== null && (
                      <span className="block text-xs text-muted-foreground font-normal">
                        Real = {costos.indirectos_tasa_pct}% del costo directo real (misma tasa del presupuesto)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{fmt(f.cotizado)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmt(f.real)}</td>
                  <td className="px-3 py-2 text-right font-mono"><TextoDiferencia fila={f} /></td>
                </tr>
              ))}
              <tr className="border-t border-border/60 font-bold">
                <td className="px-3 py-2">Precio de venta (subtotal)</td>
                <td className="px-3 py-2 text-right font-mono" colSpan={3}>{fmt(costos.precio_venta)}</td>
              </tr>
              <tr className="border-t border-border/60">
                <td className="px-3 py-2 font-bold">Utilidad y margen</td>
                <td className="px-3 py-2 text-right font-mono">
                  {fmt(costos.utilidad.cotizada)}
                  <span className="block text-xs text-muted-foreground">{costos.margen_pct.cotizado === null ? 'sin margen' : `${costos.margen_pct.cotizado}%`}</span>
                </td>
                <td className="px-3 py-2 text-right font-mono font-bold">
                  {fmt(costos.utilidad.real)}
                  <span className="block text-xs text-muted-foreground font-normal">{costos.margen_pct.real === null ? 'sin margen' : `${costos.margen_pct.real}%`}</span>
                </td>
                <td className="px-3 py-2" />
              </tr>
            </tbody>
          </table>
        </div>

        <div className="md:hidden space-y-2">
          {costos.filas.map((f) => (
            <div key={f.clave} className={`rounded-lg border border-border bg-card p-3 text-sm ${f.clave === 'costo_total' ? 'font-bold' : ''}`}>
              <div className="font-medium">{f.concepto}</div>
              <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Cotizado</dt>
                <dd className="text-right font-mono">{fmt(f.cotizado)}</dd>
                <dt className="text-muted-foreground">Real</dt>
                <dd className="text-right font-mono">{fmt(f.real)}</dd>
                <dt className="text-muted-foreground">Diferencia</dt>
                <dd className="text-right font-mono"><TextoDiferencia fila={f} /></dd>
              </dl>
            </div>
          ))}
          <div className="rounded-lg border border-border bg-card p-3 text-sm space-y-1">
            <div className="flex justify-between font-bold"><span>Precio de venta (subtotal)</span><span className="font-mono">{fmt(costos.precio_venta)}</span></div>
            <div className="flex justify-between"><span>Utilidad cotizada</span><span className="font-mono">{fmt(costos.utilidad.cotizada)} ({costos.margen_pct.cotizado === null ? 'sin margen' : `${costos.margen_pct.cotizado}%`})</span></div>
            <div className="flex justify-between font-bold"><span>Utilidad real</span><span className="font-mono">{fmt(costos.utilidad.real)} ({costos.margen_pct.real === null ? 'sin margen' : `${costos.margen_pct.real}%`})</span></div>
          </div>
        </div>
      </section>

      {/* Banderas */}
      <section aria-labelledby="costos-banderas" className="space-y-2">
        <h3 id="costos-banderas" className="text-sm font-semibold">Qué falta capturar o revisar</h3>
        {costos.banderas.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
            Sin pendientes: el cálculo no tiene datos faltantes.
          </div>
        ) : (
          <ul className="space-y-2">
            {costos.banderas.map((b) => (
              <li key={b.codigo} className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p>{b.mensaje}</p>
                    {b.detalle.length > 0 && (
                      <details className="mt-1 text-xs text-muted-foreground">
                        <summary className="cursor-pointer select-none">Ver detalle ({b.detalle.length})</summary>
                        <ul className="mt-1 space-y-0.5 break-words">
                          {b.detalle.slice(0, 20).map((d, i) => (
                            <li key={i}>{describirDetalle(d)}</li>
                          ))}
                          {b.detalle.length > 20 && <li>... y {b.detalle.length - 20} más</li>}
                        </ul>
                      </details>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Otros gastos */}
      <section aria-labelledby="costos-gastos" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="costos-gastos" className="text-sm font-semibold">Otros gastos (no pasan por almacén)</h3>
          <Button size="sm" onClick={abrirGasto} disabled={!admiteGastos} className="gap-1.5">
            <Plus className="w-3.5 h-3.5" /> Nuevo gasto
          </Button>
        </div>
        {!admiteGastos && <p className="text-xs text-muted-foreground">Un proyecto {proyectoEstado} no admite gastos nuevos.</p>}
        {gastos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
            Sin gastos registrados. Captura aquí maquila externa, fletes, placas o viáticos.
          </div>
        ) : (
          <ul className="space-y-2">
            {gastos.map((g) => (
              <li key={g.id} className={`rounded-lg border border-border bg-card p-3 text-sm ${g.anulado ? 'opacity-60' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className={`font-medium break-words ${g.anulado ? 'line-through' : ''}`}>{g.concepto}</div>
                    <div className="text-xs text-muted-foreground">
                      {etiquetaCategoria(g.categoria)} · {g.fecha} · {nombreEquipo(g.orden_trabajo_id)}
                      {g.partida_id && ' · partida de CxP'}
                    </div>
                    {g.anulado && (
                      <div className="text-xs text-destructive mt-0.5">Anulado: {g.motivo_anulacion}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">{fmt(g.monto)}</span>
                    {g.anulado ? (
                      <Badge variant="outline" className="text-xs">Anulado</Badge>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 text-destructive hover:text-destructive"
                        onClick={() => { setGastoAnular(g); setMotivo(''); setErrorAnular(null); }}
                      >
                        <Ban className="w-3.5 h-3.5" /> Anular
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Desglose por equipo */}
      <section aria-labelledby="costos-equipos" className="space-y-2">
        <h3 id="costos-equipos" className="text-sm font-semibold">Costo real por equipo</h3>
        <ul className="space-y-2">
          {costos.por_equipo.map((e) => (
            <li key={e.orden_trabajo_id} className="rounded-lg border border-border bg-card p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium break-words">
                  {e.etiqueta || e.nomenclatura_id || 'Equipo'}
                  {e.cancelado && <Badge variant="outline" className="ml-2 text-xs">Cancelado</Badge>}
                </span>
                <span className="font-mono font-semibold">{fmt(e.total)}</span>
              </div>
              <dl className="mt-1 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-muted-foreground">Material</dt><dd className="font-mono">{fmt(e.material)}</dd></div>
                <div><dt className="text-muted-foreground">Mano de obra</dt><dd className="font-mono">{fmt(e.mano_obra)}</dd></div>
                <div><dt className="text-muted-foreground">Gastos</dt><dd className="font-mono">{fmt(e.gastos)}</dd></div>
              </dl>
            </li>
          ))}
          <li className="rounded-lg border border-dashed border-border p-3 text-sm flex justify-between">
            <span>Gastos del proyecto (sin equipo)</span>
            <span className="font-mono font-semibold">{fmt(costos.del_proyecto.gastos)}</span>
          </li>
        </ul>
      </section>

      {/* Modal: nuevo gasto */}
      <Dialog open={modalGasto} onOpenChange={setModalGasto}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nuevo gasto del proyecto</DialogTitle>
            <DialogDescription>Gastos que no pasan por almacén. Monto en MXN, sin IVA.</DialogDescription>
          </DialogHeader>
          <form onSubmit={guardarGasto} className="space-y-3 text-sm">
            <div>
              <Label htmlFor="gasto-categoria">Categoría</Label>
              <Select value={categoria} onValueChange={(v) => setCategoria(v as CategoriaGasto)}>
                <SelectTrigger id="gasto-categoria" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIAS.map((c) => <SelectItem key={c.valor} value={c.valor}>{c.etiqueta}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="gasto-concepto">Concepto</Label>
              <Input id="gasto-concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={200} className="mt-1" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="gasto-monto">Monto (MXN, sin IVA)</Label>
                <Input id="gasto-monto" type="number" inputMode="decimal" min="0.01" step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} className="mt-1" required />
              </div>
              <div>
                <Label htmlFor="gasto-fecha">Fecha</Label>
                <Input id="gasto-fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1" required />
              </div>
            </div>
            <div>
              <Label htmlFor="gasto-equipo">Equipo</Label>
              <Select value={equipoId} onValueChange={setEquipoId}>
                <SelectTrigger id="gasto-equipo" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="proyecto">Del proyecto (sin equipo)</SelectItem>
                  {equiposVivos.map((e) => (
                    <SelectItem key={e.orden_trabajo_id} value={e.orden_trabajo_id}>{e.etiqueta || e.nomenclatura_id || 'Equipo'}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <fieldset className="rounded-lg border border-border p-3 space-y-2">
              <legend className="px-1 text-xs text-muted-foreground">Ligar a factura de proveedor (opcional)</legend>
              <div className="flex gap-2">
                <Input
                  value={busquedaFactura}
                  onChange={(e) => setBusquedaFactura(e.target.value)}
                  placeholder="Folio o proveedor"
                  aria-label="Buscar factura de proveedor"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscarFacturas(); } }}
                />
                <Button type="button" variant="outline" onClick={() => void buscarFacturas()} disabled={buscandoFacturas} className="gap-1.5 shrink-0">
                  {buscandoFacturas ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />} Buscar
                </Button>
              </div>
              {facturaSel ? (
                <div className="text-xs rounded bg-muted/40 p-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="break-words">Factura {facturaSel.folio} · {facturaSel.proveedor?.nombre || 'Proveedor'} · {facturaSel.moneda} {facturaSel.importe}</span>
                  <Button type="button" size="sm" variant="ghost" className="h-6" onClick={() => { setFacturaSel(null); setPartidas([]); setPartidaId('ninguna'); }}>Quitar</Button>
                </div>
              ) : (
                facturas.length > 0 && (
                  <ul className="max-h-40 overflow-y-auto space-y-1">
                    {facturas.map((f) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => void elegirFactura(f)} className="w-full text-left text-xs rounded border border-border p-2 hover:bg-muted/40 transition-colors">
                          {f.folio} · {f.proveedor?.nombre || 'Proveedor'} · {f.fecha_emision} · {f.moneda} {f.importe}
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              )}
              {facturaSel && (
                <div>
                  <Label htmlFor="gasto-partida" className="text-xs">Partida</Label>
                  <Select value={partidaId} onValueChange={setPartidaId}>
                    <SelectTrigger id="gasto-partida" className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ninguna">Sin partida (solo la factura)</SelectItem>
                      {partidas.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.descripcion} · {mxn.format(Number(p.importe))}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground mt-1">Una partida que ya entró a almacén no se puede registrar aquí: su costo llega por las entregas.</p>
                </div>
              )}
            </fieldset>

            {errorGasto && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive flex items-start gap-2" role="alert">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" /> {errorGasto}
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setModalGasto(false)} disabled={guardando}>Cancelar</Button>
              <Button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Registrar gasto'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: anular gasto */}
      <Dialog open={!!gastoAnular} onOpenChange={(o) => { if (!o) setGastoAnular(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Anular gasto</DialogTitle>
            <DialogDescription>
              {gastoAnular?.concepto} · {fmt(gastoAnular?.monto)}. Un gasto anulado deja de contar y no se puede reactivar ni borrar.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <Label htmlFor="gasto-motivo">Motivo de la anulación</Label>
            <Input id="gasto-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} autoFocus />
            {errorAnular && (
              <div className="text-xs text-destructive flex items-start gap-1.5" role="alert">
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" /> {errorAnular}
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setGastoAnular(null)} disabled={anulando}>Cancelar</Button>
            <Button variant="destructive" onClick={() => void confirmarAnular()} disabled={anulando}>{anulando ? 'Anulando...' : 'Anular gasto'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Una línea legible por renglón de detalle de una bandera. */
function describirDetalle(d: any): string {
  if (!d || typeof d !== 'object') return String(d);
  const partes: string[] = [];
  if (d.equipo) partes.push(String(d.equipo));
  if (d.descripcion) partes.push(String(d.descripcion));
  if (d.operario) partes.push(String(d.operario));
  if (Array.isArray(d.operarios) && d.operarios.length) partes.push(d.operarios.join(', '));
  if (d.fecha) partes.push(String(d.fecha));
  if (d.horas !== undefined) partes.push(`${d.horas} h`);
  if (d.costo_actual !== undefined) partes.push(`costo actual ${mxn.format(Number(d.costo_actual))}`);
  if (d.unidad_linea !== undefined) partes.push(`línea: ${d.unidad_linea ?? '?'} / producto: ${d.unidad_producto ?? '?'}`);
  if (d.motivo) partes.push(String(d.motivo).replace(/_/g, ' '));
  if (Array.isArray(d.folios)) partes.push(`Cotización ${d.raiz_folio ?? ''}: ${d.folios.join(', ')}`);
  return partes.length ? partes.join(' · ') : JSON.stringify(d);
}

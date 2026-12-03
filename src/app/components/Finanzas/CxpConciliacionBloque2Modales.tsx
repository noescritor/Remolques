import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Plus,
  ReceiptText,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { formatearMonedaDe, fechaLocalISO } from '../../utils/cuentasPorPagar';
import { importarPagosEnLotes, TAMANO_LOTE_IMPORTACION_PAGOS } from '../../utils/conciliacionLotes';
import { construirFilasComplementosPorPedirExcel } from '../../utils/conciliacionExcel';

async function getToken() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || '';
}

// ============================================================================
// 1. MODAL: NOTAS DE CRÉDITO, DESCUENTOS Y DEVOLUCIONES (XML TIPO E + MANUAL)
// ============================================================================

export function ModalNotasCredito({
  open,
  onOpenChange,
  proveedores,
  onActualizado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  proveedores: any[];
  onActualizado: () => void;
}) {
  const hoy = fechaLocalISO();
  const [tab, setTab] = useState('xml');
  const [notas, setNotas] = useState<any[]>([]);
  const [cargando, setCargando] = useState(false);
  const [importandoXml, setImportandoXml] = useState(false);
  const [resultadoXml, setResultadoXml] = useState<any>(null);
  const xmlRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    proveedor_id: '',
    tipo: 'nota_credito' as 'nota_credito' | 'descuento' | 'devolucion',
    fecha: hoy,
    folio: '',
    moneda: 'MXN' as 'MXN' | 'USD',
    importe: '',
    notas: '',
  });
  const [guardando, setGuardando] = useState(false);

  const cargarNotas = async () => {
    setCargando(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/notas-credito`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setNotas(await res.json());
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    if (open) cargarNotas();
  }, [open]);

  const handleSubirXmlTipoE = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportandoXml(true);
    setResultadoXml(null);
    try {
      const archivos = [];
      for (const f of Array.from(files)) {
        archivos.push({ nombre: f.name, contenido: await f.text() });
      }
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/notas-credito/importar-xml`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ archivos }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      setResultadoXml(json);
      if (json.importadas > 0) {
        toast.success(`Se importaron ${json.importadas} nota(s) de crédito`);
        cargarNotas();
        onActualizado();
      } else {
        toast.warning('No se importaron notas nuevas');
      }
    } catch (err: any) {
      toast.error('Error al importar XML tipo E', { description: err.message });
    } finally {
      setImportandoXml(false);
      if (xmlRef.current) xmlRef.current.value = '';
    }
  };

  const handleGuardarManual = async () => {
    if (guardando) return;
    if (!form.proveedor_id) return toast.error('Selecciona un proveedor');
    const imp = Number(form.importe);
    if (!Number.isFinite(imp) || imp <= 0) return toast.error('El importe debe ser mayor a 0');
    setGuardando(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/notas-credito`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          proveedor_id: form.proveedor_id,
          tipo: form.tipo,
          fecha: form.fecha,
          folio: form.folio || null,
          moneda: form.moneda,
          importe: imp,
          notas: form.notas || null,
          aplicaciones: [],
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Nota registrada correctamente');
      setForm({ proveedor_id: '', tipo: 'nota_credito', fecha: hoy, folio: '', moneda: 'MXN', importe: '', notas: '' });
      cargarNotas();
      onActualizado();
    } catch (err: any) {
      toast.error('Error al registrar nota', { description: err.message });
    } finally {
      setGuardando(false);
    }
  };

  const handleCancelarNota = async (id: string) => {
    const motivo = window.prompt('Motivo de cancelación de la nota de crédito:');
    if (!motivo || !motivo.trim()) return;
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/notas-credito/${id}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ motivo: motivo.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Nota cancelada y saldos restaurados');
      cargarNotas();
      onActualizado();
    } catch (err: any) {
      toast.error('No se pudo cancelar la nota', { description: err.message });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ReceiptText className="h-5 w-5" /> Notas de crédito, descuentos y devoluciones
          </DialogTitle>
          <DialogDescription>
            Restan el saldo de las facturas sin contarse como dinero pagado del banco.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="xml">Importar XML tipo E</TabsTrigger>
            <TabsTrigger value="manual">Captura manual</TabsTrigger>
            <TabsTrigger value="lista">Registradas ({notas.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="xml" className="space-y-3 pt-3">
            <p className="text-xs text-muted-foreground">
              Sube uno o varios CFDI de Egreso (tipo E). Se amarran por <code>CfdiRelacionados</code> (01 nota de crédito, 03 devolución).
            </p>
            <Input ref={xmlRef} type="file" accept=".xml" multiple onChange={handleSubirXmlTipoE} disabled={importandoXml} />
            {importandoXml && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Procesando XML tipo E…
              </div>
            )}
            {resultadoXml && (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">Importadas: {resultadoXml.importadas}</Badge>
                  <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Sin factura: {resultadoXml.sin_factura}</Badge>
                  <Badge variant="outline">Duplicadas: {resultadoXml.duplicadas}</Badge>
                  <Badge className="bg-destructive/15 text-destructive border-destructive/30">Rechazadas: {resultadoXml.rechazadas}</Badge>
                </div>
                <div className="max-h-48 overflow-y-auto border border-border rounded-md divide-y divide-border/50">
                  {(resultadoXml.detalles || []).map((d: any, i: number) => (
                    <div key={i} className="p-2 flex items-center justify-between gap-2">
                      <span className="truncate font-mono">{d.nombre}</span>
                      <span className="text-muted-foreground">{d.motivo || (d.sin_factura ? 'Guardada sin factura' : `${d.aplicaciones} factura(s)`)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="manual" className="space-y-3 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Proveedor *</Label>
                <Select value={form.proveedor_id} onValueChange={(v) => setForm({ ...form, proveedor_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecciona un proveedor" /></SelectTrigger>
                  <SelectContent>
                    {proveedores.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Tipo *</Label>
                <Select value={form.tipo} onValueChange={(v: any) => setForm({ ...form, tipo: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nota_credito">Nota de crédito (01)</SelectItem>
                    <SelectItem value="devolucion">Devolución (03)</SelectItem>
                    <SelectItem value="descuento">Descuento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Fecha *</Label>
                <Input type="date" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Folio</Label>
                <Input value={form.folio} onChange={(e) => setForm({ ...form, folio: e.target.value })} placeholder="NC-001" />
              </div>
              <div className="space-y-1">
                <Label>Importe *</Label>
                <Input type="number" step="0.01" value={form.importe} onChange={(e) => setForm({ ...form, importe: e.target.value })} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label>Moneda</Label>
                <Select value={form.moneda} onValueChange={(v: any) => setForm({ ...form, moneda: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MXN">MXN</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notas</Label>
              <Input value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} placeholder="Opcional" />
            </div>
            <Button onClick={handleGuardarManual} disabled={guardando}>
              {guardando ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Plus className="h-4 w-4 mr-1.5" />}
              Guardar nota
            </Button>
          </TabsContent>

          <TabsContent value="lista" className="pt-3">
            {cargando ? (
              <div className="py-8 text-center text-xs text-muted-foreground">Cargando…</div>
            ) : notas.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">Sin notas registradas.</div>
            ) : (
              <div className="max-h-72 overflow-y-auto border border-border rounded-md divide-y divide-border/60 text-xs">
                {notas.map((n) => (
                  <div key={n.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-foreground">
                        {n.tipo} · {n.folio || n.uuid_fiscal?.slice(0, 8) || 'Sin folio'} · {n.fecha}
                      </div>
                      <div className="text-muted-foreground">
                        Importe: {formatearMonedaDe(n.importe, n.moneda)} · Aplicado: {formatearMonedaDe(n.monto_aplicado, n.moneda)}
                        {n.sin_aplicar > 0 && !n.anulada ? ` · Sin factura: ${formatearMonedaDe(n.sin_aplicar, n.moneda)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {n.anulada ? (
                        <Badge variant="outline" className="text-destructive border-destructive/40">Cancelada</Badge>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => handleCancelarNota(n.id)}>
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Cancelar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 2. MODAL: ESTADO DE CUENTA BANCARIO (BBVA / HSBC) + BANDEJA POR ASIGNAR
// ============================================================================

export function ModalEstadoCuentaBanco({
  open,
  onOpenChange,
  proveedores,
  onActualizado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  proveedores: any[];
  onActualizado: () => void;
}) {
  const [tab, setTab] = useState('importar');
  const [banco, setBanco] = useState('BBVA');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rowsRaw, setRowsRaw] = useState<Record<string, any>[]>([]);
  const [mapeo, setMapeo] = useState({
    col_fecha: '',
    col_cargo: '',
    col_abono: '',
    col_concepto: '',
    col_cuenta_destino: '',
    col_referencia: '',
    col_cuenta_retiro: '',
  });
  const [mapeosGuardados, setMapeosGuardados] = useState<Record<string, any>>({});
  const [importando, setImportando] = useState(false);
  const [progreso, setProgreso] = useState<{ procesados: number; total: number } | null>(null);
  const [bandeja, setBandeja] = useState<any[]>([]);
  const [asignacionSel, setAsignacionSel] = useState<
    Record<string, { proveedor_id: string; guardar_cuenta: boolean; es_anticipo?: boolean; referencia_anticipo?: string }>
  >({});

  const cargarMapeosYBandeja = async () => {
    const token = await getToken();
    const [resMap, resMov] = await Promise.all([
      fetch(`${BASE_URL}/cxp/banco/mapeos`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${BASE_URL}/cxp/banco/movimientos?estado=pendiente`, { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (resMap.ok) {
      const arr = await resMap.json();
      const mapObj: Record<string, any> = {};
      for (const m of arr || []) mapObj[m.banco] = m.mapeo;
      setMapeosGuardados(mapObj);
      if (mapObj[banco]) setMapeo((prev) => ({ ...prev, ...mapObj[banco] }));
    }
    if (resMov.ok) setBandeja(await resMov.json());
  };

  useEffect(() => {
    if (open) cargarMapeosYBandeja();
  }, [open]);

  useEffect(() => {
    if (mapeosGuardados[banco]) {
      setMapeo((prev) => ({ ...prev, ...mapeosGuardados[banco] }));
    }
  }, [banco, mapeosGuardados]);

  const handleArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });
    setRowsRaw(rows);
    const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
    setHeaders(cols);
    toast.info(`Se leyeron ${rows.length} renglones. Verifica el mapeo de columnas.`);
  };

  const handleImportarLotes = async () => {
    if (importando || rowsRaw.length === 0) return;
    if (!mapeo.col_fecha || !mapeo.col_cargo) {
      toast.error('Selecciona al menos las columnas de Fecha y Cargo/Importe');
      return;
    }
    setImportando(true);
    setProgreso({ procesados: 0, total: rowsRaw.length });
    try {
      const token = await getToken();
      // Guardar mapeo del banco para la próxima ocasión
      await fetch(`${BASE_URL}/cxp/banco/mapeos`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ banco, mapeo }),
      });

      const contOcc = new Map<string, number>();
      const filasMapeadas = rowsRaw.map((r, idx) => {
        const refVal = mapeo.col_referencia ? String(r[mapeo.col_referencia] ?? '').trim() : '';
        const fechaVal = String(r[mapeo.col_fecha] ?? '').trim();
        const cargoVal = String(r[mapeo.col_cargo] ?? '').replace(/[$,\s]/g, '').trim();
        const retVal = mapeo.col_cuenta_retiro ? String(r[mapeo.col_cuenta_retiro] ?? '').replace(/\D+/g, '') : '';
        let ocurrencia: number | undefined = undefined;
        if (!refVal) {
          const k = `${banco}|${fechaVal}|${cargoVal}|${retVal}`;
          ocurrencia = (contOcc.get(k) || 0) + 1;
          contOcc.set(k, ocurrencia);
        }
        return {
          fila: idx + 2,
          fecha: r[mapeo.col_fecha],
          cargo: r[mapeo.col_cargo],
          abono: mapeo.col_abono ? r[mapeo.col_abono] : '',
          concepto: mapeo.col_concepto ? r[mapeo.col_concepto] : '',
          cuenta_destino: mapeo.col_cuenta_destino ? r[mapeo.col_cuenta_destino] : '',
          referencia: refVal,
          cuenta_retiro: mapeo.col_cuenta_retiro ? r[mapeo.col_cuenta_retiro] : '',
          moneda: 'MXN',
          ocurrencia,
        };
      });

      let asignadosAuto = 0;
      let enBandeja = 0;
      let abonosIgn = 0;
      const res = await importarPagosEnLotes(
        filasMapeadas,
        async (lote) => {
          const r = await fetch(`${BASE_URL}/cxp/banco/importar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ banco, filas: lote }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
          asignadosAuto += Number(j.asignados_auto || 0);
          enBandeja += Number(j.en_bandeja || 0);
          abonosIgn += Number(j.abonos_ignorados || 0);
          return { importados: j.importados || 0, repetidos: j.duplicados || 0, errores: j.errores || 0 };
        },
        {
          tamanoLote: TAMANO_LOTE_IMPORTACION_PAGOS,
          onProgreso: (proc, tot) => setProgreso({ procesados: proc, total: tot }),
        }
      );

      toast.success(`Movimientos procesados: ${res.importados} nuevos`, {
        description: `Auto-asignados: ${asignadosAuto} · A bandeja: ${enBandeja} · Duplicados: ${res.repetidos} · Abonos ignorados: ${abonosIgn}`,
      });
      await cargarMapeosYBandeja();
      onActualizado();
      if (enBandeja > 0) setTab('bandeja');
    } catch (err: any) {
      toast.error('Error al importar estado de cuenta', { description: err.message });
    } finally {
      setImportando(false);
      setProgreso(null);
    }
  };

  const handleAsignar = async (mov: any) => {
    const sel = asignacionSel[mov.id];
    if (!sel?.proveedor_id) return toast.error('Elige un proveedor');
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/banco/movimientos/${mov.id}/asignar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          proveedor_id: sel.proveedor_id,
          guardar_cuenta: Boolean(sel.guardar_cuenta),
          es_anticipo: Boolean(sel.es_anticipo),
          referencia_anticipo: sel.es_anticipo ? (sel.referencia_anticipo || null) : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success(
        sel.es_anticipo
          ? 'Movimiento asignado como anticipo (saldo a favor)'
          : `Movimiento asignado (${json.detalle_aplicacion || 'aplicado por FIFO'})`
      );
      cargarMapeosYBandeja();
      onActualizado();
    } catch (err: any) {
      toast.error('Error al asignar movimiento', { description: err.message });
    }
  };

  const handleDescartar = async (movId: string) => {
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/banco/movimientos/${movId}/descartar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ motivo: 'No es proveedor' }),
      });
      if (!res.ok) throw new Error('No se pudo descartar');
      toast.info('Marcado como "No es proveedor"');
      cargarMapeosYBandeja();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-4xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5" /> Estado de cuenta bancario (BBVA / HSBC)
          </DialogTitle>
          <DialogDescription>
            Importa el Excel de movimientos, mapea las columnas una vez por banco y asigna los cargos automáticamente o desde la bandeja.
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="importar">Importar Excel bancario</TabsTrigger>
            <TabsTrigger value="bandeja">Movimientos por asignar ({bandeja.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="importar" className="space-y-4 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Banco</Label>
                <Select value={banco} onValueChange={setBanco}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BBVA">BBVA</SelectItem>
                    <SelectItem value="HSBC">HSBC</SelectItem>
                    <SelectItem value="OTRO">Otro banco</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Archivo Excel / CSV de movimientos</Label>
                <Input type="file" accept=".xlsx,.xls,.csv" onChange={handleArchivo} disabled={importando} />
              </div>
            </div>

            {headers.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border border-border rounded-md p-3 bg-muted/30">
                {[
                  { key: 'col_fecha', label: 'Fecha *' },
                  { key: 'col_cargo', label: 'Cargo / Importe *' },
                  { key: 'col_abono', label: 'Abono (ignorar)' },
                  { key: 'col_concepto', label: 'Concepto / Tercero' },
                  { key: 'col_cuenta_destino', label: 'Cuenta destino' },
                  { key: 'col_referencia', label: 'Referencia / Folio' },
                  { key: 'col_cuenta_retiro', label: 'Cuenta retiro' },
                ].map((c) => (
                  <div key={c.key} className="space-y-1">
                    <Label className="text-xs">{c.label}</Label>
                    <Select
                      value={(mapeo as any)[c.key] || '__none__'}
                      onValueChange={(v) => setMapeo((prev) => ({ ...prev, [c.key]: v === '__none__' ? '' : v }))}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">— Sin mapear —</SelectItem>
                        {headers.map((h) => (
                          <SelectItem key={h} value={h}>{h}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            )}

            {progreso && (
              <div className="rounded-md border border-border bg-muted/40 p-3 text-xs flex items-center justify-between">
                <span className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Procesando movimientos…</span>
                <span className="font-mono">{progreso.procesados} de {progreso.total}</span>
              </div>
            )}

            <Button onClick={handleImportarLotes} disabled={importando || rowsRaw.length === 0}>
              <FileSpreadsheet className="h-4 w-4 mr-1.5" /> Importar {rowsRaw.length} renglón(es)
            </Button>
          </TabsContent>

          <TabsContent value="bandeja" className="pt-3">
            {bandeja.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">No hay movimientos pendientes por asignar.</div>
            ) : (
              <div className="max-h-96 overflow-y-auto border border-border rounded-md divide-y divide-border/60 text-xs">
                {bandeja.map((m) => {
                  const sel = asignacionSel[m.id] || { proveedor_id: '', guardar_cuenta: Boolean(m.cuenta_destino) };
                  return (
                    <div key={m.id} className="p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-foreground">{formatearMonedaDe(m.importe, m.moneda)}</span>
                          <span className="ml-2 text-muted-foreground">{m.fecha} · {m.banco}</span>
                          {m.cuenta_destino && <Badge variant="outline" className="ml-2 font-mono">Cta: {m.cuenta_destino}</Badge>}
                          {m.referencia && <span className="ml-2 font-mono text-muted-foreground">Ref: {m.referencia}</span>}
                        </div>
                        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => handleDescartar(m.id)}>
                          <XCircle className="h-3.5 w-3.5 mr-1" /> No es proveedor
                        </Button>
                      </div>
                      {m.concepto && <div className="text-muted-foreground">{m.concepto}</div>}
                      <div className="flex flex-wrap items-center gap-2">
                        <Select
                          value={sel.proveedor_id}
                          onValueChange={(v) => setAsignacionSel((prev) => ({ ...prev, [m.id]: { ...sel, proveedor_id: v } }))}
                        >
                          <SelectTrigger className="w-64 h-8 text-xs"><SelectValue placeholder="Elegir proveedor…" /></SelectTrigger>
                          <SelectContent>
                            {proveedores.map((p) => (
                              <SelectItem key={p.id} value={p.id}>{p.nombre}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {m.cuenta_destino && (
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              checked={sel.guardar_cuenta}
                              onChange={(e) => setAsignacionSel((prev) => ({ ...prev, [m.id]: { ...sel, guardar_cuenta: e.target.checked } }))}
                            />
                            Guardar cuenta en el proveedor
                          </label>
                        )}
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(sel.es_anticipo)}
                            onChange={(e) => setAsignacionSel((prev) => ({ ...prev, [m.id]: { ...sel, es_anticipo: e.target.checked } }))}
                          />
                          Anticipo (no aplicar a facturas)
                        </label>
                        {sel.es_anticipo && (
                          <Input
                            className="w-48 h-8 text-xs"
                            placeholder="Cotización / ref. anticipo"
                            value={sel.referencia_anticipo || ''}
                            onChange={(e) => setAsignacionSel((prev) => ({ ...prev, [m.id]: { ...sel, referencia_anticipo: e.target.value } }))}
                          />
                        )}
                        <Button size="sm" onClick={() => handleAsignar(m)} disabled={!sel.proveedor_id}>
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Asignar y registrar pago
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 3. MODAL: COMPLEMENTOS POR PEDIR POR PROVEEDOR (EXPORTABLE A EXCEL)
// ============================================================================

export function ModalComplementosPorPedir({
  open,
  onOpenChange,
  desde,
  hasta,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  desde: string;
  hasta: string;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      setCargando(true);
      try {
        const token = await getToken();
        const res = await fetch(`${BASE_URL}/cxp/conciliacion/complementos-por-pedir?desde=${desde}&hasta=${hasta}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const json = await res.json();
          setItems(json.items || []);
        }
      } finally {
        setCargando(false);
      }
    })();
  }, [open, desde, hasta]);

  const exportar = () => {
    const wb = XLSX.utils.book_new();
    const filas = construirFilasComplementosPorPedirExcel(items);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Complementos por pedir');
    XLSX.writeFile(wb, `Complementos_por_pedir_${desde}_a_${hasta}.xlsx`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" /> Complementos por pedir al proveedor ({items.length})
          </DialogTitle>
          <DialogDescription>
            Facturas PPD pagadas sin complemento pasado el día 5 y facturas con diferencia entre lo pagado y el REP.
          </DialogDescription>
        </DialogHeader>

        {cargando ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Cargando…</div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">Sin complementos pendientes por pedir en este rango.</div>
        ) : (
          <div className="overflow-x-auto border border-border rounded-md">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                  <th className="p-2 text-left">Proveedor / RFC</th>
                  <th className="p-2 text-left">Folio / UUID</th>
                  <th className="p-2 text-left">Pagos</th>
                  <th className="p-2 text-right">Total REP</th>
                  <th className="p-2 text-right">Diferencia</th>
                  <th className="p-2 text-left">Fecha límite</th>
                  <th className="p-2 text-left">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {items.map((it) => (
                  <tr key={it.factura_id}>
                    <td className="p-2">
                      <div className="font-medium text-foreground">{it.proveedor_nombre}</div>
                      <div className="font-mono text-muted-foreground">{it.rfc}</div>
                    </td>
                    <td className="p-2">
                      <div className="font-mono font-medium">{it.folio}</div>
                      <div className="font-mono text-[10px] text-muted-foreground truncate max-w-[160px]">{it.uuid_fiscal}</div>
                    </td>
                    <td className="p-2 font-mono">
                      {(it.pagos || []).map((p: any, i: number) => (
                        <div key={i}>{p.fecha_pago}: {formatearMonedaDe(p.monto, it.moneda)}</div>
                      ))}
                    </td>
                    <td className="p-2 text-right font-mono">{formatearMonedaDe(it.total_en_rep, it.moneda)}</td>
                    <td className="p-2 text-right font-mono text-destructive font-semibold">{formatearMonedaDe(it.diferencia, it.moneda)}</td>
                    <td className="p-2 font-mono">{it.fecha_limite || '—'}</td>
                    <td className="p-2">
                      <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Pedir complemento al proveedor</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={exportar} disabled={items.length === 0}>
            <Download className="h-4 w-4 mr-1.5" /> Exportar Excel
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 4. MODAL: CONVERTIR NOTA DE REMISIÓN A FACTURA CFDI CONSERVANDO PAGOS
// ============================================================================

export function ModalConvertirNotaRemision({
  factura,
  onClose,
  onConvertida,
}: {
  factura: any | null;
  onClose: () => void;
  onConvertida: () => void;
}) {
  const [xmlContenido, setXmlContenido] = useState('');
  const [confirmacion, setConfirmacion] = useState<any>(null);
  const [procesando, setProcesando] = useState(false);

  const handleArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setXmlContenido(await f.text());
    setConfirmacion(null);
  };

  const ejecutar = async (confirmarDif: boolean) => {
    if (!factura || !xmlContenido || procesando) return;
    setProcesando(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/notas-remision/${factura.id}/convertir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ xml: xmlContenido, confirmar_diferencia: confirmarDif }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      if (json.requiere_confirmacion) {
        setConfirmacion(json);
        return;
      }
      toast.success('Nota convertida a factura CFDI conservando sus pagos');
      setXmlContenido('');
      setConfirmacion(null);
      onConvertida();
      onClose();
    } catch (err: any) {
      toast.error('No se pudo convertir la nota', { description: err.message });
    } finally {
      setProcesando(false);
    }
  };

  return (
    <Dialog open={Boolean(factura)} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="bg-card border-border max-w-lg">
        <DialogHeader>
          <DialogTitle>Convertir Nota de remisión a Factura CFDI</DialogTitle>
          <DialogDescription>
            Adjunta el XML tipo I de la factura. Se conservarán el registro y todos los pagos ya aplicados.
          </DialogDescription>
        </DialogHeader>

        {factura && (
          <div className="space-y-3 text-sm">
            <div className="rounded-md bg-muted/40 border border-border p-3 text-xs space-y-1">
              <div><strong>Nota:</strong> {factura.folio} · {factura.fecha_emision}</div>
              <div><strong>Importe actual:</strong> {formatearMonedaDe(factura.importe, factura.moneda)} · <strong>Pagado:</strong> {formatearMonedaDe(factura.pagado, factura.moneda)}</div>
            </div>

            <div className="space-y-1">
              <Label>Archivo XML de la factura (tipo I)</Label>
              <Input type="file" accept=".xml" onChange={handleArchivo} disabled={procesando} />
            </div>

            {confirmacion && (
              <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-2">
                <div className="font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" /> Diferencia de importe detectada
                </div>
                <p>{confirmacion.mensaje}</p>
                <div className="font-mono">
                  Nuevo saldo estimado: {formatearMonedaDe(confirmacion.saldo_nuevo_estimado, factura.moneda)}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={procesando}>Cancelar</Button>
          {confirmacion ? (
            <Button onClick={() => ejecutar(true)} disabled={procesando}>
              {procesando ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <FileUp className="h-4 w-4 mr-1.5" />}
              Confirmar diferencia y convertir
            </Button>
          ) : (
            <Button onClick={() => ejecutar(false)} disabled={!xmlContenido || procesando}>
              {procesando ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <FileUp className="h-4 w-4 mr-1.5" />}
              Convertir a factura
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

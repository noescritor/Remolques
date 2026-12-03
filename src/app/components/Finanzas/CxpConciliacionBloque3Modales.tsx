import React, { useState, useEffect, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Link2,
  Loader2,
  PackageX,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { formatearMonedaDe, fechaLocalISO } from '../../utils/cuentasPorPagar';
import { construirFilasFacturasPorPedirExcel } from '../../utils/conciliacionExcel';

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    Authorization: `Bearer ${session?.access_token || ''}`,
    'Content-Type': 'application/json',
  };
}

// ============================================================================
// 1. MODAL: FACTURAS POR PEDIR (Notas de remisión con pagado_sin_factura > 0)
// ============================================================================
export function ModalFacturasPorPedir({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [cargando, setCargando] = useState(false);
  const [data, setData] = useState<any>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/cxp/conciliacion/facturas-por-pedir`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Error cargando facturas por pedir');
      setData(json);
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo cargar Facturas por pedir');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (open) cargar();
  }, [open, cargar]);

  const exportarExcel = () => {
    const items = data?.items || [];
    if (items.length === 0) {
      toast.info('No hay facturas por pedir para exportar');
      return;
    }
    const filas = construirFilasFacturasPorPedirExcel(items);
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(filas);
    XLSX.utils.book_append_sheet(wb, ws, 'Facturas por pedir');
    XLSX.writeFile(wb, `facturas_por_pedir_${fechaLocalISO()}.xlsx`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto bg-card text-foreground border-border">
        <DialogHeader>
          <DialogTitle>Facturas por pedir</DialogTitle>
          <DialogDescription>
            Notas de remisión con pagos realizados que todavía no tienen facturas PUE de respaldo por el monto pagado.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <div className="text-sm text-muted-foreground">
            {data ? `${data.total} nota(s) · Total a pedir: ${formatearMonedaDe(data.total_monto_a_pedir || 0, 'MXN')}` : ''}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={cargar} disabled={cargando}>
              <RefreshCw className={`h-4 w-4 mr-1 ${cargando ? 'animate-spin' : ''}`} />
              Actualizar
            </Button>
            <Button size="sm" onClick={exportarExcel} disabled={!data?.items?.length}>
              <Download className="h-4 w-4 mr-1" />
              Exportar Excel
            </Button>
          </div>
        </div>

        {cargando ? (
          <div className="py-10 flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Cargando...
          </div>
        ) : !data?.items?.length ? (
          <div className="py-10 text-center text-muted-foreground text-sm">
            Todas las notas de remisión pagadas ya cuentan con factura de respaldo.
          </div>
        ) : (
          <div className="overflow-x-auto border border-border rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">Proveedor</th>
                  <th className="p-2 text-left">Nota</th>
                  <th className="p-2 text-left">Fecha</th>
                  <th className="p-2 text-right">Importe</th>
                  <th className="p-2 text-right">Pagado</th>
                  <th className="p-2 text-right">Facturado</th>
                  <th className="p-2 text-right">Monto a pedir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((it: any) => (
                  <tr key={it.nota_id}>
                    <td className="p-2">
                      <div className="font-medium text-foreground">{it.proveedor_nombre}</div>
                      {it.rfc && <div className="text-[11px] text-muted-foreground">{it.rfc}</div>}
                    </td>
                    <td className="p-2 font-mono">{it.folio || 'Sin folio'}</td>
                    <td className="p-2">{String(it.fecha_emision || '').slice(0, 10)}</td>
                    <td className="p-2 text-right">{formatearMonedaDe(it.importe, it.moneda)}</td>
                    <td className="p-2 text-right">{formatearMonedaDe(it.pagado, it.moneda)}</td>
                    <td className="p-2 text-right">{formatearMonedaDe(it.facturado, it.moneda)}</td>
                    <td className="p-2 text-right font-semibold text-amber-600 dark:text-amber-400">
                      {formatearMonedaDe(it.monto_a_pedir, it.moneda)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 2. MODAL: POSIBLES DUPLICADOS (Notas de remisión vs facturas en ±60 días)
// ============================================================================
export function ModalPosiblesDuplicadosNotas({
  open,
  onOpenChange,
  onVinculado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onVinculado: () => void;
}) {
  const [cargando, setCargando] = useState(false);
  const [vinculandoId, setVinculandoId] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/cxp/conciliacion/posibles-duplicados`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Error consultando posibles duplicados');
      setData(json);
    } catch (err: any) {
      toast.error(err?.message || 'Error al cargar posibles duplicados');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (open) cargar();
  }, [open, cargar]);

  const handleVincular = async (facturaId: string, notaId: string) => {
    setVinculandoId(facturaId);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/cxp/facturas/${facturaId}/vincular-respaldo`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ nota_remision_id: notaId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'No se pudo vincular la factura');
      toast.success('Factura vinculada como respaldo de la nota');
      await cargar();
      onVinculado();
    } catch (err: any) {
      toast.error(err?.message || 'No se pudo vincular');
    } finally {
      setVinculandoId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto bg-card text-foreground border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            Posibles duplicados (Notas de remisión vs Facturas)
          </DialogTitle>
          <DialogDescription>
            Notas de remisión con facturas del mismo proveedor y moneda dentro de ±60 días cuya suma no supera la nota. Ningún dato se modifica hasta que hagas clic en Vincular.
          </DialogDescription>
        </DialogHeader>

        {cargando ? (
          <div className="py-10 flex items-center justify-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" /> Analizando...
          </div>
        ) : !data?.items?.length ? (
          <div className="py-10 text-center text-muted-foreground text-sm">
            No se detectaron posibles facturas duplicadas respecto a notas de remisión.
          </div>
        ) : (
          <div className="space-y-4">
            {data.items.map((item: any) => (
              <div key={item.nota_id} className="border border-border rounded-lg p-3 bg-muted/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold">{item.proveedor_nombre}</span>
                    <span className="text-xs text-muted-foreground ml-2">
                      Nota {item.nota_folio || 'Sin folio'} ({item.nota_fecha})
                    </span>
                  </div>
                  <div className="text-xs">
                    Importe nota: <strong>{formatearMonedaDe(item.nota_importe, item.moneda)}</strong> · Por facturar:{' '}
                    <strong>{formatearMonedaDe(item.por_facturar, item.moneda)}</strong>
                  </div>
                </div>
                <div className="space-y-1">
                  {item.candidatas.map((c: any) => (
                    <div
                      key={c.factura_id}
                      className="flex items-center justify-between gap-2 bg-card border border-border rounded p-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-medium">{c.folio || 'Sin folio'}</span>
                        <span className="text-muted-foreground ml-2">{c.fecha_emision}</span>
                        <span className="ml-2 font-semibold">{formatearMonedaDe(c.importe, item.moneda)}</span>
                        {c.tiene_pagos && (
                          <Badge variant="outline" className="ml-2 text-amber-600 border-amber-500/40">
                            Tiene pagos (reasignar primero)
                          </Badge>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={vinculandoId === c.factura_id}
                        onClick={() => handleVincular(c.factura_id, item.nota_id)}
                      >
                        {vinculandoId === c.factura_id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5 mr-1" />
                        )}
                        Vincular
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 3. MODAL: NUEVA DEVOLUCIÓN SIN NOTA DE CRÉDITO
// ============================================================================
export function ModalNuevaDevolucion({
  open,
  onOpenChange,
  proveedorId,
  proveedorNombre,
  facturas,
  onCreada,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  proveedorId: string;
  proveedorNombre: string;
  facturas: any[];
  onCreada: () => void;
}) {
  const [fecha, setFecha] = useState(fechaLocalISO());
  const [descripcion, setDescripcion] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [importe, setImporte] = useState('');
  const [facturaId, setFacturaId] = useState('ninguna');
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (!descripcion.trim() || !importe || Number(importe) <= 0) {
      toast.error('Captura descripción e importe mayor a 0');
      return;
    }
    setGuardando(true);
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/cxp/devoluciones`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          proveedor_id: proveedorId,
          factura_id: facturaId === 'ninguna' ? null : facturaId,
          fecha,
          descripcion: descripcion.trim(),
          cantidad: Number(cantidad) || 1,
          importe: Number(importe),
          notas: notas.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'No se pudo registrar la devolución');
      toast.success('Devolución registrada como pendiente');
      setDescripcion('');
      setCantidad('1');
      setImporte('');
      setFacturaId('ninguna');
      setNotas('');
      onOpenChange(false);
      onCreada();
    } catch (err: any) {
      toast.error(err?.message || 'Error al guardar devolución');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card text-foreground border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackageX className="h-5 w-5 text-amber-500" />
            Registrar devolución sin nota de crédito
          </DialogTitle>
          <DialogDescription>
            Proveedor: {proveedorNombre}. Quedará pendiente hasta que el proveedor reponga el material o autorice descontarlo.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Fecha</Label>
              <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div>
              <Label>Cantidad</Label>
              <Input type="number" step="0.01" min="0.01" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
            </div>
          </div>

          <div>
            <Label>Descripción del material devuelto</Label>
            <Input
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Ej. 2 placas dañadas calibre 3/16"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Importe</Label>
              <Input type="number" step="0.01" min="0.01" value={importe} onChange={(e) => setImporte(e.target.value)} placeholder="3000.00" />
            </div>
            <div>
              <Label>Documento origen (opcional)</Label>
              <Select value={facturaId} onValueChange={setFacturaId}>
                <SelectTrigger>
                  <SelectValue placeholder="Opcional" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ninguna">Sin documento específico</SelectItem>
                  {(facturas || []).map((f: any) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.folio || 'Sin folio'} ({formatearMonedaDe(f.saldo, f.moneda)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label>Notas</Label>
            <Input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Motivo o persona con quien se acordó" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            Registrar devolución
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 4. MODAL: SUBIR XML COMO RESPALDO DE UNA NOTA DE REMISIÓN
// ============================================================================
export function ModalSubirRespaldoNota({
  open,
  onOpenChange,
  nota,
  onGuardado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  nota: any | null;
  onGuardado: () => void;
}) {
  const [subiendo, setSubiendo] = useState(false);

  const handleArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !nota) return;
    setSubiendo(true);
    try {
      const xml = await file.text();
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/cxp/facturas/${nota.id}/respaldo-xml`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ xml }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'No se pudo agregar la factura de respaldo');
      toast.success('Factura guardada como respaldo de la nota (no duplica deuda)');
      onOpenChange(false);
      onGuardado();
    } catch (err: any) {
      toast.error(err?.message || 'Error al subir XML de respaldo');
    } finally {
      setSubiendo(false);
      e.target.value = '';
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-card text-foreground border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileUp className="h-5 w-5 text-primary" />
            Agregar factura PUE de respaldo
          </DialogTitle>
          <DialogDescription>
            {nota
              ? `Nota ${nota.folio || 'Sin folio'} · Por facturar: ${formatearMonedaDe(nota.por_facturar ?? nota.importe, nota.moneda)}`
              : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <p className="text-xs text-muted-foreground">
            La factura XML se ligará como respaldo de esta nota de remisión. No sumará deuda ni saldo adicional.
          </p>
          <Input type="file" accept=".xml" disabled={subiendo} onChange={handleArchivo} />
          {subiendo && (
            <div className="flex items-center text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Procesando XML...
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

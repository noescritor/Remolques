import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Scale,
} from 'lucide-react';
import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { formatearMonedaDe } from '../../utils/cuentasPorPagar';
import { fechaHoyMexicoISO, formatearFechaCortaCxp, rangoDePeriodo } from '../../utils/periodosCxp';

interface CxpAceroKilosTabProps {
  onAbrirFactura?: (proveedorId: string, folio: string) => void;
}

function formatearKilos(kg: number | null | undefined): string {
  const n = Number(kg || 0);
  return `${n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
}

function etiquetaMotivoPorRevisar(motivo?: string | null): string {
  if (motivo === 'sin_kilos_solo_cargos') return 'Sin kilos (solo cargos)';
  return 'Unidad no es de peso';
}

export function CxpAceroKilosTab({ onAbrirFactura }: CxpAceroKilosTabProps) {
  const hoy = fechaHoyMexicoISO();
  const rangoInicial = rangoDePeriodo('1a', hoy);

  const [desdeMes, setDesdeMes] = useState<string>(rangoInicial.desde.slice(0, 7));
  const [hastaMes, setHastaMes] = useState<string>(rangoInicial.hasta.slice(0, 7));
  const [data, setData] = useState<any>(null);
  const [cargando, setCargando] = useState<boolean>(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [mesesAbiertos, setMesesAbiertos] = useState<Record<string, boolean>>({});

  const cargarReporte = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      const params = new URLSearchParams({ desde: desdeMes, hasta: hastaMes });
      const res = await fetch(`${BASE_URL}/cxp/acero/kilos?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error || `No se pudo cargar el reporte (HTTP ${res.status})`);
      }
      setData(json);
    } catch (err: any) {
      setErrorCarga(err?.message || 'No se pudo cargar el reporte de kilos de acero.');
    } finally {
      setCargando(false);
    }
  }, [desdeMes, hastaMes]);

  useEffect(() => {
    cargarReporte();
  }, [cargarReporte]);

  const toggleMes = (mes: string) => {
    setMesesAbiertos((prev) => ({ ...prev, [mes]: !prev[mes] }));
  };

  const handleExportarExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const meses: any[] = data.meses || [];

    // Hoja 1: Por mes (con fila de totales)
    const filasMes = meses.map((m) => ({
      Mes: m.mes,
      Facturas: m.num_facturas,
      'Kilos totales': m.kilos_totales,
      'Kilos MXN': m.por_moneda?.MXN?.kilos ?? 0,
      'Acero MXN': m.por_moneda?.MXN?.importe_acero ?? 0,
      'Otros cargos MXN': m.por_moneda?.MXN?.otros_cargos ?? 0,
      '$/kg sin cargos MXN': m.por_moneda?.MXN?.precio_sin_cargos ?? '',
      '$/kg con cargos MXN': m.por_moneda?.MXN?.precio_con_cargos ?? '',
      'Kilos USD': m.por_moneda?.USD?.kilos ?? 0,
      'Acero USD': m.por_moneda?.USD?.importe_acero ?? 0,
      'Otros cargos USD': m.por_moneda?.USD?.otros_cargos ?? 0,
      '$/kg sin cargos USD': m.por_moneda?.USD?.precio_sin_cargos ?? '',
      '$/kg con cargos USD': m.por_moneda?.USD?.precio_con_cargos ?? '',
      'Por revisar': m.num_por_revisar ?? 0,
    }));
    const tot = data.totales || {};
    filasMes.push({
      Mes: 'TOTAL',
      Facturas: tot.num_facturas ?? 0,
      'Kilos totales': tot.kilos_totales ?? 0,
      'Kilos MXN': tot.por_moneda?.MXN?.kilos ?? 0,
      'Acero MXN': tot.por_moneda?.MXN?.importe_acero ?? 0,
      'Otros cargos MXN': tot.por_moneda?.MXN?.otros_cargos ?? 0,
      '$/kg sin cargos MXN': tot.por_moneda?.MXN?.precio_sin_cargos ?? '',
      '$/kg con cargos MXN': tot.por_moneda?.MXN?.precio_con_cargos ?? '',
      'Kilos USD': tot.por_moneda?.USD?.kilos ?? 0,
      'Acero USD': tot.por_moneda?.USD?.importe_acero ?? 0,
      'Otros cargos USD': tot.por_moneda?.USD?.otros_cargos ?? 0,
      '$/kg sin cargos USD': tot.por_moneda?.USD?.precio_sin_cargos ?? '',
      '$/kg con cargos USD': tot.por_moneda?.USD?.precio_con_cargos ?? '',
      'Por revisar': tot.num_por_revisar ?? 0,
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filasMes), 'Por mes');

    // Hoja 2: Por proveedor dentro del mes
    const filasProv: any[] = [];
    for (const m of meses) {
      for (const p of m.proveedores || []) {
        filasProv.push({
          Mes: m.mes,
          Proveedor: p.proveedor_nombre,
          RFC: p.rfc || '',
          Facturas: p.num_facturas,
          'Kilos totales': p.kilos_totales,
          'Acero MXN': p.por_moneda?.MXN?.importe_acero ?? 0,
          'Otros cargos MXN': p.por_moneda?.MXN?.otros_cargos ?? 0,
          '$/kg sin cargos MXN': p.por_moneda?.MXN?.precio_sin_cargos ?? '',
          '$/kg con cargos MXN': p.por_moneda?.MXN?.precio_con_cargos ?? '',
          'Acero USD': p.por_moneda?.USD?.importe_acero ?? 0,
          'Otros cargos USD': p.por_moneda?.USD?.otros_cargos ?? 0,
          '$/kg sin cargos USD': p.por_moneda?.USD?.precio_sin_cargos ?? '',
          '$/kg con cargos USD': p.por_moneda?.USD?.precio_con_cargos ?? '',
        });
      }
    }
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(filasProv.length > 0 ? filasProv : [{ Mensaje: 'Sin datos' }]),
      'Por proveedor'
    );

    // Hoja 3: Todas las facturas del periodo
    const filasFac: any[] = [];
    for (const m of meses) {
      for (const f of m.facturas || []) {
        filasFac.push({
          Mes: m.mes,
          Fecha: f.fecha_emision,
          Folio: f.folio,
          Proveedor: f.proveedor_nombre,
          Moneda: f.moneda,
          Kilos: f.kilos,
          'Importe acero': f.importe_acero,
          'Otros cargos': f.otros_cargos,
          'Total sin IVA': f.total_con_cargos,
          '$/kg sin cargos': f.precio_sin_cargos ?? '',
          '$/kg con cargos': f.precio_con_cargos ?? '',
        });
      }
    }
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(filasFac.length > 0 ? filasFac : [{ Mensaje: 'Sin facturas' }]),
      'Facturas'
    );

    // Hoja 4: Por revisar
    const filasRev = (data.por_revisar || []).map((r: any) => ({
      Mes: r.mes,
      Fecha: r.fecha_emision,
      Folio: r.folio,
      Proveedor: r.proveedor_nombre,
      Motivo: etiquetaMotivoPorRevisar(r.motivo),
      Moneda: r.moneda,
      'Importe factura': r.importe_factura,
      'Conceptos sin peso': (r.partidas_sin_peso || [])
        .map((p: any) => `${p.descripcion} (${p.cantidad} ${p.clave_unidad || 'sin unidad'})`)
        .join('; '),
    }));
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(filasRev.length > 0 ? filasRev : [{ Mensaje: 'Sin facturas por revisar' }]),
      'Por revisar'
    );

    XLSX.writeFile(wb, `Kilos_Acero_${desdeMes}_a_${hastaMes}.xlsx`);
  };

  const tot = data?.totales;
  const totMxn = tot?.por_moneda?.MXN;
  const totUsd = tot?.por_moneda?.USD;
  const hayUsd = Boolean(totUsd && (totUsd.kilos > 0 || totUsd.importe_acero > 0));
  const porRevisar: any[] = data?.por_revisar || [];

  return (
    <div className="space-y-5">
      {/* Encabezado y filtros mes a mes */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg text-foreground flex items-center gap-2">
                <Scale className="h-5 w-5 text-primary" /> Kilos de acero comprados por mes
              </CardTitle>
              <CardDescription>
                Suma partidas en unidad de peso (KGM, TNE, GRM, LBR) de proveedores marcados como de acero, sin IVA y sin duplicar respaldos de notas.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" onClick={cargarReporte} disabled={cargando}>
                <RefreshCw className={`h-4 w-4 mr-1.5 ${cargando ? 'animate-spin' : ''}`} /> Actualizar
              </Button>
              <Button size="sm" onClick={handleExportarExcel} disabled={!data}>
                <Download className="h-4 w-4 mr-1.5" /> Exportar Excel
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="space-y-1">
            <Label className="text-xs">Desde (mes)</Label>
            <Input
              type="month"
              value={desdeMes}
              onChange={(e) => setDesdeMes(e.target.value)}
              className="bg-background"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Hasta (mes)</Label>
            <Input
              type="month"
              value={hastaMes}
              onChange={(e) => setHastaMes(e.target.value)}
              className="bg-background"
            />
          </div>
          <div className="text-xs text-muted-foreground pb-2">
            Proveedores marcados de acero:{' '}
            <strong className="text-foreground">{data?.proveedores_acero_count ?? 0}</strong>
          </div>
        </CardContent>
      </Card>

      {/* Error visible con Reintentar */}
      {errorCarga && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex items-center justify-between gap-3 text-sm text-destructive"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {errorCarga}
          </span>
          <Button size="sm" variant="outline" onClick={cargarReporte}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Reintentar
          </Button>
        </div>
      )}

      {/* Tarjetas resumen */}
      {data && !errorCarga && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card className="bg-card border-border">
            <CardContent className="p-3.5">
              <div className="text-xs text-muted-foreground">Kilos totales</div>
              <div className="text-lg font-bold font-mono text-foreground">{formatearKilos(tot?.kilos_totales)}</div>
              <div className="text-[11px] text-muted-foreground">{tot?.num_facturas ?? 0} facturas</div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3.5">
              <div className="text-xs text-muted-foreground">Acero MXN (sin IVA)</div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatearMonedaDe(totMxn?.importe_acero ?? 0, 'MXN')}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Otros cargos: {formatearMonedaDe(totMxn?.otros_cargos ?? 0, 'MXN')}
              </div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3.5">
              <div className="text-xs text-muted-foreground">Precio promedio MXN</div>
              <div className="text-lg font-bold font-mono text-primary">
                {totMxn?.precio_sin_cargos != null ? `${formatearMonedaDe(totMxn.precio_sin_cargos, 'MXN')}/kg` : '—'}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Con cargos: {totMxn?.precio_con_cargos != null ? `${formatearMonedaDe(totMxn.precio_con_cargos, 'MXN')}/kg` : '—'}
              </div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3.5">
              <div className="text-xs text-muted-foreground">Acero USD (sin IVA)</div>
              <div className="text-lg font-bold font-mono text-foreground">
                {hayUsd ? formatearMonedaDe(totUsd?.importe_acero ?? 0, 'USD') : '—'}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {totUsd?.precio_sin_cargos != null ? `${formatearMonedaDe(totUsd.precio_sin_cargos, 'USD')}/kg` : 'Sin compras USD'}
              </div>
            </CardContent>
          </Card>
          <Card className="bg-card border-border">
            <CardContent className="p-3.5">
              <div className="text-xs text-muted-foreground">Por revisar (sin peso)</div>
              <div className={`text-lg font-bold font-mono ${porRevisar.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'}`}>
                {porRevisar.length}
              </div>
              <div className="text-[11px] text-muted-foreground">No entran al precio/kg</div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tabla por mes */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-foreground">Resumen por mes</CardTitle>
          <CardDescription>
            Haz clic en un mes para ver el desglose por proveedor y las facturas incluidas.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {cargando ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Calculando kilos de acero…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                    <th className="py-2.5 px-3 text-left">Mes</th>
                    <th className="py-2.5 px-2 text-center">Facturas</th>
                    <th className="py-2.5 px-2 text-right">Kilos totales</th>
                    <th className="py-2.5 px-2 text-right">Acero MXN</th>
                    <th className="py-2.5 px-2 text-right">Otros cargos MXN</th>
                    <th className="py-2.5 px-2 text-right">$/kg sin cargos</th>
                    <th className="py-2.5 px-2 text-right">$/kg con cargos</th>
                    {hayUsd && <th className="py-2.5 px-2 text-right">Acero USD ($/kg)</th>}
                    <th className="py-2.5 px-2 text-center">Por revisar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {(data?.meses || []).length === 0 ? (
                    <tr>
                      <td colSpan={hayUsd ? 9 : 8} className="py-8 text-center text-muted-foreground">
                        Sin compras de acero registradas en el periodo seleccionado.
                      </td>
                    </tr>
                  ) : (
                    (data?.meses || []).map((m: any) => {
                      const abierto = Boolean(mesesAbiertos[m.mes]);
                      const mxn = m.por_moneda?.MXN;
                      const usd = m.por_moneda?.USD;
                      return (
                        <React.Fragment key={m.mes}>
                          <tr
                            className="hover:bg-muted/30 cursor-pointer"
                            onClick={() => toggleMes(m.mes)}
                          >
                            <td className="py-2.5 px-3 font-mono font-medium text-foreground">
                              <span className="inline-flex items-center gap-1.5">
                                {abierto ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                {m.mes}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono">{m.num_facturas}</td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-foreground">
                              {formatearKilos(m.kilos_totales)}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono">
                              {formatearMonedaDe(mxn?.importe_acero ?? 0, 'MXN')}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-muted-foreground">
                              {formatearMonedaDe(mxn?.otros_cargos ?? 0, 'MXN')}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-medium text-primary">
                              {mxn?.precio_sin_cargos != null ? formatearMonedaDe(mxn.precio_sin_cargos, 'MXN') : '—'}
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-foreground">
                              {mxn?.precio_con_cargos != null ? formatearMonedaDe(mxn.precio_con_cargos, 'MXN') : '—'}
                            </td>
                            {hayUsd && (
                              <td className="py-2.5 px-2 text-right font-mono text-xs">
                                {usd?.kilos > 0 ? (
                                  <div>
                                    <div>{formatearMonedaDe(usd.importe_acero, 'USD')}</div>
                                    <div className="text-muted-foreground">
                                      {usd.precio_sin_cargos != null ? `${formatearMonedaDe(usd.precio_sin_cargos, 'USD')}/kg` : '—'}
                                    </div>
                                  </div>
                                ) : '—'}
                              </td>
                            )}
                            <td className="py-2.5 px-2 text-center">
                              {m.num_por_revisar > 0 ? (
                                <Badge variant="outline" className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
                                  {m.num_por_revisar}
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">0</span>
                              )}
                            </td>
                          </tr>

                          {abierto && (
                            <tr className="bg-muted/20">
                              <td colSpan={hayUsd ? 9 : 8} className="p-3 sm:p-4 space-y-4">
                                {/* Por proveedor dentro del mes */}
                                <div className="space-y-1.5">
                                  <div className="text-xs font-semibold text-foreground">
                                    Por proveedor en {m.mes} ({(m.proveedores || []).length})
                                  </div>
                                  <div className="overflow-x-auto border border-border rounded-md bg-card">
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                                          <th className="p-2 text-left">Proveedor</th>
                                          <th className="p-2 text-center">Facturas</th>
                                          <th className="p-2 text-right">Kilos</th>
                                          <th className="p-2 text-right">Acero MXN</th>
                                          <th className="p-2 text-right">Otros cargos MXN</th>
                                          <th className="p-2 text-right">$/kg s/cargos</th>
                                          <th className="p-2 text-right">$/kg c/cargos</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-border/50">
                                        {(m.proveedores || []).map((pm: any) => (
                                          <tr key={pm.proveedor_id}>
                                            <td className="p-2 font-medium text-foreground">{pm.proveedor_nombre}</td>
                                            <td className="p-2 text-center font-mono">{pm.num_facturas}</td>
                                            <td className="p-2 text-right font-mono font-semibold">{formatearKilos(pm.kilos_totales)}</td>
                                            <td className="p-2 text-right font-mono">{formatearMonedaDe(pm.por_moneda?.MXN?.importe_acero ?? 0, 'MXN')}</td>
                                            <td className="p-2 text-right font-mono text-muted-foreground">{formatearMonedaDe(pm.por_moneda?.MXN?.otros_cargos ?? 0, 'MXN')}</td>
                                            <td className="p-2 text-right font-mono text-primary">
                                              {pm.por_moneda?.MXN?.precio_sin_cargos != null ? formatearMonedaDe(pm.por_moneda.MXN.precio_sin_cargos, 'MXN') : '—'}
                                            </td>
                                            <td className="p-2 text-right font-mono">
                                              {pm.por_moneda?.MXN?.precio_con_cargos != null ? formatearMonedaDe(pm.por_moneda.MXN.precio_con_cargos, 'MXN') : '—'}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>

                                {/* Facturas del mes */}
                                <div className="space-y-1.5">
                                  <div className="text-xs font-semibold text-foreground">
                                    Facturas en {m.mes} ({(m.facturas || []).length})
                                  </div>
                                  <div className="overflow-x-auto border border-border rounded-md bg-card">
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                                          <th className="p-2 text-left">Folio</th>
                                          <th className="p-2 text-left">Fecha</th>
                                          <th className="p-2 text-left">Proveedor</th>
                                          <th className="p-2 text-right">Kilos</th>
                                          <th className="p-2 text-right">Importe acero</th>
                                          <th className="p-2 text-right">Otros cargos</th>
                                          <th className="p-2 text-right">$/kg c/cargos</th>
                                          <th className="p-2 text-right">Acción</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-border/50">
                                        {(m.facturas || []).map((f: any) => (
                                          <tr key={f.id}>
                                            <td className="p-2 font-mono font-medium text-foreground">{f.folio}</td>
                                            <td className="p-2 font-mono">{formatearFechaCortaCxp(f.fecha_emision)}</td>
                                            <td className="p-2 text-foreground">{f.proveedor_nombre}</td>
                                            <td className="p-2 text-right font-mono font-semibold">{formatearKilos(f.kilos)}</td>
                                            <td className="p-2 text-right font-mono">{formatearMonedaDe(f.importe_acero, f.moneda)}</td>
                                            <td className="p-2 text-right font-mono text-muted-foreground">{formatearMonedaDe(f.otros_cargos, f.moneda)}</td>
                                            <td className="p-2 text-right font-mono">
                                              {f.precio_con_cargos != null ? formatearMonedaDe(f.precio_con_cargos, f.moneda) : '—'}
                                            </td>
                                            <td className="p-2 text-right">
                                              {onAbrirFactura && (
                                                <Button
                                                  size="sm"
                                                  variant="ghost"
                                                  className="h-6 px-2 text-xs text-primary"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    onAbrirFactura(f.proveedor_id, f.folio);
                                                  }}
                                                >
                                                  <ExternalLink className="h-3 w-3 mr-1" /> Ver factura
                                                </Button>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
                {(data?.meses || []).length > 0 && (
                  <tfoot className="bg-muted/50 border-t-2 border-border font-semibold text-xs">
                    <tr>
                      <td className="py-2.5 px-3">TOTAL PERIODO</td>
                      <td className="py-2.5 px-2 text-center font-mono">{tot?.num_facturas ?? 0}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatearKilos(tot?.kilos_totales)}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatearMonedaDe(totMxn?.importe_acero ?? 0, 'MXN')}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{formatearMonedaDe(totMxn?.otros_cargos ?? 0, 'MXN')}</td>
                      <td className="py-2.5 px-2 text-right font-mono text-primary">
                        {totMxn?.precio_sin_cargos != null ? formatearMonedaDe(totMxn.precio_sin_cargos, 'MXN') : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {totMxn?.precio_con_cargos != null ? formatearMonedaDe(totMxn.precio_con_cargos, 'MXN') : '—'}
                      </td>
                      {hayUsd && (
                        <td className="py-2.5 px-2 text-right font-mono">
                          {formatearMonedaDe(totUsd?.importe_acero ?? 0, 'USD')}
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-center font-mono">{tot?.num_por_revisar ?? 0}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sección Por revisar */}
      {porRevisar.length > 0 && (
        <Card className="bg-card border-amber-500/40">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-foreground flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Facturas por revisar ({porRevisar.length})
            </CardTitle>
            <CardDescription>
              Facturas de proveedores de acero con conceptos capturados en unidades que no son de peso (ej. Pieza). Sus importes no entran al cálculo del precio por kilo hasta que se recapturen en Kilogramo.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-muted-foreground">
                    <th className="py-2 px-3 text-left">Mes / Fecha</th>
                    <th className="py-2 px-2 text-left">Folio</th>
                    <th className="py-2 px-2 text-left">Proveedor</th>
                    <th className="py-2 px-2 text-left">Motivo</th>
                    <th className="py-2 px-2 text-left">Conceptos sin unidad de peso</th>
                    <th className="py-2 px-2 text-right">Importe factura</th>
                    <th className="py-2 px-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {porRevisar.map((r: any) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="py-2 px-3 font-mono">{formatearFechaCortaCxp(r.fecha_emision)}</td>
                      <td className="py-2 px-2 font-mono font-medium text-foreground">{r.folio}</td>
                      <td className="py-2 px-2 text-foreground">{r.proveedor_nombre}</td>
                      <td className="py-2 px-2">
                        <Badge
                          variant="outline"
                          className={
                            r.motivo === 'sin_kilos_solo_cargos'
                              ? 'bg-muted text-muted-foreground border-border'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
                          }
                        >
                          {etiquetaMotivoPorRevisar(r.motivo)}
                        </Badge>
                      </td>
                      <td className="py-2 px-2 text-muted-foreground space-y-0.5">
                        {(r.partidas_sin_peso || []).map((p: any, idx: number) => (
                          <div key={idx}>
                            {p.descripcion} — <span className="font-mono text-foreground">{p.cantidad} {p.clave_unidad || 'sin unidad'}</span>
                          </div>
                        ))}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{formatearMonedaDe(r.importe_factura, r.moneda)}</td>
                      <td className="py-2 px-3 text-right">
                        {onAbrirFactura && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-xs"
                            onClick={() => onAbrirFactura(r.proveedor_id, r.folio)}
                          >
                            <ExternalLink className="h-3 w-3 mr-1" /> Recapturar
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

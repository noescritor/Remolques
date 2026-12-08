import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  FileText,
  FileSpreadsheet,
  Download,
  Printer,
  Calendar,
  DollarSign,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
} from 'lucide-react';
import { BASE_URL } from '../../utils/api';
import { formatearMonedaDe, fechaLocalISO } from '../../utils/cuentasPorPagar';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import {
  construirCsvFacturacion,
  construirFilasFacturacion,
  hojaExcelFacturacion,
  nombreArchivoFacturacion,
} from '../../utils/cxpReporteFilas';
import { descargarXlsx, generarXlsx } from '../../utils/excelTipado';

interface ReporteFacturacionTabProps {
  proveedores: any[];
  getAuthToken: () => Promise<string>;
}

export function CxpReporteFacturacionTab({
  proveedores,
  getAuthToken,
}: ReporteFacturacionTabProps) {
  // Filtros
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [filtroFechaTipo, setFiltroFechaTipo] = useState<'emision' | 'vencimiento'>('emision');
  const [proveedorId, setProveedorId] = useState('todos');
  const [moneda, setMoneda] = useState('todas');
  const [estado, setEstado] = useState('todas');
  const [busqueda, setBusqueda] = useState('');
  const [busquedaDebounced, setBusquedaDebounced] = useState('');

  // Datos del reporte y paginación
  const [cargando, setCargando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const [reporteData, setReporteData] = useState<any>(null);
  const abortRef = useRef<AbortController | null>(null);
  const reqIdRef = useRef<number>(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBusquedaDebounced(busqueda);
    }, 300);
    return () => clearTimeout(timer);
  }, [busqueda]);

  const buildQueryParams = (opts?: { exportar?: boolean; pagina?: number }) => {
    const params = new URLSearchParams();
    if (desde) params.append('desde', desde);
    if (hasta) params.append('hasta', hasta);
    params.append('filtro_fecha_tipo', filtroFechaTipo);
    if (proveedorId && proveedorId !== 'todos') params.append('proveedor_id', proveedorId);
    if (moneda && moneda !== 'todas') params.append('moneda', moneda);
    if (estado && estado !== 'todas') params.append('estado', estado);
    const term = opts?.exportar ? busqueda.trim() : busquedaDebounced.trim();
    if (term) params.append('busqueda', term);
    if (opts?.exportar) {
      params.append('exportar', '1');
    } else {
      params.append('page', String(opts?.pagina ?? page));
      params.append('page_size', String(pageSize));
    }
    return params;
  };

  const cargarReporte = async () => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++reqIdRef.current;

    setCargando(true);
    try {
      const token = await getAuthToken();
      const params = buildQueryParams();

      const res = await fetch(`${BASE_URL}/cxp/reportes/facturacion?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });

      if (reqId !== reqIdRef.current) return;

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      if (reqId !== reqIdRef.current) return;

      setReporteData(data);
    } catch (err: any) {
      if (err?.name === 'AbortError' || reqId !== reqIdRef.current) return;
      console.error('Error cargando reporte de facturación:', err);
      toast.error('Error al cargar reporte de facturación', { description: err.message });
    } finally {
      if (reqId === reqIdRef.current) {
        setCargando(false);
      }
    }
  };

  useEffect(() => {
    setPage(1);
  }, [desde, hasta, filtroFechaTipo, proveedorId, moneda, estado, busquedaDebounced]);

  useEffect(() => {
    cargarReporte();
  }, [desde, hasta, filtroFechaTipo, proveedorId, moneda, estado, busquedaDebounced, page]);

  const itemsFiltrados = useMemo(() => reporteData?.items || [], [reporteData]);
  const totalReporte = typeof reporteData?.total === 'number' ? reporteData.total : itemsFiltrados.length;
  const totalPagesReporte = typeof reporteData?.total_pages === 'number' ? reporteData.total_pages : 1;

  // Trae TODOS los registros que coinciden con los filtros (exportar=1, sin truncar)
  const obtenerItemsCompletos = async (): Promise<any[]> => {
    const token = await getAuthToken();
    const params = buildQueryParams({ exportar: true });
    const res = await fetch(`${BASE_URL}/cxp/reportes/facturacion?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Error ${res.status}`);
    }
    const dataCompleta = await res.json();
    return dataCompleta?.items || [];
  };

  // Exportar a CSV COMPLETO (todos los registros coincidentes, sin truncar) con BOM UTF-8 (﻿)
  const exportarCSV = async () => {
    if (exportando) return;
    setExportando(true);
    try {
      const itemsCompletos = await obtenerItemsCompletos();
      if (itemsCompletos.length === 0) {
        toast.warning('No hay datos para exportar');
        return;
      }

      const csvContent = construirCsvFacturacion(construirFilasFacturacion(itemsCompletos));
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `reporte_facturacion_proveedores_${fechaLocalISO()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`CSV descargado con ${itemsCompletos.length} registros`);
    } catch (err: any) {
      toast.error('Error al exportar CSV', { description: err.message });
    } finally {
      setExportando(false);
    }
  };

  // Exportar a Excel COMPLETO: mismas filas y columnas que el CSV, con números y fechas reales
  const exportarExcel = async () => {
    if (exportando) return;
    setExportando(true);
    try {
      const itemsCompletos = await obtenerItemsCompletos();
      if (itemsCompletos.length === 0) {
        toast.warning('No hay datos para exportar');
        return;
      }
      const bytes = generarXlsx(XLSX, [hojaExcelFacturacion(itemsCompletos)]);
      descargarXlsx(bytes, nombreArchivoFacturacion('xlsx', desde, hasta, fechaLocalISO()));
      toast.success(`Excel descargado con ${itemsCompletos.length} registros`);
    } catch (err: any) {
      toast.error('Error al exportar Excel', { description: err.message });
    } finally {
      setExportando(false);
    }
  };

  const handleImprimir = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Barra de Filtros y Acciones */}
      <Card className="bg-card text-foreground border-border print:hidden">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <CardTitle className="text-lg font-bold flex items-center gap-2">
              <Filter className="h-5 w-5 text-primary" />
              Filtros del Reporte de Facturación
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={cargarReporte}
                disabled={cargando}
                className="text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${cargando ? 'animate-spin' : ''}`} />
                Actualizar
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={exportarCSV}
                disabled={exportando}
                className="text-xs"
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Exportar CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={exportarExcel}
                disabled={exportando}
                className="text-xs"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                Exportar Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleImprimir}
                className="text-xs"
              >
                <Printer className="h-3.5 w-3.5 mr-1.5" />
                Imprimir
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            {/* Tipo de Fecha */}
            <div>
              <Label className="text-xs">Filtrar fecha por</Label>
              <Select
                value={filtroFechaTipo}
                onValueChange={(val: 'emision' | 'vencimiento') => setFiltroFechaTipo(val)}
              >
                <SelectTrigger className="mt-1 h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="emision">Fecha Emisión</SelectItem>
                  <SelectItem value="vencimiento">Fecha Vencimiento</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Fecha Desde */}
            <div>
              <Label className="text-xs">Desde</Label>
              <Input
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                className="mt-1 h-8 text-xs bg-background"
              />
            </div>

            {/* Fecha Hasta */}
            <div>
              <Label className="text-xs">Hasta</Label>
              <Input
                type="date"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                className="mt-1 h-8 text-xs bg-background"
              />
            </div>

            {/* Proveedor */}
            <div>
              <Label className="text-xs">Proveedor</Label>
              <Select value={proveedorId} onValueChange={setProveedorId}>
                <SelectTrigger className="mt-1 h-8 text-xs bg-background">
                  <SelectValue placeholder="Todos los proveedores" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos los proveedores</SelectItem>
                  {proveedores.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Moneda */}
            <div>
              <Label className="text-xs">Moneda</Label>
              <Select value={moneda} onValueChange={setMoneda}>
                <SelectTrigger className="mt-1 h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas las monedas</SelectItem>
                  <SelectItem value="MXN">Solo MXN (Pesos)</SelectItem>
                  <SelectItem value="USD">Solo USD (Dólares)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Estado */}
            <div>
              <Label className="text-xs">Estado</Label>
              <Select value={estado} onValueChange={setEstado}>
                <SelectTrigger className="mt-1 h-8 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todos los estados</SelectItem>
                  <SelectItem value="abierta">Abierta / Por pagar</SelectItem>
                  <SelectItem value="pagada_parcial">Pagada parcial</SelectItem>
                  <SelectItem value="pagada">Pagada / Liquidada</SelectItem>
                  <SelectItem value="vencida">Vencida</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Búsqueda rápida */}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Buscar por folio, proveedor, RFC o UUID..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-9 h-9 text-xs bg-background"
            />
          </div>
        </CardContent>
      </Card>

      {/* Tarjetas de Métricas por Moneda */}
      {reporteData && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Facturado MXN */}
          <Card className="bg-card text-foreground border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Facturado MXN</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono">
                  {reporteData.totales_mxn.cantidad} facturas
                </span>
              </div>
              <div className="text-xl font-bold font-mono mt-1 text-foreground">
                {formatearMonedaDe(reporteData.totales_mxn.total, 'MXN')}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground mt-2 border-t border-border pt-1.5">
                <span>Saldo: <strong className="font-mono text-red-600 dark:text-red-400">{formatearMonedaDe(reporteData.totales_mxn.saldo, 'MXN')}</strong></span>
                <span>Pagado: {formatearMonedaDe(reporteData.totales_mxn.pagado, 'MXN')}</span>
              </div>
            </CardContent>
          </Card>

          {/* Facturado USD */}
          <Card className="bg-card text-foreground border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Facturado USD</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono">
                  {reporteData.totales_usd.cantidad} facturas
                </span>
              </div>
              <div className="text-xl font-bold font-mono mt-1 text-foreground">
                {formatearMonedaDe(reporteData.totales_usd.total, 'USD')}
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground mt-2 border-t border-border pt-1.5">
                <span>Saldo: <strong className="font-mono text-red-600 dark:text-red-400">{formatearMonedaDe(reporteData.totales_usd.saldo, 'USD')}</strong></span>
                <span>Pagado: {formatearMonedaDe(reporteData.totales_usd.pagado, 'USD')}</span>
              </div>
            </CardContent>
          </Card>

          {/* Total Estimado en Pesos (MXN) */}
          <Card className="bg-card text-foreground border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Total Estimado en Pesos</span>
                <span className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5 flex-wrap justify-end">
                  {reporteData.tc_vigente?.sin_tipo_cambio && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-sans font-medium">
                      (TC estimado / sin registro a la fecha)
                    </span>
                  )}
                  <span>TC: {reporteData.tc_vigente?.valor != null ? `$${Number(reporteData.tc_vigente.valor).toFixed(4)}` : 'N/D'}</span>
                </span>
              </div>
              <div className="text-xl font-bold font-mono mt-1 text-primary">
                {formatearMonedaDe(reporteData.equivalente_pesos, 'MXN')}
              </div>
              <div className="text-xs text-muted-foreground mt-2 border-t border-border pt-1.5 truncate">
                Conversión oficial al tipo de cambio registrado
              </div>
            </CardContent>
          </Card>

          {/* Saldo Pendiente Total en Pesos */}
          <Card className="bg-card text-foreground border-border">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">Saldo Pendiente Estimado</span>
                <span className="text-[11px] font-mono text-red-500 font-semibold">Total por liquidar</span>
              </div>
              <div className="text-xl font-bold font-mono mt-1 text-red-600 dark:text-red-400">
                {formatearMonedaDe(reporteData.saldo_equivalente_pesos, 'MXN')}
              </div>
              <div className="text-xs text-muted-foreground mt-2 border-t border-border pt-1.5">
                MXN + (USD convertidos a pesos)
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tabla del Reporte */}
      <Card className="bg-card text-foreground border-border overflow-hidden">
        <CardHeader className="py-3 px-4 bg-muted/40 border-b border-border">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold">
              {totalReporte > 0
                ? `Mostrando ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, totalReporte)} de ${totalReporte} facturas`
                : 'Mostrando 0 facturas'}
            </div>
            <div className="flex items-center gap-3">
              {totalPagesReporte > 1 && (
                <div className="flex items-center gap-1.5 print:hidden">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={page <= 1 || cargando}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Anterior
                  </Button>
                  <span className="text-xs font-mono text-foreground px-1">
                    {page} / {totalPagesReporte}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={page >= totalPagesReporte || cargando}
                    onClick={() => setPage((p) => Math.min(totalPagesReporte, p + 1))}
                  >
                    Siguiente
                  </Button>
                </div>
              )}
              <div className="text-xs text-muted-foreground">
                Al corte de: {reporteData?.corte || fechaLocalISO()}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted text-muted-foreground uppercase font-semibold tracking-wider">
                <tr>
                  <th className="p-3">Proveedor</th>
                  <th className="p-3">Folio</th>
                  <th className="p-3">UUID Fiscal</th>
                  <th className="p-3">Emisión</th>
                  <th className="p-3">Vence</th>
                  <th className="p-3">Moneda</th>
                  <th className="p-3 text-right">Subtotal</th>
                  <th className="p-3 text-right">IVA</th>
                  <th className="p-3 text-right">Total</th>
                  <th className="p-3 text-right">Pagado</th>
                  <th className="p-3 text-right">Saldo</th>
                  <th className="p-3 text-center">Atraso</th>
                  <th className="p-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {itemsFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="p-8 text-center text-muted-foreground">
                      No se encontraron facturas con los filtros seleccionados
                    </td>
                  </tr>
                ) : (
                  itemsFiltrados.map((it: any) => {
                    const esVencida = it.estado === 'vencida';
                    const esPagada = it.estado === 'pagada';
                    const esParcial = it.estado === 'pagada_parcial';

                    return (
                      <tr key={it.id} className="hover:bg-muted/30 transition-colors">
                        <td className="p-3">
                          <div className="font-semibold text-foreground truncate max-w-[180px]">
                            {it.proveedor_nombre}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {it.proveedor_rfc || 'Sin RFC'}
                          </div>
                        </td>
                        <td className="p-3 font-mono font-medium whitespace-nowrap">
                          {it.sucursal ? `${it.sucursal} ` : ''}{it.folio}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-muted-foreground truncate max-w-[120px]" title={it.uuid_fiscal || 'Sin UUID'}>
                          {it.uuid_fiscal ? it.uuid_fiscal.slice(0, 13) + '...' : '-'}
                        </td>
                        <td className="p-3 whitespace-nowrap">{it.fecha_emision}</td>
                        <td className="p-3 whitespace-nowrap">{it.fecha_vencimiento}</td>
                        <td className="p-3 font-semibold font-mono">{it.moneda}</td>
                        <td className="p-3 text-right font-mono font-medium">
                          {formatearMonedaDe(it.subtotal !== undefined && it.subtotal !== null ? it.subtotal : it.importe, it.moneda)}
                        </td>
                        <td className="p-3 text-right font-mono font-medium text-muted-foreground">
                          {formatearMonedaDe(it.impuestos_trasladados ?? 0, it.moneda)}
                        </td>
                        <td className="p-3 text-right font-mono font-semibold text-foreground">
                          {formatearMonedaDe(it.importe, it.moneda)}
                        </td>
                        <td className="p-3 text-right font-mono text-muted-foreground">
                          {formatearMonedaDe(it.pagado, it.moneda)}
                        </td>
                        <td className="p-3 text-right font-mono font-bold text-foreground">
                          {formatearMonedaDe(it.saldo, it.moneda)}
                        </td>
                        <td className="p-3 text-center font-mono">
                          {it.dias_atraso > 0 ? (
                            <span className="text-red-600 dark:text-red-400 font-semibold">
                              +{it.dias_atraso} d
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0 d</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          {esPagada && (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-green-500/10 text-green-700 dark:text-green-400">
                              Liquidada
                            </span>
                          )}
                          {esVencida && (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-red-500/10 text-red-700 dark:text-red-400">
                              Vencida
                            </span>
                          )}
                          {esParcial && (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-blue-500/10 text-blue-700 dark:text-blue-400">
                              Parcial
                            </span>
                          )}
                          {!esPagada && !esVencida && !esParcial && (
                            <span className="inline-block px-2 py-0.5 rounded text-[11px] font-medium bg-muted text-muted-foreground">
                              Abierta
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

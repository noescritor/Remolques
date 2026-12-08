import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { formatearMonedaDe, fechaLocalISO } from '../../utils/cuentasPorPagar';
import {
  PERIODOS_RAPIDOS_CXP,
  PeriodoRapidoCxp,
  esPeriodoRapidoValido,
  etiquetaPeriodoConFechas,
  fechaHoyMexicoISO,
  formatearFechaCortaCxp,
  rangoDePeriodo,
  sanitizarNombreArchivoPdf,
} from '../../utils/periodosCxp';
import {
  descargarPdfGeneralCxp,
  descargarPdfProveedorCxp,
  describirFiltros,
  EmpresaPdfInfo,
  FiltrosPdfInfo,
} from './CxpReportePDF';
import {
  construirHojasGeneralExcel,
  construirHojasProveedorExcel,
  nombreArchivoExcelGeneral,
  nombreArchivoExcelProveedor,
} from '../../utils/cxpReporteFilas';
import { descargarXlsx, generarXlsx } from '../../utils/excelTipado';
import { importarPagosEnLotes, TAMANO_LOTE_IMPORTACION_PAGOS } from '../../utils/conciliacionLotes';
import {
  construirFilasEstadoCuentaExcel,
  construirFilasFacturasGeneralExcel,
  construirFilasDevolucionesPendientesExcel,
} from '../../utils/conciliacionExcel';
import {
  ModalNotasCredito,
  ModalEstadoCuentaBanco,
  ModalComplementosPorPedir,
  ModalConvertirNotaRemision,
} from './CxpConciliacionBloque2Modales';
import {
  ModalFacturasPorPedir,
  ModalPosiblesDuplicadosNotas,
  ModalNuevaDevolucion,
  ModalSubirRespaldoNota,
} from './CxpConciliacionBloque3Modales';

interface CxpConciliacionContablePanelProps {
  proveedores: any[];
}

const ETIQUETA_ESTADO_FISCAL: Record<string, { texto: string; clase: string }> = {
  pue: { texto: 'PUE', clase: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30' },
  ppd_cerrada: { texto: 'PPD cerrada', clase: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30' },
  ppd_parcial: { texto: 'PPD parcial', clase: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30' },
  ppd_sin_complemento: { texto: 'PPD sin REP', clase: 'bg-destructive/15 text-destructive border-destructive/30' },
  sin_xml: { texto: 'Sin XML', clase: 'bg-muted text-muted-foreground border-border' },
  nota_sin_cfdi: { texto: 'Nota (sin CFDI)', clase: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30' },
};

export function CxpConciliacionContablePanel({ proveedores }: CxpConciliacionContablePanelProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const hoy = fechaHoyMexicoISO();
  const periodoUrl = searchParams.get('periodo');
  const periodoInicial: PeriodoRapidoCxp = esPeriodoRapidoValido(periodoUrl) ? periodoUrl : '1m';
  const rangoInicial = rangoDePeriodo(periodoInicial, hoy);

  const [periodo, setPeriodo] = useState<PeriodoRapidoCxp>(periodoInicial);
  const [desde, setDesde] = useState<string>(rangoInicial.desde);
  const [hasta, setHasta] = useState<string>(rangoInicial.hasta);
  const [moneda, setMoneda] = useState<string>('todas');
  const [estadoFiscal, setEstadoFiscal] = useState<string>('todos');
  const [busqueda, setBusqueda] = useState<string>('');
  const [busquedaDebounced, setBusquedaDebounced] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const pageSize = 50;

  const [data, setData] = useState<any>(null);
  const [cargando, setCargando] = useState<boolean>(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [generandoPdfGeneral, setGenerandoPdfGeneral] = useState<boolean>(false);
  const [generandoPdfProv, setGenerandoPdfProv] = useState<boolean>(false);
  const [generandoExcelGeneral, setGenerandoExcelGeneral] = useState<boolean>(false);
  const [generandoExcelProv, setGenerandoExcelProv] = useState<boolean>(false);

  // Modal: Nuevo pago al proveedor (sin factura obligatoria)
  const [modalPagoOpen, setModalPagoOpen] = useState(false);
  const [pagoForm, setPagoForm] = useState({
    proveedor_id: '',
    fecha_pago: hoy,
    monto: '',
    moneda: 'MXN' as 'MXN' | 'USD',
    tipo_cambio: '',
    forma_pago: 'transferencia',
    referencia: '',
    recibido_por: '',
    es_anticipo: false,
    referencia_anticipo: '',
    notas: '',
  });
  const [guardandoPago, setGuardandoPago] = useState(false);

  // Modal: Importar pagos Excel/CSV
  const [modalExcelOpen, setModalExcelOpen] = useState(false);
  const [filasExcelRaw, setFilasExcelRaw] = useState<any[]>([]);
  const [previewExcel, setPreviewExcel] = useState<any>(null);
  const [procesandoExcel, setProcesandoExcel] = useState(false);
  const [progresoExcel, setProgresoExcel] = useState<{ procesados: number; total: number } | null>(null);

  // Modal: Importar REP (XML tipo P)
  const [modalRepOpen, setModalRepOpen] = useState(false);
  const [resultadoRep, setResultadoRep] = useState<any>(null);
  const [importandoRep, setImportandoRep] = useState(false);
  const repInputRef = useRef<HTMLInputElement | null>(null);

  // Modal: Detalle de proveedor
  const [detalleProvId, setDetalleProvId] = useState<string | null>(null);
  const [detalleData, setDetalleData] = useState<any>(null);
  const [detallePage, setDetallePage] = useState<number>(1);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [errorDetalle, setErrorDetalle] = useState<string | null>(null);

  // Modal: Reaplicar pago a mano
  const [pagoReaplicar, setPagoReaplicar] = useState<any>(null);
  const [montosReaplicar, setMontosReaplicar] = useState<Record<string, string>>({});
  const [guardandoReap, setGuardandoReap] = useState(false);

  // Modal: Anular pago
  const [pagoAnular, setPagoAnular] = useState<any>(null);
  const [motivoAnular, setMotivoAnular] = useState<string>('');
  const [anulandoPago, setAnulandoPago] = useState(false);

  // Modales Bloque 2 y Bloque 3
  const [modalNotasOpen, setModalNotasOpen] = useState(false);
  const [modalBancoOpen, setModalBancoOpen] = useState(false);
  const [modalFacturasPorPedirOpen, setModalFacturasPorPedirOpen] = useState(false);
  const [modalDuplicadosOpen, setModalDuplicadosOpen] = useState(false);
  const [modalNuevaDevOpen, setModalNuevaDevOpen] = useState(false);
  const [notaRespaldo, setNotaRespaldo] = useState<any>(null);
  const [religandoReps, setReligandoReps] = useState(false);
  const [modalPedirRepOpen, setModalPedirRepOpen] = useState(false);
  const [notaConvertir, setNotaConvertir] = useState<any>(null);

  // Comparar estado de cuenta del proveedor (estados_cuenta_proveedor) y cuentas bancarias en detalle
  const [ecProvSaldo, setEcProvSaldo] = useState('');
  const [ecProvFecha, setEcProvFecha] = useState(hoy);
  const [ecComparacion, setEcComparacion] = useState<any>(null);
  const [cuentasProv, setCuentasProv] = useState<any[]>([]);
  const [nuevaCuenta, setNuevaCuenta] = useState({ banco: 'BBVA', cuenta: '', clabe: '', alias: '' });

  useEffect(() => {
    const t = setTimeout(() => {
      setBusquedaDebounced(busqueda);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [busqueda]);

  const getToken = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  };

  const seleccionarPeriodo = (nuevaClave: PeriodoRapidoCxp) => {
    setPeriodo(nuevaClave);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    next.set('periodo', nuevaClave);
    setSearchParams(next, { replace: true });
    if (nuevaClave !== 'rango' && nuevaClave !== 'todo') {
      const r = rangoDePeriodo(nuevaClave, hoy);
      setDesde(r.desde);
      setHasta(r.hasta);
    } else if (nuevaClave === 'todo') {
      setHasta(hoy);
    }
  };

  const getEmpresaYUsuarioPdf = async (token: string): Promise<{ empresa: EmpresaPdfInfo; usuario: string }> => {
    let empresa: EmpresaPdfInfo = { nombre: 'Empresa', rfc: null };
    let usuario = 'Usuario';
    try {
      const { data: userData } = await supabase.auth.getUser();
      usuario =
        userData?.user?.user_metadata?.nombre ||
        userData?.user?.user_metadata?.full_name ||
        userData?.user?.email ||
        'Usuario';
    } catch {
      // mantener fallback 'Usuario'
    }
    const resAj = await fetch(`${BASE_URL}/ajustes`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resAj.ok) {
      const ajJson = await resAj.json().catch(() => null);
      const d = ajJson?.data || ajJson || {};
      empresa = {
        nombre: d.nombre_empresa || d.razon_social || d.empresa || 'Empresa',
        rfc: d.rfc || d.rfc_empresa || null,
      };
    }
    return { empresa, usuario };
  };

  const cargarConciliacion = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        page: String(page),
        page_size: String(pageSize),
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }
      if (busquedaDebounced.trim()) params.set('busqueda', busquedaDebounced.trim());

      const res = await fetch(`${BASE_URL}/cxp/conciliacion?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error ${res.status}`);
      }
      const json = await res.json();
      setData(json);
      if (periodo === 'todo' && json?.rango?.desde) {
        setDesde(json.rango.desde);
        setHasta(json.rango.hasta || hoy);
      }
    } catch (err: any) {
      setErrorCarga(err?.message || 'No se pudo cargar la conciliación');
    } finally {
      setCargando(false);
    }
  }, [periodo, desde, hasta, moneda, estadoFiscal, busquedaDebounced, page, hoy]);

  useEffect(() => {
    cargarConciliacion();
  }, [cargarConciliacion]);

  const cargarDetalleProveedor = useCallback(async (provId: string, pagina = 1) => {
    setCargandoDetalle(true);
    setErrorDetalle(null);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        page: String(pagina),
        page_size: '50',
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }
      const res = await fetch(`${BASE_URL}/cxp/conciliacion/proveedores/${provId}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Error ${res.status}`);
      }
      const jsonDetalle = await res.json();
      setDetalleData(jsonDetalle);

      const corteReal = jsonDetalle?.rango?.hasta || hasta;
      // Cargar comparación contra estados_cuenta_proveedor y cuentas bancarias del proveedor
      const [resConc, resCtas] = await Promise.all([
        fetch(`${BASE_URL}/cxp/proveedores/${provId}/conciliacion?corte=${corteReal}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${BASE_URL}/cxp/proveedores/${provId}/cuentas-bancarias`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (resConc.ok) setEcComparacion(await resConc.json());
      if (resCtas.ok) setCuentasProv(await resCtas.json());
    } catch (err: any) {
      setErrorDetalle(err?.message || 'No se pudo cargar el detalle del proveedor');
    } finally {
      setCargandoDetalle(false);
    }
  }, [periodo, desde, hasta, moneda, estadoFiscal]);

  const handleDescargarPdfGeneral = async () => {
    if (generandoPdfGeneral) return;
    setGenerandoPdfGeneral(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        exportar: '1',
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }
      if (busquedaDebounced.trim()) params.set('busqueda', busquedaDebounced.trim());

      const [resDatos, meta] = await Promise.all([
        fetch(`${BASE_URL}/cxp/conciliacion?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        getEmpresaYUsuarioPdf(token),
      ]);
      if (!resDatos.ok) {
        const err = await resDatos.json().catch(() => ({}));
        throw new Error(err.error || `No se pudo obtener el reporte completo (HTTP ${resDatos.status})`);
      }
      const jsonExport = await resDatos.json();
      const desdeReal = jsonExport?.rango?.desde || desde;
      const hastaReal = jsonExport?.rango?.hasta || hasta;
      const ahoraTxt = new Date().toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const archivo = await descargarPdfGeneralCxp({
        data: jsonExport,
        empresa: meta.empresa,
        filtros: {
          periodo,
          desde: desdeReal,
          hasta: hastaReal,
          moneda,
          estado_fiscal: estadoFiscal,
          busqueda: busquedaDebounced,
        },
        generadoPor: meta.usuario,
        generadoEn: ahoraTxt,
      });
      toast.success(`PDF generado: ${archivo}`);
    } catch (err: any) {
      toast.error('No se pudo generar el PDF general', {
        description: err?.message || 'Error inesperado al construir el documento.',
      });
    } finally {
      setGenerandoPdfGeneral(false);
    }
  };

  const handleDescargarPdfProveedor = async () => {
    if (!detalleProvId || generandoPdfProv) return;
    setGenerandoPdfProv(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        exportar: '1',
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }

      const [resDet, meta] = await Promise.all([
        fetch(`${BASE_URL}/cxp/conciliacion/proveedores/${detalleProvId}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        getEmpresaYUsuarioPdf(token),
      ]);
      if (!resDet.ok) {
        const err = await resDet.json().catch(() => ({}));
        throw new Error(err.error || `No se pudo obtener el detalle completo (HTTP ${resDet.status})`);
      }
      const jsonDet = await resDet.json();
      const desdeReal = jsonDet?.rango?.desde || desde;
      const hastaReal = jsonDet?.rango?.hasta || hasta;
      const ahoraTxt = new Date().toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const archivo = await descargarPdfProveedorCxp({
        detalle: jsonDet,
        empresa: meta.empresa,
        filtros: {
          periodo,
          desde: desdeReal,
          hasta: hastaReal,
          moneda,
          estado_fiscal: estadoFiscal,
          proveedor_nombre: jsonDet?.proveedor?.nombre,
        },
        generadoPor: meta.usuario,
        generadoEn: ahoraTxt,
      });
      toast.success(`PDF generado: ${archivo}`);
    } catch (err: any) {
      toast.error('No se pudo generar el PDF del proveedor', {
        description: err?.message || 'Error inesperado al construir el documento.',
      });
    } finally {
      setGenerandoPdfProv(false);
    }
  };

  // Excel general: mismas filas y mismos totales que el PDF general (utils/cxpReporteFilas.ts)
  const handleDescargarExcelGeneral = async () => {
    if (generandoExcelGeneral) return;
    setGenerandoExcelGeneral(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        exportar: '1',
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }
      if (busquedaDebounced.trim()) params.set('busqueda', busquedaDebounced.trim());

      const [resDatos, meta] = await Promise.all([
        fetch(`${BASE_URL}/cxp/conciliacion?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        getEmpresaYUsuarioPdf(token),
      ]);
      if (!resDatos.ok) {
        const err = await resDatos.json().catch(() => ({}));
        throw new Error(err.error || `No se pudo obtener el reporte completo (HTTP ${resDatos.status})`);
      }
      const jsonExport = await resDatos.json();
      const desdeReal = jsonExport?.rango?.desde || desde;
      const hastaReal = jsonExport?.rango?.hasta || hasta;
      const ahoraTxt = new Date().toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const filtrosPdf: FiltrosPdfInfo = {
        periodo,
        desde: desdeReal,
        hasta: hastaReal,
        moneda,
        estado_fiscal: estadoFiscal,
        busqueda: busquedaDebounced,
      };
      const hojas = construirHojasGeneralExcel(jsonExport, filtrosPdf, {
        empresa: meta.empresa.nombre,
        rfc: meta.empresa.rfc,
        titulo: 'Reporte de Cuentas por Pagar por Proveedor',
        periodo: etiquetaPeriodoConFechas(periodo, desdeReal, hastaReal),
        filtros: describirFiltros(filtrosPdf),
        generadoPor: meta.usuario,
        generadoEn: ahoraTxt,
      });
      const nombre = nombreArchivoExcelGeneral(desdeReal, hastaReal, fechaHoyMexicoISO());
      descargarXlsx(generarXlsx(XLSX, hojas), nombre);
      toast.success(`Excel generado: ${nombre}`);
    } catch (err: any) {
      toast.error('No se pudo generar el Excel general', {
        description: err?.message || 'Error inesperado al construir el archivo.',
      });
    } finally {
      setGenerandoExcelGeneral(false);
    }
  };

  // Excel del proveedor: mismos números que el PDF del proveedor
  const handleDescargarExcelProveedor = async () => {
    if (!detalleProvId || generandoExcelProv) return;
    setGenerandoExcelProv(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams({
        moneda,
        estado_fiscal: estadoFiscal,
        exportar: '1',
      });
      if (periodo !== 'rango') {
        params.set('periodo', periodo);
      } else {
        params.set('desde', desde);
        params.set('hasta', hasta);
      }

      const [resDet, meta] = await Promise.all([
        fetch(`${BASE_URL}/cxp/conciliacion/proveedores/${detalleProvId}?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        getEmpresaYUsuarioPdf(token),
      ]);
      if (!resDet.ok) {
        const err = await resDet.json().catch(() => ({}));
        throw new Error(err.error || `No se pudo obtener el detalle completo (HTTP ${resDet.status})`);
      }
      const jsonDet = await resDet.json();
      const desdeReal = jsonDet?.rango?.desde || desde;
      const hastaReal = jsonDet?.rango?.hasta || hasta;
      const ahoraTxt = new Date().toLocaleString('es-MX', {
        timeZone: 'America/Mexico_City',
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const filtrosPdf: FiltrosPdfInfo = {
        periodo,
        desde: desdeReal,
        hasta: hastaReal,
        moneda,
        estado_fiscal: estadoFiscal,
        proveedor_nombre: jsonDet?.proveedor?.nombre,
      };
      const hojas = construirHojasProveedorExcel(jsonDet, {
        empresa: meta.empresa.nombre,
        rfc: meta.empresa.rfc,
        titulo: `Estado de Cuenta de Proveedor: ${jsonDet?.proveedor?.nombre || 'Proveedor'}`,
        periodo: etiquetaPeriodoConFechas(periodo, desdeReal, hastaReal),
        filtros: describirFiltros(filtrosPdf),
        generadoPor: meta.usuario,
        generadoEn: ahoraTxt,
      });
      const slug = sanitizarNombreArchivoPdf(jsonDet?.proveedor?.nombre || 'proveedor');
      const nombre = nombreArchivoExcelProveedor(slug, desdeReal, hastaReal, fechaHoyMexicoISO());
      descargarXlsx(generarXlsx(XLSX, hojas), nombre);
      toast.success(`Excel generado: ${nombre}`);
    } catch (err: any) {
      toast.error('No se pudo generar el Excel del proveedor', {
        description: err?.message || 'Error inesperado al construir el archivo.',
      });
    } finally {
      setGenerandoExcelProv(false);
    }
  };

  useEffect(() => {
    if (detalleProvId) {
      cargarDetalleProveedor(detalleProvId, detallePage);
    }
  }, [detalleProvId, detallePage, cargarDetalleProveedor]);

  // ── Guardar pago al proveedor (FIFO por omisión) ──
  const handleGuardarPago = async () => {
    if (guardandoPago) return;
    if (!pagoForm.proveedor_id) {
      toast.error('Selecciona un proveedor');
      return;
    }
    const montoNum = Number(pagoForm.monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      toast.error('El monto debe ser mayor a 0');
      return;
    }
    if (pagoForm.moneda === 'USD') {
      const tcNum = Number(pagoForm.tipo_cambio);
      if (!Number.isFinite(tcNum) || tcNum <= 0) {
        toast.error('El tipo de cambio es obligatorio para pagos en dólares');
        return;
      }
    }

    if (pagoForm.forma_pago === 'efectivo') {
      if (!pagoForm.referencia.trim()) {
        toast.error('Para pagos en efectivo el folio del recibo es obligatorio');
        return;
      }
      if (!pagoForm.recibido_por.trim()) {
        toast.error('Para pagos en efectivo debes indicar quién recibió el dinero');
        return;
      }
    }

    setGuardandoPago(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          proveedor_id: pagoForm.proveedor_id,
          fecha_pago: pagoForm.fecha_pago,
          monto: montoNum,
          moneda: pagoForm.moneda,
          tipo_cambio: pagoForm.tipo_cambio ? Number(pagoForm.tipo_cambio) : null,
          forma_pago: pagoForm.forma_pago,
          referencia: pagoForm.referencia || null,
          recibido_por: pagoForm.recibido_por || null,
          es_anticipo: pagoForm.es_anticipo,
          referencia_anticipo: pagoForm.es_anticipo ? (pagoForm.referencia_anticipo || null) : null,
          notas: pagoForm.notas || null,
          aplicar_automatico: !pagoForm.es_anticipo,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);

      toast.success(pagoForm.es_anticipo ? 'Anticipo registrado (saldo a favor)' : 'Pago al proveedor registrado', {
        description:
          json.saldo_a_favor > 0
            ? `Aplicado: ${formatearMonedaDe(json.total_aplicado, pagoForm.moneda)} · Saldo a favor: ${formatearMonedaDe(json.saldo_a_favor, pagoForm.moneda)}`
            : `Aplicado automáticamente a ${json.aplicaciones?.length || 0} factura(s).`,
      });
      setModalPagoOpen(false);
      setPagoForm({
        proveedor_id: '',
        fecha_pago: hoy,
        monto: '',
        moneda: 'MXN',
        tipo_cambio: '',
        forma_pago: 'transferencia',
        referencia: '',
        recibido_por: '',
        es_anticipo: false,
        referencia_anticipo: '',
        notas: '',
      });
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error('Error al registrar pago', { description: err.message });
    } finally {
      setGuardandoPago(false);
    }
  };

  // ── Leer Excel / CSV de pagos y previsualizar ──
  const handleArchivoExcelPagos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcesandoExcel(true);
    setPreviewExcel(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

      const normalizarCol = (obj: Record<string, any>, candidatas: string[]) => {
        for (const [k, v] of Object.entries(obj)) {
          const kn = k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
          if (candidatas.some((c) => kn === c || kn.includes(c))) return v;
        }
        return '';
      };

      const filasMapeadas = rows.map((r, idx) => ({
        fila: idx + 2,
        proveedor: String(normalizarCol(r, ['proveedor', 'razon social', 'nombre']) || '').trim(),
        rfc: String(normalizarCol(r, ['rfc']) || '').trim(),
        fecha: normalizarCol(r, ['fecha']),
        monto: normalizarCol(r, ['monto', 'importe', 'pago']),
        moneda: String(normalizarCol(r, ['moneda']) || 'MXN').trim(),
        tipo_cambio: normalizarCol(r, ['tipo de cambio', 'tipo_cambio', 'tc']),
        forma_pago: String(normalizarCol(r, ['forma', 'metodo']) || 'transferencia').trim(),
        referencia: String(normalizarCol(r, ['referencia', 'folio', 'operacion']) || '').trim(),
        recibido_por: String(normalizarCol(r, ['recibio', 'recibido_por', 'recibido por']) || '').trim(),
        notas: String(normalizarCol(r, ['nota', 'observacion', 'concepto']) || '').trim(),
      }));

      setFilasExcelRaw(filasMapeadas);

      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor/importar/previsualizar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ filas: filasMapeadas }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      setPreviewExcel(json);
    } catch (err: any) {
      toast.error('Error al leer archivo de pagos', { description: err.message });
    } finally {
      setProcesandoExcel(false);
    }
  };

  const handleConfirmarImportarExcel = async () => {
    if (procesandoExcel || !filasExcelRaw.length) return;
    setProcesandoExcel(true);
    setProgresoExcel({ procesados: 0, total: filasExcelRaw.length });
    try {
      const token = await getToken();
      const resumen = await importarPagosEnLotes(
        filasExcelRaw,
        async (lote) => {
          const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor/importar`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ filas: lote }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
          return json;
        },
        {
          tamanoLote: TAMANO_LOTE_IMPORTACION_PAGOS,
          onProgreso: (procesados, total) => setProgresoExcel({ procesados, total }),
        }
      );

      toast.success(`Importados: ${resumen.importados} pago(s)`, {
        description: `Repetidos omitidos: ${resumen.repetidos} · Errores: ${resumen.errores} · Lotes: ${resumen.lotes_enviados}`,
      });
      setModalExcelOpen(false);
      setFilasExcelRaw([]);
      setPreviewExcel(null);
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error('Error al importar pagos', { description: err.message });
    } finally {
      setProcesandoExcel(false);
      setProgresoExcel(null);
    }
  };

  // ── Importar XML tipo P (REP) ──
  const handleArchivosRep = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportandoRep(true);
    setResultadoRep(null);
    try {
      const archivos: Array<{ nombre: string; contenido: string }> = [];
      for (const f of Array.from(files)) {
        archivos.push({ nombre: f.name, contenido: await f.text() });
      }
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/rep/importar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ archivos }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      setResultadoRep(json);
      if (json.importados > 0) {
        toast.success(`Se importaron ${json.importados} complemento(s) de pago`, {
          description: `Amarrados: ${json.doctos_amarrados} · Sin factura en sistema: ${json.doctos_sin_factura}`,
        });
        cargarConciliacion();
        if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
      } else {
        toast.warning('No se importaron complementos nuevos');
      }
    } catch (err: any) {
      toast.error('Error al importar complementos de pago', { description: err.message });
    } finally {
      setImportandoRep(false);
      if (repInputRef.current) repInputRef.current.value = '';
    }
  };

  // ── Marcar PUE / PPD manual en factura Sin XML ──
  const handleMarcarMetodo = async (facturaId: string, metodo: 'PUE' | 'PPD') => {
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/facturas/${facturaId}/metodo-pago`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ metodo_pago_manual: metodo }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success(`Factura marcada como ${metodo}`);
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
      cargarConciliacion();
    } catch (err: any) {
      toast.error('No se pudo marcar método de pago', { description: err.message });
    }
  };

  // ── Reaplicar pago a mano ──
  const abrirReaplicar = (pago: any) => {
    const mapa: Record<string, string> = {};
    for (const ap of pago.aplicaciones || []) {
      mapa[ap.factura_id] = String(ap.monto);
    }
    setMontosReaplicar(mapa);
    setPagoReaplicar(pago);
  };

  const handleGuardarReaplicacion = async () => {
    if (!pagoReaplicar || guardandoReap) return;
    setGuardandoReap(true);
    try {
      const aplicaciones = Object.entries(montosReaplicar)
        .map(([factura_id, val]) => ({ factura_id, monto: Number(val) }))
        .filter((a) => Number.isFinite(a.monto) && a.monto > 0);

      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor/${pagoReaplicar.id}/aplicacion`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ aplicaciones }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Aplicación del pago actualizada');
      setPagoReaplicar(null);
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
      cargarConciliacion();
    } catch (err: any) {
      toast.error('Error al reaplicar pago', { description: err.message });
    } finally {
      setGuardandoReap(false);
    }
  };

  // ── Anular pago al proveedor ──
  const handleConfirmarAnular = async () => {
    if (!pagoAnular || anulandoPago) return;
    if (!motivoAnular.trim()) {
      toast.error('Indica el motivo de anulación');
      return;
    }
    setAnulandoPago(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor/${pagoAnular.id}/anular`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ motivo: motivoAnular.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Pago anulado y saldos restaurados');
      setPagoAnular(null);
      setMotivoAnular('');
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
      cargarConciliacion();
    } catch (err: any) {
      toast.error('Error al anular pago', { description: err.message });
    } finally {
      setAnulandoPago(false);
    }
  };

  // ── Guardar estado de cuenta reportado por el proveedor (reusa estados_cuenta_proveedor) ──
  const handleGuardarEstadoCuentaProv = async () => {
    if (!detalleProvId) return;
    const saldoNum = Number(ecProvSaldo);
    if (!Number.isFinite(saldoNum)) return toast.error('Captura un saldo válido');
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/proveedores/${detalleProvId}/estados-cuenta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fecha: ecProvFecha, moneda: 'MXN', saldo: saldoNum }),
      });
      if (!res.ok) throw new Error('No se pudo guardar el estado de cuenta');
      toast.success('Saldo del estado de cuenta guardado');
      setEcProvSaldo('');
      const resConc = await fetch(`${BASE_URL}/cxp/proveedores/${detalleProvId}/conciliacion?corte=${ecProvFecha}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resConc.ok) setEcComparacion(await resConc.json());
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // ── Agregar cuenta bancaria al proveedor ──
  const handleAgregarCuentaProv = async () => {
    if (!detalleProvId) return;
    if (!nuevaCuenta.cuenta && !nuevaCuenta.clabe) return toast.error('Captura cuenta o CLABE');
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/proveedores/${detalleProvId}/cuentas-bancarias`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(nuevaCuenta),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'No se pudo guardar la cuenta');
      toast.success('Cuenta bancaria guardada');
      setNuevaCuenta({ banco: 'BBVA', cuenta: '', clabe: '', alias: '' });
      const resCtas = await fetch(`${BASE_URL}/cxp/proveedores/${detalleProvId}/cuentas-bancarias`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resCtas.ok) setCuentasProv(await resCtas.json());
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  // ── Exportar Estado de Cuenta de un proveedor (Excel) ──
  const handleExportarEstadoCuentaProveedor = () => {
    if (!detalleData) return;
    const wb = XLSX.utils.book_new();
    const filas = construirFilasEstadoCuentaExcel({
      saldo_inicial: detalleData.resumen?.MXN?.saldo_inicial ?? 0,
      fecha_desde: desde,
      facturas: detalleData.facturas_todas || detalleData.facturas || [],
      pagos: detalleData.pagos || [],
      notas_credito: detalleData.notas_credito || [],
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Estado de cuenta');
    const filasDev = construirFilasDevolucionesPendientesExcel(detalleData.devoluciones || []);
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(filasDev.length > 0 ? filasDev : [{ Mensaje: 'Sin devoluciones pendientes' }]),
      'Devoluciones pendientes'
    );
    const slug = String(detalleData.proveedor?.nombre || 'Proveedor').replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 30);
    XLSX.writeFile(wb, `Estado_Cuenta_${slug}_${desde}_a_${hasta}.xlsx`);
  };

  // ── Acciones Bloque 3 (F5 relink, anticipos, devoluciones, respaldos) ──
  const handleReligarComplementos = async () => {
    setReligandoReps(true);
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/complementos-pago/religar-huerfanos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success(`Complementos re-ligados: ${json.vinculados || 0} documento(s)`);
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error(err.message || 'Error al re-ligar complementos');
    } finally {
      setReligandoReps(false);
    }
  };

  const handleDejarComoAnticipo = async (pagoId: string) => {
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/pagos-proveedor/${pagoId}/dejar-como-anticipo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Pago marcado como anticipo (100% saldo a favor)');
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error(err.message || 'Error al cambiar a anticipo');
    }
  };

  const handleDesvincularRespaldo = async (facturaId: string) => {
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/facturas/${facturaId}/desvincular-respaldo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success('Respaldo desvinculado de la nota');
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo desvincular');
    }
  };

  const handleResolverDevolucion = async (devId: string, accion: 'repuesta' | 'descontar') => {
    try {
      const token = await getToken();
      const res = await fetch(`${BASE_URL}/cxp/devoluciones/${devId}/${accion}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
      toast.success(accion === 'repuesta' ? 'Devolución marcada como repuesta' : 'Devolución descontada mediante nota interna');
      cargarConciliacion();
      if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar devolución');
    }
  };

  // ── Exportar Conciliación a Excel ──
  const handleExportarExcel = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    const hayFiltroFiscal = estadoFiscal !== 'todos';

    const hojaProv = (data.proveedores || []).map((p: any) => ({
      Proveedor: p.proveedor_nombre,
      RFC: p.rfc || '',
      Moneda: p.moneda,
      Facturas: p.num_facturas,
      'Saldo inicial': hayFiltroFiscal ? '' : p.saldo_inicial ?? 0,
      Facturado: p.total_facturado,
      Pagado: hayFiltroFiscal ? '' : p.total_pagado,
      'Notas de crédito': hayFiltroFiscal ? '' : p.total_notas_credito ?? 0,
      'Saldo final': hayFiltroFiscal ? '' : p.saldo,
      'Saldo a favor': hayFiltroFiscal ? '' : p.saldo_a_favor,
      PUE: p.pue,
      'PPD cerradas': p.ppd_cerrada,
      'PPD parciales': p.ppd_parcial,
      'PPD sin REP': p.ppd_sin_complemento,
      'Sin XML': p.sin_xml,
    }));

    const tMxn = data?.totales_generales?.MXN;
    const tUsd = data?.totales_generales?.USD;
    if (tMxn && (tMxn.num_facturas > 0 || tMxn.total_pagado > 0 || (tMxn.total_notas_credito || 0) > 0 || Math.abs(tMxn.saldo_inicial || 0) > 0.005)) {
      hojaProv.push({
        Proveedor: 'TOTAL GENERAL MXN',
        RFC: '',
        Moneda: 'MXN',
        Facturas: tMxn.num_facturas,
        'Saldo inicial': hayFiltroFiscal ? '' : tMxn.saldo_inicial ?? 0,
        Facturado: tMxn.total_facturado,
        Pagado: hayFiltroFiscal ? '' : tMxn.total_pagado,
        'Notas de crédito': hayFiltroFiscal ? '' : tMxn.total_notas_credito ?? 0,
        'Saldo final': hayFiltroFiscal ? '' : tMxn.saldo,
        'Saldo a favor': hayFiltroFiscal ? '' : tMxn.saldo_a_favor,
        PUE: '',
        'PPD cerradas': '',
        'PPD parciales': '',
        'PPD sin REP': '',
        'Sin XML': '',
      });
    }
    if (tUsd && (tUsd.num_facturas > 0 || tUsd.total_pagado > 0 || (tUsd.total_notas_credito || 0) > 0 || Math.abs(tUsd.saldo_inicial || 0) > 0.005)) {
      hojaProv.push({
        Proveedor: 'TOTAL GENERAL USD',
        RFC: '',
        Moneda: 'USD',
        Facturas: tUsd.num_facturas,
        'Saldo inicial': hayFiltroFiscal ? '' : tUsd.saldo_inicial ?? 0,
        Facturado: tUsd.total_facturado,
        Pagado: hayFiltroFiscal ? '' : tUsd.total_pagado,
        'Notas de crédito': hayFiltroFiscal ? '' : tUsd.total_notas_credito ?? 0,
        'Saldo final': hayFiltroFiscal ? '' : tUsd.saldo,
        'Saldo a favor': hayFiltroFiscal ? '' : tUsd.saldo_a_favor,
        PUE: '',
        'PPD cerradas': '',
        'PPD parciales': '',
        'PPD sin REP': '',
        'Sin XML': '',
      });
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaProv), 'Por Proveedor');

    const hojaMes = (data.por_mes || []).map((m: any) => ({
      Mes: m.mes,
      Moneda: m.moneda,
      'Saldo inicial': m.saldo_inicial ?? 0,
      Facturado: m.facturado,
      Pagado: m.pagado,
      'Notas de crédito': m.notas_credito ?? 0,
      'Saldo del mes': m.saldo_mes,
      'Saldo acumulado': m.saldo_acumulado,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaMes), 'Por Mes');

    const hojaFacturas = construirFilasFacturasGeneralExcel(data.facturas_rango || []);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hojaFacturas), 'Facturas');

    XLSX.writeFile(wb, `Conciliacion_CxP_${desde}_a_${hasta}.xlsx`);
  };

  const rf = data?.resumen_fiscal || {};
  const filtroFiscalActivo = estadoFiscal !== 'todos';
  const totMXN = data?.totales_generales?.MXN || { num_facturas: 0, saldo_inicial: 0, total_facturado: 0, total_pagado: 0, total_notas_credito: 0, saldo: 0, saldo_a_favor: 0 };
  const totUSD = data?.totales_generales?.USD || { num_facturas: 0, saldo_inicial: 0, total_facturado: 0, total_pagado: 0, total_notas_credito: 0, saldo: 0, saldo_a_favor: 0 };

  return (
    <div className="space-y-5">
      {/* Barra de acciones y filtros */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg text-foreground">Conciliación de Proveedores (Enero a la fecha)</CardTitle>
              <CardDescription>
                Facturas recibidas, pagos al proveedor, saldos separados por moneda (MXN / USD) y control fiscal de Complementos de Pago (REP).
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setModalPagoOpen(true)}>
                <Plus className="h-4 w-4 mr-1.5" /> Registrar pago
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalNotasOpen(true)}>
                <ReceiptText className="h-4 w-4 mr-1.5" /> Notas de crédito
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalBancoOpen(true)}>
                <Building2 className="h-4 w-4 mr-1.5" /> Banco (BBVA/HSBC)
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalExcelOpen(true)}>
                <FileSpreadsheet className="h-4 w-4 mr-1.5" /> Importar pagos Excel
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalRepOpen(true)}>
                <FileUp className="h-4 w-4 mr-1.5" /> Importar REP (XML)
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalPedirRepOpen(true)}>
                <AlertTriangle className="h-4 w-4 mr-1.5" /> Complementos por pedir
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalFacturasPorPedirOpen(true)}>
                <ReceiptText className="h-4 w-4 mr-1.5" /> Facturas por pedir
              </Button>
              <Button size="sm" variant="outline" onClick={() => setModalDuplicadosOpen(true)}>
                <AlertCircle className="h-4 w-4 mr-1.5" /> Posibles duplicados
              </Button>
              <Button size="sm" variant="outline" onClick={handleReligarComplementos} disabled={religandoReps}>
                <RefreshCw className={`h-4 w-4 mr-1.5 ${religandoReps ? 'animate-spin' : ''}`} /> Volver a ligar complementos
              </Button>
              {Number(data?.resumen_fiscal?.devoluciones_pendientes || 0) > 0 && (
                <Badge variant="outline" className="bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
                  Devoluciones pendientes: {data.resumen_fiscal.devoluciones_pendientes}
                </Badge>
              )}
              <Button size="sm" variant="outline" onClick={handleExportarExcel} disabled={!data}>
                <Download className="h-4 w-4 mr-1.5" /> Exportar Excel
              </Button>
              <Button size="sm" variant="outline" onClick={handleDescargarExcelGeneral} disabled={!data || generandoExcelGeneral}>
                {generandoExcelGeneral ? (
                  <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Generando…</>
                ) : (
                  <><FileSpreadsheet className="h-4 w-4 mr-1.5" /> Excel general</>
                )}
              </Button>
              <Button size="sm" onClick={handleDescargarPdfGeneral} disabled={!data || generandoPdfGeneral}>
                {generandoPdfGeneral ? (
                  <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Generando…</>
                ) : (
                  <><FileText className="h-4 w-4 mr-1.5" /> PDF general</>
                )}
              </Button>
            </div>
          </div>

          {/* Barra de periodos rápidos */}
          <div className="pt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Periodos rápidos">
              {PERIODOS_RAPIDOS_CXP.map((op) => {
                const activo = periodo === op.clave;
                return (
                  <Button
                    key={op.clave}
                    type="button"
                    size="sm"
                    variant={activo ? 'default' : 'outline'}
                    aria-pressed={activo}
                    onClick={() => seleccionarPeriodo(op.clave)}
                    className="h-8 text-xs"
                  >
                    {activo ? `✓ ${op.etiqueta}` : op.etiqueta}
                  </Button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Periodo activo: <strong className="text-foreground">{etiquetaPeriodoConFechas(periodo, data?.rango?.desde || desde, data?.rango?.hasta || hasta)}</strong>
            </p>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Desde</Label>
            <Input
              type="date"
              value={desde}
              onChange={(e) => {
                setDesde(e.target.value);
                setPeriodo('rango');
                const next = new URLSearchParams(searchParams);
                next.set('periodo', 'rango');
                setSearchParams(next, { replace: true });
                setPage(1);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Hasta</Label>
            <Input
              type="date"
              value={hasta}
              onChange={(e) => {
                setHasta(e.target.value);
                setPeriodo('rango');
                const next = new URLSearchParams(searchParams);
                next.set('periodo', 'rango');
                setSearchParams(next, { replace: true });
                setPage(1);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Moneda</Label>
            <Select value={moneda} onValueChange={(v) => { setMoneda(v); setPage(1); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas (MXN y USD)</SelectItem>
                <SelectItem value="MXN">Solo MXN</SelectItem>
                <SelectItem value="USD">Solo USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Estado fiscal</Label>
            <Select value={estadoFiscal} onValueChange={(v) => { setEstadoFiscal(v); setPage(1); }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="pue">PUE</SelectItem>
                <SelectItem value="ppd_cerrada">PPD cerrada</SelectItem>
                <SelectItem value="ppd_parcial">PPD parcial</SelectItem>
                <SelectItem value="ppd_sin_complemento">PPD sin complemento</SelectItem>
                <SelectItem value="sin_xml">Sin XML</SelectItem>
                <SelectItem value="nota_sin_cfdi">Nota (sin CFDI)</SelectItem>
                <SelectItem value="alerta_sin_rep">Alerta: pagada sin REP</SelectItem>
                <SelectItem value="alerta_diferencia">Alerta: diferencia REP</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 lg:col-span-2">
            <Label className="text-xs">Buscar proveedor o RFC</Label>
            <div className="relative">
              <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Nombre, razón social o RFC..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error con reintentar */}
      {errorCarga && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex items-center justify-between gap-3 text-sm text-destructive">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" /> {errorCarga}</span>
          <Button size="sm" variant="outline" onClick={cargarConciliacion}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Reintentar
          </Button>
        </div>
      )}

      {/* Conteo fiscal superior */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">PPD cerradas</div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400">{rf.ppd_cerrada ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">PPD parciales</div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400">{rf.ppd_parcial ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">PPD sin REP</div>
            <div className="text-xl font-bold text-destructive">{rf.ppd_sin_complemento ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">PUE</div>
            <div className="text-xl font-bold text-foreground">{rf.pue ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">Sin XML</div>
            <div className="text-xl font-bold text-muted-foreground">{rf.sin_xml ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">Pagada sin REP (&gt;día 5)</div>
            <div className="text-xl font-bold text-destructive">{rf.alertas_pagada_sin_rep ?? 0}</div>
          </CardContent>
        </Card>
        <Card className="bg-card border-border">
          <CardContent className="p-3">
            <div className="text-xs text-muted-foreground">REP sin factura</div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400">{rf.reps_sin_factura ?? 0}</div>
          </CardContent>
        </Card>
      </div>

      {/* Tabla Por Proveedor */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-foreground">
            Resumen por Proveedor ({data?.total_proveedores ?? 0})
          </CardTitle>
          {filtroFiscalActivo && (
            <CardDescription className="text-amber-600 dark:text-amber-400">
              Filtro de estado fiscal activo: aplica solo a las facturas emitidas. Saldo inicial, pagado y saldo final se ocultan porque corresponden a toda la cuenta del proveedor.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {cargando ? (
            <div className="py-12 flex items-center justify-center text-muted-foreground gap-2 text-sm">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando conciliación…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                    <th className="py-2.5 px-3 text-left">Proveedor</th>
                    <th className="py-2.5 px-2 text-center">Moneda</th>
                    <th className="py-2.5 px-2 text-right">Facturas compradas</th>
                    <th className="py-2.5 px-2 text-center">Pag. / Abono / S.Pag</th>
                    <th className="py-2.5 px-2 text-right">Pagos periodo</th>
                    <th className="py-2.5 px-2 text-right">Notas crédito</th>
                    <th className="py-2.5 px-2 text-center">Pedidos</th>
                    <th className="py-2.5 px-2 text-right">Saldo inicial</th>
                    <th className="py-2.5 px-2 text-right">Debe al corte</th>
                    <th className="py-2.5 px-2 text-right">Saldo a favor</th>
                    <th className="py-2.5 px-2 text-left">PPD (C/P/S)</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {(data?.proveedores || []).length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-8 text-center text-muted-foreground">
                        Sin movimientos en el rango seleccionado.
                      </td>
                    </tr>
                  ) : (
                    (data?.proveedores || []).map((p: any) => (
                      <tr key={`${p.proveedor_id}-${p.moneda}`} className="hover:bg-muted/30">
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-foreground">{p.proveedor_nombre}</div>
                          {p.rfc && <div className="text-xs text-muted-foreground font-mono">{p.rfc}</div>}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <Badge variant="outline">{p.moneda}</Badge>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono">
                          <div className="font-semibold text-foreground">{p.num_facturas}</div>
                          <div className="text-xs text-muted-foreground">{formatearMonedaDe(p.total_facturado, p.moneda)}</div>
                        </td>
                        <td className="py-2.5 px-2 text-center text-xs font-mono">
                          <div>
                            <span className="text-emerald-600 dark:text-emerald-400" title="Pagadas">{p.facturas_pagadas ?? 0}</span>
                            {' / '}
                            <span className="text-amber-600 dark:text-amber-400" title="Con abono">{p.facturas_con_abono ?? 0}</span>
                            {' / '}
                            <span className="text-destructive" title="Sin pagar">{p.facturas_sin_pagar ?? 0}</span>
                          </div>
                          {(p.facturas_canceladas ?? 0) > 0 && (
                            <div className="text-[11px] text-muted-foreground">
                              Canc: {p.facturas_canceladas}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400">
                          {filtroFiscalActivo ? '—' : (
                            <>
                              <div>{p.num_pagos ?? 0}</div>
                              <div className="text-xs">{formatearMonedaDe(p.total_pagado, p.moneda)}</div>
                            </>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-purple-600 dark:text-purple-400">
                          {filtroFiscalActivo ? '—' : (p.num_notas_credito ?? 0) > 0 || (p.total_notas_credito ?? 0) > 0 ? (
                            <>
                              <div>{p.num_notas_credito ?? 0}</div>
                              <div className="text-xs">{formatearMonedaDe(p.total_notas_credito ?? 0, p.moneda)}</div>
                            </>
                          ) : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-center text-xs font-mono">
                          {(p.num_pedidos ?? 0) > 0 ? (
                            <>
                              <div className="font-semibold text-foreground">{p.num_pedidos}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {[
                                  p.pedidos_pendientes ? `${p.pedidos_pendientes}P` : '',
                                  p.pedidos_recibidos ? `${p.pedidos_recibidos}R` : '',
                                  p.pedidos_cancelados ? `${p.pedidos_cancelados}C` : '',
                                ].filter(Boolean).join('/')}
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-muted-foreground">
                          {filtroFiscalActivo ? '—' : formatearMonedaDe(p.saldo_inicial ?? 0, p.moneda)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold text-foreground">
                          {filtroFiscalActivo ? '—' : formatearMonedaDe(p.debe_al_corte ?? p.saldo, p.moneda)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-blue-600 dark:text-blue-400">
                          {filtroFiscalActivo ? '—' : p.saldo_a_favor > 0 ? formatearMonedaDe(p.saldo_a_favor, p.moneda) : '—'}
                        </td>
                        <td className="py-2.5 px-2 text-xs font-mono">
                          <span className="text-emerald-600 dark:text-emerald-400">{p.ppd_cerrada}</span>
                          {' / '}
                          <span className="text-amber-600 dark:text-amber-400">{p.ppd_parcial}</span>
                          {' / '}
                          <span className="text-destructive">{p.ppd_sin_complemento}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDetalleProvId(p.proveedor_id);
                              setDetallePage(1);
                            }}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" /> Detalle
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-muted/50 border-t-2 border-border font-semibold text-xs">
                  {(totMXN.num_facturas > 0 || totMXN.total_pagado > 0 || (totMXN.total_notas_credito || 0) > 0 || (totMXN.num_pedidos || 0) > 0 || Math.abs(totMXN.saldo_inicial || 0) > 0.005) && (
                    <tr>
                      <td className="py-2.5 px-3" colSpan={2}>TOTAL GENERAL MXN</td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        <div>{totMXN.num_facturas}</div>
                        <div>{formatearMonedaDe(totMXN.total_facturado, 'MXN')}</div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono">
                        {totMXN.facturas_pagadas ?? 0} / {totMXN.facturas_con_abono ?? 0} / {totMXN.facturas_sin_pagar ?? 0}
                        {(totMXN.facturas_canceladas ?? 0) > 0 ? ` (C:${totMXN.facturas_canceladas})` : ''}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {filtroFiscalActivo ? '—' : (
                          <>
                            <div>{totMXN.num_pagos ?? 0}</div>
                            <div>{formatearMonedaDe(totMXN.total_pagado, 'MXN')}</div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {filtroFiscalActivo ? '—' : (
                          <>
                            <div>{totMXN.num_notas_credito ?? 0}</div>
                            <div>{formatearMonedaDe(totMXN.total_notas_credito ?? 0, 'MXN')}</div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono">{totMXN.num_pedidos ?? 0}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totMXN.saldo_inicial ?? 0, 'MXN')}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totMXN.debe_al_corte ?? totMXN.saldo, 'MXN')}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totMXN.saldo_a_favor, 'MXN')}</td>
                      <td colSpan={2} />
                    </tr>
                  )}
                  {(totUSD.num_facturas > 0 || totUSD.total_pagado > 0 || (totUSD.total_notas_credito || 0) > 0 || (totUSD.num_pedidos || 0) > 0 || Math.abs(totUSD.saldo_inicial || 0) > 0.005) && (
                    <tr>
                      <td className="py-2.5 px-3" colSpan={2}>TOTAL GENERAL USD</td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        <div>{totUSD.num_facturas}</div>
                        <div>{formatearMonedaDe(totUSD.total_facturado, 'USD')}</div>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono">
                        {totUSD.facturas_pagadas ?? 0} / {totUSD.facturas_con_abono ?? 0} / {totUSD.facturas_sin_pagar ?? 0}
                        {(totUSD.facturas_canceladas ?? 0) > 0 ? ` (C:${totUSD.facturas_canceladas})` : ''}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {filtroFiscalActivo ? '—' : (
                          <>
                            <div>{totUSD.num_pagos ?? 0}</div>
                            <div>{formatearMonedaDe(totUSD.total_pagado, 'USD')}</div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono">
                        {filtroFiscalActivo ? '—' : (
                          <>
                            <div>{totUSD.num_notas_credito ?? 0}</div>
                            <div>{formatearMonedaDe(totUSD.total_notas_credito ?? 0, 'USD')}</div>
                          </>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono">{totUSD.num_pedidos ?? 0}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totUSD.saldo_inicial ?? 0, 'USD')}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totUSD.debe_al_corte ?? totUSD.saldo, 'USD')}</td>
                      <td className="py-2.5 px-2 text-right font-mono">{filtroFiscalActivo ? '—' : formatearMonedaDe(totUSD.saldo_a_favor, 'USD')}</td>
                      <td colSpan={2} />
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          )}

          {/* Paginación */}
          {data && data.total_pages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border text-xs text-muted-foreground">
              <span>Página {data.page} de {data.total_pages}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
                <Button size="sm" variant="outline" disabled={page >= data.total_pages} onClick={() => setPage((p) => p + 1)}>Siguiente</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Tabla Por Mes */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-base text-foreground">Resumen Mensual (Saldo Acumulado al Cierre)</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                  <th className="py-2 px-3 text-left">Mes</th>
                  <th className="py-2 px-3 text-center">Moneda</th>
                  <th className="py-2 px-3 text-right">Saldo inicial</th>
                  <th className="py-2 px-3 text-right">Facturado del mes</th>
                  <th className="py-2 px-3 text-right">Pagado del mes</th>
                  <th className="py-2 px-3 text-right">Diferencia mes</th>
                  <th className="py-2 px-3 text-right">Saldo acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(data?.por_mes || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-muted-foreground">Sin movimientos mensuales.</td>
                  </tr>
                ) : (
                  (data?.por_mes || []).map((m: any) => (
                    <tr key={`${m.mes}-${m.moneda}`}>
                      <td className="py-2 px-3 font-mono font-medium">{m.mes}</td>
                      <td className="py-2 px-3 text-center"><Badge variant="outline">{m.moneda}</Badge></td>
                      <td className="py-2 px-3 text-right font-mono text-muted-foreground">{formatearMonedaDe(m.saldo_inicial ?? 0, m.moneda)}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatearMonedaDe(m.facturado, m.moneda)}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400">{formatearMonedaDe(m.pagado, m.moneda)}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatearMonedaDe(m.saldo_mes, m.moneda)}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">{formatearMonedaDe(m.saldo_acumulado, m.moneda)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Registrar pago al proveedor */}
      <Dialog open={modalPagoOpen} onOpenChange={setModalPagoOpen}>
        <DialogContent className="bg-card border-border max-w-lg">
          <DialogHeader>
            <DialogTitle>Registrar pago al proveedor</DialogTitle>
            <DialogDescription>
              No requiere elegir factura: se aplica automáticamente a las facturas abiertas más antiguas (primero la que vence antes) y cualquier excedente queda como saldo a favor.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Proveedor *</Label>
              <Select value={pagoForm.proveedor_id} onValueChange={(v) => setPagoForm({ ...pagoForm, proveedor_id: v })}>
                <SelectTrigger><SelectValue placeholder="Selecciona un proveedor" /></SelectTrigger>
                <SelectContent>
                  {proveedores.map((p) => (
                    <SelectItem key={p.id} value={p.id}>{p.nombre} {p.rfc ? `(${p.rfc})` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Fecha de pago *</Label>
                <Input type="date" value={pagoForm.fecha_pago} onChange={(e) => setPagoForm({ ...pagoForm, fecha_pago: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Moneda *</Label>
                <Select value={pagoForm.moneda} onValueChange={(v: 'MXN' | 'USD') => setPagoForm({ ...pagoForm, moneda: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MXN">MXN</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Monto *</Label>
                <Input type="number" step="0.01" placeholder="0.00" value={pagoForm.monto} onChange={(e) => setPagoForm({ ...pagoForm, monto: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Forma de pago</Label>
                <Select value={pagoForm.forma_pago} onValueChange={(v) => setPagoForm({ ...pagoForm, forma_pago: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="transferencia">Transferencia</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                    <SelectItem value="efectivo">Efectivo</SelectItem>
                    <SelectItem value="tarjeta">Tarjeta</SelectItem>
                    <SelectItem value="otro">Otro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>{pagoForm.forma_pago === 'efectivo' ? 'Folio del recibo *' : 'Referencia bancaria'}</Label>
                <Input
                  placeholder={pagoForm.forma_pago === 'efectivo' ? 'Ej. REC-2026-001' : 'Clave de rastreo / folio'}
                  value={pagoForm.referencia}
                  onChange={(e) => setPagoForm({ ...pagoForm, referencia: e.target.value })}
                />
              </div>
              {pagoForm.forma_pago === 'efectivo' && (
                <div className="space-y-1">
                  <Label>Quién recibió *</Label>
                  <Input
                    placeholder="Nombre de quien recibió el efectivo"
                    value={pagoForm.recibido_por}
                    onChange={(e) => setPagoForm({ ...pagoForm, recibido_por: e.target.value })}
                  />
                </div>
              )}
              {pagoForm.moneda === 'USD' && (
                <div className="space-y-1">
                  <Label>Tipo de cambio *</Label>
                  <Input type="number" step="0.0001" placeholder="Ej. 20.15" value={pagoForm.tipo_cambio} onChange={(e) => setPagoForm({ ...pagoForm, tipo_cambio: e.target.value })} />
                </div>
              )}
            </div>
            {pagoForm.forma_pago === 'efectivo' && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
                Sube el recibo al grupo de pagos
              </div>
            )}
            <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={pagoForm.es_anticipo}
                  onChange={(e) => setPagoForm({ ...pagoForm, es_anticipo: e.target.checked })}
                  className="rounded border-border"
                />
                Anticipo (no aplicar a facturas)
              </label>
              {pagoForm.es_anticipo && (
                <div className="space-y-1">
                  <Label className="text-xs">Cotización / referencia del anticipo (opcional)</Label>
                  <Input
                    placeholder="Ej. Cotización COT-1042"
                    value={pagoForm.referencia_anticipo}
                    onChange={(e) => setPagoForm({ ...pagoForm, referencia_anticipo: e.target.value })}
                  />
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label>Notas</Label>
              <Input placeholder="Opcional" value={pagoForm.notas} onChange={(e) => setPagoForm({ ...pagoForm, notas: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalPagoOpen(false)} disabled={guardandoPago}>Cancelar</Button>
            <Button onClick={handleGuardarPago} disabled={guardandoPago}>
              {guardandoPago ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Guardando…</> : 'Guardar pago'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Importar pagos Excel/CSV */}
      <Dialog open={modalExcelOpen} onOpenChange={setModalExcelOpen}>
        <DialogContent className="bg-card border-border max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Importar pagos desde Excel o CSV</DialogTitle>
            <DialogDescription>
              Columnas esperadas: proveedor o RFC, fecha, monto, moneda (MXN/USD), forma de pago, referencia (folio del recibo en efectivo) y Recibió (obligatorio para pagos en efectivo). Los repetidos no se duplican.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input type="file" accept=".xlsx,.xls,.csv" onChange={handleArchivoExcelPagos} disabled={procesandoExcel} />
            {progresoExcel && (
              <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-foreground">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Importando pagos en lotes de {TAMANO_LOTE_IMPORTACION_PAGOS}…
                  </span>
                  <span className="font-mono">
                    {progresoExcel.procesados} de {progresoExcel.total}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{
                      width: `${progresoExcel.total > 0 ? Math.round((progresoExcel.procesados / progresoExcel.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}
            {previewExcel && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline">Total: {previewExcel.total}</Badge>
                  <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">Válidos: {previewExcel.validos}</Badge>
                  <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Repetidos: {previewExcel.repetidos}</Badge>
                  <Badge className="bg-destructive/15 text-destructive border-destructive/30">Errores: {previewExcel.errores}</Badge>
                </div>
                <div className="max-h-72 overflow-y-auto border border-border rounded-md">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                        <th className="p-2 text-left">Fila</th>
                        <th className="p-2 text-left">Proveedor</th>
                        <th className="p-2 text-left">Fecha</th>
                        <th className="p-2 text-right">Monto</th>
                        <th className="p-2 text-left">Estado / Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {(previewExcel.filas || []).map((f: any) => (
                        <tr key={f.fila}>
                          <td className="p-2 font-mono">{f.fila}</td>
                          <td className="p-2">{f.proveedor_nombre || '—'}</td>
                          <td className="p-2 font-mono">{f.fecha_pago || '—'}</td>
                          <td className="p-2 text-right font-mono">{f.monto !== null ? formatearMonedaDe(f.monto, f.moneda) : '—'}</td>
                          <td className="p-2">
                            {f.estado === 'valido' ? (
                              <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Listo</span>
                            ) : (
                              <span className={f.estado === 'repetido' ? 'text-amber-600' : 'text-destructive'}>
                                {f.errores.join('; ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalExcelOpen(false)} disabled={procesandoExcel}>Cerrar</Button>
            <Button onClick={handleConfirmarImportarExcel} disabled={procesandoExcel || !previewExcel || previewExcel.validos === 0}>
              {procesandoExcel ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Importando…</> : `Importar ${previewExcel?.validos || 0} válido(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Importar REP (XML tipo P) */}
      <Dialog open={modalRepOpen} onOpenChange={setModalRepOpen}>
        <DialogContent className="bg-card border-border max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Importar Complementos de Pago (REP XML tipo P)</DialogTitle>
            <DialogDescription>
              Soporta Pagos 2.0 (CFDI 4.0) y Pagos 1.0 (CFDI 3.3). Puedes subir varios XML a la vez; se amarran por UUID a tus facturas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input ref={repInputRef} type="file" accept=".xml" multiple onChange={handleArchivosRep} disabled={importandoRep} />
            {importandoRep && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Procesando complementos…
              </div>
            )}
            {resultadoRep && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">Importados: {resultadoRep.importados}</Badge>
                  <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">Duplicados: {resultadoRep.duplicados}</Badge>
                  <Badge className="bg-destructive/15 text-destructive border-destructive/30">Rechazados: {resultadoRep.rechazados}</Badge>
                  <Badge variant="outline">Amarrados: {resultadoRep.doctos_amarrados}</Badge>
                  <Badge variant="outline">Sin factura en sistema: {resultadoRep.doctos_sin_factura}</Badge>
                </div>
                <div className="max-h-64 overflow-y-auto border border-border rounded-md divide-y divide-border/50 text-xs">
                  {(resultadoRep.detalles || []).map((d: any, idx: number) => (
                    <div key={idx} className="p-2.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="font-medium text-foreground">{d.nombre}</div>
                        <div className="text-muted-foreground">{d.motivo || (d.uuid_fiscal ? `UUID: ${d.uuid_fiscal}` : '')}</div>
                      </div>
                      <Badge variant="outline">{d.estado}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModalRepOpen(false)}>Cerrar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Detalle de Proveedor */}
      <Dialog open={Boolean(detalleProvId)} onOpenChange={(o) => { if (!o) setDetalleProvId(null); }}>
        <DialogContent className="bg-card border-border w-[96vw] max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <DialogTitle>{detalleData?.proveedor?.nombre || 'Detalle del proveedor'}</DialogTitle>
                <DialogDescription>
                  {detalleData?.proveedor?.rfc ? `RFC: ${detalleData.proveedor.rfc} · ` : ''}
                  {`Crédito: ${detalleData?.proveedor?.dias_credito ?? 0} días · `}
                  {etiquetaPeriodoConFechas(periodo, detalleData?.rango?.desde || desde, detalleData?.rango?.hasta || hasta)}
                </DialogDescription>
              </div>
              {detalleData && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={handleExportarEstadoCuentaProveedor}>
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Exportar Excel
                  </Button>
                  <Button size="sm" variant="outline" onClick={handleDescargarExcelProveedor} disabled={generandoExcelProv}>
                    {generandoExcelProv ? (
                      <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Generando…</>
                    ) : (
                      <><FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" /> Excel del proveedor</>
                    )}
                  </Button>
                  <Button size="sm" onClick={handleDescargarPdfProveedor} disabled={generandoPdfProv}>
                    {generandoPdfProv ? (
                      <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Generando…</>
                    ) : (
                      <><FileText className="h-3.5 w-3.5 mr-1.5" /> PDF del proveedor</>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>
          {errorDetalle && (
            <div role="alert" className="rounded border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between">
              <span>{errorDetalle}</span>
              <Button size="sm" variant="outline" onClick={() => detalleProvId && cargarDetalleProveedor(detalleProvId, detallePage)}>
                Reintentar
              </Button>
            </div>
          )}
          {cargandoDetalle ? (
            <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Cargando detalle…
            </div>
          ) : detalleData && (
            <div className="space-y-4">
              {/* Cifras resumen del proveedor por moneda */}
              {(['MXN', 'USD'] as const).map((mon) => {
                const rc = detalleData?.resumen_conteo?.[mon];
                if (!rc) return null;
                const tieneMov =
                  rc.num_facturas > 0 ||
                  rc.num_pagos > 0 ||
                  rc.num_notas_credito > 0 ||
                  rc.num_pedidos > 0 ||
                  Math.abs(rc.saldo_inicial || 0) > 0.005 ||
                  Math.abs(rc.debe_al_corte || 0) > 0.005;
                if (!tieneMov && mon === 'USD') return null;
                return (
                  <div key={`det-res-${mon}`} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                    <div className="rounded-md border border-border bg-muted/20 p-2">
                      <div className="text-muted-foreground">Compradas ({mon})</div>
                      <div className="font-mono font-semibold text-foreground">{rc.num_facturas} · {formatearMonedaDe(rc.total_facturado || 0, mon)}</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/20 p-2">
                      <div className="text-muted-foreground">Pag / Abono / S.Pag</div>
                      <div className="font-mono font-semibold text-foreground">
                        {rc.facturas_pagadas} / {rc.facturas_con_abono} / {rc.facturas_sin_pagar}
                        {rc.facturas_canceladas > 0 ? ` (C:${rc.facturas_canceladas})` : ''}
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/20 p-2">
                      <div className="text-muted-foreground">Pagos ({rc.num_pagos})</div>
                      <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{formatearMonedaDe(rc.total_pagado || 0, mon)}</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/20 p-2">
                      <div className="text-muted-foreground">Notas ({rc.num_notas_credito})</div>
                      <div className="font-mono font-semibold text-purple-600 dark:text-purple-400">{formatearMonedaDe(rc.total_notas_credito || 0, mon)}</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/20 p-2">
                      <div className="text-muted-foreground">Saldo inicial</div>
                      <div className="font-mono font-semibold text-muted-foreground">{formatearMonedaDe(rc.saldo_inicial || 0, mon)}</div>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-2">
                      <div className="text-muted-foreground">Debe al corte</div>
                      <div className="font-mono font-bold text-foreground">{formatearMonedaDe(rc.debe_al_corte || 0, mon)}</div>
                    </div>
                  </div>
                );
              })}

            <Tabs defaultValue="facturas" className="space-y-4">
              <TabsList className="flex flex-wrap h-auto gap-1">
                <TabsTrigger value="facturas">Facturas ({detalleData.total_facturas})</TabsTrigger>
                <TabsTrigger value="pagos">Pagos ({detalleData.pagos?.length || 0})</TabsTrigger>
                <TabsTrigger value="pedidos">Pedidos ({detalleData.pedidos?.length || 0})</TabsTrigger>
                <TabsTrigger value="devoluciones">
                  Notas ({(detalleData.notas_credito || []).length}) / Dev. ({(detalleData.devoluciones || []).length})
                </TabsTrigger>
                <TabsTrigger value="movimientos">Movimientos</TabsTrigger>
                <TabsTrigger value="reps">REP ({detalleData.complementos?.length || 0})</TabsTrigger>
                <TabsTrigger value="estado_cuenta">Estado de cuenta</TabsTrigger>
              </TabsList>

              <TabsContent value="facturas" className="space-y-3">
                <div className="overflow-x-auto border border-border rounded-md">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                        <th className="p-2 text-left">Folio / UUID</th>
                        <th className="p-2 text-left">Emisión / Vence</th>
                        <th className="p-2 text-right">Importe</th>
                        <th className="p-2 text-right">Pagado</th>
                        <th className="p-2 text-right">Saldo</th>
                        <th className="p-2 text-left">Estado pago</th>
                        <th className="p-2 text-left">Estado fiscal / Alertas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {(detalleData.facturas || []).map((f: any) => {
                        const badge = ETIQUETA_ESTADO_FISCAL[f.estado_fiscal] || ETIQUETA_ESTADO_FISCAL.sin_xml;
                        return (
                          <tr key={f.id}>
                            <td className="p-2">
                              <div className="font-mono font-medium text-foreground">{f.folio}</div>
                              {f.uuid_fiscal && (
                                <div className="text-[10px] font-mono text-muted-foreground truncate max-w-[160px]" title={f.uuid_fiscal}>
                                  {f.uuid_fiscal}
                                </div>
                              )}
                            </td>
                            <td className="p-2 font-mono">
                              <div>{formatearFechaCortaCxp(f.fecha_emision)}</div>
                              <div className="text-[10px] text-muted-foreground">
                                Vence: {formatearFechaCortaCxp(f.fecha_vencimiento)}
                              </div>
                            </td>
                            <td className="p-2 text-right font-mono">{formatearMonedaDe(f.importe, f.moneda)}</td>
                            <td className="p-2 text-right font-mono">{formatearMonedaDe(f.pagado, f.moneda)}</td>
                            <td className="p-2 text-right font-mono font-semibold">{formatearMonedaDe(f.saldo, f.moneda)}</td>
                            <td className="p-2">
                              <Badge
                                variant="outline"
                                className={
                                  f.estado_pago === 'pagada'
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                    : f.estado_pago === 'vencida'
                                      ? 'bg-destructive/15 text-destructive border-destructive/30'
                                      : f.estado_pago === 'con_abono'
                                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                        : 'bg-muted text-muted-foreground border-border'
                                }
                              >
                                {f.estado_pago_texto || (f.saldo <= 0.01 ? 'Pagada' : 'Sin pagar')}
                              </Badge>
                            </td>
                            <td className="p-2 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge variant="outline" className={badge.clase}>{badge.texto}</Badge>
                                {(f.estado_fiscal === 'sin_xml' || f.estado_fiscal === 'nota_sin_cfdi') && (
                                  <>
                                    <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => handleMarcarMetodo(f.id, 'PUE')}>
                                      Marcar PUE
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => handleMarcarMetodo(f.id, 'PPD')}>
                                      Marcar PPD
                                    </Button>
                                    {!f.uuid_fiscal && (
                                      <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => setNotaConvertir(f)}>
                                        <FileUp className="h-3 w-3 mr-1" /> Convertir con XML
                                      </Button>
                                    )}
                                    {f.tipo_documento === 'nota_remision' && (
                                      <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => setNotaRespaldo(f)}>
                                        <Plus className="h-3 w-3 mr-1" /> Respaldo XML
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                              {f.tipo_documento === 'nota_remision' && (
                                <div className="text-[11px] text-muted-foreground space-y-1 pt-1">
                                  <div>
                                    Facturado: <strong className="text-foreground">{formatearMonedaDe(f.facturado_respaldos || 0, f.moneda)}</strong> ·
                                    Pagado sin factura: <strong className="text-amber-600 dark:text-amber-400">{formatearMonedaDe(f.pagado_sin_factura || 0, f.moneda)}</strong> ·
                                    Por facturar: <strong className="text-foreground">{formatearMonedaDe(f.por_facturar || 0, f.moneda)}</strong>
                                  </div>
                                  {(f.respaldos || []).length > 0 && (
                                    <div className="pl-2 border-l-2 border-border space-y-1">
                                      {(f.respaldos || []).map((r: any) => (
                                        <div key={r.id} className="flex items-center justify-between gap-2">
                                          <span className="font-mono">
                                            Respaldo {r.folio || 'Sin folio'} ({String(r.fecha_emision).slice(0, 10)}): {formatearMonedaDe(r.importe, r.moneda)}
                                          </span>
                                          <Button size="sm" variant="ghost" className="h-5 px-1.5 text-[10px]" onClick={() => handleDesvincularRespaldo(r.id)}>
                                            Desvincular
                                          </Button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                              {f.auditoria_parcialidades?.tiene_alertas && (
                                <div className="text-[11px] text-amber-600 dark:text-amber-400 space-y-0.5">
                                  {(f.auditoria_parcialidades.alertas || []).map((al: any, idx: number) => (
                                    <div key={idx} className="flex items-center gap-1">
                                      <AlertTriangle className="h-3 w-3" /> {al.mensaje}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {f.alerta_pagada_sin_rep && (
                                <div className="text-[11px] text-destructive flex items-center gap-1">
                                  <AlertTriangle className="h-3 w-3" /> Pedir complemento al proveedor (plazo vencido {f.fecha_limite_rep})
                                </div>
                              )}
                              {f.alerta_diferencia_rep && (
                                <div className="text-[11px] text-amber-600 flex items-center gap-1">
                                  <AlertTriangle className="h-3 w-3" /> Pedir complemento al proveedor: pagado {formatearMonedaDe(f.pagado, f.moneda)} vs REP {formatearMonedaDe(f.total_pagado_rep, f.moneda)}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              <TabsContent value="pagos" className="space-y-3">
                <div className="overflow-x-auto border border-border rounded-md">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                        <th className="p-2 text-left">Fecha</th>
                        <th className="p-2 text-right">Monto</th>
                        <th className="p-2 text-left">Forma / Ref</th>
                        <th className="p-2 text-left">Aplicación a facturas</th>
                        <th className="p-2 text-right">Saldo a favor</th>
                        <th className="p-2 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {(detalleData.pagos || []).map((p: any) => (
                        <tr key={`${p.tipo}-${p.id}`} className={p.anulado ? 'opacity-50 line-through' : ''}>
                          <td className="p-2 font-mono">{String(p.fecha_pago).slice(0, 10)}</td>
                          <td className="p-2 text-right font-mono font-semibold">{formatearMonedaDe(p.monto, p.moneda)}</td>
                          <td className="p-2">
                            <div>{p.forma_pago}</div>
                            {p.referencia && <div className="text-muted-foreground font-mono">{p.referencia}</div>}
                            {p.recibido_por && <div className="text-[11px] text-muted-foreground">Recibió: <strong className="text-foreground">{p.recibido_por}</strong></div>}
                          </td>
                          <td className="p-2">
                            {(p.aplicaciones || []).length === 0 ? (
                              <span className="text-muted-foreground italic">Sin aplicar (saldo a favor)</span>
                            ) : (
                              (p.aplicaciones || []).map((a: any) => (
                                <div key={a.id} className="font-mono">
                                  {a.folio || a.factura_id.slice(0, 8)}: {formatearMonedaDe(a.monto, p.moneda)}
                                </div>
                              ))
                            )}
                          </td>
                          <td className="p-2 text-right font-mono text-blue-600 dark:text-blue-400">
                            {p.saldo_a_favor > 0 ? formatearMonedaDe(p.saldo_a_favor, p.moneda) : '—'}
                          </td>
                          <td className="p-2 text-right">
                            {p.tipo === 'pago_proveedor' && !p.anulado && (
                              <div className="flex justify-end gap-1">
                                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => abrirReaplicar(p)}>
                                  <SlidersHorizontal className="h-3 w-3 mr-1" /> Reaplicar
                                </Button>
                                {(p.aplicaciones || []).length > 0 && (
                                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleDejarComoAnticipo(p.id)}>
                                    Dejar como anticipo
                                  </Button>
                                )}
                                <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-destructive" onClick={() => setPagoAnular(p)}>
                                  <Trash2 className="h-3 w-3 mr-1" /> Anular
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </TabsContent>

              <TabsContent value="pedidos" className="space-y-3">
                {(detalleData.pedidos || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    No hay pedidos (órdenes de compra) registrados en este periodo.
                  </p>
                ) : (
                  <div className="overflow-x-auto border border-border rounded-md">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                          <th className="p-2 text-left">Folio</th>
                          <th className="p-2 text-left">Fecha</th>
                          <th className="p-2 text-left">Estado</th>
                          <th className="p-2 text-left">Partidas</th>
                          <th className="p-2 text-left">Facturas ligadas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {(detalleData.pedidos || []).map((ped: any) => (
                          <tr key={ped.id}>
                            <td className="p-2 font-mono font-medium text-foreground">{ped.folio}</td>
                            <td className="p-2 font-mono">{formatearFechaCortaCxp(ped.fecha)}</td>
                            <td className="p-2"><Badge variant="outline">{ped.estado}</Badge></td>
                            <td className="p-2 space-y-0.5">
                              {(ped.partidas || []).length === 0 ? (
                                <span className="text-muted-foreground">Sin partidas</span>
                              ) : (
                                (ped.partidas || []).map((it: any) => (
                                  <div key={it.id} className="text-muted-foreground">
                                    <span className="font-mono text-foreground">{it.cantidad} {it.unidad}</span> {it.material_nombre}
                                  </div>
                                ))
                              )}
                            </td>
                            <td className="p-2">
                              {(ped.facturas_ligadas || []).length === 0 ? (
                                <span className="text-muted-foreground">Sin factura ligada</span>
                              ) : (
                                (ped.facturas_ligadas || []).map((fl: any) => (
                                  <div key={fl.id} className="font-mono text-foreground">
                                    {fl.folio} ({formatearMonedaDe(fl.importe, fl.moneda)})
                                  </div>
                                ))
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="movimientos" className="space-y-4">
                {(['MXN', 'USD'] as const).map((mon) => {
                  const movs: any[] = detalleData?.movimientos?.[mon] || [];
                  if (movs.length === 0 && mon === 'USD') return null;
                  const saldoCorte = detalleData?.resumen?.[mon]?.saldo_final ?? 0;
                  return (
                    <div key={`tab-mov-${mon}`} className="space-y-2">
                      <div className="text-xs font-semibold text-foreground">Movimientos ({mon})</div>
                      <div className="overflow-x-auto border border-border rounded-md">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                              <th className="p-2 text-left">Fecha</th>
                              <th className="p-2 text-left">Referencia</th>
                              <th className="p-2 text-left">Concepto</th>
                              <th className="p-2 text-right">Cargo (+)</th>
                              <th className="p-2 text-right">Abono (−)</th>
                              <th className="p-2 text-right">Saldo acumulado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {movs.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="p-4 text-center text-muted-foreground">Sin movimientos en {mon}.</td>
                              </tr>
                            ) : (
                              movs.map((mv, idx) => (
                                <tr key={`${mon}-${idx}`} className={mv.tipo === 'saldo_inicial' ? 'bg-muted/30 font-medium' : ''}>
                                  <td className="p-2 font-mono">{formatearFechaCortaCxp(mv.fecha)}</td>
                                  <td className="p-2 font-mono">{mv.referencia}</td>
                                  <td className="p-2 text-foreground">{mv.concepto}</td>
                                  <td className="p-2 text-right font-mono">{mv.cargo > 0 ? formatearMonedaDe(mv.cargo, mon) : '—'}</td>
                                  <td className="p-2 text-right font-mono text-emerald-600 dark:text-emerald-400">{mv.abono > 0 ? formatearMonedaDe(mv.abono, mon) : '—'}</td>
                                  <td className="p-2 text-right font-mono font-semibold text-foreground">{formatearMonedaDe(mv.saldo_acumulado, mon)}</td>
                                </tr>
                              ))
                            )}
                          </tbody>
                          <tfoot className="bg-muted/50 border-t-2 border-border font-semibold">
                            <tr>
                              <td colSpan={5} className="p-2 text-left">DEBE AL CORTE ({mon})</td>
                              <td className="p-2 text-right font-mono">{formatearMonedaDe(saldoCorte, mon)}</td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </TabsContent>

              <TabsContent value="reps" className="space-y-3">
                {(detalleData.complementos || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No hay complementos de pago cargados para este proveedor.</p>
                ) : (
                  (detalleData.complementos || []).map((rep: any) => (
                    <Card key={rep.id} className="bg-muted/20 border-border">
                      <CardContent className="p-3 space-y-2 text-xs">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-mono font-semibold">UUID: {rep.uuid_fiscal}</span>
                          <Badge variant="outline">Pagos {rep.version_pagos}</Badge>
                        </div>
                        <div className="space-y-1">
                          {(rep.doctos || []).map((d: any) => (
                            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-1">
                              <span className="font-mono">
                                Factura {d.folio || d.id_documento.slice(0, 8)} · Parc. {d.num_parcialidad ?? '—'} · Pagado: {formatearMonedaDe(d.imp_pagado, d.moneda_dr)} · Insoluto: {formatearMonedaDe(d.imp_saldo_insoluto ?? 0, d.moneda_dr)}
                              </span>
                              {d.sin_factura_en_sistema && (
                                <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30">
                                  Complemento de factura que no está en el sistema
                                </Badge>
                              )}
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </TabsContent>

              <TabsContent value="devoluciones" className="space-y-4">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-foreground">
                    Notas de crédito del periodo ({(detalleData.notas_credito || []).length})
                  </div>
                  {(detalleData.notas_credito || []).length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">No hay notas de crédito en este periodo.</p>
                  ) : (
                    <div className="overflow-x-auto border border-border rounded-md">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                            <th className="p-2 text-left">Fecha</th>
                            <th className="p-2 text-left">Folio / Tipo</th>
                            <th className="p-2 text-left">Motivo / UUID</th>
                            <th className="p-2 text-right">Importe</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {(detalleData.notas_credito || []).map((nc: any) => (
                            <tr key={nc.id} className={nc.anulada ? 'opacity-50 line-through' : ''}>
                              <td className="p-2 font-mono">{formatearFechaCortaCxp(nc.fecha)}</td>
                              <td className="p-2 font-mono">{nc.folio || nc.tipo || 'NC'}</td>
                              <td className="p-2 text-muted-foreground">{nc.motivo || nc.uuid_fiscal || '—'}</td>
                              <td className="p-2 text-right font-mono font-semibold text-purple-600 dark:text-purple-400">
                                {formatearMonedaDe(nc.importe || 0, nc.moneda || 'MXN')}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <p className="text-xs text-muted-foreground">
                    Devoluciones de material sin nota de crédito CFDI. Marca como Repuesta cuando repongan el material o Descontada para descontarla del saldo.
                  </p>
                  <Button size="sm" onClick={() => setModalNuevaDevOpen(true)}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Nueva devolución
                  </Button>
                </div>
                {(detalleData.devoluciones || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">No hay devoluciones registradas para este proveedor.</p>
                ) : (
                  <div className="overflow-x-auto border border-border rounded-md">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                          <th className="p-2 text-left">Fecha</th>
                          <th className="p-2 text-left">Descripción</th>
                          <th className="p-2 text-right">Cant.</th>
                          <th className="p-2 text-right">Importe</th>
                          <th className="p-2 text-left">Estado</th>
                          <th className="p-2 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {(detalleData.devoluciones || []).map((dev: any) => (
                          <tr key={dev.id}>
                            <td className="p-2 font-mono">{String(dev.fecha).slice(0, 10)}</td>
                            <td className="p-2">{dev.descripcion}</td>
                            <td className="p-2 text-right font-mono">{dev.cantidad}</td>
                            <td className="p-2 text-right font-mono font-semibold">{formatearMonedaDe(dev.importe, 'MXN')}</td>
                            <td className="p-2">
                              <Badge variant="outline">{dev.estado}</Badge>
                            </td>
                            <td className="p-2 text-right">
                              {dev.estado === 'pendiente' && (
                                <div className="flex justify-end gap-1">
                                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => handleResolverDevolucion(dev.id, 'repuesta')}>
                                    Repuesta
                                  </Button>
                                  <Button size="sm" variant="default" className="h-7 px-2 text-xs" onClick={() => handleResolverDevolucion(dev.id, 'descontar')}>
                                    Descontada
                                  </Button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="estado_cuenta" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Card className="bg-muted/20 border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Comparar contra estado de cuenta del proveedor</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Fecha de corte</Label>
                          <Input type="date" value={ecProvFecha} onChange={(e) => setEcProvFecha(e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Saldo reportado (MXN)</Label>
                          <Input type="number" step="0.01" placeholder="0.00" value={ecProvSaldo} onChange={(e) => setEcProvSaldo(e.target.value)} />
                        </div>
                      </div>
                      <Button size="sm" onClick={handleGuardarEstadoCuentaProv}>Guardar y comparar</Button>
                      {ecComparacion?.mxn && (
                        <div className="rounded border border-border bg-card p-2.5 space-y-1 font-mono">
                          <div>Saldo sistema ({ecComparacion.corte}): <strong>{formatearMonedaDe(ecComparacion.mxn.saldoLeolca ?? 0, 'MXN')}</strong></div>
                          <div>Saldo proveedor: <strong>{ecComparacion.mxn.saldoProveedor !== null ? formatearMonedaDe(ecComparacion.mxn.saldoProveedor, 'MXN') : 'Sin capturar'}</strong></div>
                          {ecComparacion.mxn.diferencia !== null && (
                            <div className={Math.abs(ecComparacion.mxn.diferencia) > 0.05 ? 'text-destructive font-semibold' : 'text-emerald-600'}>
                              Diferencia: {formatearMonedaDe(ecComparacion.mxn.diferencia, 'MXN')}
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="bg-muted/20 border-border">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm">Cuentas bancarias del proveedor</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <Input placeholder="Banco (BBVA/HSBC)" value={nuevaCuenta.banco} onChange={(e) => setNuevaCuenta({ ...nuevaCuenta, banco: e.target.value })} />
                        <Input placeholder="Alias (opcional)" value={nuevaCuenta.alias} onChange={(e) => setNuevaCuenta({ ...nuevaCuenta, alias: e.target.value })} />
                        <Input placeholder="Cuenta (10 dígitos)" value={nuevaCuenta.cuenta} onChange={(e) => setNuevaCuenta({ ...nuevaCuenta, cuenta: e.target.value })} />
                        <Input placeholder="CLABE (18 dígitos)" value={nuevaCuenta.clabe} onChange={(e) => setNuevaCuenta({ ...nuevaCuenta, clabe: e.target.value })} />
                      </div>
                      <Button size="sm" variant="outline" onClick={handleAgregarCuentaProv}>
                        <Plus className="h-3.5 w-3.5 mr-1" /> Agregar cuenta
                      </Button>
                      <div className="space-y-1">
                        {cuentasProv.map((c) => (
                          <div key={c.id} className="flex items-center justify-between border-t border-border/50 pt-1 font-mono">
                            <span>{c.banco} · {c.clabe || c.cuenta} {c.alias ? `(${c.alias})` : ''}</span>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>
            </Tabs>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Reaplicar pago a mano */}
      <Dialog open={Boolean(pagoReaplicar)} onOpenChange={(o) => { if (!o) setPagoReaplicar(null); }}>
        <DialogContent className="bg-card border-border max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cambiar aplicación del pago</DialogTitle>
            <DialogDescription>
              Monto del pago: {pagoReaplicar ? formatearMonedaDe(pagoReaplicar.monto, pagoReaplicar.moneda) : ''}. Lo que no apliques queda como saldo a favor.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(detalleData?.facturas || [])
              .filter((f: any) => f.moneda === pagoReaplicar?.moneda)
              .map((f: any) => (
                <div key={f.id} className="flex items-center justify-between gap-3 border border-border rounded p-2 text-xs">
                  <div>
                    <div className="font-mono font-medium">{f.folio}</div>
                    <div className="text-muted-foreground">Saldo actual: {formatearMonedaDe(f.saldo, f.moneda)}</div>
                  </div>
                  <Input
                    type="number"
                    step="0.01"
                    className="w-32 text-right font-mono"
                    placeholder="0.00"
                    value={montosReaplicar[f.id] ?? ''}
                    onChange={(e) => setMontosReaplicar({ ...montosReaplicar, [f.id]: e.target.value })}
                  />
                </div>
              ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPagoReaplicar(null)} disabled={guardandoReap}>Cancelar</Button>
            <Button onClick={handleGuardarReaplicacion} disabled={guardandoReap}>
              {guardandoReap ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Guardando…</> : 'Guardar aplicación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Anular pago */}
      <Dialog open={Boolean(pagoAnular)} onOpenChange={(o) => { if (!o) setPagoAnular(null); }}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle>Anular pago al proveedor</DialogTitle>
            <DialogDescription>
              Al anular este pago se revertirán todas sus aplicaciones a facturas y los saldos volverán a su estado anterior.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Motivo de anulación *</Label>
            <Input placeholder="Ej. Transferencia duplicada o devuelta" value={motivoAnular} onChange={(e) => setMotivoAnular(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPagoAnular(null)} disabled={anulandoPago}>Cancelar</Button>
            <Button variant="destructive" onClick={handleConfirmarAnular} disabled={anulandoPago}>
              {anulandoPago ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Anulando…</> : 'Confirmar anulación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modales Bloque 2 */}
      <ModalNotasCredito
        open={modalNotasOpen}
        onOpenChange={setModalNotasOpen}
        proveedores={proveedores}
        onActualizado={() => {
          cargarConciliacion();
          if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
        }}
      />
      <ModalEstadoCuentaBanco
        open={modalBancoOpen}
        onOpenChange={setModalBancoOpen}
        proveedores={proveedores}
        onActualizado={() => {
          cargarConciliacion();
          if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
        }}
      />
      <ModalComplementosPorPedir
        open={modalPedirRepOpen}
        onOpenChange={setModalPedirRepOpen}
        desde={desde}
        hasta={hasta}
      />
      <ModalConvertirNotaRemision
        factura={notaConvertir}
        onClose={() => setNotaConvertir(null)}
        onConvertida={() => {
          cargarConciliacion();
          if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
        }}
      />

      {/* Modales Bloque 3 */}
      <ModalFacturasPorPedir
        open={modalFacturasPorPedirOpen}
        onOpenChange={setModalFacturasPorPedirOpen}
      />
      <ModalPosiblesDuplicadosNotas
        open={modalDuplicadosOpen}
        onOpenChange={setModalDuplicadosOpen}
        onVinculado={() => {
          cargarConciliacion();
          if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
        }}
      />
      {detalleProvId && (
        <ModalNuevaDevolucion
          open={modalNuevaDevOpen}
          onOpenChange={setModalNuevaDevOpen}
          proveedorId={detalleProvId}
          proveedorNombre={detalleData?.proveedor?.nombre || 'Proveedor'}
          facturas={detalleData?.facturas_todas || detalleData?.facturas || []}
          onCreada={() => {
            cargarConciliacion();
            if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
          }}
        />
      )}
      <ModalSubirRespaldoNota
        open={Boolean(notaRespaldo)}
        onOpenChange={(v) => { if (!v) setNotaRespaldo(null); }}
        nota={notaRespaldo}
        onGuardado={() => {
          cargarConciliacion();
          if (detalleProvId) cargarDetalleProveedor(detalleProvId, detallePage);
        }}
      />
    </div>
  );
}

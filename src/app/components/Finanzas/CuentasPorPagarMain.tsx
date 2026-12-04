import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../ui/tabs';
import { LayoutDashboard, FileText, DollarSign, Scale, ShoppingCart, BarChart3 } from 'lucide-react';
import { toast } from 'sonner';
import { BASE_URL } from '../../utils/api';
import { supabase } from '../../utils/supabase/client';
import { CxpResumenTab } from './CxpResumenTab';
import { CxpFacturasTab } from './CxpFacturasTab';
import { CxpPagosTab } from './CxpPagosTab';
import { CxpConciliacionTab } from './CxpConciliacionTab';
import { CxpReporteFacturacionTab } from './CxpReporteFacturacionTab';
import { CxpAceroKilosTab } from './CxpAceroKilosTab';
import { CuentasPorPagar } from './CuentasPorPagar';
import { CompraProveedor, PagoProveedor, Proveedor, Producto } from '../../types';
import { fechaLocalISO } from '../../utils/cuentasPorPagar';
import { calcularFiltrosTrasCrearFactura, FiltrosFacturasEstado } from '../../utils/cxpPantallaHelpers';

export interface CuentasPorPagarMainProps {
  compras: CompraProveedor[];
  pagos: PagoProveedor[];
  proveedores: Proveedor[];
  productos: Producto[];
  loading: boolean;
  onCrearPago: (pago: any) => Promise<void>;
  session?: any;
  onRecargarProductos?: () => Promise<void> | void;
}

export function CuentasPorPagarMain(props: CuentasPorPagarMainProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  // Tab activo sincronizado con URL
  const tabUrl = searchParams.get('tab') || 'resumen';
  const [activeTab, setActiveTab] = useState<string>(
    ['resumen', 'facturas', 'pagos', 'conciliacion', 'reporte', 'acero', 'compras'].includes(tabUrl) ? tabUrl : 'resumen'
  );

  // Filtro de proveedor (sincronizado con ?proveedor= en URL)
  const [proveedorFiltro, setProveedorFiltro] = useState<string>(() => searchParams.get('proveedor') || 'todos');
  const [estadoFiltro, setEstadoFiltro] = useState<string>('todas');
  const [monedaFiltro, setMonedaFiltro] = useState<string>('todas');
  const [soloVencidas, setSoloVencidas] = useState<boolean>(false);
  const [busquedaFacturas, setBusquedaFacturas] = useState<string>('');
  const [busquedaFacturasDebounced, setBusquedaFacturasDebounced] = useState<string>('');
  const [ordenFacturas, setOrdenFacturas] = useState<'recientes' | 'vencimiento'>('recientes');
  const [pageFacturas, setPageFacturas] = useState<number>(1);
  const pageSizeFacturas = 50;
  const facturasAbortRef = useRef<AbortController | null>(null);
  const facturasReqIdRef = useRef<number>(0);

  // D6: Debounce de búsqueda (300ms) para evitar una consulta por tecla
  useEffect(() => {
    const timer = setTimeout(() => {
      setBusquedaFacturasDebounced(busquedaFacturas);
    }, 300);
    const handleAbrirFacturaDesdeAcero = (pId: string, folio: string) => {
    setProveedorFiltro(pId);
    setBusquedaFacturas(folio || '');
    setBusquedaFacturasDebounced(folio || '');
    setPageFacturas(1);
    setActiveTab('facturas');
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'facturas');
    if (pId && pId !== 'todos') params.set('proveedor', pId);
    setSearchParams(params, { replace: true });
  };

  return () => clearTimeout(timer);
  }, [busquedaFacturas]);

  // Estados de Resumen y Tipo de Cambio
  const [fechaCorte, setFechaCorte] = useState<string>(() => fechaLocalISO());
  const [tipoCambioInput, setTipoCambioInput] = useState<string>('');
  const [resumenData, setResumenData] = useState<any>(null);
  const [cargandoResumen, setCargandoResumen] = useState(false);
  const [guardandoTC, setGuardandoTC] = useState(false);

  // Estados de Facturas
  const [facturas, setFacturas] = useState<any[]>([]);
  const [totalFacturas, setTotalFacturas] = useState<number>(0);
  const [totalPagesFacturas, setTotalPagesFacturas] = useState<number>(1);
  const [cargandoFacturas, setCargandoFacturas] = useState(false);
  const [facturaRecienCreadaId, setFacturaRecienCreadaId] = useState<string | null>(null);

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    if (tabFromUrl && ['resumen', 'facturas', 'pagos', 'conciliacion', 'reporte', 'acero', 'compras'].includes(tabFromUrl)) {
      setActiveTab(tabFromUrl);
    }
    const provFromUrl = searchParams.get('proveedor');
    if (provFromUrl && provFromUrl !== proveedorFiltro) {
      setProveedorFiltro(provFromUrl);
      setPageFacturas(1);
    }
  }, [searchParams]);

  const handleTabChange = (nuevoTab: string) => {
    setActiveTab(nuevoTab);
    const params = new URLSearchParams(searchParams);
    params.set('tab', nuevoTab);
    setSearchParams(params, { replace: true });
  };

  const getAuthToken = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || '';
  };

  // Cargar Resumen General
  const fetchResumen = useCallback(async () => {
    setCargandoResumen(true);
    try {
      const token = await getAuthToken();
      let url = `${BASE_URL}/cxp/resumen?corte=${fechaCorte}`;
      if (tipoCambioInput && Number(tipoCambioInput) > 0) {
        url += `&tc=${tipoCambioInput}`;
      }

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        throw new Error(`Error ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      setResumenData(data);
      if (data.tc && !tipoCambioInput) {
        setTipoCambioInput(String(data.tc));
      }
    } catch (err: any) {
      console.error('Error al cargar resumen CXP:', err);
      toast.error(`Error al cargar resumen: ${err.message}`);
    } finally {
      setCargandoResumen(false);
    }
  }, [fechaCorte, tipoCambioInput]);

  // Cargar Facturas (filtros, búsqueda con debounce, orden, paginación y descarte de respuestas viejas)
  const fetchFacturas = useCallback(async (override?: Partial<FiltrosFacturasEstado>) => {
    if (facturasAbortRef.current) {
      facturasAbortRef.current.abort();
    }
    const controller = new AbortController();
    facturasAbortRef.current = controller;
    const reqId = ++facturasReqIdRef.current;

    const effProv = override?.proveedorFiltro ?? proveedorFiltro;
    const effEstado = override?.estadoFiltro ?? estadoFiltro;
    const effMoneda = override?.monedaFiltro ?? monedaFiltro;
    const effVencidas = override?.soloVencidas ?? soloVencidas;
    const effBusqueda = override?.busqueda !== undefined ? override.busqueda : busquedaFacturasDebounced;
    const effOrden = override?.orden ?? ordenFacturas;
    const effPage = override?.page ?? pageFacturas;

    setCargandoFacturas(true);
    try {
      const token = await getAuthToken();
      const params = new URLSearchParams();
      params.set('corte', fechaCorte);
      params.set('page', String(effPage));
      params.set('page_size', String(pageSizeFacturas));
      params.set('orden', effOrden);
      if (effProv && effProv !== 'todos') params.set('proveedor_id', effProv);
      if (effEstado && effEstado !== 'todas') params.set('estado', effEstado);
      if (effMoneda && effMoneda !== 'todas') params.set('moneda', effMoneda);
      if (effVencidas) params.set('vencidas', '1');
      if (effBusqueda.trim()) params.set('busqueda', effBusqueda.trim());

      const res = await fetch(`${BASE_URL}/cxp/facturas?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });

      if (reqId !== facturasReqIdRef.current) return;

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Error ${res.status}: ${res.statusText}`);
      }

      const data = await res.json();
      if (reqId !== facturasReqIdRef.current) return;

      setFacturas(data.facturas || []);
      setTotalFacturas(typeof data.total === 'number' ? data.total : (data.facturas || []).length);
      setTotalPagesFacturas(typeof data.total_pages === 'number' ? data.total_pages : 1);
    } catch (err: any) {
      if (err?.name === 'AbortError' || reqId !== facturasReqIdRef.current) return;
      console.error('Error al cargar facturas CXP:', err);
      toast.error(`Error al cargar facturas: ${err.message}`);
    } finally {
      if (reqId === facturasReqIdRef.current) {
        setCargandoFacturas(false);
      }
    }
  }, [fechaCorte, pageFacturas, pageSizeFacturas, ordenFacturas, proveedorFiltro, estadoFiltro, monedaFiltro, soloVencidas, busquedaFacturasDebounced]);

  useEffect(() => {
    fetchResumen();
  }, [fetchResumen]);

  useEffect(() => {
    fetchFacturas();
  }, [fetchFacturas]);

  // Guardar Tipo de Cambio para hoy
  const handleGuardarTipoCambioHoy = async () => {
    if (!tipoCambioInput || Number(tipoCambioInput) <= 0) {
      toast.error('Ingrese un tipo de cambio válido mayor a 0');
      return;
    }

    setGuardandoTC(true);
    try {
      const token = await getAuthToken();
      const hoyLocal = fechaLocalISO();

      const res = await fetch(`${BASE_URL}/cxp/tipos-cambio`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fecha: hoyLocal,
          valor: Number(tipoCambioInput),
          fuente: 'manual',
          notas: 'Capturado desde pantalla Cuentas por Pagar',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error al guardar tipo de cambio');
      }

      toast.success(`Tipo de cambio guardado para hoy (${hoyLocal}): $${Number(tipoCambioInput).toFixed(4)}`);
      fetchResumen();
    } catch (err: any) {
      console.error('Error al guardar tipo de cambio:', err);
      toast.error(`Error: ${err.message}`);
    } finally {
      setGuardandoTC(false);
    }
  };

  // Acciones sobre Facturas
  const handleCrearFactura = async (payload: any) => {
    const token = await getAuthToken();
    const res = await fetch(`${BASE_URL}/cxp/facturas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err: any = new Error(data.error || 'Error al crear factura');
      err.status = res.status;
      err.codigo = data.codigo;
      err.coincidencias = data.coincidencias;
      throw err;
    }

    const nuevaId = data?.factura?.id || data?.factura?.factura_id || null;
    if (nuevaId) {
      setFacturaRecienCreadaId(nuevaId);
    }

    // D5: Limpiar filtros que excluirían la factura recién creada (y ?proveedor= del URL si se limpió)
    const nuevosFiltros = calcularFiltrosTrasCrearFactura(
      {
        proveedorFiltro,
        estadoFiltro,
        monedaFiltro,
        soloVencidas,
        busqueda: busquedaFacturas,
        orden: ordenFacturas,
        page: pageFacturas,
      },
      { proveedor_id: payload.proveedor_id, moneda: payload.moneda }
    );
    setProveedorFiltro(nuevosFiltros.proveedorFiltro);
    setEstadoFiltro(nuevosFiltros.estadoFiltro);
    setMonedaFiltro(nuevosFiltros.monedaFiltro);
    setSoloVencidas(nuevosFiltros.soloVencidas);
    setBusquedaFacturas(nuevosFiltros.busqueda);
    setBusquedaFacturasDebounced(nuevosFiltros.busqueda);
    setOrdenFacturas(nuevosFiltros.orden);
    setPageFacturas(nuevosFiltros.page);

    if (nuevosFiltros.proveedorFiltro === 'todos' && searchParams.has('proveedor')) {
      const params = new URLSearchParams(searchParams);
      params.delete('proveedor');
      setSearchParams(params, { replace: true });
    }

    toast.success(`Factura ${payload.folio} registrada`);

    // Bloque 3-B: Verificar si el proveedor tiene anticipos / saldo a favor y ofrecer aplicarlo
    if (nuevaId && payload.proveedor_id) {
      try {
        const mon = (payload.moneda || 'MXN').toUpperCase();
        const resSf = await fetch(
          `${BASE_URL}/cxp/proveedores/${payload.proveedor_id}/saldo-a-favor?moneda=${mon}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (resSf.ok) {
          const sf = await resSf.json();
          if (Number(sf?.saldo_a_favor || 0) > 0.005) {
            const montoFmt = Number(sf.saldo_a_favor).toLocaleString('es-MX', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
            const aplicar = window.confirm(
              `Este proveedor tiene $${montoFmt} ${mon} a favor (anticipos). ¿Aplicarlo a este documento?`
            );
            if (aplicar) {
              const resAp = await fetch(`${BASE_URL}/cxp/facturas/${nuevaId}/aplicar-anticipo`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({ proveedor_id: payload.proveedor_id, moneda: mon }),
              });
              const apJson = await resAp.json().catch(() => ({}));
              if (resAp.ok && Number(apJson?.monto_aplicado || 0) > 0) {
                toast.success(`Anticipo aplicado: $${Number(apJson.monto_aplicado).toLocaleString('es-MX', { minimumFractionDigits: 2 })}`);
              } else if (!resAp.ok) {
                toast.error(apJson?.error || 'No se pudo aplicar el anticipo');
              }
            }
          }
        }
      } catch {
        // No bloquear el flujo de captura si falla la consulta informativa
      }
    }

    await Promise.all([fetchFacturas(nuevosFiltros), fetchResumen()]);
  };

  const handleActualizarFactura = async (id: string, payload: any) => {
    const token = await getAuthToken();
    const res = await fetch(`${BASE_URL}/cxp/facturas/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al actualizar factura');
    }

    toast.success('Factura actualizada');
    await Promise.all([fetchFacturas(), fetchResumen()]);
  };

  const handleCancelarFactura = async (id: string) => {
    const token = await getAuthToken();
    const res = await fetch(`${BASE_URL}/cxp/facturas/${id}/cancelar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al cancelar factura');
    }

    toast.success('Factura cancelada');
    await Promise.all([fetchFacturas(), fetchResumen()]);
  };

  const handleRegistrarPago = async (facturaId: string, payload: any) => {
    const token = await getAuthToken();
    const res = await fetch(`${BASE_URL}/cxp/facturas/${facturaId}/pagos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al registrar abono');
    }

    toast.success('Abono registrado con éxito');
    await Promise.all([fetchFacturas(), fetchResumen()]);
  };

  const handleAnularPago = async (pagoId: string, motivo: string) => {
    const token = await getAuthToken();
    const res = await fetch(`${BASE_URL}/cxp/pagos/${pagoId}/anular`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ motivo }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al anular abono');
    }

    toast.success('Abono anulado. Saldo de factura restaurado.');
    await Promise.all([fetchFacturas(), fetchResumen()]);
  };

  const handleSeleccionarProveedorParaFacturas = (pId: string) => {
    setProveedorFiltro(pId);
    setPageFacturas(1);
    setActiveTab('facturas');
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'facturas');
    if (pId && pId !== 'todos') params.set('proveedor', pId);
    else params.delete('proveedor');
    setSearchParams(params, { replace: true });
  };

  const handleAbrirFacturaDesdeAcero = (pId: string, folio: string) => {
    setProveedorFiltro(pId);
    setBusquedaFacturas(folio || '');
    setBusquedaFacturasDebounced(folio || '');
    setPageFacturas(1);
    setActiveTab('facturas');
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'facturas');
    if (pId && pId !== 'todos') params.set('proveedor', pId);
    setSearchParams(params, { replace: true });
  };

  return (
    <div className="space-y-6">
      {/* Encabezado del Módulo */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Cuentas por Pagar
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Control de facturas, vencimientos, abonos parciales, divisas USD/MXN y conciliación contra estados de cuenta de proveedores.
          </p>
        </div>
      </div>

      {/* Navegación por Pestañas */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList className="bg-muted p-1 rounded-lg border border-border inline-flex h-auto w-full md:w-auto overflow-x-auto justify-start">
          <TabsTrigger
            value="resumen"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <LayoutDashboard className="h-4 w-4" />
            Resumen General
          </TabsTrigger>

          <TabsTrigger
            value="facturas"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <FileText className="h-4 w-4" />
            Facturas
          </TabsTrigger>

          <TabsTrigger
            value="pagos"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <DollarSign className="h-4 w-4" />
            Abonos
          </TabsTrigger>

          <TabsTrigger
            value="conciliacion"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <Scale className="h-4 w-4" />
            Conciliación
          </TabsTrigger>

          <TabsTrigger
            value="reporte"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <BarChart3 className="h-4 w-4" />
            Reporte de Facturación
          </TabsTrigger>

          <TabsTrigger
            value="acero"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <Scale className="h-4 w-4" />
            Kilos de acero
          </TabsTrigger>

          <TabsTrigger
            value="compras"
            className="flex items-center gap-2 py-2 px-4 text-xs font-medium data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm rounded-md transition-all"
          >
            <ShoppingCart className="h-4 w-4" />
            Por compras
          </TabsTrigger>
        </TabsList>

        <TabsContent value="resumen" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpResumenTab
            resumenData={resumenData}
            cargando={cargandoResumen}
            fechaCorte={fechaCorte}
            onCambiarFechaCorte={setFechaCorte}
            tipoCambio={tipoCambioInput}
            onCambiarTipoCambio={setTipoCambioInput}
            onGuardarTipoCambioHoy={handleGuardarTipoCambioHoy}
            guardandoTC={guardandoTC}
            onSeleccionarProveedor={handleSeleccionarProveedorParaFacturas}
          />
        </TabsContent>

        <TabsContent value="facturas" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpFacturasTab
            facturas={facturas}
            totalFacturas={totalFacturas}
            page={pageFacturas}
            pageSize={pageSizeFacturas}
            totalPages={totalPagesFacturas}
            onCambiarPage={setPageFacturas}
            orden={ordenFacturas}
            onCambiarOrden={(nuevoOrden) => {
              setOrdenFacturas(nuevoOrden);
              setPageFacturas(1);
            }}
            estadoFiltro={estadoFiltro}
            onCambiarEstadoFiltro={(v) => { setEstadoFiltro(v); setPageFacturas(1); }}
            monedaFiltro={monedaFiltro}
            onCambiarMonedaFiltro={(v) => { setMonedaFiltro(v); setPageFacturas(1); }}
            soloVencidas={soloVencidas}
            onCambiarSoloVencidas={(v) => { setSoloVencidas(v); setPageFacturas(1); }}
            busqueda={busquedaFacturas}
            onCambiarBusqueda={(v) => { setBusquedaFacturas(v); setPageFacturas(1); }}
            facturaRecienCreadaId={facturaRecienCreadaId}
            proveedores={props.proveedores || []}
            cargando={cargandoFacturas}
            proveedorFiltro={proveedorFiltro}
            onCambiarProveedorFiltro={(pId) => {
              setProveedorFiltro(pId);
              setPageFacturas(1);
              const params = new URLSearchParams(searchParams);
              if (pId && pId !== 'todos') params.set('proveedor', pId);
              else params.delete('proveedor');
              setSearchParams(params, { replace: true });
            }}
            tipoCambioActual={resumenData?.tc || (tipoCambioInput ? Number(tipoCambioInput) : null)}
            onCrearFactura={handleCrearFactura}
            onActualizarFactura={handleActualizarFactura}
            onCancelarFactura={handleCancelarFactura}
            onRegistrarPago={handleRegistrarPago}
            onAnularPago={handleAnularPago}
            getAuthToken={getAuthToken}
            onRecargarFacturas={() => fetchFacturas()}
            onRecargarProductos={props.onRecargarProductos}
          />
        </TabsContent>

        <TabsContent value="pagos" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpPagosTab />
        </TabsContent>

        <TabsContent value="conciliacion" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpConciliacionTab
            proveedores={props.proveedores || []}
            proveedorInicial={proveedorFiltro}
          />
        </TabsContent>

        <TabsContent value="reporte" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpReporteFacturacionTab
            proveedores={props.proveedores || []}
            getAuthToken={getAuthToken}
          />
        </TabsContent>

        <TabsContent value="acero" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CxpAceroKilosTab onAbrirFactura={handleAbrirFacturaDesdeAcero} />
        </TabsContent>

        <TabsContent value="compras" className="mt-0 focus-visible:outline-none focus-visible:ring-0">
          <CuentasPorPagar
            compras={props.compras}
            pagos={props.pagos}
            proveedores={props.proveedores}
            productos={props.productos}
            loading={props.loading}
            onCrearPago={props.onCrearPago}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

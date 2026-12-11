import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '../ui/dialog';
import {
  FileText,
  Plus,
  Search,
  Filter,
  DollarSign,
  ChevronDown,
  ChevronRight,
  Edit2,
  XCircle,
  Ban,
  Clock,
  CheckCircle2,
  Calendar,
  Trash2,
  PlusCircle,
  Layers,
  FileCode,
  AlertTriangle,
  Sparkles,
  PackageCheck,
} from 'lucide-react';
import { Checkbox } from '../ui/checkbox';
import { formatearMonedaDe, Moneda, fechaLocalISO } from '../../utils/cuentasPorPagar';
import { esMetodoEfectivo, validarYConstruirPayloadPagoFactura } from '../../utils/cxpPagoPayload';
import {
  UNIDADES_SAT,
  UNIDAD_SAT_DEFAULT,
  esClaveUnidadSatValida,
  esUnidadConceptoAceroPorRevisar,
  esUnidadSatConocida,
  etiquetaUnidadSat,
  normalizarClaveUnidadSat,
  tipoPartidaLlevaUnidad,
} from '../../utils/unidadesSat';
import { construirPayloadConfirmarDuplicado } from '../../utils/cxpPantallaHelpers';
import {
  TASAS_IVA_CXP,
  ModoIvaPartida,
  calcularIvaAutomatico,
  descripcionIvaPorTasa,
  determinarModoIvaAlAbrir,
  recalcularIvasAutomaticos,
} from '../../utils/cxpIvaPartidas';
import { BASE_URL } from '../../utils/api';
import { CxpCfdiModal } from './CxpCfdiModal';
import { AplicarPreciosAceroCfdiModal } from '../Calculadora/AplicarPreciosAceroCfdiModal';
import { RecibirFacturaAlmacenModal } from '../Inventario/RecibirFacturaAlmacenModal';
import { toast } from 'sonner';

interface FacturasTabProps {
  facturas: any[];
  totalFacturas?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  onCambiarPage?: (page: number) => void;
  orden?: 'recientes' | 'vencimiento';
  onCambiarOrden?: (orden: 'recientes' | 'vencimiento') => void;
  estadoFiltro?: string;
  onCambiarEstadoFiltro?: (v: string) => void;
  monedaFiltro?: string;
  onCambiarMonedaFiltro?: (v: string) => void;
  soloVencidas?: boolean;
  onCambiarSoloVencidas?: (v: boolean) => void;
  busqueda?: string;
  onCambiarBusqueda?: (v: string) => void;
  facturaRecienCreadaId?: string | null;
  proveedores: any[];
  cargando: boolean;
  proveedorFiltro: string;
  onCambiarProveedorFiltro: (pId: string) => void;
  tipoCambioActual: number | null;
  onCrearFactura: (payload: any) => Promise<void>;
  onActualizarFactura: (id: string, payload: any) => Promise<void>;
  onCancelarFactura: (id: string) => Promise<void>;
  onRegistrarPago: (facturaId: string, payload: any) => Promise<void>;
  onAnularPago: (pagoId: string, motivo: string) => Promise<void>;
  getAuthToken?: () => Promise<string>;
  onRecargarFacturas?: () => Promise<void>;
  onRecargarProductos?: () => Promise<void> | void;
}

export function CxpFacturasTab({
  facturas,
  totalFacturas,
  page = 1,
  pageSize = 50,
  totalPages = 1,
  onCambiarPage,
  orden = 'recientes',
  onCambiarOrden,
  estadoFiltro: estadoFiltroProp,
  onCambiarEstadoFiltro,
  monedaFiltro: monedaFiltroProp,
  onCambiarMonedaFiltro,
  soloVencidas: soloVencidasProp,
  onCambiarSoloVencidas,
  busqueda: busquedaProp,
  onCambiarBusqueda,
  facturaRecienCreadaId = null,
  proveedores,
  cargando,
  proveedorFiltro,
  onCambiarProveedorFiltro,
  tipoCambioActual,
  onCrearFactura,
  onActualizarFactura,
  onCancelarFactura,
  onRegistrarPago,
  onAnularPago,
  getAuthToken,
  onRecargarFacturas,
  onRecargarProductos,
}: FacturasTabProps) {
  // Filtros (controlados por el servidor cuando se pasan callbacks)
  const [estadoLocal, setEstadoLocal] = useState<string>('todas');
  const [monedaLocal, setMonedaLocal] = useState<string>('todas');
  const [soloVencidasLocal, setSoloVencidasLocal] = useState<boolean>(false);
  const [busquedaLocal, setBusquedaLocal] = useState<string>('');

  const estadoFiltro = estadoFiltroProp ?? estadoLocal;
  const setEstadoFiltro = onCambiarEstadoFiltro ?? setEstadoLocal;
  const monedaFiltro = monedaFiltroProp ?? monedaLocal;
  const setMonedaFiltro = onCambiarMonedaFiltro ?? setMonedaLocal;
  const soloVencidas = soloVencidasProp ?? soloVencidasLocal;
  const setSoloVencidas = onCambiarSoloVencidas ?? setSoloVencidasLocal;
  const busqueda = busquedaProp ?? busquedaLocal;
  const setBusqueda = onCambiarBusqueda ?? setBusquedaLocal;

  // Confirmación de posible factura duplicada (409 posible_factura_duplicada)
  const [duplicadoPendiente, setDuplicadoPendiente] = useState<{
    payload: any;
    mensaje: string;
    coincidencias: Array<{ id: string; folio: string; fecha_emision: string; importe: number; moneda: string; concepto?: string | null }>;
  } | null>(null);

  // Filas expandidas (para ver pagos y partidas)
  const [expandidas, setExpandidas] = useState<Record<string, boolean>>({});

  // Diálogo Importar CFDI
  const [modalCfdiOpen, setModalCfdiOpen] = useState(false);

  // Diálogo Actualizar precios de acero desde CFDI (Bloque F)
  const navigate = useNavigate();
  const [facturaAceroModal, setFacturaAceroModal] = useState<{ id: string; folio: string } | null>(null);
  // Diálogo Recibir factura en almacén (Bloque G)
  const [facturaAlmacenModal, setFacturaAlmacenModal] = useState<{ id: string; folio: string } | null>(null);
  const supabaseShim = useMemo(
    () => ({
      auth: {
        getSession: async () => ({
          data: {
            session: {
              access_token: getAuthToken ? await getAuthToken() : '',
            },
          },
        }),
      },
    }),
    [getAuthToken]
  );

  // Partidas de la factura en edición/creación
  const [partidas, setPartidas] = useState<Array<{
    tipo: 'concepto' | 'impuesto_trasladado' | 'retencion' | 'descuento' | 'otro_cargo';
    descripcion: string;
    cantidad: number;
    precio_unitario: number;
    importe: number;
    tasa_o_cuota?: number;
    clave_unidad?: string | null;
    clave_sat?: string | null;
    _otraUnidad?: boolean;
    _piezas?: string;
    _kgPorPieza?: string;
    _ivaModo?: ModoIvaPartida;
  }>>([]);

  // Cache de partidas cargadas por factura
  const [partidasCargadas, setPartidasCargadas] = useState<Record<string, any[]>>({});
  const [cargandoPartidas, setCargandoPartidas] = useState<Record<string, boolean>>({});

  const cargarPartidasDeFactura = async (facturaId: string) => {
    if (partidasCargadas[facturaId] || cargandoPartidas[facturaId] || !getAuthToken) return;
    setCargandoPartidas((prev) => ({ ...prev, [facturaId]: true }));
    try {
      const token = await getAuthToken();
      const res = await fetch(`${BASE_URL}/cxp/facturas/${facturaId}/partidas`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPartidasCargadas((prev) => ({ ...prev, [facturaId]: data.partidas || [] }));
      }
    } catch (err) {
      console.error('Error cargando partidas de factura:', err);
    } finally {
      setCargandoPartidas((prev) => ({ ...prev, [facturaId]: false }));
    }
  };

  const toggleExpand = (id: string) => {
    setExpandidas((prev) => {
      const nuevo = !prev[id];
      if (nuevo) {
        cargarPartidasDeFactura(id);
      }
      return { ...prev, [id]: nuevo };
    });
  };

  // Diálogo Nueva/Editar Factura
  const [modalFacturaOpen, setModalFacturaOpen] = useState(false);
  const [facturaEditando, setFacturaEditando] = useState<any | null>(null);
  const [formFactura, setFormFactura] = useState({
    proveedor_id: '',
    sucursal: '',
    folio: '',
    nota: '',
    tipo_documento: 'factura' as 'factura' | 'nota_remision',
    fecha_emision: fechaLocalISO(),
    dias_credito: 30,
    fecha_vencimiento: '',
    moneda: 'MXN' as Moneda,
    importe: '',
    tipo_cambio_emision: '',
    concepto: '',
  });
  const [guardandoFactura, setGuardandoFactura] = useState(false);

  // Diálogo Registrar Pago
  const [modalPagoOpen, setModalPagoOpen] = useState(false);
  const [facturaPago, setFacturaPago] = useState<any | null>(null);
  const crearFormPagoVacio = () => ({
    fecha_pago: fechaLocalISO(),
    monto: '',
    tipo_cambio: '',
    metodo_pago: 'Transferencia',
    referencia: '',
    recibido_por: '',
    complemento_pago: '',
    notas: '',
  });
  const [formPago, setFormPago] = useState(crearFormPagoVacio);
  const cerrarModalPago = () => {
    setModalPagoOpen(false);
    setFormPago(crearFormPagoVacio());
  };
  const [guardandoPago, setGuardandoPago] = useState(false);

  // Modo de pago: completo (toda la factura / abono libre) o por partida
  const [modoPago, setModoPago] = useState<'completo' | 'partidas'>('completo');
  const [partidasParaPago, setPartidasParaPago] = useState<Array<{
    partida_id: string;
    descripcion: string;
    cantidad: number;
    precio_unitario: number;
    importe_a_pagar: number;
    saldo: number;
    seleccionada: boolean;
    montoAbono: string;
  }>>([]);
  const [cargandoPartidasModal, setCargandoPartidasModal] = useState(false);

  // Suma de partidas para aviso de descuadre en formulario de factura
  const sumaPartidas = useMemo(() => {
    if (partidas.length === 0) return null;
    let net = 0;
    for (const p of partidas) {
      const imp = parseFloat(String(p.importe)) || 0;
      if (p.tipo === 'concepto' || p.tipo === 'impuesto_trasladado' || p.tipo === 'otro_cargo') {
        net += imp;
      } else if (p.tipo === 'retencion' || p.tipo === 'descuento') {
        net -= imp;
      }
    }
    return Math.round(net * 100) / 100;
  }, [partidas]);

  const diferenciaPartidasImporte = useMemo(() => {
    if (sumaPartidas === null) return 0;
    const impFactura = parseFloat(formFactura.importe) || 0;
    return Math.round(Math.abs(impFactura - sumaPartidas) * 100) / 100;
  }, [sumaPartidas, formFactura.importe]);

  // Diálogo Anular Pago
  const [modalAnularOpen, setModalAnularOpen] = useState(false);
  const [pagoAnulando, setPagoAnulando] = useState<any | null>(null);
  const [motivoAnular, setMotivoAnular] = useState('');
  const [anulando, setAnulando] = useState(false);

  // D3: El servidor ya aplica todos los filtros (incluyendo búsqueda por RFC y razón social) antes de paginar.
  // No volver a filtrar en memoria para evitar ocultar filas devueltas por el servidor.
  const facturasFiltradas = facturas;

  // Manejo de cálculo de vencimiento en formulario factura
  const handleEmisionOrDiasChange = (nuevaEmision: string, nuevosDias: number) => {
    try {
      const [y, m, d] = nuevaEmision.split('-').map(Number);
      const fecha = new Date(y, m - 1, d);
      fecha.setDate(fecha.getDate() + Number(nuevosDias || 0));
      const vy = fecha.getFullYear();
      const vm = String(fecha.getMonth() + 1).padStart(2, '0');
      const vd = String(fecha.getDate()).padStart(2, '0');
      return `${vy}-${vm}-${vd}`;
    } catch {
      return nuevaEmision;
    }
  };

  const recalcularTotalPartidas = (partidasActuales: any[]) => {
    if (partidasActuales.length === 0) return;
    let conceptos = 0;
    let traslados = 0;
    let otros = 0;
    let retenciones = 0;
    let descuentos = 0;

    for (const p of partidasActuales) {
      const imp = parseFloat(p.importe) || 0;
      if (p.tipo === 'concepto') conceptos += imp;
      else if (p.tipo === 'impuesto_trasladado') traslados += imp;
      else if (p.tipo === 'otro_cargo') otros += imp;
      else if (p.tipo === 'retencion') retenciones += imp;
      else if (p.tipo === 'descuento') descuentos += imp;
    }

    const net = Math.max(0, Math.round((conceptos + traslados + otros - retenciones - descuentos) * 100) / 100);
    setFormFactura((prev) => ({ ...prev, importe: net.toFixed(2) }));
  };

  const esFacturaXmlEditando = Boolean(facturaEditando?.uuid_fiscal);

  const agregarPartida = (tipo: 'concepto' | 'impuesto_trasladado' | 'retencion' | 'descuento' | 'otro_cargo' = 'concepto') => {
    const descDefecto =
      tipo === 'impuesto_trasladado'
        ? descripcionIvaPorTasa(0.16)
        : tipo === 'retencion'
        ? 'Retención de IVA'
        : tipo === 'descuento'
        ? 'Descuento'
        : '';

    if (tipo === 'impuesto_trasladado') {
      const modo: ModoIvaPartida = esFacturaXmlEditando ? 'manual' : 'auto';
      const tasa = 0.16;
      const importeInicial = modo === 'auto' ? calcularIvaAutomatico(partidas, tasa) : 0;
      const nueva = {
        tipo,
        descripcion: descDefecto,
        cantidad: 1,
        precio_unitario: importeInicial,
        importe: importeInicial,
        tasa_o_cuota: tasa,
        clave_unidad: null,
        clave_sat: null,
        _otraUnidad: false,
        _ivaModo: modo,
      };
      const actualizadas = [...partidas, nueva];
      setPartidas(actualizadas);
      recalcularTotalPartidas(actualizadas);
      return;
    }

    const nueva = {
      tipo,
      descripcion: descDefecto,
      cantidad: 1,
      precio_unitario: 0,
      importe: 0,
      tasa_o_cuota: undefined,
      clave_unidad: tipoPartidaLlevaUnidad(tipo) ? UNIDAD_SAT_DEFAULT : null,
      clave_sat: null,
      _otraUnidad: false,
    };

    const actualizadas: typeof partidas = [...partidas, nueva];

    // En factura nueva sin XML (y no nota de remisión), al agregar el primer concepto se agrega solo IVA 16% automático
    if (
      tipo === 'concepto' &&
      !facturaEditando &&
      !esFacturaXmlEditando &&
      formFactura.tipo_documento !== 'nota_remision'
    ) {
      const yaTeniaConcepto = partidas.some((p) => p.tipo === 'concepto');
      const yaTeniaIva = partidas.some((p) => p.tipo === 'impuesto_trasladado');
      if (!yaTeniaConcepto && !yaTeniaIva) {
        actualizadas.push({
          tipo: 'impuesto_trasladado',
          descripcion: descripcionIvaPorTasa(0.16),
          cantidad: 1,
          precio_unitario: 0,
          importe: 0,
          tasa_o_cuota: 0.16,
          clave_unidad: null,
          clave_sat: null,
          _otraUnidad: false,
          _ivaModo: 'auto',
        });
      }
    }

    setPartidas(actualizadas);
  };

  const actualizarPartida = (index: number, campo: string, valor: any) => {
    const copia = [...partidas];
    const actual = { ...copia[index], [campo]: valor };

    if (campo === 'tipo') {
      if (!tipoPartidaLlevaUnidad(valor)) {
        actual.clave_unidad = null;
        actual._otraUnidad = false;
      } else if (!actual.clave_unidad) {
        actual.clave_unidad = UNIDAD_SAT_DEFAULT;
      }
      if (valor === 'impuesto_trasladado') {
        const tasa = typeof actual.tasa_o_cuota === 'number' ? actual.tasa_o_cuota : 0.16;
        actual.tasa_o_cuota = tasa;
        if (!actual.descripcion?.trim()) {
          actual.descripcion = descripcionIvaPorTasa(tasa);
        }
        actual._ivaModo = esFacturaXmlEditando ? 'manual' : 'auto';
      } else {
        delete actual._ivaModo;
      }
    }

    if (actual.tipo === 'impuesto_trasladado') {
      if (campo === 'tasa_o_cuota') {
        const nuevaTasa = Number(valor);
        actual.tasa_o_cuota = Number.isFinite(nuevaTasa) ? nuevaTasa : 0.16;
        actual.descripcion = descripcionIvaPorTasa(actual.tasa_o_cuota);
      } else if (campo === 'importe' || campo === 'precio_unitario' || campo === 'cantidad') {
        actual._ivaModo = 'manual';
      }
    }

    if (campo === 'cantidad' || campo === 'precio_unitario') {
      const cant = campo === 'cantidad' ? parseFloat(valor) || 0 : parseFloat(String(actual.cantidad)) || 0;
      const pu = campo === 'precio_unitario' ? parseFloat(valor) || 0 : parseFloat(String(actual.precio_unitario)) || 0;
      actual.importe = Math.round(cant * pu * 100) / 100;
    }

    copia[index] = actual;
    const resultado = esFacturaXmlEditando ? copia : recalcularIvasAutomaticos(copia);
    setPartidas(resultado);
    recalcularTotalPartidas(resultado);
  };

  const activarIvaAutomatico = (index: number) => {
    const copia = [...partidas];
    if (!copia[index] || copia[index].tipo !== 'impuesto_trasladado') return;
    copia[index] = {
      ...copia[index],
      tasa_o_cuota: typeof copia[index].tasa_o_cuota === 'number' ? copia[index].tasa_o_cuota : 0.16,
      _ivaModo: 'auto',
    };
    const resultado = recalcularIvasAutomaticos(copia);
    setPartidas(resultado);
    recalcularTotalPartidas(resultado);
  };

  const proveedorSeleccionadoEsAcero = useMemo(() => {
    if (!formFactura.proveedor_id) return false;
    const prov = proveedores.find((pr) => pr.id === formFactura.proveedor_id);
    return Boolean((prov as any)?.es_acero);
  }, [formFactura.proveedor_id, proveedores]);

  const hayConceptoAceroSinPeso = useMemo(() => {
    if (!proveedorSeleccionadoEsAcero) return false;
    return partidas.some(
      (p) => p.tipo === 'concepto' && esUnidadConceptoAceroPorRevisar(p.clave_unidad)
    );
  }, [proveedorSeleccionadoEsAcero, partidas]);

  const aplicarCalculadoraKilos = (
    index: number,
    campo: '_piezas' | '_kgPorPieza',
    valor: string,
    claveForzada?: string | null
  ) => {
    const copia = [...partidas];
    const actual = { ...copia[index], [campo]: valor };
    const clave = normalizarClaveUnidadSat(claveForzada !== undefined ? claveForzada : actual.clave_unidad);
    const piezas = Number(actual._piezas);
    const kgPorPieza = Number(actual._kgPorPieza);
    let cambioCantidad = false;
    if (
      (clave === 'KGM' || clave === 'TNE') &&
      Number.isFinite(piezas) &&
      piezas > 0 &&
      Number.isFinite(kgPorPieza) &&
      kgPorPieza > 0
    ) {
      const kilosTotales = piezas * kgPorPieza;
      const nuevaCant =
        clave === 'TNE'
          ? Math.round((kilosTotales / 1000) * 10000) / 10000
          : Math.round(kilosTotales * 10000) / 10000;
      actual.cantidad = nuevaCant;
      const pu = Number(actual.precio_unitario) || 0;
      actual.importe = Math.round(nuevaCant * pu * 100) / 100;
      cambioCantidad = true;

      const etiquetaCalc = `(${actual._piezas.trim()} pzas × ${actual._kgPorPieza.trim()} kg)`;
      const descActual = String(actual.descripcion || '').trim();
      const patronPrevio = /\s*\([^)]*pzas\s*[×x]\s*[^)]*kg\)\s*$/i;
      if (patronPrevio.test(descActual)) {
        actual.descripcion = descActual.replace(patronPrevio, ` ${etiquetaCalc}`).trim();
      } else if (!descActual.toLowerCase().includes(etiquetaCalc.toLowerCase())) {
        actual.descripcion = descActual ? `${descActual} ${etiquetaCalc}` : etiquetaCalc;
      }
    }
    copia[index] = actual;
    const resultado = cambioCantidad && !esFacturaXmlEditando ? recalcularIvasAutomaticos(copia) : copia;
    setPartidas(resultado);
    if (cambioCantidad) {
      recalcularTotalPartidas(resultado);
    }
  };

  const eliminarPartida = (index: number) => {
    const copia = partidas.filter((_, i) => i !== index);
    const resultado = esFacturaXmlEditando ? copia : recalcularIvasAutomaticos(copia);
    setPartidas(resultado);
    recalcularTotalPartidas(resultado);
  };

  const abrirNuevaFactura = (tipoDocumento: 'factura' | 'nota_remision' = 'factura') => {
    const emision = fechaLocalISO();
    const vencimiento = handleEmisionOrDiasChange(emision, 30);
    setFacturaEditando(null);
    setPartidas([]);
    setFormFactura({
      proveedor_id: proveedorFiltro && proveedorFiltro !== 'todos' ? proveedorFiltro : (proveedores[0]?.id || ''),
      sucursal: '',
      folio: '',
      nota: '',
      tipo_documento: tipoDocumento,
      fecha_emision: emision,
      dias_credito: 30,
      fecha_vencimiento: vencimiento,
      moneda: 'MXN',
      importe: '',
      tipo_cambio_emision: '',
      concepto: '',
    });
    setModalFacturaOpen(true);
  };

  const abrirEditarFactura = async (f: any) => {
    setFacturaEditando(f);
    setPartidas([]);
    setFormFactura({
      proveedor_id: f.proveedor_id,
      sucursal: f.sucursal || '',
      folio: f.folio || '',
      nota: f.nota || '',
      tipo_documento: f.tipo_documento === 'nota_remision' ? 'nota_remision' : 'factura',
      fecha_emision: f.fecha_emision || '',
      dias_credito: f.dias_credito ?? 30,
      fecha_vencimiento: f.fecha_vencimiento || '',
      moneda: f.moneda || 'MXN',
      importe: String(f.importe || ''),
      tipo_cambio_emision: f.tipo_cambio_emision ? String(f.tipo_cambio_emision) : '',
      concepto: f.concepto || '',
    });
    setModalFacturaOpen(true);

    if (getAuthToken) {
      try {
        const token = await getAuthToken();
        const res = await fetch(`${BASE_URL}/cxp/facturas/${f.id}/partidas`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.partidas && data.partidas.length > 0) {
            const esXml = Boolean(f.uuid_fiscal);
            setPartidas(
              data.partidas.map((p: any) => ({
                ...p,
                clave_unidad: tipoPartidaLlevaUnidad(p.tipo)
                  ? normalizarClaveUnidadSat(p.clave_unidad)
                  : null,
                clave_sat: p.clave_sat ?? null,
                _otraUnidad: false,
                ...(p.tipo === 'impuesto_trasladado'
                  ? { _ivaModo: determinarModoIvaAlAbrir(p, data.partidas, esXml) }
                  : {}),
              }))
            );
          }
        }
      } catch (e) {
        console.error('Error cargando partidas:', e);
      }
    }
  };

  const handleSubmitFactura = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formFactura.proveedor_id) {
      toast.error('Debe seleccionar un proveedor');
      return;
    }
    if (!formFactura.folio.trim()) {
      toast.error('El folio de la factura es obligatorio');
      return;
    }
    const impNum = parseFloat(formFactura.importe);
    if (isNaN(impNum) || impNum <= 0) {
      toast.error('El importe debe ser mayor a 0');
      return;
    }

    const payloadEnvio: any = {
      ...formFactura,
      importe: impNum,
      dias_credito: Number(formFactura.dias_credito),
      tipo_cambio_emision: formFactura.tipo_cambio_emision ? parseFloat(formFactura.tipo_cambio_emision) : null,
    };
    if (facturaEditando?.tipo_documento === 'respaldo_nota') {
      delete payloadEnvio.tipo_documento;
    }

    if (partidas.length > 0) {
      for (const p of partidas) {
        if (tipoPartidaLlevaUnidad(p.tipo)) {
          const claveNorm = normalizarClaveUnidadSat(p.clave_unidad);
          if (p._otraUnidad && (!claveNorm || claveNorm.length < 2 || !esClaveUnidadSatValida(claveNorm))) {
            toast.error('La clave SAT personalizada debe tener 2 o 3 caracteres alfanuméricos (ej. LBR, GRM)');
            return;
          }
          if (claveNorm && !esClaveUnidadSatValida(claveNorm)) {
            toast.error('La unidad debe ser una clave SAT válida (ej. H87, KGM, MTR)');
            return;
          }
        }
      }

      payloadEnvio.partidas = partidas.map(({ _otraUnidad, _piezas, _kgPorPieza, _ivaModo, ...p }) => ({
        ...p,
        clave_unidad: tipoPartidaLlevaUnidad(p.tipo)
          ? normalizarClaveUnidadSat(p.clave_unidad)
          : null,
        clave_sat: p.clave_sat ?? null,
      }));
      let subtotal = 0;
      let traslados = 0;
      let retenciones = 0;
      let descuentos = 0;
      for (const p of partidas) {
        const imp = parseFloat(p.importe as any) || 0;
        if (p.tipo === 'concepto') subtotal += imp;
        else if (p.tipo === 'impuesto_trasladado') traslados += imp;
        else if (p.tipo === 'retencion') retenciones += imp;
        else if (p.tipo === 'descuento') descuentos += imp;
      }
      payloadEnvio.subtotal = Math.round(subtotal * 100) / 100;
      payloadEnvio.impuestos_trasladados = Math.round(traslados * 100) / 100;
      payloadEnvio.impuestos_retenidos = Math.round(retenciones * 100) / 100;
      payloadEnvio.descuento = Math.round(descuentos * 100) / 100;
    }

    try {
      setGuardandoFactura(true);
      if (facturaEditando) {
        await onActualizarFactura(facturaEditando.id, payloadEnvio);
      } else {
        await onCrearFactura(payloadEnvio);
      }
      setModalFacturaOpen(false);
    } catch (err: any) {
      if (err?.codigo === 'posible_factura_duplicada' && Array.isArray(err?.coincidencias)) {
        // D2: Reenviar exactamente payloadEnvio completo (con subtotal, impuestos y descuento) + confirmo_duplicado
        setDuplicadoPendiente({
          payload: construirPayloadConfirmarDuplicado(payloadEnvio),
          mensaje: err.message,
          coincidencias: err.coincidencias,
        });
      } else {
        toast.error('Error al guardar factura', { description: err.message });
      }
    } finally {
      setGuardandoFactura(false);
    }
  };

  const handleConfirmarGuardarDuplicado = async () => {
    if (!duplicadoPendiente || guardandoFactura) return;
    setGuardandoFactura(true);
    try {
      await onCrearFactura(duplicadoPendiente.payload);
      setDuplicadoPendiente(null);
      setModalFacturaOpen(false);
    } catch (err: any) {
      toast.error('Error al guardar factura', { description: err.message });
    } finally {
      setGuardandoFactura(false);
    }
  };

  const abrirRegistrarPago = async (f: any) => {
    setFacturaPago(f);
    setModoPago('completo');
    setPartidasParaPago([]);
    setFormPago({
      fecha_pago: fechaLocalISO(),
      monto: String(f.saldo || ''),
      tipo_cambio: f.moneda === 'USD' && tipoCambioActual ? String(tipoCambioActual) : '',
      metodo_pago: 'Transferencia',
      referencia: '',
      recibido_por: '',
      complemento_pago: '',
      notas: '',
    });
    setModalPagoOpen(true);

    // Cargar partidas de la factura para ofrecer pago por partida si existen
    setCargandoPartidasModal(true);
    try {
      let parts = partidasCargadas[f.id];
      if (!parts && getAuthToken) {
        const token = await getAuthToken();
        const res = await fetch(`${BASE_URL}/cxp/facturas/${f.id}/partidas`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          parts = data.partidas || [];
          setPartidasCargadas((prev) => ({ ...prev, [f.id]: parts }));
        }
      }

      if (parts && parts.length > 0) {
        // Filtrar conceptos y otros cargos con saldo > 0
        const pagables = parts
          .filter((p: any) => p.tipo === 'concepto' || p.tipo === 'otro_cargo')
          .map((p: any) => {
            const aPagar = typeof p.importe_a_pagar === 'number' ? p.importe_a_pagar : (Number(p.importe) || 0);
            const saldoItem = typeof p.saldo === 'number' ? p.saldo : aPagar;
            return {
              partida_id: p.partida_id || p.id,
              descripcion: p.descripcion,
              cantidad: p.cantidad,
              precio_unitario: p.precio_unitario,
              importe_a_pagar: aPagar,
              saldo: Math.round(saldoItem * 100) / 100,
              seleccionada: false,
              montoAbono: '',
            };
          })
          .filter((p: any) => p.saldo > 0);
        setPartidasParaPago(pagables);
      }
    } catch (err) {
      console.error('Error cargando partidas para pago:', err);
    } finally {
      setCargandoPartidasModal(false);
    }
  };

  const toggleSeleccionPartidaPago = (partidaId: string) => {
    setPartidasParaPago((prev) => {
      const next = prev.map((item) => {
        if (item.partida_id === partidaId) {
          const nuevaSel = !item.seleccionada;
          return {
            ...item,
            seleccionada: nuevaSel,
            montoAbono: nuevaSel ? item.saldo.toFixed(2) : '',
          };
        }
        return item;
      });
      const total = next
        .filter((p) => p.seleccionada)
        .reduce((sum, p) => sum + (parseFloat(p.montoAbono) || 0), 0);
      setFormPago((fp) => ({ ...fp, monto: total > 0 ? total.toFixed(2) : '' }));
      return next;
    });
  };

  const cambiarMontoPartidaPago = (partidaId: string, valorStr: string) => {
    setPartidasParaPago((prev) => {
      const next = prev.map((item) => {
        if (item.partida_id === partidaId) {
          return {
            ...item,
            montoAbono: valorStr,
          };
        }
        return item;
      });
      const total = next
        .filter((p) => p.seleccionada)
        .reduce((sum, p) => sum + (parseFloat(p.montoAbono) || 0), 0);
      setFormPago((fp) => ({ ...fp, monto: total > 0 ? total.toFixed(2) : '' }));
      return next;
    });
  };

  const handleSubmitPago = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facturaPago) return;

    if (modoPago === 'partidas') {
      const seleccionadas = partidasParaPago.filter((p) => p.seleccionada);
      if (seleccionadas.length === 0) {
        toast.error('Selecciona al menos una partida para abonar');
        return;
      }

      for (const p of seleccionadas) {
        const mAbono = parseFloat(p.montoAbono);
        if (isNaN(mAbono) || mAbono <= 0) {
          toast.error(`El monto para "${p.descripcion}" debe ser mayor a 0`);
          return;
        }
        if (mAbono > p.saldo + 0.001) {
          toast.error(`El abono para "${p.descripcion}" ($${mAbono.toFixed(2)}) excede su saldo pendiente ($${p.saldo.toFixed(2)})`);
          return;
        }
      }

      const totalCalculado = Math.round(
        seleccionadas.reduce((sum, p) => sum + (parseFloat(p.montoAbono) || 0), 0) * 100
      ) / 100;

      if (totalCalculado <= 0) {
        toast.error('El monto total a pagar debe ser mayor a 0');
        return;
      }
      if (totalCalculado > facturaPago.saldo + 0.001) {
        toast.error(`La suma asignada ($${totalCalculado.toFixed(2)}) excede el saldo restante de la factura ($${facturaPago.saldo.toFixed(2)})`);
        return;
      }

      if (facturaPago.moneda === 'USD') {
        const tcNum = parseFloat(formPago.tipo_cambio);
        if (isNaN(tcNum) || tcNum <= 0) {
          toast.error('El tipo de cambio del pago en USD es obligatorio y debe ser mayor a 0');
          return;
        }
      }

      const validacion = validarYConstruirPayloadPagoFactura({
        fecha_pago: formPago.fecha_pago,
        monto: totalCalculado,
        tipo_cambio: facturaPago.moneda === 'USD' ? parseFloat(formPago.tipo_cambio) : null,
        metodo_pago: formPago.metodo_pago,
        referencia: formPago.referencia,
        recibido_por: formPago.recibido_por,
        complemento_pago: formPago.complemento_pago,
        notas: formPago.notas,
        asignaciones: seleccionadas.map((p) => ({
          partida_id: p.partida_id,
          monto: Math.round((parseFloat(p.montoAbono) || 0) * 100) / 100,
        })),
      });
      if (!validacion.ok) {
        toast.error(validacion.error);
        return;
      }

      try {
        setGuardandoPago(true);
        await onRegistrarPago(facturaPago.id, validacion.payload);
        toast.success('Pago registrado con éxito');
        setPartidasCargadas((prev) => {
          const c = { ...prev };
          delete c[facturaPago.id];
          return c;
        });
        cerrarModalPago();
        if (onRecargarFacturas) onRecargarFacturas();
      } catch (err: any) {
        toast.error('Error al registrar pago', { description: err.message });
      } finally {
        setGuardandoPago(false);
      }
    } else {
      // Modo factura completa / abono libre
      const montoNum = parseFloat(formPago.monto);
      if (isNaN(montoNum) || montoNum <= 0) {
        toast.error('El monto a pagar debe ser mayor a 0');
        return;
      }
      if (montoNum > facturaPago.saldo) {
        toast.error(`El monto ($${montoNum}) excede el saldo restante ($${facturaPago.saldo})`);
        return;
      }
      if (facturaPago.moneda === 'USD') {
        const tcNum = parseFloat(formPago.tipo_cambio);
        if (isNaN(tcNum) || tcNum <= 0) {
          toast.error('El tipo de cambio del pago en USD es obligatorio y debe ser mayor a 0');
          return;
        }
      }

      const validacion = validarYConstruirPayloadPagoFactura({
        fecha_pago: formPago.fecha_pago,
        monto: montoNum,
        tipo_cambio: facturaPago.moneda === 'USD' ? parseFloat(formPago.tipo_cambio) : null,
        metodo_pago: formPago.metodo_pago,
        referencia: formPago.referencia,
        recibido_por: formPago.recibido_por,
        complemento_pago: formPago.complemento_pago,
        notas: formPago.notas,
      });
      if (!validacion.ok) {
        toast.error(validacion.error);
        return;
      }

      try {
        setGuardandoPago(true);
        await onRegistrarPago(facturaPago.id, validacion.payload);
        toast.success('Pago registrado con éxito');
        setPartidasCargadas((prev) => {
          const c = { ...prev };
          delete c[facturaPago.id];
          return c;
        });
        cerrarModalPago();
        if (onRecargarFacturas) onRecargarFacturas();
      } catch (err: any) {
        toast.error('Error al registrar pago', { description: err.message });
      } finally {
        setGuardandoPago(false);
      }
    }
  };

  const abrirAnularPago = (p: any) => {
    setPagoAnulando(p);
    setMotivoAnular('');
    setModalAnularOpen(true);
  };

  const handleConfirmarAnular = async () => {
    if (!pagoAnulando) return;
    if (!motivoAnular.trim()) {
      toast.error('Debe indicar el motivo de anulación');
      return;
    }
    try {
      setAnulando(true);
      await onAnularPago(pagoAnulando.id, motivoAnular.trim());
      toast.success('Pago anulado con éxito. El saldo fue restaurado.');
      setModalAnularOpen(false);
    } catch (err: any) {
      toast.error('Error al anular pago', { description: err.message });
    } finally {
      setAnulando(false);
    }
  };

  const handleCancelarFacturaConfirm = async (f: any) => {
    const conf = confirm(`¿Está seguro de cancelar la factura ${f.folio}? Esta acción no se puede deshacer.`);
    if (!conf) return;
    try {
      await onCancelarFactura(f.id);
      toast.success(`Factura ${f.folio} cancelada`);
    } catch (err: any) {
      toast.error('Error al cancelar factura', { description: err.message });
    }
  };

  const totalRegistros = typeof totalFacturas === 'number' ? totalFacturas : facturasFiltradas.length;
  const rangoInicio = totalRegistros === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangoFin = totalRegistros === 0 ? 0 : Math.min(page * pageSize, totalRegistros);
  const proveedoresActivos = useMemo(
    () => proveedores.filter((p) => p.activo !== false),
    [proveedores]
  );

  return (
    <div className="space-y-4">
      {/* Barra de Filtros y Botón Nueva Factura */}
      <Card className="bg-card border-border/50">
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {/* Buscador */}
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="text"
                  placeholder="Buscar folio, proveedor, concepto..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  className="pl-8 text-xs h-9 bg-background"
                />
              </div>

              {/* Filtro Proveedor */}
              <Select value={proveedorFiltro} onValueChange={onCambiarProveedorFiltro}>
                <SelectTrigger className="w-[180px] text-xs h-9 bg-background">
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

              {/* Filtro Estado */}
              <Select value={estadoFiltro} onValueChange={setEstadoFiltro}>
                <SelectTrigger className="w-[130px] text-xs h-9 bg-background">
                  <SelectValue placeholder="Estado" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todos los estados</SelectItem>
                  <SelectItem value="abierta">Abiertas</SelectItem>
                  <SelectItem value="vencida">Vencidas</SelectItem>
                  <SelectItem value="pagada">Pagadas</SelectItem>
                  <SelectItem value="cancelada">Canceladas</SelectItem>
                </SelectContent>
              </Select>

              {/* Filtro Moneda */}
              <Select value={monedaFiltro} onValueChange={setMonedaFiltro}>
                <SelectTrigger className="w-[110px] text-xs h-9 bg-background">
                  <SelectValue placeholder="Moneda" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Moneda: Todas</SelectItem>
                  <SelectItem value="MXN">Solo MXN</SelectItem>
                  <SelectItem value="USD">Solo USD</SelectItem>
                </SelectContent>
              </Select>

              {/* Checkbox Solo Vencidas */}
              <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer select-none px-2 py-1 rounded border border-border/50 bg-background hover:bg-muted">
                <input
                  type="checkbox"
                  checked={soloVencidas}
                  onChange={(e) => setSoloVencidas(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary w-3.5 h-3.5"
                />
                <span className="text-destructive font-medium">Solo vencidas</span>
              </label>

              {/* Ordenamiento */}
              {onCambiarOrden && (
                <Select value={orden} onValueChange={(v) => onCambiarOrden(v as 'recientes' | 'vencimiento')}>
                  <SelectTrigger className="w-[175px] text-xs h-9 bg-background">
                    <SelectValue placeholder="Ordenar por" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="recientes">Más recientes primero</SelectItem>
                    <SelectItem value="vencimiento">Por vencimiento</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>

            <div className="flex items-center gap-2">
              {getAuthToken && onRecargarFacturas && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalCfdiOpen(true)}
                  className="h-9 text-xs gap-1.5 border-primary/50 text-primary hover:bg-primary/10 shrink-0"
                >
                  <FileCode className="w-4 h-4" />
                  Importar XML (CFDI)
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => abrirNuevaFactura('nota_remision')}
                className="h-9 text-xs gap-1.5 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Nueva Nota de remisión
              </Button>
              <Button
                type="button"
                onClick={() => abrirNuevaFactura('factura')}
                className="h-9 text-xs gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Nueva Factura
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabla de Facturas */}
      <Card className="bg-card border-border/50 overflow-hidden">
        <CardHeader className="py-3 px-4 border-b border-border/50 bg-muted/20">
          <CardTitle className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex flex-wrap items-center justify-between gap-2">
            <span>
              {totalRegistros > 0
                ? `Mostrando ${rangoInicio}-${rangoFin} de ${totalRegistros} facturas`
                : 'Listado de Facturas (0)'}
            </span>
            <div className="flex items-center gap-3">
              {tipoCambioActual && (
                <span className="text-[11px] font-mono text-muted-foreground font-normal">
                  TC Revaluación: ${tipoCambioActual.toFixed(4)}
                </span>
              )}
              {onCambiarPage && totalPages > 1 && (
                <div className="flex items-center gap-1.5 normal-case">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={page <= 1 || cargando}
                    onClick={() => onCambiarPage(Math.max(1, page - 1))}
                  >
                    Anterior
                  </Button>
                  <span className="text-xs font-mono text-foreground px-1">
                    {page} / {totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={page >= totalPages || cargando}
                    onClick={() => onCambiarPage(Math.min(totalPages, page + 1))}
                  >
                    Siguiente
                  </Button>
                </div>
              )}
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-muted-foreground font-medium">
                  <th className="py-2.5 px-3 w-8"></th>
                  <th className="py-2.5 px-3">Folio / Sucursal</th>
                  <th className="py-2.5 px-3">Proveedor</th>
                  <th className="py-2.5 px-3">Emisión / Vence</th>
                  <th className="py-2.5 px-3 text-center">Atraso</th>
                  <th className="py-2.5 px-3 text-right">Importe</th>
                  <th className="py-2.5 px-3 text-right">Pagado</th>
                  <th className="py-2.5 px-3 text-right">Saldo</th>
                  <th className="py-2.5 px-3 text-right">Saldo MXN</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {cargando ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-muted-foreground">
                      Cargando facturas...
                    </td>
                  </tr>
                ) : facturasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-muted-foreground">
                      No se encontraron facturas con los filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  facturasFiltradas.map((f) => {
                    const esExpandida = !!expandidas[f.id];
                    const pagos = f.pagos || [];
                    const tienePagosActivos = pagos.some((p: any) => !p.anulado);
                    const saldoMXN = f.moneda === 'USD'
                      ? (tipoCambioActual ? f.saldo * tipoCambioActual : null)
                      : f.saldo;

                    let badgeEstadoClass = 'bg-muted text-muted-foreground border-border';
                    if (f.estado === 'cancelada') {
                      badgeEstadoClass = 'bg-destructive/10 text-destructive border-destructive/30';
                    } else if (f.estado_calculado === 'pagada') {
                      badgeEstadoClass = 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30';
                    } else if (f.estado_calculado === 'vencida') {
                      badgeEstadoClass = 'bg-destructive/10 text-destructive border-destructive/30 font-semibold';
                    } else {
                      badgeEstadoClass = 'bg-primary/10 text-primary border-primary/30';
                    }

                    const esRecienCreada = !!facturaRecienCreadaId && f.id === facturaRecienCreadaId;
                    return (
                      <React.Fragment key={f.id}>
                        <tr className={`hover:bg-muted/20 transition-colors ${esRecienCreada ? 'bg-primary/10 ring-1 ring-inset ring-primary/40' : esExpandida ? 'bg-muted/10' : ''}`}>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={() => toggleExpand(f.id)}
                              className="p-1 text-muted-foreground hover:text-foreground rounded"
                              title="Ver partidas y pagos"
                            >
                              {esExpandida ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-foreground flex flex-wrap items-center gap-1.5 font-mono">
                              <span>{f.folio}</span>
                              <span className="text-[10px] px-1 py-0.2 rounded bg-muted text-muted-foreground font-normal">
                                {f.moneda}
                              </span>
                              {f.tipo_documento === 'nota_remision' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-sans font-medium">
                                  Nota de remisión
                                </span>
                              )}
                              {f.tipo_documento === 'respaldo_nota' && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border font-sans font-medium">
                                  Respaldo
                                </span>
                              )}
                            </div>
                            {f.sucursal && (
                              <div className="text-[11px] text-muted-foreground">{f.sucursal}</div>
                            )}
                            {f.concepto && (
                              <div className="text-[11px] text-muted-foreground truncate max-w-xs">{f.concepto}</div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-foreground">{f.proveedor?.nombre || 'N/A'}</div>
                            {f.proveedor?.razon_social && f.proveedor.razon_social !== f.proveedor.nombre && (
                              <div className="text-[10px] text-muted-foreground truncate max-w-xs">{f.proveedor.razon_social}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px]">
                            <div>Emi: {f.fecha_emision}</div>
                            <div className="text-muted-foreground">Ven: {f.fecha_vencimiento}</div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            {f.estado !== 'cancelada' && f.saldo > 0 ? (
                              f.dias_atraso > 0 ? (
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                  f.dias_atraso > 60
                                    ? 'bg-destructive/10 text-destructive'
                                    : 'bg-amber-500/10 text-amber-600'
                                }`}>
                                  +{f.dias_atraso}d
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono text-muted-foreground bg-muted">
                                  {f.dias_atraso === 0 ? 'Hoy' : `${Math.abs(f.dias_atraso)}d`}
                                </span>
                              )
                            ) : (
                              <span className="text-muted-foreground">--</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-medium text-foreground">
                            {formatearMonedaDe(f.importe, f.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-muted-foreground">
                            {f.pagado > 0 ? formatearMonedaDe(f.pagado, f.moneda) : '--'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-foreground">
                            {formatearMonedaDe(f.saldo, f.moneda)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-foreground">
                            {saldoMXN !== null ? (
                              <span>{formatearMonedaDe(saldoMXN, 'MXN')}</span>
                            ) : (
                              <span className="text-amber-600 text-[11px]">Falta TC</span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border uppercase tracking-wider ${badgeEstadoClass}`}>
                              {f.estado_calculado || f.estado}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {f.estado !== 'cancelada' && f.saldo > 0 && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => abrirRegistrarPago(f)}
                                  className="h-7 px-2 text-xs text-primary border-primary/30 hover:bg-primary/10 gap-1"
                                >
                                  <DollarSign className="w-3 h-3" />
                                  Pagar
                                </Button>
                              )}
                              {f.estado !== 'cancelada' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setFacturaAceroModal({ id: f.id, folio: f.folio })}
                                  className="h-7 px-2 text-xs gap-1"
                                  title="Actualizar precios de acero desde esta factura"
                                >
                                  <Sparkles className="w-3 h-3" />
                                  Acero
                                </Button>
                              )}
                              {f.estado !== 'cancelada' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setFacturaAlmacenModal({ id: f.id, folio: f.folio })}
                                  className="h-7 px-2 text-xs gap-1"
                                  title="Recibir factura en almacén"
                                >
                                  <PackageCheck className="w-3 h-3" />
                                  Almacén
                                </Button>
                              )}
                              {f.estado !== 'cancelada' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => abrirEditarFactura(f)}
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                  title="Editar factura"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {f.estado !== 'cancelada' && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleCancelarFacturaConfirm(f)}
                                  className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                  title="Cancelar factura"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {/* Fila expandible con partidas y pagos */}
                        {esExpandida && (
                          <tr className="bg-muted/15 border-b border-border/40">
                            <td colSpan={11} className="py-3 px-8 space-y-4">
                              {/* 1. Detalle de Partidas (T4a) */}
                              <div className="space-y-2">
                                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                                  <span className="flex items-center gap-1.5">
                                    <Layers className="h-3.5 w-3.5 text-primary" />
                                    Partidas y Desglose de Factura ({partidasCargadas[f.id]?.length || 0})
                                  </span>
                                  {f.uuid_fiscal && (
                                    <span className="text-[10px] font-mono text-muted-foreground font-normal">
                                      UUID: {f.uuid_fiscal}
                                    </span>
                                  )}
                                </div>
                                {cargandoPartidas[f.id] ? (
                                  <div className="p-3 text-xs text-muted-foreground text-center">Cargando partidas...</div>
                                ) : partidasCargadas[f.id] && partidasCargadas[f.id].length > 0 ? (
                                  <div className="rounded border border-border/50 bg-card overflow-hidden">
                                    <table className="w-full text-left text-[11px]">
                                      <thead>
                                        <tr className="bg-muted/30 border-b border-border/50 text-muted-foreground">
                                          <th className="py-1.5 px-2.5">Tipo</th>
                                          <th className="py-1.5 px-2.5">Descripción</th>
                                          <th className="py-1.5 px-2 text-center">Cant.</th>
                                          <th className="py-1.5 px-2.5 text-right">P. Unitario</th>
                                          <th className="py-1.5 px-2.5 text-right">Importe</th>
                                          <th className="py-1.5 px-2.5 text-right font-semibold text-foreground">A Pagar</th>
                                          <th className="py-1.5 px-2.5 text-right">Pagado</th>
                                          <th className="py-1.5 px-2.5 text-right font-bold text-foreground">Saldo</th>
                                          <th className="py-1.5 px-2 text-center">Estado</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-border/40 font-mono">
                                        {partidasCargadas[f.id].map((part: any, pIdx: number) => {
                                          const esConcepto = part.tipo === 'concepto' || part.tipo === 'otro_cargo';
                                          const aPagar = esConcepto ? (typeof part.importe_a_pagar === 'number' ? part.importe_a_pagar : Number(part.importe)) : 0;
                                          const pagado = typeof part.pagado === 'number' ? part.pagado : 0;
                                          const saldo = esConcepto ? (typeof part.saldo === 'number' ? part.saldo : aPagar) : 0;
                                          const estado = part.estado || (esConcepto ? (saldo <= 0 ? 'Liquidada' : pagado > 0 ? 'Parcial' : 'Pendiente') : 'Prorrateado');

                                          let badgePartida = 'bg-muted text-muted-foreground border-border/40';
                                          if (estado === 'Liquidada') {
                                            badgePartida = 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30';
                                          } else if (estado === 'Parcial') {
                                            badgePartida = 'bg-amber-500/10 text-amber-600 border-amber-500/30';
                                          } else if (estado === 'Pendiente') {
                                            badgePartida = 'bg-primary/10 text-primary border-primary/30';
                                          }

                                          return (
                                            <tr key={pIdx}>
                                              <td className="py-1.5 px-2.5 font-sans">
                                                <span className="capitalize px-1.5 py-0.5 rounded text-[10px] bg-muted font-medium">
                                                  {part.tipo.replace('_', ' ')}
                                                </span>
                                              </td>
                                              <td className="py-1.5 px-2.5 font-sans text-foreground">
                                                {part.descripcion}
                                              </td>
                                              <td className="py-1.5 px-2 text-center whitespace-nowrap">
                                                <span>{part.cantidad}</span>{' '}
                                                <span className="font-sans text-muted-foreground">
                                                  {etiquetaUnidadSat(part.clave_unidad)}
                                                </span>
                                              </td>
                                              <td className="py-1.5 px-2.5 text-right">{formatearMonedaDe(part.precio_unitario, f.moneda)}</td>
                                              <td className="py-1.5 px-2.5 text-right text-muted-foreground">
                                                {formatearMonedaDe(part.importe, f.moneda)}
                                              </td>
                                              <td className="py-1.5 px-2.5 text-right font-semibold text-foreground">
                                                {esConcepto ? formatearMonedaDe(aPagar, f.moneda) : '--'}
                                              </td>
                                              <td className="py-1.5 px-2.5 text-right text-muted-foreground">
                                                {esConcepto && pagado > 0 ? formatearMonedaDe(pagado, f.moneda) : '--'}
                                              </td>
                                              <td className="py-1.5 px-2.5 text-right font-bold text-foreground">
                                                {esConcepto ? formatearMonedaDe(saldo, f.moneda) : '--'}
                                              </td>
                                              <td className="py-1.5 px-2 text-center">
                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-medium border ${badgePartida}`}>
                                                  {estado}
                                                </span>
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                ) : (
                                  <div className="p-2.5 rounded border border-border/40 bg-card text-[11px] text-muted-foreground italic">
                                    Factura sin partidas desglosadas (importe registrado a nivel general).
                                  </div>
                                )}
                              </div>

                              {/* 2. Historial de Pagos */}
                              <div className="space-y-2">
                                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                                  <span>Historial de Pagos de la Factura ({pagos.length})</span>
                                  {f.moneda === 'USD' && (
                                    <span className="text-[10px] text-muted-foreground font-normal">
                                      Los pagos en USD registran el tipo de cambio del momento del pago
                                    </span>
                                  )}
                                </div>
                                <div className="rounded border border-border/50 bg-card overflow-hidden">
                                  <table className="w-full text-left text-[11px]">
                                    <thead>
                                      <tr className="bg-muted/30 border-b border-border/50 text-muted-foreground">
                                        <th className="py-1.5 px-3">Fecha de Pago</th>
                                        <th className="py-1.5 px-3 text-right">Monto</th>
                                        {f.moneda === 'USD' && <th className="py-1.5 px-3 text-right">TC Pago</th>}
                                        {f.moneda === 'USD' && <th className="py-1.5 px-3 text-right">Equivalente MXN</th>}
                                        <th className="py-1.5 px-3">Método</th>
                                        <th className="py-1.5 px-3">Referencia</th>
                                        <th className="py-1.5 px-3">Complemento (REP)</th>
                                        <th className="py-1.5 px-3 text-center">Estado</th>
                                        <th className="py-1.5 px-3 text-right">Acción</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/40 font-mono">
                                      {pagos.map((p: any) => (
                                        <tr key={p.id} className={p.anulado ? 'opacity-50 line-through bg-destructive/5' : ''}>
                                          <td className="py-1.5 px-3">{p.fecha_pago}</td>
                                          <td className="py-1.5 px-3 text-right font-bold">
                                            {formatearMonedaDe(p.monto, f.moneda)}
                                          </td>
                                          {f.moneda === 'USD' && (
                                            <td className="py-1.5 px-3 text-right">
                                              {p.tipo_cambio ? `$${Number(p.tipo_cambio).toFixed(4)}` : '--'}
                                            </td>
                                          )}
                                          {f.moneda === 'USD' && (
                                            <td className="py-1.5 px-3 text-right text-muted-foreground">
                                              {p.tipo_cambio ? formatearMonedaDe(p.monto * p.tipo_cambio, 'MXN') : '--'}
                                            </td>
                                          )}
                                          <td className="py-1.5 px-3 font-sans">{p.metodo_pago}</td>
                                          <td className="py-1.5 px-3">
                                            <div>{p.referencia || '--'}</div>
                                            {p.recibido_por && (
                                              <div className="text-[10px] font-sans text-muted-foreground">
                                                Recibió: <span className="text-foreground font-medium">{p.recibido_por}</span>
                                              </div>
                                            )}
                                            {p.asignaciones && p.asignaciones.length > 0 && (
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {p.asignaciones.map((asig: any, aIdx: number) => (
                                                  <span
                                                    key={aIdx}
                                                    className="inline-flex items-center gap-1 text-[10px] bg-muted/70 border border-border/60 px-1.5 py-0.5 rounded font-mono"
                                                  >
                                                    <span className="font-sans font-medium text-foreground truncate max-w-[150px]">
                                                      {asig.descripcion || 'Partida'}:
                                                    </span>
                                                    <span className="text-primary font-bold">
                                                      {formatearMonedaDe(asig.monto, f.moneda)}
                                                    </span>
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                          </td>
                                          <td className="py-1.5 px-3">{p.complemento_pago || '--'}</td>
                                          <td className="py-1.5 px-3 text-center font-sans">
                                            {p.anulado ? (
                                              <span className="text-[10px] text-destructive bg-destructive/10 px-1.5 py-0.2 rounded" title={p.anulado_motivo}>
                                                Anulado
                                              </span>
                                            ) : (
                                              <span className="text-[10px] text-emerald-600 bg-emerald-500/10 px-1.5 py-0.2 rounded">
                                                Activo
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-1.5 px-3 text-right font-sans">
                                            {!p.anulado && (
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => abrirAnularPago(p)}
                                                className="h-6 px-1.5 text-[10px] text-destructive hover:bg-destructive/10"
                                              >
                                                Anular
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
            </table>
          </div>
        </CardContent>
      </Card>

      {/* DIÁLOGO: NUEVA / EDITAR FACTURA */}
      <Dialog open={modalFacturaOpen} onOpenChange={setModalFacturaOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {facturaEditando
                ? (formFactura.tipo_documento === 'nota_remision' ? 'Editar Nota de remisión' : 'Editar Factura de Proveedor')
                : (formFactura.tipo_documento === 'nota_remision' ? 'Registrar Nota de remisión' : 'Registrar Nueva Factura')}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {facturaEditando
                ? 'Modifique los campos permitidos. Si la factura ya tiene pagos registrados, la moneda y el importe no se pueden cambiar.'
                : 'Capture los datos fiscales y comerciales de la factura emitida por el proveedor.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitFactura} className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Proveedor *</Label>
                <Select
                  value={formFactura.proveedor_id}
                  onValueChange={(val) => setFormFactura({ ...formFactura, proveedor_id: val })}
                  disabled={facturaEditando && facturaEditando.pagos?.some((p: any) => !p.anulado)}
                >
                  <SelectTrigger className="text-xs h-9 bg-background">
                    <SelectValue placeholder="Seleccione proveedor" />
                  </SelectTrigger>
                  <SelectContent>
                    {(facturaEditando ? proveedores : proveedoresActivos).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nombre} {p.razon_social ? `(${p.razon_social})` : ''}{p.activo === false ? ' [Inactivo]' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Tipo de documento</Label>
                <Select
                  value={formFactura.tipo_documento}
                  onValueChange={(v: 'factura' | 'nota_remision') => setFormFactura({ ...formFactura, tipo_documento: v })}
                  disabled={esFacturaXmlEditando || facturaEditando?.tipo_documento === 'respaldo_nota'}
                >
                  <SelectTrigger className="text-xs h-9 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="factura">
                      {facturaEditando?.tipo_documento === 'respaldo_nota'
                        ? 'Respaldo de nota'
                        : esFacturaXmlEditando
                        ? 'Factura CFDI (XML)'
                        : 'Factura sin XML'}
                    </SelectItem>
                    <SelectItem value="nota_remision">Nota de remisión</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Folio de Factura *</Label>
                <Input
                  type="text"
                  required
                  placeholder="Ej. 21644"
                  value={formFactura.folio}
                  onChange={(e) => setFormFactura({ ...formFactura, folio: e.target.value })}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Sucursal (Opcional)</Label>
                <Input
                  type="text"
                  placeholder="Ej. Suc 114"
                  value={formFactura.sucursal}
                  onChange={(e) => setFormFactura({ ...formFactura, sucursal: e.target.value })}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Fecha de Emisión *</Label>
                <Input
                  type="date"
                  required
                  value={formFactura.fecha_emision}
                  onChange={(e) => {
                    const emi = e.target.value;
                    const ven = handleEmisionOrDiasChange(emi, formFactura.dias_credito);
                    setFormFactura({ ...formFactura, fecha_emision: emi, fecha_vencimiento: ven });
                  }}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Días de Crédito *</Label>
                <Input
                  type="number"
                  min="0"
                  required
                  value={formFactura.dias_credito}
                  onChange={(e) => {
                    const dias = parseInt(e.target.value, 10) || 0;
                    const ven = handleEmisionOrDiasChange(formFactura.fecha_emision, dias);
                    setFormFactura({ ...formFactura, dias_credito: dias, fecha_vencimiento: ven });
                  }}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Fecha de Vencimiento *</Label>
                <Input
                  type="date"
                  required
                  value={formFactura.fecha_vencimiento}
                  onChange={(e) => setFormFactura({ ...formFactura, fecha_vencimiento: e.target.value })}
                  className="text-xs h-9 font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Moneda *</Label>
                <Select
                  value={formFactura.moneda}
                  onValueChange={(val: Moneda) => setFormFactura({ ...formFactura, moneda: val })}
                  disabled={facturaEditando && facturaEditando.pagos?.some((p: any) => !p.anulado)}
                >
                  <SelectTrigger className="text-xs h-9 bg-background font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MXN">MXN (Pesos)</SelectItem>
                    <SelectItem value="USD">USD (Dólares)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Importe Total con IVA *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={formFactura.importe}
                  onChange={(e) => setFormFactura({ ...formFactura, importe: e.target.value })}
                  disabled={facturaEditando && facturaEditando.pagos?.some((p: any) => !p.anulado)}
                  className="text-sm h-9 font-mono"
                />
              </div>

              {formFactura.moneda === 'USD' && (
                <div className="space-y-1 col-span-2">
                  <Label className="text-xs">Tipo de Cambio de Emisión (Informativo)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    placeholder="Ej. 19.50"
                    value={formFactura.tipo_cambio_emision}
                    onChange={(e) => setFormFactura({ ...formFactura, tipo_cambio_emision: e.target.value })}
                    className="text-xs h-9 font-mono"
                  />
                </div>
              )}

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Concepto / Materiales</Label>
                <Input
                  type="text"
                  placeholder="Ej. Llantas 11R22.5, Refacciones..."
                  value={formFactura.concepto}
                  onChange={(e) => setFormFactura({ ...formFactura, concepto: e.target.value })}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1 col-span-2">
                <Label className="text-xs">Nota interna</Label>
                <Input
                  type="text"
                  placeholder="Observaciones de almacén o crédito..."
                  value={formFactura.nota}
                  onChange={(e) => setFormFactura({ ...formFactura, nota: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
            </div>

            {/* SECCIÓN DE PARTIDAS (T4a) */}
            <div className="space-y-2.5 border-t border-border pt-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-primary" />
                    Desglose de Partidas y Cargos ({partidas.length})
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    Opcional: Desglosa conceptos, IVA, retenciones y descuentos. El importe total se actualiza en vivo.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => agregarPartida('concepto')}
                    className="h-7 text-[11px] px-2 text-primary border-primary/30"
                  >
                    + Concepto
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => agregarPartida('impuesto_trasladado')}
                    className="h-7 text-[11px] px-2 text-blue-600 dark:text-blue-400 border-blue-500/30"
                  >
                    + IVA 16%
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => agregarPartida('retencion')}
                    className="h-7 text-[11px] px-2 text-red-600 dark:text-red-400 border-red-500/30"
                  >
                    + Retención
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => agregarPartida('descuento')}
                    className="h-7 text-[11px] px-2 text-amber-600 dark:text-amber-400 border-amber-500/30"
                  >
                    + Descuento
                  </Button>
                </div>
              </div>

              {partidas.length > 0 ? (
                <div className="border border-border rounded-lg overflow-hidden max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-muted text-muted-foreground text-[10px] uppercase font-semibold">
                      <tr>
                        <th className="p-2 w-32">Tipo</th>
                        <th className="p-2">Descripción</th>
                        <th className="p-2 text-center w-16">Cant.</th>
                        <th className="p-2 text-left w-36">Unidad</th>
                        <th className="p-2 text-right w-24">P. Unit.</th>
                        <th className="p-2 text-right w-24">Importe</th>
                        <th className="p-2 text-center w-10"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {partidas.map((p, idx) => (
                        <tr key={idx} className="hover:bg-muted/30">
                          <td className="p-1.5">
                            <select
                              value={p.tipo}
                              onChange={(e) => actualizarPartida(idx, 'tipo', e.target.value)}
                              className="text-xs h-7 rounded border border-border bg-background px-1 py-0 w-full"
                            >
                              <option value="concepto">Concepto</option>
                              <option value="impuesto_trasladado">IVA Trasladado</option>
                              <option value="retencion">Retención</option>
                              <option value="descuento">Descuento</option>
                              <option value="otro_cargo">Flete / Otro</option>
                            </select>
                          </td>
                          <td className="p-1.5">
                            <Input
                              type="text"
                              value={p.descripcion}
                              onChange={(e) => actualizarPartida(idx, 'descripcion', e.target.value)}
                              placeholder="Descripción de la partida..."
                              className="text-xs h-7"
                            />
                            {tipoPartidaLlevaUnidad(p.tipo) && (() => {
                              const clavePeso = normalizarClaveUnidadSat(p.clave_unidad);
                              if (clavePeso !== 'KGM' && clavePeso !== 'TNE') return null;
                              return (
                                <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                                  <span className="whitespace-nowrap">Piezas × kg/pza:</span>
                                  <Input
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={p._piezas ?? ''}
                                    onChange={(e) => aplicarCalculadoraKilos(idx, '_piezas', e.target.value)}
                                    placeholder="Pzas"
                                    className="text-[11px] h-6 w-14 px-1.5 text-center font-mono bg-background"
                                    aria-label="Piezas"
                                  />
                                  <span>×</span>
                                  <Input
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={p._kgPorPieza ?? ''}
                                    onChange={(e) => aplicarCalculadoraKilos(idx, '_kgPorPieza', e.target.value)}
                                    placeholder="kg/pza"
                                    className="text-[11px] h-6 w-16 px-1.5 text-center font-mono bg-background"
                                    aria-label="Kg por pieza"
                                  />
                                  {Number(p._piezas) > 0 && Number(p._kgPorPieza) > 0 && (
                                    <span className="font-mono text-foreground">
                                      = {p.cantidad} {clavePeso}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="p-1.5">
                            <Input
                              type="number"
                              step="any"
                              min="0.01"
                              value={p.cantidad}
                              onChange={(e) => actualizarPartida(idx, 'cantidad', e.target.value)}
                              className="text-xs h-7 text-center font-mono"
                            />
                          </td>
                          <td className="p-1.5">
                            {tipoPartidaLlevaUnidad(p.tipo) ? (() => {
                              const claveNorm = normalizarClaveUnidadSat(p.clave_unidad);
                              const esDesconocida = claveNorm !== null && !esUnidadSatConocida(claveNorm);
                              const selectVal = p._otraUnidad ? '__OTRA__' : (claveNorm ?? '');
                              return (
                                <div className="space-y-1">
                                  <select
                                    value={selectVal}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const copia = [...partidas];
                                      if (val === '__OTRA__') {
                                        copia[idx] = {
                                          ...copia[idx],
                                          _otraUnidad: true,
                                          clave_unidad: esDesconocida ? claveNorm : '',
                                        };
                                      } else {
                                        copia[idx] = {
                                          ...copia[idx],
                                          _otraUnidad: false,
                                          clave_unidad: val || null,
                                        };
                                      }
                                      setPartidas(copia);
                                    }}
                                    className="text-xs h-7 rounded border border-border bg-background text-foreground px-1 py-0 w-full"
                                  >
                                    {claveNorm === null && !p._otraUnidad && (
                                      <option value="">Sin unidad</option>
                                    )}
                                    {UNIDADES_SAT.map((u) => (
                                      <option key={u.clave} value={u.clave}>
                                        {u.nombre} ({u.clave})
                                      </option>
                                    ))}
                                    {esDesconocida && !p._otraUnidad && (
                                      <option value={claveNorm}>Otra: {claveNorm}</option>
                                    )}
                                    <option value="__OTRA__">Otra…</option>
                                  </select>
                                  {p._otraUnidad && (
                                    <Input
                                      type="text"
                                      maxLength={3}
                                      value={p.clave_unidad ?? ''}
                                      onChange={(e) => {
                                        const limpia = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
                                        actualizarPartida(idx, 'clave_unidad', limpia);
                                      }}
                                      placeholder="Clave SAT (ej. LBR)"
                                      className="text-xs h-6 font-mono uppercase"
                                    />
                                  )}
                                </div>
                              );
                            })() : p.tipo === 'impuesto_trasladado' ? (() => {
                              const tasaActual =
                                typeof p.tasa_o_cuota === 'number' && Number.isFinite(p.tasa_o_cuota)
                                  ? p.tasa_o_cuota
                                  : 0.16;
                              const esTasaLista = TASAS_IVA_CXP.some((t) => Math.abs(t - tasaActual) < 1e-6);
                              const esAuto = p._ivaModo === 'auto';
                              return (
                                <div className="space-y-1">
                                  <select
                                    aria-label="Tasa de IVA"
                                    value={String(tasaActual)}
                                    onChange={(e) => actualizarPartida(idx, 'tasa_o_cuota', Number(e.target.value))}
                                    className="text-xs h-7 rounded border border-border bg-background text-foreground px-1 py-0 w-full font-mono"
                                  >
                                    <option value="0.16">16%</option>
                                    <option value="0.08">8% (frontera)</option>
                                    <option value="0">0%</option>
                                    {!esTasaLista && (
                                      <option value={String(tasaActual)}>
                                        {Math.round(tasaActual * 10000) / 100}%
                                      </option>
                                    )}
                                  </select>
                                  <div className="flex flex-wrap items-center gap-1">
                                    {esAuto ? (
                                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 font-medium">
                                        Automático
                                      </span>
                                    ) : (
                                      <>
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-medium">
                                          Manual
                                        </span>
                                        {!esFacturaXmlEditando && (
                                          <button
                                            type="button"
                                            onClick={() => activarIvaAutomatico(idx)}
                                            className="text-[10px] text-primary hover:underline font-medium"
                                          >
                                            Calcular solo
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              );
                            })() : (
                              <span className="text-xs text-muted-foreground text-center block">—</span>
                            )}
                          </td>
                          <td className="p-1.5">
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={p.precio_unitario}
                              onChange={(e) => actualizarPartida(idx, 'precio_unitario', e.target.value)}
                              className="text-xs h-7 text-right font-mono"
                            />
                          </td>
                          <td className="p-1.5">
                            <Input
                              type="number"
                              step="0.01"
                              value={p.importe}
                              onChange={(e) => actualizarPartida(idx, 'importe', e.target.value)}
                              className="text-xs h-7 text-right font-mono font-medium"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => eliminarPartida(idx)}
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-muted-foreground border border-dashed border-border/80 rounded-lg bg-muted/10">
                  Sin partidas desglosadas. Puede capturar el importe total directamente arriba o agregar partidas individuales con los botones.
                </div>
              )}

              {hayConceptoAceroSinPeso && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-400"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    Para contar kilos de acero, captura el material en Kilogramo. El flete va en una partida aparte.
                  </span>
                </div>
              )}

              {partidas.length > 0 && diferenciaPartidasImporte > 0.01 && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-1">
                    <div>
                      La suma neta de las partidas (<strong>${sumaPartidas?.toFixed(2)}</strong>) difiere del importe capturado de la factura (<strong>${formFactura.importe}</strong>) por <strong>${diferenciaPartidasImporte.toFixed(2)}</strong>.
                    </div>
                    <div className="text-[11px] opacity-90">
                      Ajusta los importes de las partidas o agrega un renglón de &quot;Flete / Otro&quot; para cuadrar con exactitud.
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormFactura((prev) => ({ ...prev, importe: (sumaPartidas || 0).toFixed(2) }))}
                      className="h-6 px-2 text-[11px] text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 underline font-medium"
                    >
                      Ajustar importe de la factura a ${sumaPartidas?.toFixed(2)}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalFacturaOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={guardandoFactura}
                className="text-xs bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {guardandoFactura ? 'Guardando...' : facturaEditando ? 'Actualizar Factura' : 'Guardar Factura'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO: REGISTRAR PAGO */}
      <Dialog
        open={modalPagoOpen}
        onOpenChange={(open) => {
          if (!open) cerrarModalPago();
          else setModalPagoOpen(true);
        }}
      >
        <DialogContent className={modoPago === 'partidas' && partidasParaPago.length > 0 ? "sm:max-w-xl max-h-[90vh] overflow-y-auto" : "sm:max-w-md"}>
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Registrar Abono / Pago a Factura
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {facturaPago && (
                <span>
                  Factura {facturaPago.folio} ({facturaPago.moneda}) — Saldo actual:{' '}
                  <strong className="font-mono text-foreground font-bold">
                    {formatearMonedaDe(facturaPago.saldo, facturaPago.moneda)}
                  </strong>
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          {partidasParaPago.length > 0 && (
            <div className="flex rounded-md border border-border p-1 bg-muted/40 gap-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setModoPago('completo');
                  setFormPago((fp) => ({ ...fp, monto: String(facturaPago?.saldo || '') }));
                }}
                className={`flex-1 py-1.5 px-2.5 rounded font-medium transition-colors ${
                  modoPago === 'completo'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Toda la factura / Abono libre
              </button>
              <button
                type="button"
                onClick={() => {
                  setModoPago('partidas');
                  const total = partidasParaPago
                    .filter((p) => p.seleccionada)
                    .reduce((sum, p) => sum + (parseFloat(p.montoAbono) || 0), 0);
                  setFormPago((fp) => ({ ...fp, monto: total > 0 ? total.toFixed(2) : '' }));
                }}
                className={`flex-1 py-1.5 px-2.5 rounded font-medium transition-colors ${
                  modoPago === 'partidas'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Pagar por partida ({partidasParaPago.length})
              </button>
            </div>
          )}

          <form onSubmit={handleSubmitPago} className="space-y-3.5 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Fecha del Pago *</Label>
              <Input
                type="date"
                required
                value={formPago.fecha_pago}
                onChange={(e) => setFormPago({ ...formPago, fecha_pago: e.target.value })}
                className="text-xs h-9 font-mono"
              />
            </div>

            {modoPago === 'partidas' && partidasParaPago.length > 0 ? (
              <div className="space-y-2 border border-border rounded-lg p-2.5 bg-muted/15">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Seleccionar partidas a abonar:</span>
                  <span className="text-[11px]">Marca casillas y ajusta el monto</span>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {partidasParaPago.map((part) => (
                    <div
                      key={part.partida_id}
                      className={`flex items-start gap-2.5 p-2 rounded border transition-colors ${
                        part.seleccionada
                          ? 'border-primary/50 bg-primary/5'
                          : 'border-border/60 bg-card hover:bg-muted/30'
                      }`}
                    >
                      <div className="pt-1">
                        <Checkbox
                          checked={part.seleccionada}
                          onCheckedChange={() => toggleSeleccionPartidaPago(part.partida_id)}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-foreground truncate" title={part.descripcion}>
                          {part.descripcion}
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-2 font-mono">
                          <span>A pagar: {formatearMonedaDe(part.importe_a_pagar, facturaPago?.moneda)}</span>
                          <span>•</span>
                          <span className="text-amber-600 dark:text-amber-400 font-bold">
                            Saldo: {formatearMonedaDe(part.saldo, facturaPago?.moneda)}
                          </span>
                        </div>
                      </div>
                      <div className="w-28 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={part.saldo}
                          placeholder="$0.00"
                          disabled={!part.seleccionada}
                          value={part.montoAbono}
                          onChange={(e) => cambiarMontoPartidaPago(part.partida_id, e.target.value)}
                          className="text-xs h-7 text-right font-mono font-bold"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {/* Resumen del total por partidas */}
                <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                  <span className="text-muted-foreground">Total a abonar en partidas:</span>
                  <span className="font-mono font-bold text-sm text-foreground">
                    {formatearMonedaDe(parseFloat(formPago.monto) || 0, facturaPago?.moneda)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">Monto a Pagar ({facturaPago?.moneda}) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={facturaPago?.saldo}
                  required
                  value={formPago.monto}
                  onChange={(e) => setFormPago({ ...formPago, monto: e.target.value })}
                  className="text-sm h-9 font-mono font-bold"
                />
              </div>
            )}

            {facturaPago?.moneda === 'USD' && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-primary">
                  Tipo de Cambio del Pago (USD / MXN) *
                </Label>
                <Input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  required
                  placeholder="Ej. 19.50"
                  value={formPago.tipo_cambio}
                  onChange={(e) => setFormPago({ ...formPago, tipo_cambio: e.target.value })}
                  className="text-xs h-9 font-mono"
                />
                {formPago.tipo_cambio && formPago.monto && (
                  <p className="text-[11px] text-muted-foreground font-mono">
                    Equivalente en pesos: ${Number(parseFloat(formPago.monto) * parseFloat(formPago.tipo_cambio)).toFixed(2)} MXN
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Método de Pago *</Label>
              <Select
                value={formPago.metodo_pago}
                onValueChange={(val) =>
                  setFormPago({
                    ...formPago,
                    metodo_pago: val,
                    recibido_por: esMetodoEfectivo(val) ? formPago.recibido_por : '',
                  })
                }
              >
                <SelectTrigger className="text-xs h-9 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Transferencia">Transferencia Electrónica</SelectItem>
                  <SelectItem value="Cheque">Cheque</SelectItem>
                  <SelectItem value="Efectivo">Efectivo</SelectItem>
                  <SelectItem value="Tarjeta">Tarjeta Bancaria</SelectItem>
                  <SelectItem value="Compensacion">Compensación / Nota de Crédito</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {esMetodoEfectivo(formPago.metodo_pago) && (
              <div className="space-y-1">
                <Label className="text-xs">Recibió (nombre) *</Label>
                <Input
                  type="text"
                  required
                  placeholder="Nombre de quien recibió el efectivo"
                  value={formPago.recibido_por}
                  onChange={(e) => setFormPago({ ...formPago, recibido_por: e.target.value })}
                  className="text-xs h-9"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">
                  {esMetodoEfectivo(formPago.metodo_pago) ? 'Folio del recibo *' : 'Referencia / Rastreo'}
                </Label>
                <Input
                  type="text"
                  required={esMetodoEfectivo(formPago.metodo_pago)}
                  placeholder={esMetodoEfectivo(formPago.metodo_pago) ? 'Ej. REC-2026-001' : 'Ej. SPEI 88219'}
                  value={formPago.referencia}
                  onChange={(e) => setFormPago({ ...formPago, referencia: e.target.value })}
                  className="text-xs h-9"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">Folio REP / Complemento</Label>
                <Input
                  type="text"
                  placeholder="Ej. CP-99201"
                  value={formPago.complemento_pago}
                  onChange={(e) => setFormPago({ ...formPago, complemento_pago: e.target.value })}
                  className="text-xs h-9 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Notas</Label>
              <Input
                type="text"
                placeholder="Observaciones..."
                value={formPago.notas}
                onChange={(e) => setFormPago({ ...formPago, notas: e.target.value })}
                className="text-xs h-9"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={cerrarModalPago}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={guardandoPago}
                className="text-xs bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {guardandoPago ? 'Aplicando...' : 'Aplicar Abono'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO: ANULAR PAGO */}
      <Dialog open={modalAnularOpen} onOpenChange={setModalAnularOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-destructive flex items-center gap-2">
              <Ban className="w-4 h-4" />
              Anular Pago
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {pagoAnulando && (
                <span>
                  Se anulará el pago por{' '}
                  <strong className="font-mono text-foreground font-bold">
                    ${Number(pagoAnulando.monto).toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </strong>{' '}
                  del día {pagoAnulando.fecha_pago}. El saldo de la factura será restaurado.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Motivo de Anulación *</Label>
              <Input
                type="text"
                required
                placeholder="Ej. Cheque rebotado, error en captura, pago duplicado..."
                value={motivoAnular}
                onChange={(e) => setMotivoAnular(e.target.value)}
                className="text-xs h-9"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalAnularOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={anulando || !motivoAnular.trim()}
              onClick={handleConfirmarAnular}
              className="text-xs gap-1"
            >
              {anulando ? 'Anulando...' : 'Confirmar Anulación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DIÁLOGO: IMPORTAR FACTURAS DESDE XML CFDI (T4b) */}
      {getAuthToken && onRecargarFacturas && (
        <CxpCfdiModal
          open={modalCfdiOpen}
          onOpenChange={setModalCfdiOpen}
          getAuthToken={getAuthToken}
          onImportExitoso={onRecargarFacturas}
        />
      )}

      {/* DIÁLOGO: ACTUALIZAR PRECIOS DE ACERO DESDE FACTURA (Bloque F) */}
      <AplicarPreciosAceroCfdiModal
        open={Boolean(facturaAceroModal)}
        onOpenChange={(o) => {
          if (!o) setFacturaAceroModal(null);
        }}
        facturaId={facturaAceroModal?.id || null}
        facturaFolio={facturaAceroModal?.folio}
        supabase={supabaseShim}
        onIrAMatriz={() => navigate('/calculadora?tab=precios')}
      />

      {/* DIÁLOGO: RECIBIR FACTURA EN ALMACÉN (Bloque G) */}
      <RecibirFacturaAlmacenModal
        open={Boolean(facturaAlmacenModal)}
        onOpenChange={(o) => {
          if (!o) setFacturaAlmacenModal(null);
        }}
        facturaId={facturaAlmacenModal?.id || null}
        facturaFolio={facturaAlmacenModal?.folio}
        supabase={supabaseShim}
        onRecibido={() => {
          onRecargarProductos?.();
          onRecargarFacturas?.();
        }}
        onIrAInventario={() => navigate('/inventario')}
      />

      {/* DIÁLOGO: POSIBLE FACTURA REPETIDA */}
      <Dialog
        open={!!duplicadoPendiente}
        onOpenChange={(o) => {
          if (!o && !guardandoFactura) setDuplicadoPendiente(null);
        }}
      >
        <DialogContent className="sm:max-w-lg bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              Posible factura repetida
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {duplicadoPendiente?.mensaje}
            </DialogDescription>
          </DialogHeader>
          {duplicadoPendiente && duplicadoPendiente.coincidencias.length > 0 && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2 text-xs">
              <p className="font-semibold text-foreground">Facturas similares ya registradas:</p>
              {duplicadoPendiente.coincidencias.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-1.5 first:border-t-0 first:pt-0">
                  <span className="font-mono font-semibold text-foreground">{c.folio}</span>
                  <span className="text-muted-foreground">Emisión: {c.fecha_emision}</span>
                  <span className="font-mono font-semibold text-foreground">
                    {formatearMonedaDe(c.importe, c.moneda as Moneda)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={guardandoFactura}
              onClick={() => setDuplicadoPendiente(null)}
            >
              Cancelar y revisar
            </Button>
            <Button
              type="button"
              disabled={guardandoFactura}
              onClick={handleConfirmarGuardarDuplicado}
            >
              {guardandoFactura ? 'Guardando...' : 'Sí, guardar de todos modos'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

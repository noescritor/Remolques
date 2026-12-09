import { abrirVentanaImpresion } from '../pdf/impresionTema';
import { construirValeEntregaHtml } from './valeEntregaHtml';
import React, { useState, useEffect, useMemo } from 'react';
import { OrdenTrabajo } from '../../types';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import {
  ClipboardCheck,
  PackageCheck,
  CheckCircle2,
  AlertCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Plus,
  Trash2,
  Edit2,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  FileSpreadsheet,
  Factory,
  AlertTriangle,
} from 'lucide-react';
import {
  EstadoProduccionEquipoDto,
  resumirFranjaProduccion,
} from '../../utils/estadoProduccionAlmacen';
import { BASE_URL } from '../../utils/api';
import { extraerListaOperarios } from '../../utils/operarios';
import { resolverVolumenGondola, formatearVolumenM3 } from '../../utils/volumenGondola';
import {
  esPartidaCompletaLinea,
  puedeLiberarFase,
} from '../Expediente/expedienteUtils';
import {
  formatearCantidadStock,
  fetchAlmacenesApi,
  fetchExistenciasApi,
  AlmacenItem,
  FaltanteValeItem,
  ResumenExistenciasProducto,
} from '../../utils/almacenApi';

export interface ChecklistDespiecePanelProps {
  orden: OrdenTrabajo | null;
  activo?: boolean;
  modoEmbebido?: boolean;
  onActualizado?: () => void;
  onCerrarModal?: () => void;
}

function resolverModeloChecklist(ord: any): string {
  if (!ord) return 'Modelo';
  if (ord.caracteristicas?.ficha?.cantidad_texto) {
    return ord.caracteristicas.ficha.cantidad_texto;
  }
  if (ord.caracteristicas?.descripcion_corta && ord.caracteristicas.descripcion_corta.toUpperCase().includes('GONDOLA')) {
    const match = ord.caracteristicas.descripcion_corta.match(/GONDOLA\s+\d+\s+EJES(?:\s+\d+(?:[.,]\d+)?\s*M3)?/i);
    if (match) return match[0].toUpperCase();
  }
  const tipo = (ord.tipo_equipo || ord.modelo || '').toLowerCase();
  const esGondola = tipo.includes('gondola') || ord.caracteristicas?.grupos?.volumen !== undefined;
  if (esGondola) {
    const volNum = resolverVolumenGondola(ord.caracteristicas);
    const vol = `${formatearVolumenM3(volNum)} M3`;
    if (ord.modelo && !/\b\d+(?:[.,]\d+)?\s*m(?:3|³)\b/i.test(ord.modelo)) {
      return `${ord.modelo} ${vol}`;
    }
  }
  return ord.modelo || 'Modelo';
}

export function ChecklistDespiecePanel({
  orden,
  activo = true,
  modoEmbebido = false,
  onActualizado,
  onCerrarModal,
}: ChecklistDespiecePanelProps) {
  const [loading, setLoading] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [datos, setDatos] = useState<any>(null);
  const [operarios, setOperarios] = useState<any[]>([]);
  // Consulta solo-lectura de existencias en productos (Bloque G; no bloquea ni descuenta entregas)
  const [stockProductos, setStockProductos] = useState<Record<string, { stock_actual: number; unidad?: string }>>({});
  const [fasesExpandidas, setFasesExpandidas] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [equipoFiltro, setEquipoFiltro] = useState<string>('todos');

  // Modal registrar entrega / reposicion
  const [modalEntregaOpen, setModalEntregaOpen] = useState(false);
  const [lineaSeleccionada, setLineaSeleccionada] = useState<any>(null);
  const [tipoEntrega, setTipoEntrega] = useState<'entrega' | 'reposicion'>('entrega');
  const [cantEntrega, setCantEntrega] = useState<number>(1);
  const [operarioId, setOperarioId] = useState<string>('');
  const [operarioNombreManual, setOperarioNombreManual] = useState<string>('');
  const [motivoEntrega, setMotivoEntrega] = useState<string>('');
  const [procesandoAccion, setProcesandoAccion] = useState(false);

  // K2: Almacén origen y ajuste por faltante al entregar despiece
  const [almacenesDespiece, setAlmacenesDespiece] = useState<AlmacenItem[]>([]);
  const [existenciasPorProd, setExistenciasPorProd] = useState<Record<string, ResumenExistenciasProducto>>({});
  const [almacenEntregaId, setAlmacenEntregaId] = useState<string>('');
  const [faltantesEntrega, setFaltantesEntrega] = useState<FaltanteValeItem[] | null>(null);
  const [motivoAjusteEntrega, setMotivoAjusteEntrega] = useState<string>('');
  const [errorEntregaModal, setErrorEntregaModal] = useState<string | null>(null);

  // Modal anular
  const [modalAnularOpen, setModalAnularOpen] = useState(false);
  const [entregaAAnular, setEntregaAAnular] = useState<any>(null);
  const [motivoAnulacion, setMotivoAnulacion] = useState('');

  // Modal agregar partida manual
  const [modalAgregarOpen, setModalAgregarOpen] = useState(false);
  const [manualFaseClave, setManualFaseClave] = useState('paso_1');
  const [manualDesc, setManualDesc] = useState('');
  const [manualUnidad, setManualUnidad] = useState('pz');
  const [manualCant, setManualCant] = useState(1);

  // Modal ajustar cantidad requerida
  const [modalAjustarOpen, setModalAjustarOpen] = useState(false);
  const [lineaAAjustar, setLineaAAjustar] = useState<any>(null);
  const [nuevaCantRequerida, setNuevaCantRequerida] = useState<number>(1);
  const [motivoAjuste, setMotivoAjuste] = useState('');

  // Modal entregar fase completa
  const [modalEntregarFaseOpen, setModalEntregarFaseOpen] = useState(false);
  const [faseAEntregar, setFaseAEntregar] = useState<{ clave: string; nombre: string; pendientes: number } | null>(null);
  const [faseOperarioId, setFaseOperarioId] = useState<string>('');
  const [faseOperarioNombreManual, setFaseOperarioNombreManual] = useState<string>('');
  const [almacenFaseId, setAlmacenFaseId] = useState<string>('');
  const [faltantesFase, setFaltantesFase] = useState<FaltanteValeItem[] | null>(null);
  const [motivoAjusteFase, setMotivoAjusteFase] = useState<string>('');
  const [errorFaseModal, setErrorFaseModal] = useState<string | null>(null);

  // Modal historial de entregas por partida
  const [modalHistorialOpen, setModalHistorialOpen] = useState(false);
  const [lineaHistorial, setLineaHistorial] = useState<any>(null);

  // Avisos de generación (cambios no aplicados, receta cruda, sin fase)
  const [cambiosPresupuesto, setCambiosPresupuesto] = useState<any[]>([]);
  const [avisoSinFase, setAvisoSinFase] = useState<number>(0);
  const [avisoRecetaCruda, setAvisoRecetaCruda] = useState<boolean>(false);

  // Estado de fase de producción del equipo (Bloque N; independiente del checklist)
  const [estadoProdCarga, setEstadoProdCarga] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [estadoProdError, setEstadoProdError] = useState<string | null>(null);
  const [estadoProd, setEstadoProd] = useState<EstadoProduccionEquipoDto | null>(null);

  const cargarEstadoProduccion = async () => {
    if (!orden?.id) return;
    setEstadoProdCarga('cargando');
    setEstadoProdError(null);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/estado-produccion`, { headers });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Error ${res.status} al consultar fase de producción`);
      }
      setEstadoProd(body as EstadoProduccionEquipoDto);
      setEstadoProdCarga('ok');
    } catch (err: any) {
      setEstadoProd(null);
      setEstadoProdError(err?.message || 'No se pudo consultar la fase de producción del equipo.');
      setEstadoProdCarga('error');
    }
  };

  const resumenProd = useMemo(
    () => (estadoProd ? resumirFranjaProduccion(estadoProd) : null),
    [estadoProd]
  );

  useEffect(() => {
    if (activo && orden?.id) {
      cargarEstadoProduccion();
    }
  }, [activo, orden?.id]);

  const cargarDatosDespiece = async (filtroEquipo = equipoFiltro) => {
    if (!orden) return;
    if (!datos) setLoading(true);
    setErrorMsg(null);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const query = filtroEquipo !== 'todos' ? `?equipo_indice=${encodeURIComponent(filtroEquipo)}` : '';
      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece${query}`, { headers });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `Error ${res.status}: ${res.statusText}`);
      }
      const data = await res.json();
      setDatos(data);

      // Cargar lista de operarios si no se ha cargado
      if (operarios.length === 0) {
        const resOps = await fetch(`${BASE_URL}/produccion/operarios?activos=1`, { headers });
        if (resOps.ok) {
          const opsData = await resOps.json();
          setOperarios(extraerListaOperarios(opsData));
        }
      }

      // Consulta de solo lectura de existencias registradas (informativo; no descuenta ni bloquea)
      try {
        const resProd = await fetch(`${BASE_URL}/productos`, { headers });
        if (resProd.ok) {
          const prodsData = await resProd.json();
          if (Array.isArray(prodsData)) {
            const mapa: Record<string, { stock_actual: number; unidad?: string }> = {};
            for (const p of prodsData) {
              if (p && p.id && p.tipo === 'bien') {
                mapa[String(p.id)] = {
                  stock_actual: Number(p.stock_actual ?? 0),
                  unidad: p.unidad || undefined,
                };
              }
            }
            setStockProductos(mapa);
          }
        }
      } catch {
        // Informativo: no bloquear el despiece si falla esta consulta secundaria
      }
    } catch (err: any) {
      console.error('Error cargando checklist:', err);
      setErrorMsg(err.message || 'Error al cargar despiece');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activo && orden) {
      cargarDatosDespiece(equipoFiltro);
    }
  }, [activo, orden?.id, equipoFiltro]);

  const handleGenerarDespiece = async (forzar = false) => {
    if (!orden) return;
    setGenerando(true);
    setErrorMsg(null);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/generar`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ forzar }),
      });
      const dataJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errorDesc = dataJson.codigo === 'bom_ambiguo' && dataJson.conceptos?.length
          ? `${dataJson.error}: ${dataJson.conceptos.map((c: any) => c.descripcion).join(', ')}`
          : dataJson.error || 'Error al generar despiece';
        throw new Error(errorDesc);
      }

      if (dataJson.cambios_no_aplicados && dataJson.cambios_no_aplicados.length > 0) {
        setCambiosPresupuesto(dataJson.cambios_no_aplicados);
      } else {
        setCambiosPresupuesto([]);
      }
      if (dataJson.sin_fase) {
        setAvisoSinFase(dataJson.sin_fase);
      } else {
        setAvisoSinFase(0);
      }
      setAvisoRecetaCruda(dataJson.advertencia === 'receta_cruda');

      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      console.error('Error generando despiece:', err);
      setErrorMsg(err.message || 'No se pudo generar el despiece');
    } finally {
      setGenerando(false);
    }
  };

  const cargarAlmacenesYExistencias = () => {
    import('../../utils/supabase/client').then(async ({ supabase: supa }) => {
      const [resAlm, resEx] = await Promise.allSettled([
        almacenesDespiece.length > 0 ? Promise.resolve(almacenesDespiece) : fetchAlmacenesApi(supa),
        fetchExistenciasApi(supa),
      ]);
      if (resAlm.status === 'fulfilled') {
        const lista = resAlm.value.filter((a) => a.activo);
        if (almacenesDespiece.length === 0) {
          setAlmacenesDespiece(lista);
        }
        const defAlm = lista.find((a) => a.tipo === 'produccion') || lista.find((a) => a.es_principal) || lista[0];
        if (defAlm) {
          setAlmacenEntregaId((prev) => prev || defAlm.id);
          setAlmacenFaseId((prev) => prev || defAlm.id);
        }
      } else {
        console.warn('[ChecklistDespiecePanel] No se pudieron cargar almacenes:', resAlm.reason);
      }
      if (resEx.status === 'fulfilled' && resEx.value?.por_producto) {
        setExistenciasPorProd(resEx.value.por_producto);
      } else if (resEx.status === 'rejected') {
        console.warn('[ChecklistDespiecePanel] No se pudieron cargar existencias por almacén:', resEx.reason);
      }
    });
  };

  const handleAbrirEntrega = (linea: any, tipo: 'entrega' | 'reposicion') => {
    setLineaSeleccionada(linea);
    setTipoEntrega(tipo);
    setCantEntrega(tipo === 'entrega' ? Number(linea.cantidad_pendiente) : 1);
    setMotivoEntrega('');
    setFaltantesEntrega(null);
    setMotivoAjusteEntrega('');
    setErrorEntregaModal(null);
    setModalEntregaOpen(true);
    cargarAlmacenesYExistencias();
  };

  const handleConfirmarEntrega = async (ajustarFaltante = false) => {
    if (!lineaSeleccionada || !orden) return;
    if (tipoEntrega === 'reposicion' && !motivoEntrega.trim()) {
      setErrorEntregaModal('El motivo de reposición es obligatorio');
      return;
    }
    if (ajustarFaltante && !motivoAjusteEntrega.trim()) {
      setErrorEntregaModal('El motivo del ajuste por faltante es obligatorio');
      return;
    }

    setErrorEntregaModal(null);
    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const opSeleccionado = operarios.find((o) => o.id === operarioId);
      const nombreOp = opSeleccionado?.nombre || operarioNombreManual || 'Operario de taller';

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/entregar`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          linea_id: lineaSeleccionada.linea_id,
          cantidad: cantEntrega,
          tipo: tipoEntrega,
          operario_id: operarioId || null,
          operario_nombre: nombreOp,
          motivo: motivoEntrega.trim() || null,
          almacen_id: almacenEntregaId || null,
          ajustar_faltante: ajustarFaltante,
          motivo_ajuste: ajustarFaltante ? motivoAjusteEntrega.trim() : null,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 409 && errJson.codigo === 'existencia_insuficiente') {
          setFaltantesEntrega(Array.isArray(errJson.faltantes) ? errJson.faltantes : []);
          setErrorEntregaModal(errJson.error || 'Existencia insuficiente en el almacén seleccionado.');
          return;
        }
        throw new Error(errJson.error || 'Error al registrar entrega');
      }

      setModalEntregaOpen(false);
      setFaltantesEntrega(null);
      setMotivoAjusteEntrega('');
      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      setErrorEntregaModal(err.message || 'Error al entregar');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleAbrirEntregarFase = (faseClave: string, faseNombre: string, pendientes: number) => {
    setFaseAEntregar({ clave: faseClave, nombre: faseNombre, pendientes });
    setFaseOperarioId('');
    setFaseOperarioNombreManual('');
    setFaltantesFase(null);
    setMotivoAjusteFase('');
    setErrorFaseModal(null);
    setModalEntregarFaseOpen(true);
    cargarAlmacenesYExistencias();
  };

  const handleConfirmarEntregarFase = async (ajustarFaltante = false) => {
    if (!faseAEntregar || !orden) return;
    const opNombre = faseOperarioId
      ? operarios.find((o) => o.id === faseOperarioId)?.nombre || faseOperarioNombreManual
      : faseOperarioNombreManual;

    if (!opNombre || !opNombre.trim()) {
      setErrorFaseModal('Debe especificar el operario que recibe los materiales de la fase');
      return;
    }
    if (ajustarFaltante && !motivoAjusteFase.trim()) {
      setErrorFaseModal('El motivo del ajuste por faltante es obligatorio');
      return;
    }

    setErrorFaseModal(null);
    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/entregar-fase`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fase_clave: faseAEntregar.clave,
          operario_id: faseOperarioId || null,
          operario_nombre: opNombre.trim(),
          equipo_indice: equipoFiltro === 'todos' ? (orden.caracteristicas?.unidad || undefined) : parseInt(equipoFiltro, 10),
          almacen_id: almacenFaseId || null,
          ajustar_faltante: ajustarFaltante,
          motivo_ajuste: ajustarFaltante ? motivoAjusteFase.trim() : null,
        }),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409 && resData.codigo === 'existencia_insuficiente') {
          setFaltantesFase(Array.isArray(resData.faltantes) ? resData.faltantes : []);
          setErrorFaseModal(resData.error || 'Existencia insuficiente en el almacén seleccionado.');
          return;
        }
        throw new Error(resData.error || 'Error al entregar fase');
      }

      setModalEntregarFaseOpen(false);
      setFaltantesFase(null);
      setMotivoAjusteFase('');
      if (resData.mensaje) {
        alert(resData.mensaje);
      }
      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      setErrorFaseModal(err.message || 'Error al entregar fase');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleAbrirAnular = (entrega: any) => {
    setEntregaAAnular(entrega);
    setMotivoAnulacion('');
    setModalAnularOpen(true);
  };

  const handleConfirmarAnulacion = async () => {
    if (!entregaAAnular || !orden) return;
    if (!motivoAnulacion.trim()) {
      alert('El motivo de anulación es requerido');
      return;
    }

    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/anular-entrega`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          entrega_id: entregaAAnular.id,
          motivo: motivoAnulacion.trim(),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Error al anular entrega');
      }

      setModalAnularOpen(false);
      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      alert(err.message || 'Error al anular');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleAgregarLineaManual = async () => {
    if (!orden || !manualDesc.trim()) return;
    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/lineas`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fase_clave: manualFaseClave,
          descripcion: manualDesc.trim(),
          unidad: manualUnidad.trim() || 'pz',
          cantidad_requerida: Number(manualCant) || 1,
          equipo_indice: equipoFiltro !== 'todos' ? Number(equipoFiltro) : (orden.caracteristicas?.unidad || 1),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Error al agregar partida');
      }

      setModalAgregarOpen(false);
      setManualDesc('');
      setManualCant(1);
      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      alert(err.message || 'Error al agregar partida manual');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleAbrirAjustar = (linea: any) => {
    setLineaAAjustar(linea);
    setNuevaCantRequerida(Number(linea.cantidad_requerida) || 1);
    setMotivoAjuste('');
    setModalAjustarOpen(true);
  };

  const handleConfirmarAjustar = async () => {
    if (!lineaAAjustar || !orden) return;
    if (!motivoAjuste.trim()) {
      alert('El motivo del ajuste es obligatorio');
      return;
    }

    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/lineas/${lineaAAjustar.linea_id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          cantidad_requerida: Number(nuevaCantRequerida),
          motivo: motivoAjuste.trim(),
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Error al ajustar cantidad');
      }

      setModalAjustarOpen(false);
      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      alert(err.message || 'Error al ajustar cantidad');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleEliminarLineaManual = async (lineaId: string, desc: string) => {
    if (!orden) return;
    if (!window.confirm(`¿Estás seguro de eliminar la partida manual "${desc}"?`)) return;

    setProcesandoAccion(true);
    try {
      const { supabase: supa } = await import('../../utils/supabase/client');
      const session = (await supa.auth.getSession()).data.session;
      const token = session?.access_token;
      const orgId = session?.user?.user_metadata?.organizacion_id || localStorage.getItem('org_id');

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      if (orgId) headers['x-org-id'] = orgId;

      const res = await fetch(`${BASE_URL}/ordenes-trabajo/${orden.id}/despiece/lineas/${lineaId}`, {
        method: 'DELETE',
        headers,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Error al eliminar línea');
      }

      await cargarDatosDespiece(equipoFiltro);
      onActualizado?.();
    } catch (err: any) {
      alert(err.message || 'Error al eliminar partida');
    } finally {
      setProcesandoAccion(false);
    }
  };

  const handleExportarCSV = () => {
    if (!datos?.lineas || datos.lineas.length === 0) {
      alert('No hay líneas de despiece para exportar');
      return;
    }
    const headers = [
      'Fase',
      'Descripción',
      'Unidad',
      'Cantidad Requerida',
      'Cantidad Entregada',
      'Cantidad Pendiente',
      'Estado',
      'Última Entrega Fecha',
      'Último Operario',
      'Origen',
      'Equipo',
    ];
    const rows = datos.lineas.map((l: any) => [
      `"${(l.fase_nombre || l.fase_clave || '').replace(/"/g, '""')}"`,
      `"${(l.descripcion || '').replace(/"/g, '""')}"`,
      `"${(l.unidad || 'pz').replace(/"/g, '""')}"`,
      Number(l.cantidad_requerida) || 0,
      Number(l.cantidad_entregada) || 0,
      Number(l.cantidad_pendiente) || 0,
      `"${(l.estado_entrega || '').replace(/"/g, '""')}"`,
      `"${(l.ultima_entrega?.fecha || '').replace(/"/g, '""')}"`,
      `"${(l.ultima_entrega?.operario_nombre || '').replace(/"/g, '""')}"`,
      `"${(l.origen || '').replace(/"/g, '""')}"`,
      l.equipo_indice || 1,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `despiece_${orden?.nomenclatura_id || orden?.id || 'checklist'}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImprimirVale = (faseClaveFiltro?: string) => {
    if (!orden || !datos) return;
    const { titulo, cuerpoHtml } = construirValeEntregaHtml({
      orden,
      datos,
      metricas,
      modelo: resolverModeloChecklist(orden),
      faseClaveFiltro,
    });
    if (!abrirVentanaImpresion({ titulo, cuerpoHtml })) window.print();
  };

  const toggleFase = (clave: string) => {
    setFasesExpandidas((prev) => ({
      ...prev,
      [clave]: prev[clave] === undefined ? false : !prev[clave],
    }));
  };

  const metricas = datos?.metricas || {
    total_lineas: 0,
    lineas_completas: 0,
    total_piezas_requeridas: 0,
    total_piezas_entregadas: 0,
    total_piezas_pendientes: 0,
    porcentaje_avance: 0,
  };

  // Agrupar líneas por fase
  const lineas = datos?.lineas || [];
  const fases = datos?.fases || [];

  const equiposOpciones = useMemo(() => {
    const set = new Set<number>();
    lineas.forEach((l: any) => {
      if (l.equipo_indice) set.add(Number(l.equipo_indice));
    });
    if (set.size === 0) {
      const total = Number(orden?.caracteristicas?.total_equipos) || Number(orden?.caracteristicas?.unidad) || 1;
      for (let i = 1; i <= total; i++) set.add(i);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [lineas, orden]);

  const esLineaSinDespiece = useMemo(() => {
    const clave = String((orden as any)?.linea?.clave || '').toLowerCase();
    const modeloTxt = `${orden?.modelo || ''} ${orden?.tipo_equipo || ''}`.toLowerCase();
    return clave === 'traila' || /\btraila\b/i.test(modeloTxt);
  }, [orden]);

  const fasesAgrupadas = fases.map((f: any) => {
    const partidasDeFase = lineas.filter((l: any) => l.fase_clave === f.clave);
    const piezasReq = partidasDeFase.reduce((acc: number, l: any) => acc + (Number(l.cantidad_requerida) || 0), 0);
    const piezasEnt = partidasDeFase.reduce((acc: number, l: any) => acc + (Number(l.cantidad_entregada) || 0), 0);
    const partidasCompletas = partidasDeFase.filter((l: any) => esPartidaCompletaLinea(l)).length;
    const completa = partidasDeFase.length > 0 && partidasCompletas === partidasDeFase.length;
    const avanceFase = partidasDeFase.length > 0 ? Math.round((partidasCompletas / partidasDeFase.length) * 100) : 0;

    return {
      fase: f,
      partidas: partidasDeFase,
      piezasReq,
      piezasEnt,
      partidasCompletas,
      completa,
      avanceFase,
    };
  });

  const headerContenido = (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        {modoEmbebido ? (
          <h2 className="text-lg font-bold flex items-center gap-2 text-foreground">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            Almacén y Liberación de Material por Fase
          </h2>
        ) : (
          <DialogTitle className="text-2xl font-bold flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-primary" />
            Checklist de Almacén y Control de Entregas
          </DialogTitle>
        )}
        <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground">
          <span className="font-mono font-bold text-foreground">{orden?.nomenclatura_id}</span>
          {orden?.niv && <span>• NIV: {orden.niv}</span>}
          <span>• {resolverModeloChecklist(orden)}</span>
          <span>• Cliente: {orden?.cliente?.nombre_razon_social || (orden?.cliente as any)?.nombre || orden?.etiqueta || (orden?.origen === 'manual' ? 'Inventario' : '-')}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => cargarDatosDespiece(equipoFiltro)}
          disabled={loading}
          className="border-border text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </Button>
      </div>
    </div>
  );

  return (
    <>
      {modoEmbebido ? (
        <div className="border-b border-border/50 pb-4">{headerContenido}</div>
      ) : (
        <DialogHeader className="border-b border-border/50 pb-4">{headerContenido}</DialogHeader>
      )}

        {errorMsg && (
          <div className="p-3 bg-destructive/10 text-destructive border border-destructive/20 rounded-md text-sm flex items-center gap-2 my-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Resumen de avance */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
          <div className="bg-card/50 p-3 rounded-lg border border-border/50">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-mono">Piezas Requeridas</p>
            <p className="text-xl font-bold font-mono text-foreground mt-0.5">{metricas.total_piezas_requeridas}</p>
          </div>
          <div className="bg-card/50 p-3 rounded-lg border border-border/50">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-mono">Entregadas</p>
            <p className="text-xl font-bold font-mono text-primary mt-0.5">{metricas.total_piezas_entregadas}</p>
          </div>
          <div className="bg-card/50 p-3 rounded-lg border border-border/50">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-mono">Pendientes</p>
            <p className="text-xl font-bold font-mono text-muted-foreground mt-0.5">{metricas.total_piezas_pendientes}</p>
          </div>
          <div className="bg-card/50 p-3 rounded-lg border border-border/50">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-mono">Avance de Armado</p>
            <div className="flex items-center gap-2 mt-1">
              <div className="flex-1 bg-muted rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-primary h-2.5 transition-all duration-500"
                  style={{ width: `${Math.min(100, metricas.porcentaje_avance)}%` }}
                />
              </div>
              <span className="text-xs font-mono font-bold text-foreground">{metricas.porcentaje_avance}%</span>
            </div>
          </div>
        </div>

        {/* Barra de herramientas y filtros */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-y border-border/40 my-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Equipo:</span>
            <Select value={equipoFiltro} onValueChange={(val) => setEquipoFiltro(val)}>
              <SelectTrigger className="w-[145px] h-8 text-xs border-border bg-background">
                <SelectValue placeholder="Equipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los equipos</SelectItem>
                {equiposOpciones.map((eq) => (
                  <SelectItem key={eq} value={String(eq)}>
                    Equipo {eq}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setModalAgregarOpen(true)}
              className="border-border text-xs h-8"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Partida manual
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportarCSV}
              className="border-border text-xs h-8"
              disabled={!lineas.length}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
              Exportar CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleImprimirVale}
              className="border-border text-xs h-8"
              disabled={!lineas.length}
            >
              <Printer className="h-3.5 w-3.5 mr-1" />
              Imprimir Vale
            </Button>
            {lineas.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleGenerarDespiece(false)}
                disabled={generando}
                className="text-xs h-8 text-muted-foreground hover:text-foreground"
                title="Sincronizar despiece con receta sin sobreescribir entregas"
              >
                <RotateCcw className={`h-3 w-3 mr-1 ${generando ? 'animate-spin' : ''}`} />
                Sincronizar BOM
              </Button>
            )}
          </div>
        </div>

        {/* Franja de fase de producción del equipo (Bloque N) */}
        <div className="space-y-2" data-testid="almacen-fase-produccion-franja">
          {estadoProdCarga === 'cargando' && (
            <div className="p-2.5 rounded-lg border border-border/60 bg-muted/30 text-xs text-muted-foreground flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Consultando fase de producción del equipo...</span>
            </div>
          )}

          {estadoProdCarga === 'error' && (
            <div
              role="alert"
              data-testid="almacen-fase-produccion-error"
              className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">No se pudo cargar la fase de producción.</span>{' '}
                  <span className="opacity-90">{estadoProdError}</span>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={cargarEstadoProduccion}
                className="h-7 text-xs border-destructive/40 text-destructive"
              >
                <RefreshCw className="h-3 w-3 mr-1" />
                Reintentar
              </Button>
            </div>
          )}

          {estadoProdCarga === 'ok' && estadoProd && resumenProd && (
            <>
              {resumenProd.avisoPorEntrar && (
                <div
                  role="status"
                  data-testid="almacen-aviso-por-entrar"
                  className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <span className="font-semibold">{resumenProd.avisoPorEntrar}.</span>
                  <span className="opacity-90">Puedes continuar entregando material si así se requiere.</span>
                </div>
              )}

              <div className="p-3 rounded-lg border border-border bg-card space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <Factory className="h-4 w-4 text-primary shrink-0" />
                    <span data-testid="almacen-fase-texto">{resumenProd.textoPrincipal}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={cargarEstadoProduccion}
                    className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                    title="Actualizar fase de producción"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </Button>
                </div>

                {estadoProd.fases.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" aria-label="Fases de producción del equipo">
                    {estadoProd.fases.map((f) => {
                      const esActual = estadoProd.fase_actual?.id === f.id;
                      const esTerminada = f.estado === 'terminada';
                      const esPausada = f.estado === 'pausada';
                      const esIncompleta = f.estado === 'incompleta';
                      const estiloChip = esActual
                        ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/40 font-semibold'
                        : esTerminada
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                        : esPausada
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                        : esIncompleta
                        ? 'bg-destructive/15 text-destructive border-destructive/30'
                        : 'bg-muted/60 text-muted-foreground border-border/60';
                      return (
                        <span
                          key={f.id}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] ${estiloChip}`}
                          title={`${f.nombre} (${f.estado})`}
                        >
                          {esTerminada && <CheckCircle2 className="h-3 w-3 shrink-0" />}
                          <span>{f.nombre}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Alertas y avisos contextuales */}
        <div className="space-y-2">
          {(avisoRecetaCruda || lineas.some((l: any) => l.origen === 'receta_cruda')) && (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
              <div>
                <span className="font-semibold">Despiece de receta base cruda:</span> Esta orden no tiene presupuesto detallado resuelto; las partidas provienen de la receta base sin opciones ni escalas dinámicas. Verifique cantidades y materiales antes de entregar a producción.
              </div>
            </div>
          )}

          {cambiosPresupuesto.length > 0 && (
            <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-xs text-blue-700 dark:text-blue-300">
              <div className="flex items-center gap-2 font-semibold mb-1">
                <AlertCircle className="h-4 w-4 text-blue-500" />
                Se detectaron {cambiosPresupuesto.length} cambios en el presupuesto respecto a lo registrado:
              </div>
              <ul className="list-disc list-inside space-y-0.5 pl-2 opacity-90">
                {cambiosPresupuesto.slice(0, 5).map((c: any, idx: number) => (
                  <li key={idx}>
                    <strong>{c.descripcion}</strong>: {c.motivo === 'cantidad_distinta' ? `Cant. en presupuesto ${c.cantidad_nueva} vs ${c.cantidad_actual} actual` : c.motivo === 'fase_distinta' ? `Fase ${c.fase_nueva} vs ${c.fase_actual}` : `Cant. ${c.cantidad_nueva} y fase ${c.fase_nueva}`}
                  </li>
                ))}
                {cambiosPresupuesto.length > 5 && (
                  <li>... y {cambiosPresupuesto.length - 5} partidas más.</li>
                )}
              </ul>
              <p className="mt-1 text-[11px] opacity-75">
                Para preservar el historial de entregas, ajuste manualmente las partidas correspondientes usando el botón de edición.
              </p>
            </div>
          )}

          {avisoSinFase > 0 && (
            <div className="p-2.5 bg-muted border border-border/70 rounded-lg text-xs text-muted-foreground flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0" />
              <span>
                {avisoSinFase} partidas no tienen asignada una equivalencia de fase registrada y se agruparon en Paso 1.
              </span>
            </div>
          )}
        </div>

        {/* Contenido principal */}
        {lineas.length === 0 ? (
          <div className="text-center py-12 bg-card/30 rounded-xl border border-dashed border-border/70 my-4 px-4">
            <PackageCheck className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-60" />
            {esLineaSinDespiece ? (
              <>
                <h3 className="text-lg font-medium text-foreground mb-1">Línea sin despiece parametrizado</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Este equipo corresponde a una línea sin receta de despiece configurada, por lo que no genera lista automática de almacén.
                </p>
              </>
            ) : (
              <>
                <h3 className="text-lg font-medium text-foreground mb-1">El despiece aún no ha sido cargado</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto mb-4">
                  Puedes generar el árbol de materiales por fases automáticamente a partir de la receta de producción o el presupuesto del cotizador.
                </p>
                <Button onClick={() => handleGenerarDespiece(false)} disabled={generando} className="bg-primary text-primary-foreground">
                  <Plus className="h-4 w-4 mr-2" />
                  {generando ? 'Generando despiece...' : 'Generar Despiece por Fases'}
                </Button>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4 my-2">
            {/* Acordeón de Fases */}
            {fasesAgrupadas.map(({ fase, partidas, piezasReq, piezasEnt, partidasCompletas, completa }: any) => {
              if (partidas.length === 0) return null;
              const expandida = fasesExpandidas[fase.clave] !== false; // Abierto por defecto
              const puedeLiberar = puedeLiberarFase(fase.clave).permitido;

              return (
                <div
                  key={fase.id || fase.clave}
                  className="rounded-lg border border-border/60 bg-card/30 overflow-hidden"
                >
                  <div
                    className="p-3 bg-muted/40 hover:bg-muted/60 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                    onClick={() => toggleFase(fase.clave)}
                  >
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {expandida ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-foreground">{fase.nombre}</span>
                        </div>
                        {fase.subtitulo && (
                          <span className="text-xs text-muted-foreground hidden sm:inline">
                            {fase.subtitulo}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap" onClick={(e) => e.stopPropagation()}>
                      <div className="text-right text-xs font-mono">
                        <div className="text-foreground font-semibold">
                          {partidasCompletas} de {partidas.length} partidas completas
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          <span className="text-primary font-bold">{piezasEnt}</span> / {piezasReq} pz
                        </div>
                      </div>

                      {completa ? (
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-[10px]">
                            Completa
                          </Badge>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs border border-border/50 text-muted-foreground hover:bg-muted"
                            onClick={() => handleImprimirVale(fase.clave)}
                            title="Imprimir vale de entrega de esta fase"
                          >
                            <Printer className="h-3.5 w-3.5 mr-1" />
                            Vale
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => handleAbrirEntregarFase(fase.clave, fase.nombre, piezasReq - piezasEnt)}
                            disabled={procesandoAccion || !puedeLiberar}
                          >
                            {modoEmbebido ? 'Liberar fase completa' : 'Entregar fase completa'}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs border border-border/50 text-muted-foreground hover:bg-muted"
                            onClick={() => handleImprimirVale(fase.clave)}
                            title="Imprimir vale de entrega de esta fase"
                          >
                            <Printer className="h-3.5 w-3.5 mr-1" />
                            Vale
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  {expandida && (
                    <div className="p-3 border-t border-border/40 overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-muted/20 text-muted-foreground uppercase font-mono border-b border-border/40">
                          <tr>
                            <th className="p-2">Partida / Material</th>
                            <th className="p-2 text-right">Req.</th>
                            <th className="p-2 text-right">Entregado</th>
                            <th className="p-2 text-right">Pendiente</th>
                            <th className="p-2">Última Entrega</th>
                            <th className="p-2 text-right">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/30">
                          {partidas.map((l: any) => {
                            const esCompleto = l.estado_entrega === 'completo';
                            const ult = l.ultima_entrega;

                            return (
                              <tr key={l.linea_id} className="hover:bg-muted/10">
                                <td className="p-2">
                                  <div className="font-medium text-foreground">{l.descripcion}</div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    <span className="text-[10px] text-muted-foreground uppercase font-mono">
                                      {l.unidad || 'pz'}
                                    </span>
                                    {l.equipo_indice && (
                                      <Badge variant="outline" className="text-[9px] px-1 py-0 border-border">
                                        Eq. {l.equipo_indice}
                                      </Badge>
                                    )}
                                    {l.sin_costo && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] border-destructive/40 text-destructive bg-destructive/10 px-1 py-0"
                                      >
                                        Sin costo cargado
                                      </Badge>
                                    )}
                                    {l.origen === 'receta_cruda' && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10 px-1 py-0"
                                      >
                                        Receta cruda
                                      </Badge>
                                    )}
                                    {l.origen === 'manual' && (
                                      <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                        Manual
                                      </Badge>
                                    )}
                                    {(() => {
                                      const refId = l.producto_id || l.material_id;
                                      const stockInfo = refId ? stockProductos[String(refId)] : undefined;
                                      if (!stockInfo) return null;
                                      return (
                                        <Badge
                                          variant="outline"
                                          className="text-[9px] px-1.5 py-0 border-border text-muted-foreground bg-muted/40"
                                          title="Existencia registrada en Inventario (se descuenta al entregar mediante vale de salida)"
                                        >
                                          Existencia registrada: {formatearCantidadStock(stockInfo.stock_actual)}{' '}
                                          {stockInfo.unidad || l.unidad || 'pz'}
                                        </Badge>
                                      );
                                    })()}
                                  </div>
                                </td>
                                <td className="p-2 text-right font-mono">{l.cantidad_requerida}</td>
                                <td className="p-2 text-right font-mono font-bold text-primary">
                                  {l.cantidad_entregada}
                                </td>
                                <td className="p-2 text-right font-mono font-bold text-muted-foreground">
                                  {l.cantidad_pendiente}
                                </td>
                                <td className="p-2 text-xs text-muted-foreground">
                                  {ult ? (
                                    <div className="flex items-center justify-between gap-1">
                                      <div>
                                        <div className="font-medium text-foreground">{ult.operario_nombre}</div>
                                        <div className="text-[10px] opacity-75">{ult.fecha} {ult.tipo === 'reposicion' ? '(reposición)' : ''}</div>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => handleAbrirAnular(ult)}
                                          className="h-5 text-[10px] px-1 text-muted-foreground hover:text-destructive"
                                          title="Anular esta entrega"
                                        >
                                          Anular
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => {
                                            const entregasDeLinea = (datos?.entregas || []).filter((e: any) => e.linea_id === l.linea_id);
                                            setLineaHistorial({ ...l, entregas: entregasDeLinea });
                                            setModalHistorialOpen(true);
                                          }}
                                          className="h-5 text-[10px] px-1 text-primary hover:underline"
                                          title="Ver historial de movimientos"
                                        >
                                          Historial
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="italic opacity-50">Sin entregas</span>
                                  )}
                                </td>
                                <td className="p-2 text-right space-x-1 whitespace-nowrap">
                                  {esCompleto ? (
                                    <div className="inline-flex flex-col items-end align-middle mr-1">
                                      <Badge
                                        variant="outline"
                                        className="bg-primary/10 text-primary border-primary/20 text-[10px]"
                                      >
                                        ✓ Completa
                                      </Badge>
                                      <span className="text-[9px] text-muted-foreground mt-0.5">
                                        Ya entregada completa {ult?.fecha ? `el ${ult.fecha}` : ''} {ult?.operario_nombre ? `a ${ult.operario_nombre}` : ''}
                                      </span>
                                    </div>
                                  ) : (
                                    <Button
                                      size="sm"
                                      className="h-6 text-[11px] px-2 bg-primary text-primary-foreground"
                                      onClick={() => handleAbrirEntrega(l, 'entrega')}
                                    >
                                      Entregar
                                    </Button>
                                  )}

                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 text-[11px] px-1.5 text-muted-foreground hover:text-foreground"
                                    onClick={() => handleAbrirEntrega(l, 'reposicion')}
                                    title="Registrar reposición por daño o sustitución"
                                  >
                                    + Reponer
                                  </Button>

                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 text-[11px] px-1.5 text-muted-foreground hover:text-foreground"
                                    onClick={() => handleAbrirAjustar(l)}
                                    title="Ajustar cantidad requerida"
                                  >
                                    <Edit2 className="h-3 w-3" />
                                  </Button>

                                  {l.origen === 'manual' && Number(l.cantidad_entregada) === 0 && (
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 text-[11px] px-1 text-destructive hover:bg-destructive/10"
                                      onClick={() => handleEliminarLineaManual(l.linea_id, l.descripcion)}
                                      title="Eliminar partida manual"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!modoEmbebido && (
          <DialogFooter className="border-t border-border/50 pt-4 mt-4 flex items-center justify-between">
            <div className="text-xs text-muted-foreground">
              Control de despiece — Leolca Producción & Almacén
            </div>
            <Button variant="outline" onClick={() => onCerrarModal?.()}>
              Cerrar
            </Button>
          </DialogFooter>
        )}

        {/* Modal Registrar Entrega / Reposición */}
        <Dialog open={modalEntregaOpen} onOpenChange={setModalEntregaOpen}>
          <DialogContent className="max-w-md bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                {tipoEntrega === 'entrega' ? (
                  <PackageCheck className="h-5 w-5 text-primary" />
                ) : (
                  <ShieldAlert className="h-5 w-5 text-destructive" />
                )}
                {tipoEntrega === 'entrega' ? 'Registrar Entrega de Material' : 'Registrar Reposición de Pieza'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {resumenProd && (
                <div
                  data-testid="modal-entrega-fase-linea"
                  className="px-3 py-2 rounded-md border border-border bg-muted/40 text-xs text-foreground flex items-center gap-2"
                >
                  <Factory className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>
                    <strong className="text-muted-foreground">Fase del equipo:</strong> {resumenProd.textoCortoModal}
                  </span>
                </div>
              )}

              <div>
                <Label className="text-xs text-muted-foreground">Pieza</Label>
                <p className="font-semibold text-sm text-foreground">{lineaSeleccionada?.descripcion}</p>
                <div className="flex gap-4 mt-1 text-xs font-mono text-muted-foreground">
                  <span>Requerida: {lineaSeleccionada?.cantidad_requerida}</span>
                  <span>Ya entregada: {lineaSeleccionada?.cantidad_entregada}</span>
                  <span className="text-primary font-bold">Pendiente: {lineaSeleccionada?.cantidad_pendiente}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Cantidad a {tipoEntrega === 'entrega' ? 'entregar' : 'reponer'}</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={cantEntrega}
                  onChange={(e) => setCantEntrega(parseFloat(e.target.value))}
                  className="font-mono border-border"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Operario que recibe</Label>
                <Select value={operarioId} onValueChange={setOperarioId}>
                  <SelectTrigger className="border-border">
                    <SelectValue placeholder="Seleccionar operario registrado" />
                  </SelectTrigger>
                  <SelectContent>
                    {operarios.map((op) => (
                      <SelectItem key={op.id} value={op.id}>
                        {op.nombre} {op.puesto ? `(${op.puesto})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!operarioId && (
                  <Input
                    placeholder="O escribe nombre del operario..."
                    value={operarioNombreManual}
                    onChange={(e) => setOperarioNombreManual(e.target.value)}
                    className="mt-1 text-xs border-border"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Almacén de salida</Label>
                <select
                  aria-label="Almacén de salida"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  value={almacenEntregaId}
                  onChange={(e) => {
                    setAlmacenEntregaId(e.target.value);
                    setFaltantesEntrega(null);
                    setErrorEntregaModal(null);
                  }}
                >
                  {almacenesDespiece.length === 0 ? (
                    <option value="">Producción (por defecto)</option>
                  ) : (
                    almacenesDespiece.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))
                  )}
                </select>
                {lineaSeleccionada?.material_id && (() => {
                  const almObj = almacenesDespiece.find((a) => a.id === almacenEntregaId);
                  const resProd = existenciasPorProd[String(lineaSeleccionada.material_id)];
                  const almEx = resProd?.por_almacen?.find((x) => x.almacen_id === almacenEntregaId);
                  const libreAlm = Number(almEx?.libre ?? 0);
                  const nomAlm = almObj?.nombre || 'almacén seleccionado';
                  return (
                    <p
                      data-testid="existencia-libre-almacen-entrega"
                      className="text-[11px] text-muted-foreground"
                    >
                      Existencia libre en <strong className="text-foreground">{nomAlm}</strong>:{' '}
                      <strong className="font-mono text-foreground">{formatearCantidadStock(libreAlm)}</strong>{' '}
                      {lineaSeleccionada?.unidad || ''}
                    </p>
                  );
                })()}
              </div>

              <div className="space-y-1.5">
                <Label>
                  Motivo {tipoEntrega === 'reposicion' ? '(Obligatorio)' : '(Opcional)'}
                </Label>
                <Input
                  placeholder={
                    tipoEntrega === 'reposicion'
                      ? 'Ej. Pieza doblada en montaje, defecto de fábrica...'
                      : 'Notas de entrega'
                  }
                  value={motivoEntrega}
                  onChange={(e) => setMotivoEntrega(e.target.value)}
                  className="border-border"
                />
              </div>

              {faltantesEntrega !== null && (
                <div role="alert" className="p-3 rounded-md border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                  <div className="font-semibold text-amber-400">
                    Existencia insuficiente en el almacén seleccionado
                  </div>
                  {faltantesEntrega.map((f) => (
                    <div key={f.producto_id} className="flex justify-between gap-2 text-foreground">
                      <span className="truncate">{f.producto_nombre}</span>
                      <span className="font-mono text-amber-400 shrink-0">
                        Disp: {formatearCantidadStock(f.disponible)} · Falta: +{formatearCantidadStock(f.faltante)}
                      </span>
                    </div>
                  ))}
                  {faltantesEntrega.some((f) => Array.isArray(f.en_otros_almacenes) && f.en_otros_almacenes.length > 0) && (
                    <div
                      data-testid="entrega-faltante-otros-almacenes"
                      className="space-y-1.5 rounded-md border border-primary/35 bg-primary/10 p-2 text-xs"
                    >
                      {faltantesEntrega.flatMap((f) =>
                        (f.en_otros_almacenes || []).map((otro) => (
                          <div
                            key={`${f.producto_id}-${otro.almacen_id}`}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-foreground">
                              Hay <strong className="font-mono">{formatearCantidadStock(otro.disponible_libre)}</strong> en{' '}
                              <strong>{otro.almacen_nombre}</strong>. Haz un traspaso o cambia el almacén de salida
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs border-primary/40 text-primary hover:bg-primary/15 shrink-0"
                              onClick={() => {
                                setAlmacenEntregaId(otro.almacen_id);
                                setFaltantesEntrega(null);
                                setErrorEntregaModal(null);
                                setMotivoAjusteEntrega('');
                              }}
                            >
                              Sacar de {otro.almacen_nombre}
                            </Button>
                          </div>
                        )),
                      )}
                    </div>
                  )}
                  <div className="space-y-1 pt-1">
                    <Label className="text-xs">Motivo del ajuste por faltante (Obligatorio)</Label>
                    <Input
                      placeholder="Ej. Material físico en piso pendiente de captura..."
                      value={motivoAjusteEntrega}
                      onChange={(e) => setMotivoAjusteEntrega(e.target.value)}
                      className="bg-background"
                    />
                  </div>
                </div>
              )}

              {errorEntregaModal && faltantesEntrega === null && (
                <div role="alert" className="p-2.5 rounded-md border border-destructive/40 bg-destructive/10 text-xs text-destructive">
                  {errorEntregaModal}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <DialogFooter>
                <Button variant="outline" onClick={() => setModalEntregaOpen(false)}>
                  Cancelar
                </Button>
                {faltantesEntrega !== null ? (
                  <Button
                    onClick={() => handleConfirmarEntrega(true)}
                    disabled={procesandoAccion || !motivoAjusteEntrega.trim()}
                    className="bg-amber-500 text-black hover:bg-amber-400"
                  >
                    {procesandoAccion ? 'Ajustando...' : 'Ajustar y entregar'}
                  </Button>
                ) : (
                  <Button
                    onClick={() => handleConfirmarEntrega(false)}
                    disabled={procesandoAccion}
                    className={tipoEntrega === 'entrega' ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground'}
                  >
                    {procesandoAccion ? 'Registrando...' : 'Confirmar Entrega'}
                  </Button>
                )}
              </DialogFooter>
              {faltantesEntrega !== null && (
                <p className="text-[11px] text-muted-foreground text-right">
                  Úsalo solo si el material está físicamente aquí y el sistema no lo tiene
                </p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Modal Anular Entrega */}
        <Dialog open={modalAnularOpen} onOpenChange={setModalAnularOpen}>
          <DialogContent className="max-w-md bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                <RotateCcw className="h-5 w-5 text-destructive" />
                Anular Entrega Registrada
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <p className="text-xs text-muted-foreground">
                Al anular esta entrega, el material regresará al saldo pendiente de la partida.
              </p>
              <div className="space-y-1.5">
                <Label>Motivo de anulación (Obligatorio)</Label>
                <Input
                  placeholder="Ej. Error de captura, material devuelto al almacén..."
                  value={motivoAnulacion}
                  onChange={(e) => setMotivoAnulacion(e.target.value)}
                  className="border-border"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setModalAnularOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmarAnulacion}
                disabled={procesandoAccion || !motivoAnulacion.trim()}
              >
                {procesandoAccion ? 'Anulando...' : 'Confirmar Anulación'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal Agregar Partida Manual */}
        <Dialog open={modalAgregarOpen} onOpenChange={setModalAgregarOpen}>
          <DialogContent className="max-w-md bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                <Plus className="h-5 w-5 text-primary" />
                Agregar Partida Manual al Despiece
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Fase de Producción</Label>
                <Select value={manualFaseClave} onValueChange={setManualFaseClave}>
                  <SelectTrigger className="border-border">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(datos?.fases || []).map((f: any) => (
                      <SelectItem key={f.clave} value={f.clave}>
                        {f.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Descripción de la pieza / material</Label>
                <Input
                  placeholder="Ej. Perno reforzado 3/4 x 5..."
                  value={manualDesc}
                  onChange={(e) => setManualDesc(e.target.value)}
                  className="border-border"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Cantidad Requerida</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={manualCant}
                    onChange={(e) => setManualCant(parseFloat(e.target.value) || 1)}
                    className="font-mono border-border"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Unidad</Label>
                  <Input
                    value={manualUnidad}
                    onChange={(e) => setManualUnidad(e.target.value)}
                    className="border-border"
                    placeholder="pz, m, kg..."
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setModalAgregarOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleAgregarLineaManual}
                disabled={procesandoAccion || !manualDesc.trim()}
                className="bg-primary text-primary-foreground"
              >
                {procesandoAccion ? 'Guardando...' : 'Agregar Partida'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal Ajustar Cantidad Requerida */}
        <Dialog open={modalAjustarOpen} onOpenChange={setModalAjustarOpen}>
          <DialogContent className="max-w-md bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                <Edit2 className="h-5 w-5 text-primary" />
                Ajustar Cantidad Requerida
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {resumenProd && (
                <div
                  data-testid="modal-entrega-fase-linea"
                  className="px-3 py-2 rounded-md border border-border bg-muted/40 text-xs text-foreground flex items-center gap-2"
                >
                  <Factory className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>
                    <strong className="text-muted-foreground">Fase del equipo:</strong> {resumenProd.textoCortoModal}
                  </span>
                </div>
              )}

              <div>
                <Label className="text-xs text-muted-foreground">Pieza</Label>
                <p className="font-semibold text-sm text-foreground">{lineaAAjustar?.descripcion}</p>
                <div className="flex gap-4 mt-1 text-xs font-mono text-muted-foreground">
                  <span>Requerida actual: {lineaAAjustar?.cantidad_requerida}</span>
                  <span>Ya entregada: {lineaAAjustar?.cantidad_entregada}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Nueva Cantidad Requerida</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={Number(lineaAAjustar?.cantidad_entregada) || 0}
                  value={nuevaCantRequerida}
                  onChange={(e) => setNuevaCantRequerida(parseFloat(e.target.value) || 0)}
                  className="font-mono border-border"
                />
                <p className="text-[11px] text-muted-foreground">
                  No puede ser menor que la cantidad ya entregada ({lineaAAjustar?.cantidad_entregada || 0}).
                </p>
              </div>

              <div className="space-y-1.5">
                <Label>Motivo del Ajuste (Obligatorio)</Label>
                <Input
                  placeholder="Ej. Cambio de especificación en ingeniería, sobrante..."
                  value={motivoAjuste}
                  onChange={(e) => setMotivoAjuste(e.target.value)}
                  className="border-border"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setModalAjustarOpen(false)}>
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmarAjustar}
                disabled={procesandoAccion || !motivoAjuste.trim()}
                className="bg-primary text-primary-foreground"
              >
                {procesandoAccion ? 'Ajustando...' : 'Guardar Ajuste'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Modal Entregar Fase Completa con selección de operario */}
        <Dialog open={modalEntregarFaseOpen} onOpenChange={setModalEntregarFaseOpen}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                <PackageCheck className="h-5 w-5 text-primary" />
                Entregar Fase Completa: {faseAEntregar?.nombre}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-2">
              {resumenProd && (
                <div
                  data-testid="modal-entregar-fase-estado-linea"
                  className="px-3 py-2 rounded-md border border-border bg-muted/40 text-xs text-foreground flex items-center gap-2"
                >
                  <Factory className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>
                    <strong className="text-muted-foreground">Fase del equipo:</strong> {resumenProd.textoCortoModal}
                  </span>
                </div>
              )}

              <div className="p-3 bg-muted/40 rounded-lg text-xs space-y-1">
                <p><strong>Fase:</strong> {faseAEntregar?.nombre} ({faseAEntregar?.clave})</p>
                <p><strong>Partidas pendientes:</strong> {faseAEntregar?.pendientes} piezas por entregar en total</p>
                <p className="text-muted-foreground text-[11px] mt-1">
                  Esta acción registrará atómicamente la entrega de todas las piezas pendientes de esta fase en almacén.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label>Almacén de salida</Label>
                <select
                  aria-label="Almacén de salida para fase"
                  className="w-full h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  value={almacenFaseId}
                  onChange={(e) => {
                    setAlmacenFaseId(e.target.value);
                    setFaltantesFase(null);
                    setErrorFaseModal(null);
                  }}
                >
                  {almacenesDespiece.length === 0 ? (
                    <option value="">Producción (por defecto)</option>
                  ) : (
                    almacenesDespiece.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label>Operario que recibe en línea de ensamble (Obligatorio)</Label>
                {operarios.length > 0 ? (
                  <div className="space-y-2">
                    <Select
                      value={faseOperarioId}
                      onValueChange={(val) => {
                        setFaseOperarioId(val);
                        if (val !== 'otro') {
                          const op = operarios.find((o) => o.id === val);
                          if (op) setFaseOperarioNombreManual(op.nombre);
                        }
                      }}
                    >
                      <SelectTrigger className="border-border">
                        <SelectValue placeholder="Seleccionar operario registrado" />
                      </SelectTrigger>
                      <SelectContent>
                        {operarios.map((op) => (
                          <SelectItem key={op.id} value={op.id}>
                            {op.nombre} {op.especialidad ? `(${op.especialidad})` : ''}
                          </SelectItem>
                        ))}
                        <SelectItem value="otro">Otro (especificar nombre)</SelectItem>
                      </SelectContent>
                    </Select>

                    {(faseOperarioId === 'otro' || !faseOperarioId) && (
                      <Input
                        placeholder="Nombre completo del operario que recibe..."
                        value={faseOperarioNombreManual}
                        onChange={(e) => setFaseOperarioNombreManual(e.target.value)}
                        className="border-border"
                      />
                    )}
                  </div>
                ) : (
                  <Input
                    placeholder="Nombre completo del operario que recibe..."
                    value={faseOperarioNombreManual}
                    onChange={(e) => setFaseOperarioNombreManual(e.target.value)}
                    className="border-border"
                  />
                )}
              </div>

              {faltantesFase !== null && (
                <div role="alert" className="p-3 rounded-md border border-amber-500/40 bg-amber-500/10 space-y-2 text-xs">
                  <div className="font-semibold text-amber-400">
                    Existencia insuficiente en el almacén seleccionado
                  </div>
                  {faltantesFase.map((f) => (
                    <div key={f.producto_id} className="flex justify-between gap-2 text-foreground">
                      <span className="truncate">{f.producto_nombre}</span>
                      <span className="font-mono text-amber-400 shrink-0">
                        Disp: {formatearCantidadStock(f.disponible)} · Falta: +{formatearCantidadStock(f.faltante)}
                      </span>
                    </div>
                  ))}
                  {faltantesFase.some((f) => Array.isArray(f.en_otros_almacenes) && f.en_otros_almacenes.length > 0) && (
                    <div
                      data-testid="fase-faltante-otros-almacenes"
                      className="space-y-1.5 rounded-md border border-primary/35 bg-primary/10 p-2 text-xs"
                    >
                      {faltantesFase.flatMap((f) =>
                        (f.en_otros_almacenes || []).map((otro) => (
                          <div
                            key={`${f.producto_id}-${otro.almacen_id}`}
                            className="flex flex-wrap items-center justify-between gap-2"
                          >
                            <span className="text-foreground">
                              {faltantesFase.length > 1 ? <strong>{f.producto_nombre}: </strong> : null}
                              Hay <strong className="font-mono">{formatearCantidadStock(otro.disponible_libre)}</strong> en{' '}
                              <strong>{otro.almacen_nombre}</strong>. Haz un traspaso o cambia el almacén de salida
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs border-primary/40 text-primary hover:bg-primary/15 shrink-0"
                              onClick={() => {
                                setAlmacenFaseId(otro.almacen_id);
                                setFaltantesFase(null);
                                setErrorFaseModal(null);
                                setMotivoAjusteFase('');
                              }}
                            >
                              Sacar de {otro.almacen_nombre}
                            </Button>
                          </div>
                        )),
                      )}
                    </div>
                  )}
                  <div className="space-y-1 pt-1">
                    <Label className="text-xs">Motivo del ajuste por faltante (Obligatorio)</Label>
                    <Input
                      placeholder="Ej. Material físico en piso pendiente de captura..."
                      value={motivoAjusteFase}
                      onChange={(e) => setMotivoAjusteFase(e.target.value)}
                      className="bg-background"
                    />
                  </div>
                </div>
              )}

              {errorFaseModal && faltantesFase === null && (
                <div role="alert" className="p-2.5 rounded-md border border-destructive/40 bg-destructive/10 text-xs text-destructive">
                  {errorFaseModal}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <DialogFooter>
                <Button variant="outline" onClick={() => setModalEntregarFaseOpen(false)}>
                  Cancelar
                </Button>
                {faltantesFase !== null ? (
                  <Button
                    onClick={() => handleConfirmarEntregarFase(true)}
                    disabled={procesandoAccion || !motivoAjusteFase.trim() || (!faseOperarioId && !faseOperarioNombreManual.trim())}
                    className="bg-amber-500 text-black hover:bg-amber-400"
                  >
                    {procesandoAccion ? 'Ajustando...' : 'Ajustar y entregar'}
                  </Button>
                ) : (
                  <Button
                    onClick={() => handleConfirmarEntregarFase(false)}
                    disabled={procesandoAccion || (!faseOperarioId && !faseOperarioNombreManual.trim())}
                    className="bg-primary text-primary-foreground"
                  >
                    {procesandoAccion ? 'Entregando fase...' : 'Confirmar Entrega de Fase'}
                  </Button>
                )}
              </DialogFooter>
              {faltantesFase !== null && (
                <p className="text-[11px] text-muted-foreground text-right">
                  Úsalo solo si el material está físicamente aquí y el sistema no lo tiene
                </p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Modal Historial de Movimientos de la Partida */}
        <Dialog open={modalHistorialOpen} onOpenChange={setModalHistorialOpen}>
          <DialogContent className="max-w-4xl sm:max-w-4xl w-[95vw] bg-background border-border">
            <DialogHeader>
              <DialogTitle className="text-lg flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-primary" />
                Historial de Entregas y Movimientos
              </DialogTitle>
            </DialogHeader>

            <div className="py-2 space-y-3 min-w-0">
              <div>
                <p className="font-semibold text-sm text-foreground">{lineaHistorial?.descripcion}</p>
                <div className="flex gap-4 mt-1 text-xs font-mono text-muted-foreground">
                  <span>Requerida: {lineaHistorial?.cantidad_requerida} {lineaHistorial?.unidad || 'pz'}</span>
                  <span>Entregada: {lineaHistorial?.cantidad_entregada}</span>
                  <span className="text-primary font-bold">Pendiente: {lineaHistorial?.cantidad_pendiente}</span>
                </div>
              </div>

              {(!lineaHistorial?.entregas || lineaHistorial.entregas.length === 0) ? (
                <p className="text-xs text-muted-foreground italic py-4 text-center">
                  No hay movimientos registrados para esta partida.
                </p>
              ) : (
                <div className="overflow-x-auto border border-border/50 rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-muted/30 text-muted-foreground uppercase font-mono border-b border-border/40">
                      <tr>
                        <th className="p-2">Fecha/Hora</th>
                        <th className="p-2">Tipo</th>
                        <th className="p-2 text-right">Cantidad</th>
                        <th className="p-2">Operario</th>
                        <th className="p-2">Fase del equipo</th>
                        <th className="p-2">Motivo</th>
                        <th className="p-2">Estado</th>
                        <th className="p-2 text-right">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/30">
                      {lineaHistorial.entregas.map((e: any) => (
                        <tr key={e.id} className={`hover:bg-muted/10 ${e.anulada ? 'opacity-60 bg-muted/20 line-through' : ''}`}>
                          <td className="p-2 font-mono whitespace-nowrap">{e.fecha} {e.hora}</td>
                          <td className="p-2">
                            <Badge variant={e.tipo === 'reposicion' ? 'destructive' : 'outline'} className="text-[10px] px-1 py-0">
                              {e.tipo}
                            </Badge>
                          </td>
                          <td className="p-2 text-right font-mono font-bold">{e.cantidad}</td>
                          <td className="p-2">{e.operario_nombre || e.operarios?.nombre || '-'}</td>
                          <td className="p-2 text-[11px] text-foreground whitespace-nowrap">
                            {e.fase_produccion_nombre || e.fase_produccion?.nombre || '—'}
                          </td>
                          <td className="p-2 text-[11px] max-w-[150px] truncate" title={e.motivo || ''}>{e.motivo || '-'}</td>
                          <td className="p-2">
                            {e.anulada ? (
                              <span className="text-destructive font-semibold text-[10px]" title={e.motivo_anulacion || 'Anulada'}>
                                Anulada
                              </span>
                            ) : (
                              <span className="text-primary font-semibold text-[10px]">Activa</span>
                            )}
                          </td>
                          <td className="p-2 text-right">
                            {!e.anulada && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setModalHistorialOpen(false);
                                  handleAbrirAnular(e);
                                }}
                                className="h-6 text-[10px] px-2 text-destructive hover:bg-destructive/10"
                                title="Anular este movimiento"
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
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setModalHistorialOpen(false)}>
                Cerrar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </>
  );
}

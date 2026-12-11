import { useState, useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './components/ui/button';
import { ModernLayout } from './components/ModernLayout';
import { DashboardMain } from './components/Dashboard/DashboardMain';
import { CotizacionesList } from './components/Cotizaciones/CotizacionesList';
import { CotizacionEditor } from './components/Cotizaciones/CotizacionEditor';
import { CotizacionDetalle } from './components/Cotizaciones/CotizacionDetalle';
import { PDFFullPageLeolca } from './components/Cotizaciones/PDFFullPageLeolca';
import { PDFFullPageMoodboard } from './components/Cotizaciones/PDFFullPageMoodboard';
import { Pago, CotizacionEvento } from './types';
import { PortalCliente } from './components/Portal/PortalCliente';
import { PortalPDF } from './components/Portal/PortalPDF';


import { ProveedoresList } from './components/Proveedores/ProveedoresList';
import { ComprasProveedorList } from './components/ComprasProveedor/ComprasProveedorList';
import { SolicitudesProveedorListPage } from './components/SolicitudesProveedor/SolicitudesProveedorListPage';
import { SolicitudProveedorDetallePage } from './components/SolicitudesProveedor/SolicitudProveedorDetallePage';

import { CuentasPorCobrar } from './components/Finanzas/CuentasPorCobrar';
import { CuentasPorPagarMain } from './components/Finanzas/CuentasPorPagarMain';
import { TableroProduccionPage } from './components/TableroProduccion/TableroProduccionPage';
import { PendientesCompletarPage } from './components/Pendientes/PendientesCompletarPage';
import { ExpedienteEquipoPage } from './components/Expediente/ExpedienteEquipoPage';
import { ProyectosPage } from './components/Proyectos/ProyectosPage';
import { ProyectoDetallePage } from './components/Proyectos/ProyectoDetallePage';
import { ReparacionesListPage } from './components/Reparaciones/ReparacionesListPage';
import { ReparacionDetallePage } from './components/Reparaciones/ReparacionDetallePage';

function ExpedienteEquipoRoute(props: { ordenesTrabajo: any[]; cotizaciones: any[]; ajustes: any }) {
  const { ordenId } = useParams<{ ordenId: string }>();
  return <ExpedienteEquipoPage key={ordenId} {...props} />;
}
import { PlanSemanalMain } from './components/PlanProduccion/PlanSemanalMain';
import { TrazabilidadList } from './components/Trazabilidad/TrazabilidadList';
import { OrdenesTrabajoList } from './components/OrdenesTrabajo/OrdenesTrabajoList';
import { PresupuestosList } from './components/Presupuestos/PresupuestosList';
import { ClientesList } from './components/Clientes/ClientesList';
import { CalculadoraPage } from './components/Calculadora/CalculadoraPage';
import { ProductosList } from './components/Productos/ProductosList';
import { CatalogoCostosMain } from './components/CatalogoCostos/CatalogoCostosMain';
import { InventarioList } from './components/Inventario/InventarioList';
import { AjustesForm } from './components/Ajustes/AjustesForm';
import { PlantillasList } from './components/Plantillas/PlantillasList';
import { EquipoManager } from './components/Equipo/EquipoManager';
import { NotasManager } from './components/Notas/NotasManager';
import { CalidadPage } from './components/Calidad/CalidadPage';
import { notificarCarteraActualizada } from './components/Cobros/carteraApi';
import { Toaster } from './components/ui/sonner';
import { useSupabaseData } from './hooks/useSupabaseData';
import { useRolOrganizacion } from './hooks/useRolOrganizacion';
import { toast } from "sonner";
import { supabase } from './utils/supabase/client';
import { Session } from '@supabase/supabase-js';
import { Login } from './components/Auth/Login';
import { PrimerIngresoPassword } from './components/Cuenta/PrimerIngresoPassword';
import { BASE_URL } from './utils/api';
import {
  CLAVE_AVISO_LOGIN,
  EVENTO_CUENTA_DESACTIVADA,
  EVENTO_DEBE_CAMBIAR_PASSWORD,
  MENSAJE_CUENTA_DESACTIVADA,
  instalarGuardiaCuenta,
} from './utils/cuentaGuardia';
import { WelcomeTour } from './components/WelcomeTour';
import { Routes, Route, useNavigate, useLocation, Navigate, useParams } from 'react-router-dom';

// Observa las respuestas 403 del API (cuenta desactivada / contraseña temporal pendiente)
instalarGuardiaCuenta(BASE_URL);

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState<Session | null>(null);
  const [isInitializingAuth, setIsInitializingAuth] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setIsInitializingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);


  // Verificar si se debe abrir vista PDF desde URL
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const pdfId = urlParams.get('pdf');
    
    if (pdfId && location.pathname === '/') {
      navigate(`/cotizaciones/${pdfId}/pdf`);
    }
  }, [navigate, location.pathname]);

  const {
    clientes,
    categoriasCliente,
    crearCategoriaCliente,
    actualizarCategoriaCliente,
    eliminarCategoriaCliente,

    proveedores,
    comprasProveedor,
    cotizacionEventos,
    crearCotizacionEvento,
    ordenesTrabajo,
    lineasProducto,
    fasesProduccion,
    moverOrdenKanban,
    actualizarOrdenTrabajo,
    generarOrdenesDesdeCotizacion,
    presupuestos,
    crearPresupuesto,
    actualizarPresupuesto,
    eliminarPresupuesto,
    crearProveedor,
    actualizarProveedor,
    eliminarProveedor,
    crearCompraProveedor,
    actualizarCompraProveedor,
    productos,
    categoriasProducto,
    crearCategoriaProducto,
    actualizarCategoriaProducto,
    eliminarCategoriaProducto,
    cotizaciones,
    pagos,
    ajustes,
    plantillas,
    loading,
    serverError,
    useLocalData,
    crearCliente,
    actualizarCliente,
    eliminarCliente,
    obtenerMovimientosInventario,
    registrarMovimientoInventario,
    crearProducto,
    actualizarProducto,
    eliminarProducto,
    crearCotizacion,
    actualizarCotizacion,
    eliminarCotizacion,
    duplicarCotizacion,
    generarTokenPortal,
    crearPago,
    pagosProveedor,
    crearPagoProveedor,
    obtenerPagosPorCotizacion,
    calcularSaldoPendiente,
    actualizarAjustes,
    crearPlantilla,
    actualizarPlantilla,
    eliminarPlantilla,
    guardarComoPlantilla,
    onExportPDF,
    organizacion,
    notasList,
    crearNota,
    actualizarNota,
    eliminarNota,
    erroresCarga,
    reintentandoCarga,
    reintentarRecursosFallidos,
    loadData,
  } = useSupabaseData(session?.access_token);

  // Fuente única de rol real del usuario desde perfiles_organizacion (sin user_metadata)
  const {
    rolActual,
    errorRol,
    reintentarRol,
    debeCambiarPassword,
    cuentaActiva,
  } = useRolOrganizacion(session, organizacion?.id);

  // Contraseña temporal pendiente: el perfil lo dice, o el API respondió 403 debe_cambiar_password
  const [forzarCambioPassword, setForzarCambioPassword] = useState(false);
  const mostrarPrimerIngreso = Boolean(session) && (debeCambiarPassword || forzarCambioPassword);

  useEffect(() => {
    const alForzarCambio = () => setForzarCambioPassword(true);
    window.addEventListener(EVENTO_DEBE_CAMBIAR_PASSWORD, alForzarCambio);
    return () => window.removeEventListener(EVENTO_DEBE_CAMBIAR_PASSWORD, alForzarCambio);
  }, []);

  // Cuenta desactivada (perfil o 403 cuenta_desactivada): cerrar sesión con aviso en el login
  useEffect(() => {
    const cerrarPorDesactivacion = () => {
      try {
        sessionStorage.setItem(CLAVE_AVISO_LOGIN, MENSAJE_CUENTA_DESACTIVADA);
      } catch {
        // sin sessionStorage: el cierre de sesión igual procede
      }
      supabase.auth.signOut();
    };
    if (session && !cuentaActiva) cerrarPorDesactivacion();
    window.addEventListener(EVENTO_CUENTA_DESACTIVADA, cerrarPorDesactivacion);
    return () => window.removeEventListener(EVENTO_CUENTA_DESACTIVADA, cerrarPorDesactivacion);
  }, [session, cuentaActiva]);

  const alGuardarPasswordPropia = async () => {
    setForzarCambioPassword(false);
    await reintentarRol();
    await loadData();
    toast.success('Contraseña actualizada');
  };

  // Mostrar aviso con botón Reintentar si falló la lectura del rol real desde perfiles_organizacion
  useEffect(() => {
    if (errorRol) {
      toast.error('No se pudo verificar tu rol', {
        description: `${errorRol} Se aplica acceso de usuario estándar temporalmente.`,
        action: {
          label: 'Reintentar',
          onClick: () => {
            reintentarRol();
          },
        },
        duration: 10000,
      });
    }
  }, [errorRol, reintentarRol]);

  // Mostrar error del servidor o notificación de modo local
  useEffect(() => {
    if (useLocalData) {
      toast.warning('Modo sin conexión', {
        description: serverError
          ? `No se pudieron cargar datos: ${serverError}`
          : 'El servidor no está disponible. Los datos se guardarán localmente en tu navegador. Recarga la página cuando el servidor esté listo.',
        duration: 8000,
      });
    }
  }, [useLocalData, serverError]);

  // Navegación
  const manejarNavegacion = (pagina: string) => {
    if (pagina === 'dashboard') navigate('/');
    else navigate(`/${pagina}`);
  };

  // Cotizaciones
  const manejarNuevaCotizacion = () => {
    navigate('/cotizaciones/nueva');
  };

  const manejarVerCotizacion = (id: string) => {
    navigate(`/cotizaciones/${id}`);
  };

  const manejarEditarCotizacion = (id: string) => {
    navigate(`/cotizaciones/${id}/editar`);
  };

  const manejarDuplicarCotizacion = async (id: string) => {
    try {
      const cotizacionDuplicada = await duplicarCotizacion(id);
      if (cotizacionDuplicada) {
        toast.success(`Cotización duplicada como ${cotizacionDuplicada.folio}`);
        navigate(`/cotizaciones/${cotizacionDuplicada.id}/editar`);
      }
    } catch (error) {
      toast.error('Error al duplicar cotización', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarEliminarCotizacion = async (id: string) => {
    try {
      await eliminarCotizacion(id);
      toast.success('Cotización eliminada');
      if (location.pathname.includes(id)) {
        navigate('/cotizaciones');
      }
    } catch (error) {
      toast.error('Error al eliminar cotización', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarGuardarCotizacion = async (data: any, isNew: boolean, currentId?: string) => {
    try {
      const esNuevaVersion = data.cotizacion_padre_id !== undefined;

      if (isNew || esNuevaVersion) {
        const nuevaCotizacion = await crearCotizacion(data);
        if (!nuevaCotizacion?.id || !nuevaCotizacion?.folio) {
          throw new Error('El servidor no devolvió una cotización válida.');
        }
        await crearCotizacionEvento({
          cotizacion_id: nuevaCotizacion.id,
          evento: esNuevaVersion ? `Nueva versión (v${nuevaCotizacion.version}) creada` : `Cotización ${nuevaCotizacion.folio} creada`
        , organizacion_id: localStorage.getItem('org_id') || '' });
        toast.success(
          esNuevaVersion 
            ? `Nueva versión (v${nuevaCotizacion.version}) creada exitosamente` 
            : `Cotización ${nuevaCotizacion.folio} creada`
        );
        navigate(`/cotizaciones/${nuevaCotizacion.id}`);
      } else if (currentId) {
        await actualizarCotizacion(currentId, data);
        await crearCotizacionEvento({
          cotizacion_id: currentId,
          evento: 'Cotización actualizada'
        , organizacion_id: localStorage.getItem('org_id') || '' });
        toast.success('Cotización actualizada');
        navigate(`/cotizaciones/${currentId}`);
      }
    } catch (error) {
      toast.error('Error al guardar cotización', {
        description: error instanceof Error ? error.message : undefined,
        duration: 8000,
      });
    }
  };

  const manejarCambiarEstado = async (id: string, estado: any) => {
    try {
      await actualizarCotizacion(id, { estado });
      await crearCotizacionEvento({
        cotizacion_id: id,
        evento: `Estado cambiado a: ${estado}`
      , organizacion_id: localStorage.getItem('org_id') || '' });
      toast.success(`Estado cambiado a ${estado}`);
    } catch (error) {
      toast.error('Error al cambiar estado', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarVerPDF = (cotizacion: any) => {
    navigate(`/cotizaciones/${cotizacion.id}/pdf`);
  };

  const manejarGenerarTokenPortal = async (id: string) => {
    try {
      const result = await generarTokenPortal(id);
      const portalUrl = `${window.location.origin}/cotizacion/${result.token}`;
      toast.success('Link del portal generado');
      return { ...result, portalUrl };
    } catch (error) {
      toast.error('Error al generar link del portal', {
        description: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  };

  const manejarExportarPDF = (cotizacion: any) => {
    try {
      onExportPDF(cotizacion);
      toast.success(`Abriendo vista PDF de cotización ${cotizacion.folio}`);
    } catch (error) {
      toast.error('Error al abrir vista PDF', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarVolverACotizaciones = () => {
    navigate('/cotizaciones');
  };

  // CRUD handlers para clientes
  const manejarCrearCliente = async (clienteData: any) => {
    try {
      const clienteCreado = await crearCliente(clienteData);
      toast.success('Cliente creado exitosamente');
      return clienteCreado;
    } catch (error) {
      toast.error('Error al crear cliente', {
        description: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  };

  const manejarActualizarCliente = async (id: string, clienteData: any) => {
    try {
      await actualizarCliente(id, clienteData);
      toast.success('Cliente actualizado exitosamente');
    } catch (error) {
      toast.error('Error al actualizar cliente', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarEliminarCliente = async (id: string) => {
    try {
      await eliminarCliente(id);
      toast.success('Cliente eliminado');
    } catch (error: any) {
      toast.error('No se pudo eliminar el cliente', {
        description: error?.detalle || (error instanceof Error ? error.message : String(error))
      });
    }
  };

  // CRUD handlers para productos
  const manejarCrearProducto = async (productoData: any) => {
    try {
      await crearProducto(productoData);
      toast.success('Producto creado exitosamente');
    } catch (error) {
      toast.error('Error al crear producto', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarActualizarProducto = async (id: string, productoData: any) => {
    try {
      await actualizarProducto(id, productoData);
      toast.success('Producto actualizado exitosamente');
    } catch (error) {
      toast.error('Error al actualizar producto', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  const manejarEliminarProducto = async (id: string) => {
    try {
      await eliminarProducto(id);
      toast.success('Producto eliminado');
    } catch (error) {
      toast.error('Error al eliminar producto', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  // Handler para ajustes
  const manejarActualizarAjustes = async (nuevosAjustes: any) => {
    try {
      await actualizarAjustes(nuevosAjustes);
      toast.success('Ajustes guardados exitosamente');
    } catch (error) {
      toast.error('Error al guardar ajustes', {
        description: error instanceof Error ? error.message : String(error)
      });
    }
  };

  // Handler para pagos
  const manejarCrearPago = async (pagoData: Omit<Pago, 'id'>): Promise<boolean> => {
    try {
      await crearPago(pagoData);
      if (pagoData.cotizacion_id) {
        await crearCotizacionEvento({
          cotizacion_id: pagoData.cotizacion_id,
          evento: `Pago registrado por $${pagoData.monto} (${pagoData.metodo_pago})`
        , organizacion_id: localStorage.getItem('org_id') || '' });
      }
      toast.success('Pago registrado');
      notificarCarteraActualizada();
      return true;
    } catch (error) {
      toast.error('Error al registrar pago', {
        description: error instanceof Error ? error.message : String(error)
      });
      return false;
    }
  };



  // Plantillas handlers
  const manejarCrearPlantilla = async (data: any) => {
    try {
      const result = await crearPlantilla(data);
      toast.success('Plantilla creada');
      return result;
    } catch (error) {
      toast.error('Error al crear plantilla', {
        description: error instanceof Error ? error.message : undefined
      });
      throw error;
    }
  };

  const manejarActualizarPlantilla = async (id: string, data: any) => {
    try {
      await actualizarPlantilla(id, data);
      toast.success('Plantilla actualizada');
    } catch (error) {
      toast.error('Error al actualizar plantilla', {
        description: error instanceof Error ? error.message : undefined
      });
    }
  };

  const manejarEliminarPlantilla = async (id: string) => {
    try {
      await eliminarPlantilla(id);
      toast.success('Plantilla eliminada');
    } catch (error) { toast.error('Error al eliminar plantilla', {
        description: error instanceof Error ? error.message : String(error)
      }); }
  };

  const manejarGuardarComoPlantilla = async (nombre: string, descripcion: string, data: any) => {
    try {
      const result = await guardarComoPlantilla(nombre, descripcion, data);
      toast.success(`Plantilla "${nombre}" guardada`);
      return result;
    } catch (error) {
      toast.error('Error al guardar plantilla', {
        description: error instanceof Error ? error.message : undefined
      });
      throw error;
    }
  };

  // Helper para determinar la página actual del layout
  const getCurrentPage = () => {
    const path = location.pathname;
    if (path === '/') return 'dashboard';
    if (path.startsWith('/proyectos')) return 'proyectos';
    if (path.startsWith('/reparaciones')) return 'reparaciones';
    if (path.startsWith('/cotizaciones')) return 'cotizaciones';
    if (path.startsWith('/clientes')) return 'clientes';

    if (path.startsWith('/proveedores')) return 'proveedores';
    if (path.startsWith('/compras')) return 'compras';
    if (path.startsWith('/solicitudes-proveedor')) return 'solicitudes-proveedor';

    if (path.startsWith('/cxc')) return 'cxc';
    if (path.startsWith('/cxp')) return 'cxp';
    if (path.startsWith('/produccion') || path.startsWith('/ordenes-trabajo')) return 'produccion';
    if (path.startsWith('/tablero-produccion')) return 'tablero-produccion';
    if (path.startsWith('/pendientes-completar')) return 'pendientes-completar';
    if (path.startsWith('/calidad')) return 'calidad';
    if (path.startsWith('/plan-semanal')) return 'plan-semanal';
    if (path.startsWith('/presupuestos')) return 'presupuestos';
    if (path.startsWith('/trazabilidad')) return 'trazabilidad';
    if (path.startsWith('/productos')) return 'productos';
    if (path.startsWith('/catalogo-costos')) return 'catalogo-costos';
    if (path.startsWith('/ajustes')) return 'ajustes';
    if (path.startsWith('/plantillas')) return 'plantillas';
    if (path.startsWith('/equipo')) return 'equipo';
    if (path.startsWith('/inventario')) return 'inventario';
    if (path.startsWith('/calculadora')) return 'calculadora';
    if (path.startsWith('/notas')) return 'notas';
    return 'dashboard';
  };

  const renderizarContenido = () => {
    return (
      <Routes>
        <Route path="/" element={
          <DashboardMain
            cotizaciones={cotizaciones}
            clientes={clientes}
            productos={productos}
            pagos={pagos}
            loading={loading}
            onNuevaCotizacion={manejarNuevaCotizacion}
            onVerCotizacion={manejarVerCotizacion}
            onNavigate={manejarNavegacion}
            organizacion={organizacion}
          />
        } />
        
        <Route path="/cotizaciones" element={
          <CotizacionesList
            cotizaciones={cotizaciones}
            loading={loading}
            onNuevaCotizacion={manejarNuevaCotizacion}
            onVerCotizacion={manejarVerCotizacion}
            onDuplicarCotizacion={manejarDuplicarCotizacion}
            onEliminarCotizacion={manejarEliminarCotizacion}
          />
        } />

        <Route path="/cotizaciones/nueva" element={
          <CotizacionEditor
            clientes={clientes}
            productos={productos}
            categorias={categoriasProducto}
            plantillas={plantillas}
            ajustes={ajustes}
            onGuardar={(data) => manejarGuardarCotizacion(data, true)}
            onVolver={manejarVolverACotizaciones}
            onExportPDF={manejarExportarPDF}
            onVerPDF={manejarVerPDF}
            onCrearCliente={manejarCrearCliente}
            onGuardarComoPlantilla={manejarGuardarComoPlantilla}
            esNueva={true}
          />
        } />

        <Route path="/cotizaciones/:id/editar" element={
          <CotizacionEditorWrapper
            cotizaciones={cotizaciones}
            loading={loading}
            clientes={clientes}
            productos={productos}
            categorias={categoriasProducto}
            plantillas={plantillas}
            ajustes={ajustes}
            onGuardar={manejarGuardarCotizacion}
            onVolver={manejarVolverACotizaciones}
            onExportPDF={manejarExportarPDF}
            onVerPDF={manejarVerPDF}
            onDuplicar={manejarDuplicarCotizacion}
            onCrearCliente={manejarCrearCliente}
            onGuardarComoPlantilla={manejarGuardarComoPlantilla}
          />
        } />

        <Route path="/plantillas" element={
          <PlantillasList
            plantillas={plantillas}
            loading={loading}
            onCrearPlantilla={manejarCrearPlantilla}
            onActualizarPlantilla={manejarActualizarPlantilla}
            onEliminarPlantilla={manejarEliminarPlantilla}
          />
        } />

        <Route path="/cotizaciones/:id" element={
          <CotizacionDetalleWrapper 
            cotizaciones={cotizaciones}
            loading={loading}
            clientes={clientes}
            productos={productos}
            ajustes={ajustes}
            obtenerPagosPorCotizacion={obtenerPagosPorCotizacion}
            calcularSaldoPendiente={calcularSaldoPendiente}
            onVolver={manejarVolverACotizaciones}
            onEditar={manejarEditarCotizacion}
            onExportPDF={manejarExportarPDF}
            onVerPDF={manejarVerPDF}
            onCambiarEstado={manejarCambiarEstado}
            onCrearPago={manejarCrearPago}
            onGenerarTokenPortal={manejarGenerarTokenPortal}
            proveedores={proveedores}
            comprasProveedor={comprasProveedor}
            onCrearCompraProveedor={crearCompraProveedor}
            onRegistrarMovimientoInventario={registrarMovimientoInventario}
            onGenerarOrdenesTrabajo={generarOrdenesDesdeCotizacion}
            cotizacionEventos={cotizacionEventos}
          />
        } />

        <Route path="/cotizaciones/:id/pdf" element={
          <PDFFullPageWrapper 
            cotizaciones={cotizaciones}
            loading={loading}
            clientes={clientes}
            productos={productos}
            ajustes={ajustes}
            onVolver={manejarVolverACotizaciones}
            onExportPDF={manejarExportarPDF}
          />
        } />

        <Route path="/clientes" element={
          <ClientesList
            clientes={clientes}
            categorias={categoriasCliente}
            loading={loading}
            onCrearCliente={manejarCrearCliente}
            onActualizarCliente={manejarActualizarCliente}
            onEliminarCliente={manejarEliminarCliente}
            onCrearCategoria={crearCategoriaCliente}
            onActualizarCategoria={actualizarCategoriaCliente}
            onEliminarCategoria={eliminarCategoriaCliente}
          />
        } />


        <Route path="/inventario" element={
          <InventarioList
            productos={productos}
            loading={loading}
            obtenerMovimientosInventario={obtenerMovimientosInventario}
            registrarMovimientoInventario={registrarMovimientoInventario}
            onRecargarProductos={loadData}
          />
        } />


        <Route path="/proveedores" element={
          <ProveedoresList
            proveedores={proveedores}
            productos={productos}
            loading={loading}
            onCrearProveedor={crearProveedor}
            onActualizarProveedor={actualizarProveedor}
            onEliminarProveedor={eliminarProveedor}
          />
        } />

        <Route path="/compras" element={
          <ComprasProveedorList
            compras={comprasProveedor}
            proveedores={proveedores}
            productos={productos}
            loading={loading}
            onCrearCompraProveedor={crearCompraProveedor}
            onRecibirCompra={(id, opts) =>
              actualizarCompraProveedor(id, {
                estado: 'Recibida',
                ...(opts?.confirmo_doble ? { confirmo_doble: true } : {}),
              } as any)
            }
            rolActual={rolActual}
          />
        } />

        <Route path="/solicitudes-proveedor" element={<SolicitudesProveedorListPage />} />
        <Route path="/solicitudes-proveedor/:id" element={<SolicitudProveedorDetallePage proveedores={proveedores} />} />


        <Route path="/cxc" element={
          <CuentasPorCobrar
            cotizaciones={cotizaciones}
            pagos={pagos}
            clientes={clientes}
            loading={loading}
            onCrearPago={crearPago}
          />
        } />

        <Route path="/cxp" element={
          <CuentasPorPagarMain
            compras={comprasProveedor}
            pagos={pagosProveedor}
            proveedores={proveedores}
            productos={productos}
            loading={loading}
            onCrearPago={crearPagoProveedor}
            session={session}
            onRecargarProductos={loadData}
          />
        } />
        

        <Route path="/presupuestos" element={
          <PresupuestosList
            presupuestos={presupuestos}
            clientes={clientes}
            loading={loading}
            onSave={crearPresupuesto}
            onUpdate={actualizarPresupuesto}
            onDelete={eliminarPresupuesto}
          />
        } />

        <Route path="/produccion" element={
          <OrdenesTrabajoList
            ordenes={ordenesTrabajo}
            clientes={clientes}
            loading={loading}
            onActualizarOrden={actualizarOrdenTrabajo}
            onRecargarOrdenes={loadData}
            session={session}
            ajustes={ajustes}
          />
        } />

        <Route path="/ordenes-trabajo" element={
          <OrdenesTrabajoList
            ordenes={ordenesTrabajo}
            clientes={clientes}
            loading={loading}
            onActualizarOrden={actualizarOrdenTrabajo}
            onRecargarOrdenes={loadData}
            session={session}
            ajustes={ajustes}
          />
        } />
                  <Route path="/tablero-produccion" element={
            <TableroProduccionPage
              session={session}
              ajustes={ajustes}
            />
          } />
          <Route path="/pendientes-completar" element={
            <PendientesCompletarPage
              session={session}
              onRecargarOrdenes={loadData}
            />
          } />
          <Route path="/expediente/:ordenId" element={
            <ExpedienteEquipoRoute
              ordenesTrabajo={ordenesTrabajo}
              cotizaciones={cotizaciones}
              ajustes={ajustes}
            />
          } />
          <Route path="/proyectos" element={
            <ProyectosPage clientes={clientes} />
          } />
          <Route path="/proyectos/:id" element={
            <ProyectoDetallePage clientes={clientes} />
          } />
          <Route path="/reparaciones" element={<ReparacionesListPage />} />
          <Route path="/reparaciones/:id" element={<ReparacionDetallePage />} />
          <Route path="/calidad" element={
            <CalidadPage
              ordenesTrabajo={ordenesTrabajo}
              lineasProducto={lineasProducto}
              ajustes={ajustes}
              tabInicial="inspecciones"
            />
          } />
          <Route path="/calidad/plantillas" element={
            <CalidadPage
              ordenesTrabajo={ordenesTrabajo}
              lineasProducto={lineasProducto}
              ajustes={ajustes}
              tabInicial="plantillas"
            />
          } />
          <Route path="/plan-semanal" element={
            <PlanSemanalMain
              ordenesTrabajo={ordenesTrabajo}
              productos={productos}
              session={session}
            />
          } />
          <Route path="/trazabilidad" element={
          <TrazabilidadList
            eventos={cotizacionEventos}
            cotizaciones={cotizaciones}
            loading={loading}
          />
        } />
        <Route path="/productos" element={
          <ProductosList
            productos={productos}
            categorias={categoriasProducto}
            loading={loading}
            onCrearProducto={manejarCrearProducto}
            onActualizarProducto={manejarActualizarProducto}
            onEliminarProducto={manejarEliminarProducto}
            onCrearCategoria={crearCategoriaProducto}
            onActualizarCategoria={actualizarCategoriaProducto}
            onEliminarCategoria={eliminarCategoriaProducto}
          />
        } />

        <Route path="/catalogo-costos" element={
          <CatalogoCostosMain
            session={session}
            organizacion={organizacion}
            rolActual={rolActual}
            errorRol={errorRol}
            onReintentarRol={reintentarRol}
          />
        } />

        <Route path="/calculadora" element={<CalculadoraPage />} />

        <Route path="/notas" element={
          <NotasManager
            notasList={notasList}
            productos={productos}
            loading={loading}
            onCrearNota={crearNota}
            onActualizarNota={actualizarNota}
            onEliminarNota={eliminarNota}
            session={session}
            ajustes={ajustes}
          />
        } />

        <Route path="/ajustes" element={
          <AjustesForm
            ajustes={ajustes}
            onActualizarAjustes={manejarActualizarAjustes}
          />
        } />

        <Route path="/equipo" element={
          <EquipoManager
            token={session?.access_token || ''}
            rolActual={rolActual}
            errorRol={errorRol}
            onReintentarRol={reintentarRol}
          />
        } />
        
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  };



  if (isInitializingAuth) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (location.pathname.startsWith('/cotizacion/')) {
    return (
      <>
        <Routes>
          <Route path="/cotizacion/:token" element={<PortalCliente />} />
          <Route path="/cotizacion/:token/pdf" element={<PortalPDF />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster />
      {session && <WelcomeTour session={session} />}
      </>
    );
  }

  if (!session) {
    return <Login />;
  }

  if (mostrarPrimerIngreso) {
    return (
      <>
        <PrimerIngresoPassword email={session.user?.email} onGuardado={alGuardarPasswordPropia} />
        <Toaster />
      </>
    );
  }

  // ── Ruta PDF standalone (fuera del layout) ──
  if (location.pathname.match(/^\/cotizaciones\/[^/]+\/pdf$/)) {
    const pdfId = location.pathname.split('/')[2];
    const cotizacion = cotizaciones.find((c: any) => c.id === pdfId);
    if (!cotizacion) {
      if (loading) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-gray-100">
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
              <p className="text-gray-600 text-sm">Cargando cotización…</p>
            </div>
          </div>
        );
      }
      return <div className="p-8 text-muted-foreground">Cotización no encontrada</div>;
    }
    const cliente = clientes.find((c: any) => c.id === cotizacion.cliente_id);
    return (
      <>
        <PDFFullPageMoodboard
          cotizacion={cotizacion}
          cliente={cliente}
          productos={productos}
          ajustes={ajustes}
          onVolver={manejarVolverACotizaciones}
          onExportPDF={manejarExportarPDF}
        />
        <Toaster />
      {session && <WelcomeTour session={session} />}
      </>
    );
  }

  return (
    <>
      <ModernLayout
        currentPage={getCurrentPage()}
        onNavigate={manejarNavegacion}
        session={session}
        organizacion={organizacion}
        loading={loading}
      >
        {erroresCarga.length > 0 && (
          <div
            role="alert"
            className="mx-4 mt-4 sm:mx-6 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-medium">
                  No se pudieron cargar algunos datos: {erroresCarga.map((e) => e.etiqueta).join(', ')}.
                </p>
                <p className="text-xs opacity-90 mt-0.5">
                  El resto del sistema sigue disponible y no se borraron datos ya cargados.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={reintentarRecursosFallidos}
              disabled={reintentandoCarga}
              className="border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${reintentandoCarga ? 'animate-spin' : ''}`} />
              {reintentandoCarga ? 'Reintentando…' : 'Reintentar'}
            </Button>
          </div>
        )}
        {renderizarContenido()}
      </ModernLayout>
      <Toaster />
      {session && <WelcomeTour session={session} />}
    </>
  );
}

function CotizacionEditorWrapper({ cotizaciones, loading, onGuardar, ...props }: any) {
  const { id } = useParams();
  if (!id || id === 'undefined' || id === 'null') return <Navigate to="/cotizaciones" replace />;
  const cotizacion = cotizaciones.find((c: any) => c.id === id);
  if (!cotizacion && id) {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-accent-blue" />
            <p className="text-muted-foreground text-sm">Cargando cotización…</p>
          </div>
        </div>
      );
    }
    return <div className="p-8 text-muted-foreground">Cotización no encontrada</div>;
  }
  const handleGuardar = (data: any) => onGuardar(data, false, id);
  return <CotizacionEditor cotizacion={cotizacion} onGuardar={handleGuardar} {...props} />;
}

function CotizacionDetalleWrapper({ cotizaciones, loading, ...props }: any) {
  const { id } = useParams();
  const navigate = useNavigate();
  if (!id || id === 'undefined' || id === 'null') return <Navigate to="/cotizaciones" replace />;
  const cotizacion = cotizaciones.find((c: any) => c.id === id);
  if (!cotizacion) {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-20">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-accent-blue" />
            <p className="text-muted-foreground text-sm">Cargando cotización…</p>
          </div>
        </div>
      );
    }
    return <div className="p-8 text-muted-foreground">Cotización no encontrada</div>;
  }
  const currentCliente = props.clientes.find((cl: any) => cl.id === cotizacion.cliente_id);
  const pagos = props.obtenerPagosPorCotizacion(id);
  const saldoPendiente = props.calcularSaldoPendiente(id);
  const eventosCotizacion = Array.isArray(props.cotizacionEventos)
    ? props.cotizacionEventos.filter((ev: any) => ev.cotizacion_id === id)
    : [];
  return (
    <CotizacionDetalle
      cotizacion={cotizacion}
      todasLasCotizaciones={cotizaciones}
      comprasProveedor={props.comprasProveedor}
      cliente={currentCliente}
      pagos={pagos}
      saldoPendiente={saldoPendiente}
      eventos={eventosCotizacion}
      onVerCotizacion={(vid) => navigate(`/cotizaciones/${vid}`)}
      {...props}
    />
  );
}

function PDFFullPageWrapper({ cotizaciones, loading, ...props }: any) {
  const { id } = useParams();
  if (!id || id === 'undefined' || id === 'null') return <Navigate to="/cotizaciones" replace />;
  const cotizacion = cotizaciones.find((c: any) => c.id === id);
  if (!cotizacion) {
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100">
          <div className="flex flex-col items-center gap-4">
            <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
            <p className="text-gray-600 text-sm">Cargando cotización…</p>
          </div>
        </div>
      );
    }
    return <div>Cotización no encontrada</div>;
  }
  const cliente = props.clientes.find((c: any) => c.id === cotizacion.cliente_id);
  return <PDFFullPageLeolca cotizacion={cotizacion} cliente={cliente} {...props} />;
}

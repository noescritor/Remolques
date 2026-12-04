import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../utils/supabase/client';
import { Cliente, Producto, Cotizacion, Pago, Ajustes, Plantilla, PerfilOrganizacion, InvitacionEquipo, MovimientoInventario, CategoriaProducto, CategoriaCliente, NotaSimple, Proveedor, CompraProveedor, CotizacionEvento, OrdenTrabajo, Presupuesto } from '../types';
import { toast } from 'sonner';
// Remueve la barra final para evitar URLs duplicadas como //clientes
import { BASE_URL } from '../utils/api';
import { normalizarAjustes } from '../utils/ajustes';
import {
  cargarRecursosIndependientes,
  actualizarErrorRecurso,
  combinarErroresTrasReintento,
  type ErrorCargaRecurso,
  type RecursoCargable,
} from '../utils/cargaDatosResiliente';

const getHeaders = (token?: string) => ({
  'Content-Type': 'application/json',
  ...(token ? { 'Authorization': `Bearer ${token}` } : {})
});

const parseResponse = async (label: string, response: Response) => {
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`${label}: respuesta no JSON (${text.slice(0, 120) || 'vacía'})`);
  }
  if (!response.ok) {
    const detalle = data?.error || data?.message || `Error ${response.status}`;
    const err: any = new Error(`${label}: ${detalle}`);
    err.status = response.status;
    err.codigo = data?.codigo;
    err.detalle = detalle;
    throw err;
  }
  return data;
};

const fetchJson = async (label: string, url: string, token?: string) => {
  const response = await fetch(url, { headers: getHeaders(token) });
  return parseResponse(label, response);
};

const sendJson = async (label: string, url: string, token: string | undefined, init: RequestInit = {}) => {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...getHeaders(token),
      ...(init.headers || {}),
    },
  });
  return parseResponse(label, response);
};

/**
 * Normaliza los campos NUMERIC de Postgres (que PostgREST/pg puede serializar como string)
 * a number en un solo lugar para toda la app.
 */
function normalizarProductoNumerico(p: any): Producto {
  if (!p || typeof p !== 'object') return p;
  const toNum = (v: unknown, fallback = 0): number => {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const toOptNum = (v: unknown): number | null => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    ...p,
    precio_unitario: toNum(p.precio_unitario, 0),
    costo: p.costo === null || p.costo === undefined ? p.costo : toNum(p.costo, 0),
    stock_actual: toNum(p.stock_actual, 0),
    stock_reservado: toNum(p.stock_reservado, 0),
    stock_minimo: toNum(p.stock_minimo, 0),
    ultimo_costo_compra: toOptNum(p.ultimo_costo_compra),
  };
}

export function useSupabaseData(token?: string) {
  const [organizacion, setOrganizacion] = useState<any>(null);
  const [organizacionesList, setOrganizacionesList] = useState<any[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cotizaciones, setCotizaciones] = useState<Cotizacion[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [equipo, setEquipo] = useState<PerfilOrganizacion[]>([]);
  const [invitaciones, setInvitaciones] = useState<InvitacionEquipo[]>([]);
  const [categoriasProducto, setCategoriasProducto] = useState<CategoriaProducto[]>([]);
  const [categoriasCliente, setCategoriasCliente] = useState<CategoriaCliente[]>([]);
  const [notasList, setNotasList] = useState<NotaSimple[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [comprasProveedor, setComprasProveedor] = useState<CompraProveedor[]>([]);
  
  const [pagosProveedor, setPagosProveedor] = useState<any[]>([]);
  
  const [ordenesTrabajo, setOrdenesTrabajo] = useState<OrdenTrabajo[]>([]);
  const [lineasProducto, setLineasProducto] = useState<any[]>([]);
  const [fasesProduccion, setFasesProduccion] = useState<any[]>([]);
  const [presupuestos, setPresupuestos] = useState<Presupuesto[]>([]);



  const [cotizacionEventos, setCotizacionEventos] = useState<CotizacionEvento[]>([]);

  const [ajustes, setAjustes] = useState<Ajustes>({
    iva_por_defecto: 0.16,
    validez_por_defecto: 30,
    nota_por_defecto: 'Gracias por su preferencia. Esta cotización tiene una validez de {validez_dias} días.',
    prefijo_folio: '',
    offset_folio: 1,
    nombre_empresa: 'IDEALLY',
    tagline: 'Arte . Diseño . Ingeniería',
    direccion: 'Retorno Pascual Mendoza 27, Puebla, Pue. 72260',
    telefono: '+52 22 1120 2976',
    email: 'ventas@ideally.com.mx',
    sitio_web: 'www.ideally.com.mx',
    cuenta_bancaria: '',
    resumen_servicios: {
      titulo: 'RESUMEN DE SERVICIOS',
      pago_unico: 'Servicio de pago único',
      suscripcion: 'Servicio de suscripción',
      hibrido: 'Servicio híbrido',
      setup_completo: 'Incluye setup completo',
      setup_inicial: 'Incluye setup inicial',
      periodo_label: 'Periodo:',
      meses_contratados_label: 'Meses contratados:',
      permanencia_minima_label: 'Permanencia mínima:',
      base_asientos_label: 'Base:',
      asientos_adicionales_label: 'Asientos adicionales:'
    }
  });
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [erroresCarga, setErroresCarga] = useState<ErrorCargaRecurso[]>([]);
  const [reintentandoCarga, setReintentandoCarga] = useState(false);
  const [useLocalData, setUseLocalData] = useState(false);
  

  // CRUD Categorías Producto
  const crearCategoriaProducto = async (categoria: Omit<CategoriaProducto, 'id' | 'organizacion_id'>) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_producto?select=*`, { method: 'POST',
          headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Prefer': 'return=representation' }, body: JSON.stringify(categoria) });
      if (!res.ok) throw new Error('Error creating categoria');
      const data = (await res.json())[0];
      setCategoriasProducto([...categoriasProducto, data]);
      toast.success('Categoría creada', { description: 'La categoría se creó correctamente.' });
      return data;
    } catch (error: any) {
      toast.error('Error al crear categoría', { description: error.message });
      throw error;
    }
  };

  const actualizarCategoriaProducto = async (id: string, categoria: Partial<CategoriaProducto>) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_producto?id=eq.${id}&select=*`, { method: 'PATCH', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Prefer': 'return=representation' }, body: JSON.stringify(categoria) });
      if (!res.ok) throw new Error('Error updating categoria');
      const data = (await res.json())[0];
      setCategoriasProducto(categoriasProducto.map(c => c.id === id ? data : c));
      toast.success('Categoría actualizada');
    } catch (error: any) {
      toast.error('Error al actualizar', { description: error.message });
      throw error;
    }
  };

  const eliminarCategoriaProducto = async (id: string) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_producto?id=eq.${id}`, { method: 'DELETE', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }});
      if (!res.ok) throw new Error('Error deleting categoria');
      setCategoriasProducto(categoriasProducto.filter(c => c.id !== id));
      toast.success('Categoría eliminada');
    } catch (error: any) {
      toast.error('Error al eliminar', { description: error.message });
      throw error;
    }
  };


  // CRUD Categorías Cliente
  const crearCategoriaCliente = async (categoria: Omit<CategoriaCliente, 'id' | 'organizacion_id'>) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_cliente?select=*`, { method: 'POST', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Prefer': 'return=representation' }, body: JSON.stringify(categoria) });
      if (!res.ok) throw new Error('Error creating categoria');
      const data = (await res.json())[0];
      setCategoriasCliente([...categoriasCliente, data]);
      toast.success('Categoría creada', { description: 'La categoría se creó correctamente.' });
      return data;
    } catch (error: any) {
      toast.error('Error al crear categoría', { description: error.message });
      throw error;
    }
  };

  const actualizarCategoriaCliente = async (id: string, categoria: Partial<CategoriaCliente>) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_cliente?id=eq.${id}&select=*`, { method: 'PATCH', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Prefer': 'return=representation' }, body: JSON.stringify(categoria) });
      if (!res.ok) throw new Error('Error updating categoria');
      const data = (await res.json())[0];
      setCategoriasCliente(categoriasCliente.map(c => c.id === id ? data : c));
      toast.success('Categoría actualizada');
    } catch (error: any) {
      toast.error('Error al actualizar', { description: error.message });
      throw error;
    }
  };

  const eliminarCategoriaCliente = async (id: string) => {
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_cliente?id=eq.${id}`, { method: 'DELETE', headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }});
      if (!res.ok) throw new Error('Error deleting categoria');
      setCategoriasCliente(categoriasCliente.filter(c => c.id !== id));
      toast.success('Categoría eliminada');
    } catch (error: any) {
      toast.error('Error al eliminar', { description: error.message });
      throw error;
    }
  };

  // Helper to generate ID


  const generateId = () => `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  // Helper to generate folio
  const generarFolio = (prefijo: string, numero: number): string => {
    const año = new Date().getFullYear();
    const numeroFormateado = numero.toString().padStart(5, '0');
    return prefijo ? `${prefijo}-${año}-${numeroFormateado}` : `${año}-${numeroFormateado}`;
  };
  
  // Helper to save to localStorage
  const saveToLocalStorage = (key: string, data: any) => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      console.error(`Error saving ${key} to localStorage:`, error);
    }
  };

  // Check if server is available (with retry for cold starts)
  const checkServerAvailability = async (): Promise<boolean> => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000); // 15s per attempt

        const response = await fetch(`${BASE_URL}/health`, {
          signal: controller.signal
        });

        clearTimeout(timeoutId);
        // Accept 200 (ok) or 401 (auth required = server is up) as healthy
        if (response.ok || response.status === 401) return true;
      } catch (error) {
        console.warn(`Health check attempt ${attempt}/3 failed, retrying...`);
        if (attempt < 3) {
          await new Promise(resolve => setTimeout(resolve, 2000)); // wait 2s before retry
        }
      }
    }
    return false;
  };

  // Load initial data
  const loadData = async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    
    // Check if server is available (single check, no console errors)
    const serverAvailable = await checkServerAvailability();
    
    if (!serverAvailable) {
      // Server not available - use local mode silently
      setUseLocalData(true);
      setServerError('Server unavailable');
      
      // Load from localStorage
      try {
        const localClientes = localStorage.getItem('clientes');
        const localProductos = localStorage.getItem('productos');
        const localCotizaciones = localStorage.getItem('cotizaciones');
        const localPagos = localStorage.getItem('pagos');
        const localAjustes = localStorage.getItem('ajustes');
        const localNotas = localStorage.getItem('notas_simples');
        
        setClientes(localClientes ? JSON.parse(localClientes) : []);
        setProductos(localProductos ? JSON.parse(localProductos).map(normalizarProductoNumerico) : []);
        setCotizaciones(localCotizaciones ? JSON.parse(localCotizaciones) : []);
        setPagos(localPagos ? JSON.parse(localPagos) : []);
        const localProveedores = localStorage.getItem('proveedores');
        const localCompras = localStorage.getItem('compras_proveedor');
        const localPagosProveedor = localStorage.getItem('pagos_proveedor');
        const localEventos = localStorage.getItem('cotizacion_eventos');
        
        setProveedores(localProveedores ? JSON.parse(localProveedores) : []);
        setComprasProveedor(localCompras ? JSON.parse(localCompras) : []);
        setPagosProveedor(localPagosProveedor ? JSON.parse(localPagosProveedor) : []);
        setCotizacionEventos(localEventos ? JSON.parse(localEventos) : []);

        setAjustes(normalizarAjustes(localAjustes ? JSON.parse(localAjustes) : ajustes));
        setNotasList(localNotas ? JSON.parse(localNotas) : []);
      } catch (error) {
        // Silent fail - just use empty arrays
      }
      
      setLoading(false);
      return;
    }
    
    // Server is available, try to fetch
    try {
      const organizacionData = await fetchJson('organizacion', `${BASE_URL}/organizacion`, token).catch(error => {
        console.warn('No se pudo cargar la organización:', error);
        return null;
      });

      if (organizacionData?.id === '00000000-0000-0000-0000-000000000001') {
        const listData = await fetchJson('organizaciones list', `${BASE_URL}/organizaciones`, token).catch(error => {
          console.warn('No se pudieron cargar las organizaciones:', error);
          return [];
        });
        setOrganizacionesList(listData);
      }

      const clientesData = await fetchJson('clientes', `${BASE_URL}/clientes`, token);
      const productosData = await fetchJson('productos', `${BASE_URL}/productos`, token);
      const cotizacionesData = await fetchJson('cotizaciones', `${BASE_URL}/cotizaciones`, token);
      const pagosData = await fetchJson('pagos', `${BASE_URL}/pagos`, token);

      const recursosSecundarios: RecursoCargable<any>[] = [
        {
          clave: 'ordenes',
          etiqueta: 'Órdenes de trabajo',
          cargar: () => fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token),
          onExito: (data) => setOrdenesTrabajo(Array.isArray(data) ? data : []),
        },
        {
          clave: 'lineas',
          etiqueta: 'Líneas de producción',
          cargar: () => fetchJson('lineas', `${BASE_URL}/produccion/lineas`, token),
          onExito: (data) => setLineasProducto(Array.isArray(data) ? data : []),
        },
        {
          clave: 'fases',
          etiqueta: 'Fases de producción',
          cargar: () => fetchJson('fases', `${BASE_URL}/produccion/fases`, token),
          onExito: (data) => setFasesProduccion(Array.isArray(data) ? data : []),
        },
        {
          clave: 'presupuestos',
          etiqueta: 'Presupuestos',
          cargar: () => fetchJson('presupuestos', `${BASE_URL}/presupuestos`, token),
          onExito: (data) => setPresupuestos(Array.isArray(data) ? data : []),
        },
        {
          clave: 'proveedores',
          etiqueta: 'Proveedores',
          cargar: () => fetchJson('proveedores', `${BASE_URL}/proveedores`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setProveedores(arr);
            saveToLocalStorage('proveedores', arr);
          },
        },
        {
          clave: 'compras-proveedor',
          etiqueta: 'Compras a proveedor',
          cargar: () => fetchJson('compras-proveedor', `${BASE_URL}/compras-proveedor`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setComprasProveedor(arr);
            saveToLocalStorage('compras_proveedor', arr);
          },
        },
        {
          clave: 'cotizacion-eventos',
          etiqueta: 'Eventos de cotizaciones',
          cargar: () => fetchJson('cotizacion-eventos', `${BASE_URL}/cotizacion-eventos`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setCotizacionEventos(arr);
            saveToLocalStorage('cotizacion_eventos', arr);
          },
        },
      ];
      const erroresSecundarios = await cargarRecursosIndependientes(recursosSecundarios);
      setErroresCarga(erroresSecundarios);


      const catProdRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_producto?select=*&order=orden.asc`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }});
      if (catProdRes.ok) setCategoriasProducto(await catProdRes.json());


      const catCliRes = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/categorias_cliente?select=*&order=orden.asc`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` }});
      if (catCliRes.ok) setCategoriasCliente(await catCliRes.json());

      const ajustesData = await fetchJson('ajustes', `${BASE_URL}/ajustes`, token);
      const plantillasData = await fetchJson('plantillas', `${BASE_URL}/plantillas`, token).catch(error => {
        console.warn('No se pudieron cargar plantillas:', error);
        return [];
      });
      const equipoData = await fetchJson('equipo', `${BASE_URL}/equipo`, token).catch(error => {
        console.warn('No se pudo cargar equipo:', error);
        return [];
      });
      const invitacionesData = await fetchJson('invitaciones', `${BASE_URL}/invitaciones`, token).catch(error => {
        console.warn('No se pudieron cargar invitaciones:', error);
        return [];
      });

      let notasData = [];
      if (organizacionData?.modulos?.notas !== false) {
        notasData = await fetchJson('notas', `${BASE_URL}/notas`, token).catch(error => {
          console.warn('No se pudieron cargar notas simples:', error);
          return [];
        });
      }

      setOrganizacion(organizacionData);
      setClientes(Array.isArray(clientesData) ? clientesData : []);
      setProductos(Array.isArray(productosData) ? productosData.map(normalizarProductoNumerico) : []);
      setCotizaciones(Array.isArray(cotizacionesData) ? cotizacionesData : []);
      setPagos(Array.isArray(pagosData) ? pagosData : []);

      setAjustes(normalizarAjustes(ajustesData?.error ? ajustes : (ajustesData || ajustes)));
      setPlantillas(Array.isArray(plantillasData) ? plantillasData : []);
      setEquipo(Array.isArray(equipoData) ? equipoData : []);
      setInvitaciones(Array.isArray(invitacionesData) ? invitacionesData : []);
      setNotasList(Array.isArray(notasData) ? notasData : []);
      setUseLocalData(false);
      setServerError(null);

      // Save to localStorage as backup
      saveToLocalStorage('clientes', clientesData);
      saveToLocalStorage('productos', productosData);
      saveToLocalStorage('cotizaciones', cotizacionesData);
      saveToLocalStorage('pagos', pagosData);

      saveToLocalStorage('ajustes', ajustesData);
      saveToLocalStorage('notas_simples', notasData);
      
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load from server';
      setServerError(message);
      setUseLocalData(true);
      
      // Fallback to localStorage
      try {
        const localClientes = localStorage.getItem('clientes');
        const localProductos = localStorage.getItem('productos');
        const localCotizaciones = localStorage.getItem('cotizaciones');
        const localPagos = localStorage.getItem('pagos');
        const localAjustes = localStorage.getItem('ajustes');
        const localNotas = localStorage.getItem('notas_simples');
        
        setClientes(localClientes ? JSON.parse(localClientes) : []);
        setProductos(localProductos ? JSON.parse(localProductos).map(normalizarProductoNumerico) : []);
        setCotizaciones(localCotizaciones ? JSON.parse(localCotizaciones) : []);
        setPagos(localPagos ? JSON.parse(localPagos) : []);
        const localProveedores = localStorage.getItem('proveedores');
        const localCompras = localStorage.getItem('compras_proveedor');
        const localPagosProveedor = localStorage.getItem('pagos_proveedor');
        const localEventos = localStorage.getItem('cotizacion_eventos');
        
        setProveedores(localProveedores ? JSON.parse(localProveedores) : []);
        setComprasProveedor(localCompras ? JSON.parse(localCompras) : []);
        setPagosProveedor(localPagosProveedor ? JSON.parse(localPagosProveedor) : []);
        setCotizacionEventos(localEventos ? JSON.parse(localEventos) : []);

        setAjustes(normalizarAjustes(localAjustes ? JSON.parse(localAjustes) : ajustes));
        setNotasList(localNotas ? JSON.parse(localNotas) : []);
      } catch (localError) {
        // Silent fail
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const ultimoRefrescoRef = useRef<number>(0);

  const reintentarRecursosFallidos = useCallback(async () => {
    if (!token || reintentandoCarga) return;
    const claves = erroresCarga.map((e) => e.clave);
    if (claves.length === 0) return;

    setReintentandoCarga(true);
    try {
      const catalogo: Record<string, RecursoCargable<any>> = {
        ordenes: {
          clave: 'ordenes',
          etiqueta: 'Órdenes de trabajo',
          cargar: () => fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token),
          onExito: (data) => setOrdenesTrabajo(Array.isArray(data) ? data : []),
        },
        lineas: {
          clave: 'lineas',
          etiqueta: 'Líneas de producción',
          cargar: () => fetchJson('lineas', `${BASE_URL}/produccion/lineas`, token),
          onExito: (data) => setLineasProducto(Array.isArray(data) ? data : []),
        },
        fases: {
          clave: 'fases',
          etiqueta: 'Fases de producción',
          cargar: () => fetchJson('fases', `${BASE_URL}/produccion/fases`, token),
          onExito: (data) => setFasesProduccion(Array.isArray(data) ? data : []),
        },
        presupuestos: {
          clave: 'presupuestos',
          etiqueta: 'Presupuestos',
          cargar: () => fetchJson('presupuestos', `${BASE_URL}/presupuestos`, token),
          onExito: (data) => setPresupuestos(Array.isArray(data) ? data : []),
        },
        proveedores: {
          clave: 'proveedores',
          etiqueta: 'Proveedores',
          cargar: () => fetchJson('proveedores', `${BASE_URL}/proveedores`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setProveedores(arr);
            saveToLocalStorage('proveedores', arr);
          },
        },
        'compras-proveedor': {
          clave: 'compras-proveedor',
          etiqueta: 'Compras a proveedor',
          cargar: () => fetchJson('compras-proveedor', `${BASE_URL}/compras-proveedor`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setComprasProveedor(arr);
            saveToLocalStorage('compras_proveedor', arr);
          },
        },
        'cotizacion-eventos': {
          clave: 'cotizacion-eventos',
          etiqueta: 'Eventos de cotizaciones',
          cargar: () => fetchJson('cotizacion-eventos', `${BASE_URL}/cotizacion-eventos`, token),
          onExito: (data) => {
            const arr = Array.isArray(data) ? data : [];
            setCotizacionEventos(arr);
            saveToLocalStorage('cotizacion_eventos', arr);
          },
        },
      };

      const porReintentar = claves
        .map((c) => catalogo[c])
        .filter((r): r is RecursoCargable<any> => Boolean(r));

      const nuevosErrores = await cargarRecursosIndependientes(porReintentar);
      setErroresCarga((prev) => combinarErroresTrasReintento(prev, claves, nuevosErrores));
    } finally {
      setReintentandoCarga(false);
    }
  }, [token, erroresCarga, reintentandoCarga]);

  const refrescarCotizaciones = useCallback(async (forzar = false) => {
    if (!token || useLocalData) return;
    const ahora = Date.now();
    if (!forzar && ahora - ultimoRefrescoRef.current < 3000) return;
    ultimoRefrescoRef.current = ahora;

    const errores = await cargarRecursosIndependientes([
      {
        clave: 'cotizaciones',
        etiqueta: 'Cotizaciones',
        cargar: () => fetchJson('cotizaciones', `${BASE_URL}/cotizaciones`, token),
        onExito: (cotizacionesData) => {
          if (Array.isArray(cotizacionesData)) {
            setCotizaciones(cotizacionesData);
            saveToLocalStorage('cotizaciones', cotizacionesData);
          }
        },
      },
      {
        clave: 'cotizacion-eventos',
        etiqueta: 'Eventos de cotizaciones',
        cargar: () => fetchJson('cotizacion-eventos', `${BASE_URL}/cotizacion-eventos`, token),
        onExito: (eventosData) => {
          if (Array.isArray(eventosData)) {
            setCotizacionEventos(eventosData);
            saveToLocalStorage('cotizacion_eventos', eventosData);
          }
        },
      },
    ]);

    const errEventos = errores.find((e) => e.clave === 'cotizacion-eventos') || null;
    setErroresCarga((prev) => actualizarErrorRecurso(prev, 'cotizacion-eventos', errEventos));
  }, [token, useLocalData]);

  useEffect(() => {
    if (!token || useLocalData) return;

    const manejarFoco = () => {
      if (document.visibilityState === 'visible') {
        refrescarCotizaciones();
      }
    };

    window.addEventListener('focus', manejarFoco);
    document.addEventListener('visibilitychange', manejarFoco);
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refrescarCotizaciones();
      }
    }, 30000);

    return () => {
      window.removeEventListener('focus', manejarFoco);
      document.removeEventListener('visibilitychange', manejarFoco);
      window.clearInterval(intervalo);
    };
  }, [token, useLocalData, refrescarCotizaciones]);

  
  // CRUD Proveedores
  const crearProveedor = async (proveedor: Omit<Proveedor, 'id'>) => {
    try {
      const resultado = await sendJson('crear proveedor', `${BASE_URL}/proveedores`, token, {
        method: 'POST',
        body: JSON.stringify(proveedor)
      });
      setProveedores(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error creating proveedor:', error);
      throw error;
    }
  };

  const actualizarProveedor = async (id: string, proveedor: Partial<Proveedor>) => {
    try {
      const resultado = await sendJson('actualizar proveedor', `${BASE_URL}/proveedores/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(proveedor)
      });
      setProveedores(prev => prev.map(p => p.id === id ? resultado : p));
      return resultado;
    } catch (error) {
      console.error('Error updating proveedor:', error);
      throw error;
    }
  };

  const eliminarProveedor = async (id: string) => {
    try {
      await sendJson('eliminar proveedor', `${BASE_URL}/proveedores/${id}`, token, { method: 'DELETE' });
      setProveedores(prev => prev.filter(p => p.id !== id));
    } catch (error) {
      console.error('Error deleting proveedor:', error);
      throw error;
    }
  };

  // CRUD Compras Proveedor
  const crearCompraProveedor = async (compra: Omit<CompraProveedor, 'id'>) => {
    try {
      const resultado = await sendJson('crear compra_proveedor', `${BASE_URL}/compras-proveedor`, token, {
        method: 'POST',
        body: JSON.stringify(compra)
      });
      setComprasProveedor(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error creating compra_proveedor:', error);
      throw error;
    }
  };

  const actualizarCompraProveedor = async (id: string, compra: Partial<CompraProveedor>) => {
    try {
      const resultado = await sendJson('actualizar compra_proveedor', `${BASE_URL}/compras-proveedor/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(compra)
      });
      setComprasProveedor(prev =>
        prev.map(c => (c.id === id ? { ...c, ...resultado, items: resultado?.items ?? c.items } : c))
      );
      if (compra.estado === 'Recibida') {
        try {
          const productosActualizados = await fetchJson('productos', `${BASE_URL}/productos`, token);
          if (Array.isArray(productosActualizados)) {
            setProductos(productosActualizados.map(normalizarProductoNumerico));
            saveToLocalStorage('productos', productosActualizados);
          }
        } catch (refreshErr) {
          console.warn('No se pudo refrescar productos tras recibir compra:', refreshErr);
        }
      }
      return resultado;
    } catch (error) {
      console.error('Error updating compra_proveedor:', error);
      throw error;
    }
  };

  // CRUD Eventos
  const crearCotizacionEvento = async (evento: Omit<CotizacionEvento, 'id' | 'created_at' | 'usuario_id'>) => {
    try {
      const resultado = await sendJson('crear evento', `${BASE_URL}/cotizacion-eventos`, token, {
        method: 'POST',
        body: JSON.stringify(evento)
      });
      setCotizacionEventos(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error creating evento:', error);
      throw error;
    }
  };

  // Relaciones
  const cotizacionesConClientes = cotizaciones.map(cotizacion => ({
    ...cotizacion,
    cliente: clientes.find(c => c?.id === cotizacion?.cliente_id) || undefined
  }));

  // CRUD Clientes
  const crearCliente = async (cliente: Omit<Cliente, 'id'>) => {
    const nuevoCliente: Cliente = {
      ...cliente,
      id: generateId()
    };
    
    if (useLocalData) {
      const nuevosClientes = [...clientes, nuevoCliente];
      setClientes(nuevosClientes);
      saveToLocalStorage('clientes', nuevosClientes);
      return nuevoCliente;
    }
    
    try {
      const resultado = await sendJson('crear cliente', `${BASE_URL}/clientes`, token, {
        method: 'POST',
        body: JSON.stringify(cliente)
      });
      setClientes(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error creating cliente:', error);
      throw error;
    }
  };

  const actualizarCliente = async (id: string, cliente: Partial<Cliente>) => {
    if (useLocalData) {
      const clientesActualizados = clientes.map(c => c.id === id ? { ...c, ...cliente } : c);
      setClientes(clientesActualizados);
      saveToLocalStorage('clientes', clientesActualizados);
      return;
    }
    
    try {
      const resultado = await sendJson('actualizar cliente', `${BASE_URL}/clientes/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(cliente)
      });
      setClientes(prev => prev.map(c => c.id === id ? resultado : c));
      return resultado;
    } catch (error) {
      console.error('Error updating cliente:', error);
      throw error;
    }
  };

  const eliminarCliente = async (id: string) => {
    if (useLocalData) {
      const clientesActualizados = clientes.filter(c => c.id !== id);
      setClientes(clientesActualizados);
      saveToLocalStorage('clientes', clientesActualizados);
      return;
    }
    
    try {
      await sendJson('eliminar cliente', `${BASE_URL}/clientes/${id}`, token, {
        method: 'DELETE',
      });
      setClientes(prev => prev.filter(c => c.id !== id));
    } catch (error) {
      console.error('Error deleting cliente:', error);
      throw error;
    }
  };


  const crearPagoProveedor = async (pago: any) => {
    try {
      const resultado = await sendJson('crear pago proveedor', `${BASE_URL}/pagos-proveedor`, token, {
        method: 'POST',
        body: JSON.stringify(pago)
      });
      setPagosProveedor(prev => [resultado, ...prev]);
      return resultado;
    } catch (error) {
      console.error('Error creating pago proveedor:', error);
      throw error;
    }
  };

  // CRUD Notas Simples
  const crearNota = async (nota: Omit<NotaSimple, 'id' | 'folio'>) => {
    const nuevaNota: NotaSimple = {
      ...nota,
      id: generateId(),
      folio: notasList.length + 1,
      created_at: new Date().toISOString()
    };

    if (useLocalData) {
      const nuevasNotas = [...notasList, nuevaNota];
      setNotasList(nuevasNotas);
      saveToLocalStorage('notas_simples', nuevasNotas);
      toast.success('Nota creada en modo local');
      return nuevaNota;
    }

    try {
      const resultado = await sendJson('crear nota', `${BASE_URL}/notas`, token, {
        method: 'POST',
        body: JSON.stringify(nota)
      });
      setNotasList(prev => [resultado, ...prev]);
      toast.success('Nota creada correctamente');
      return resultado;
    } catch (error: any) {
      console.error('Error creating nota:', error);
      toast.error('Error al crear la nota', { description: error.message });
      throw error;
    }
  };

  const actualizarNota = async (id: string, updates: Partial<NotaSimple>) => {
    if (useLocalData) {
      const notasActualizadas = notasList.map(n => n.id === id ? { ...n, ...updates } : n);
      setNotasList(notasActualizadas);
      saveToLocalStorage('notas_simples', notasActualizadas);
      toast.success('Nota actualizada en modo local');
      return;
    }

    try {
      const resultado = await sendJson('actualizar nota', `${BASE_URL}/notas/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(updates)
      });
      setNotasList(prev => prev.map(n => n.id === id ? resultado : n));
      toast.success('Nota actualizada');
      return resultado;
    } catch (error: any) {
      console.error('Error updating nota:', error);
      toast.error('Error al actualizar la nota', { description: error.message });
      throw error;
    }
  };

  const eliminarNota = async (id: string) => {
    if (useLocalData) {
      const notasFiltradas = notasList.filter(n => n.id !== id);
      setNotasList(notasFiltradas);
      saveToLocalStorage('notas_simples', notasFiltradas);
      toast.success('Nota eliminada en modo local');
      return;
    }

    try {
      await sendJson('eliminar nota', `${BASE_URL}/notas/${id}`, token, {
        method: 'DELETE'
      });
      setNotasList(prev => prev.filter(n => n.id !== id));
      toast.success('Nota eliminada');
    } catch (error: any) {
      console.error('Error deleting nota:', error);
      toast.error('Error al eliminar la nota', { description: error.message });
      throw error;
    }
  };

  // CRUD Productos
  const crearProducto = async (producto: Omit<Producto, 'id'>) => {
    const nuevoProducto: Producto = {
      ...producto,
      id: generateId()
    };
    
    if (useLocalData) {
      const nuevosProductos = [...productos, nuevoProducto];
      setProductos(nuevosProductos);
      saveToLocalStorage('productos', nuevosProductos);
      return nuevoProducto;
    }
    
    try {
      const resultado = await sendJson('crear producto', `${BASE_URL}/productos`, token, {
        method: 'POST',
        body: JSON.stringify(producto)
      });
      const normalizado = normalizarProductoNumerico(resultado);
      setProductos(prev => [...prev, normalizado]);
      return normalizado;
    } catch (error) {
      console.error('Error creating producto:', error);
      throw error;
    }
  };

  const actualizarProducto = async (id: string, producto: Partial<Producto>) => {
    if (useLocalData) {
      const productosActualizados = productos.map(p => p.id === id ? { ...p, ...producto } : p);
      setProductos(productosActualizados);
      saveToLocalStorage('productos', productosActualizados);
      return;
    }

    // Si cambia el precio, registrar historial antes de actualizar
    if (producto.precio_unitario !== undefined) {
      const productoActual = productos.find(p => p.id === id);
      if (productoActual && productoActual.precio_unitario !== producto.precio_unitario) {
        fetch(`${BASE_URL}/productos/${id}/historial-precio`, {
          method: 'POST',
          headers: getHeaders(token),
          body: JSON.stringify({
            precio_anterior: productoActual.precio_unitario,
            precio_nuevo: producto.precio_unitario
          })
        }).catch(() => {}); // best-effort, no bloqueante
      }
    }

    try {
      const resultado = await sendJson('actualizar producto', `${BASE_URL}/productos/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(producto)
      });
      const normalizado = normalizarProductoNumerico(resultado);
      setProductos(prev => prev.map(p => p.id === id ? normalizado : p));
      return normalizado;
    } catch (error) {
      console.error('Error updating producto:', error);
      throw error;
    }
  };

  const eliminarProducto = async (id: string) => {
    if (useLocalData) {
      const productosActualizados = productos.filter(p => p.id !== id);
      setProductos(productosActualizados);
      saveToLocalStorage('productos', productosActualizados);
      return;
    }
    
    try {
      await sendJson('eliminar producto', `${BASE_URL}/productos/${id}`, token, {
        method: 'DELETE',
      });
      setProductos(prev => prev.filter(p => p.id !== id));
    } catch (error) {
      console.error('Error deleting producto:', error);
      throw error;
    }
  };

  // CRUD Cotizaciones
  const crearCotizacion = async (cotizacion: Omit<Cotizacion, 'id' | 'folio'>) => {
    if (useLocalData) {
      const ultimaFolio = Math.max(
        ...cotizaciones.map(c => {
          const partes = c.folio.split('-');
          return parseInt(partes[partes.length - 1]) || 0;
        }),
        0
      );
      
      const nuevaCotizacion: Cotizacion = {
        ...cotizacion,
        id: generateId(),
        folio: generarFolio(ajustes.prefijo_folio, ultimaFolio + 1)
      };
      
      const nuevasCotizaciones = [...cotizaciones, nuevaCotizacion];
      setCotizaciones(nuevasCotizaciones);
      saveToLocalStorage('cotizaciones', nuevasCotizaciones);
      return nuevaCotizacion;
    }
    
    try {
      const resultado = await sendJson('crear cotización', `${BASE_URL}/cotizaciones`, token, {
        method: 'POST',
        body: JSON.stringify(cotizacion)
      });
      if (!resultado?.id || !resultado?.folio) {
        throw new Error('El servidor no devolvió una cotización válida.');
      }
      setCotizaciones(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error creating cotizacion:', error);
      throw error;
    }
  };

  const actualizarCotizacion = async (id: string, cotizacion: Partial<Cotizacion>) => {
    if (useLocalData) {
      const cotizacionesActualizadas = cotizaciones.map(c => 
        c.id === id ? { ...c, ...cotizacion } : c
      );
      setCotizaciones(cotizacionesActualizadas);
      saveToLocalStorage('cotizaciones', cotizacionesActualizadas);
      return;
    }
    
    try {
      const resultado = await sendJson('actualizar cotización', `${BASE_URL}/cotizaciones/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(cotizacion)
      });
      if (!resultado?.id) {
        throw new Error('El servidor no devolvió una cotización válida.');
      }
      setCotizaciones(prev => prev.map(c => c.id === id ? resultado : c));
      return resultado;
    } catch (error) {
      console.error('Error updating cotizacion:', error);
      throw error;
    }
  };

  const eliminarCotizacion = async (id: string) => {
    if (useLocalData) {
      const cotizacionesActualizadas = cotizaciones.filter(c => c.id !== id);
      const pagosActualizados = pagos.filter(p => p.cotizacion_id !== id);
      setCotizaciones(cotizacionesActualizadas);
      setPagos(pagosActualizados);
      saveToLocalStorage('cotizaciones', cotizacionesActualizadas);
      saveToLocalStorage('pagos', pagosActualizados);
      return;
    }
    
    try {
      await sendJson('eliminar cotización', `${BASE_URL}/cotizaciones/${id}`, token, {
        method: 'DELETE',
      });
      setCotizaciones(prev => prev.filter(c => c.id !== id));
      setPagos(prev => prev.filter(p => p.cotizacion_id !== id));
    } catch (error) {
      console.error('Error deleting cotizacion:', error);
      throw error;
    }
  };

  const duplicarCotizacion = async (id: string) => {
    const cotizacionExistente = cotizaciones.find(c => c.id === id);
    if (!cotizacionExistente) {
      throw new Error('Cotización no encontrada');
    }
    
    if (useLocalData) {
      const ultimaFolio = Math.max(
        ...cotizaciones.map(c => {
          const partes = c.folio.split('-');
          return parseInt(partes[partes.length - 1]) || 0;
        }),
        0
      );
      
      const cotizacionDuplicada: Cotizacion = {
        ...cotizacionExistente,
        id: generateId(),
        folio: generarFolio(ajustes.prefijo_folio, ultimaFolio + 1),
        estado: 'Borrador',
        fecha: new Date().toISOString().split('T')[0],
        items: cotizacionExistente.items.map(item => ({
          ...item,
          id: generateId()
        }))
      };
      
      const nuevasCotizaciones = [...cotizaciones, cotizacionDuplicada];
      setCotizaciones(nuevasCotizaciones);
      saveToLocalStorage('cotizaciones', nuevasCotizaciones);
      return cotizacionDuplicada;
    }
    
    try {
      const resultado = await sendJson('duplicar cotización', `${BASE_URL}/cotizaciones/${id}/duplicate`, token, {
        method: 'POST',
      });
      if (!resultado?.id || !resultado?.folio) {
        throw new Error('El servidor no devolvió una cotización válida.');
      }
      setCotizaciones(prev => [...prev, resultado]);
      return resultado;
    } catch (error) {
      console.error('Error duplicating cotizacion:', error);
      throw error;
    }
  };

  const generarTokenPortal = async (id: string) => {
    if (useLocalData) {
      const tokenPortal = crypto.randomUUID();
      const cotizacion = cotizaciones.find(c => c.id === id);
      const expira = new Date();
      expira.setDate(expira.getDate() + (cotizacion?.validez_dias || 30));

      const cotizacionesActualizadas = cotizaciones.map(c =>
        c.id === id
          ? {
              ...c,
              token_publico: tokenPortal,
              token_expira_en: expira.toISOString(),
              estado: 'Enviada' as const
            }
          : c
      );
      setCotizaciones(cotizacionesActualizadas);
      saveToLocalStorage('cotizaciones', cotizacionesActualizadas);
      return { token: tokenPortal, expira: expira.toISOString() };
    }

    const resultado = await sendJson('generar portal', `${BASE_URL}/cotizaciones/${id}/generar-token-portal`, token, {
      method: 'POST',
    });

    setCotizaciones(prev => prev.map(c =>
      c.id === id
        ? {
            ...c,
            token_publico: resultado.token,
            token_expira_en: resultado.expira,
            estado: 'Enviada' as const
          }
        : c
    ));
    return resultado;
  };


  // CRUD Pagos
  const crearPago = async (pago: Omit<Pago, 'id'>) => {
    const nuevoPago: Pago = {
      ...pago,
      id: generateId()
    };
    
    if (useLocalData) {
      const nuevosPagos = [...pagos, nuevoPago];
      setPagos(nuevosPagos);
      saveToLocalStorage('pagos', nuevosPagos);
      
      // Check if cotizacion should be marked as paid
      const pagosCotizacion = nuevosPagos.filter(p => p.cotizacion_id === pago.cotizacion_id);
      const totalPagado = pagosCotizacion.reduce((sum, p) => sum + p.monto, 0);
      const cotizacion = cotizaciones.find(c => c.id === pago.cotizacion_id);
      
      if (cotizacion && Math.abs(totalPagado - cotizacion.total) < 0.01) {
        const cotizacionesActualizadas = cotizaciones.map(c =>
          c.id === pago.cotizacion_id ? { ...c, estado: 'Pagada' as const } : c
        );
        setCotizaciones(cotizacionesActualizadas);
        saveToLocalStorage('cotizaciones', cotizacionesActualizadas);
      }
      
      return nuevoPago;
    }
    
    try {
      const resultado = await sendJson('crear pago', `${BASE_URL}/pagos`, token, {
        method: 'POST',
        body: JSON.stringify(pago)
      });
      setPagos(prev => [...prev, resultado]);
      
      // Reload cotizaciones to get updated state
      const cotizacionesActualizadas = await fetchJson('cotizaciones', `${BASE_URL}/cotizaciones`, token);
      setCotizaciones(cotizacionesActualizadas);
      
      return resultado;
    } catch (error) {
      console.error('Error creating pago:', error);
      throw error;
    }
  };

  const obtenerPagosPorCotizacion = (cotizacionId: string) => {
    if (!cotizacionId || !Array.isArray(pagos)) return [];
    return pagos.filter(p => p?.cotizacion_id === cotizacionId);
  };

  const calcularSaldoPendiente = (cotizacionId: string) => {
    if (!cotizacionId) return 0;
    const cotizacion = cotizaciones.find(c => c?.id === cotizacionId);
    const pagosCotizacion = obtenerPagosPorCotizacion(cotizacionId);
    const totalPagado = pagosCotizacion.reduce((sum, p) => sum + (p?.monto || 0), 0);
    return (cotizacion?.total || 0) - totalPagado;
  };

  // Ajustes
  const actualizarAjustes = async (nuevosAjustes: Partial<Ajustes>) => {
    const ajustesActualizados = { ...ajustes, ...nuevosAjustes };
    
    if (useLocalData) {
      setAjustes(ajustesActualizados);
      saveToLocalStorage('ajustes', ajustesActualizados);
      return ajustesActualizados;
    }
    
    try {
      const resultado = await sendJson('actualizar ajustes', `${BASE_URL}/ajustes`, token, {
        method: 'PUT',
        body: JSON.stringify(nuevosAjustes)
      });
      setAjustes(resultado);
      return resultado;
    } catch (error) {
      console.error('Error updating ajustes:', error);
      throw error;
    }
  };

  // ─── Plantillas ───────────────────────────────────────────────────────────

  const crearPlantilla = async (plantilla: Omit<Plantilla, 'id' | 'created_at'>) => {
    if (useLocalData) {
      const nueva: Plantilla = { ...plantilla, id: generateId() };
      setPlantillas(prev => [nueva, ...prev]);
      return nueva;
    }
    const resultado = await sendJson('crear plantilla', `${BASE_URL}/plantillas`, token, {
      method: 'POST',
      body: JSON.stringify(plantilla)
    });
    setPlantillas(prev => [resultado, ...prev]);
    return resultado;
  };

  const actualizarPlantilla = async (id: string, plantilla: Partial<Plantilla>) => {
    if (useLocalData) {
      setPlantillas(prev => prev.map(p => p.id === id ? { ...p, ...plantilla } : p));
      return;
    }
    const resultado = await sendJson('actualizar plantilla', `${BASE_URL}/plantillas/${id}`, token, {
      method: 'PUT',
      body: JSON.stringify(plantilla)
    });
    setPlantillas(prev => prev.map(p => p.id === id ? resultado : p));
    return resultado;
  };

  const eliminarPlantilla = async (id: string) => {
    if (useLocalData) {
      setPlantillas(prev => prev.filter(p => p.id !== id));
      return;
    }
    await sendJson('eliminar plantilla', `${BASE_URL}/plantillas/${id}`, token, {
      method: 'DELETE',
    });
    setPlantillas(prev => prev.filter(p => p.id !== id));
  };

  const guardarComoPlantilla = async (nombre: string, descripcion: string, cotizacion: { items: Plantilla['items']; nota?: string; con_factura?: boolean }) => {
    return crearPlantilla({
      nombre,
      descripcion,
      items: cotizacion.items,
      nota: cotizacion.nota,
      con_factura: cotizacion.con_factura ?? true
    });
  };

  // ─── Equipo e Invitaciones ────────────────────────────────────────────────

  const crearInvitacion = async (email: string, rol: 'admin' | 'usuario') => {
    const resultado = await sendJson('crear invitación', `${BASE_URL}/invitaciones`, token, {
      method: 'POST',
      body: JSON.stringify({ email, rol })
    });
    setInvitaciones(prev => [...prev, resultado]);
    return resultado;
  };

  const crearOrganizacionConInvitacion = async (nombre: string, email: string) => {
    const resultado = await sendJson('crear organización con invitación', `${BASE_URL}/organizaciones/crear-con-invitacion`, token, {
      method: 'POST',
      body: JSON.stringify({ nombre, email })
    });
    // Si somos super admin, agregamos la nueva organización a la lista local para que aparezca al instante
    setOrganizacionesList(prev => [resultado.organizacion, ...prev]);
    return resultado;
  };

  const actualizarModulosOrganizacion = async (id: string, modulosObj: Record<string, boolean>) => {
    const resultado = await sendJson('actualizar módulos org', `${BASE_URL}/organizaciones/${id}/modulos`, token, {
      method: 'PUT',
      body: JSON.stringify({ modulos: modulosObj })
    });
    setOrganizacionesList(prev => prev.map(o => o.id === id ? resultado : o));
    return resultado;
  };

  const eliminarInvitacion = async (id: string) => {
    await sendJson('eliminar invitación', `${BASE_URL}/invitaciones/${id}`, token, {
      method: 'DELETE',
    });
    setInvitaciones(prev => prev.filter(i => i.id !== id));
  };

  // ─────────────────────────────────────────────────────────────────────────────

  // Función para exportar PDF — navega a la vista previa PDF en lugar de abrir popup
  const onExportPDF = (cotizacion: Cotizacion) => {
    // Navegar directamente a la ruta de PDF dentro de la SPA
    // La vista PDF ya tiene un botón de impresión interno
    window.open(`${window.location.origin}/cotizaciones/${cotizacion.id}/pdf`, '_blank');
  };


  // Inventario
  const obtenerMovimientosInventario = async (): Promise<MovimientoInventario[]> => {
    try {
      const data = await fetchJson('obtener movimientos inventario', `${BASE_URL}/inventario/movimientos`, token);
      return Array.isArray(data)
        ? data.map((m: any) => ({ ...m, cantidad: Number(m.cantidad ?? 0) }))
        : [];
    } catch (error) {
      console.error('Error fetching movimientos:', error);
      throw error;
    }
  };

  const registrarMovimientoInventario = async (movimiento: Partial<MovimientoInventario>) => {
    try {
      const resultado = await sendJson('crear movimiento inventario', `${BASE_URL}/inventario/movimientos`, token, {
        method: 'POST',
        body: JSON.stringify(movimiento)
      });
      // Recargar productos para actualizar stock
      loadData();
      return resultado;
    } catch (error) {
      console.error('Error creating movimiento inventario:', error);
      throw error;
    }
  };

  
  const actualizarOrdenTrabajo = async (id: string, updates: Partial<OrdenTrabajo>) => {
    try {
      const result = await sendJson('actualizar orden', `${BASE_URL}/ordenes-trabajo/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(updates)
      });
      setOrdenesTrabajo(prev => prev.map(o => o.id === id ? { ...o, ...result } : o));
      return result;
    } catch (error) {
      console.error('Error updating orden_trabajo:', error);
      throw error;
    }
  };

  
  const crearPresupuesto = async (presupuesto: Partial<Presupuesto>) => {
    try {
      const result = await sendJson('crear presupuesto', `${BASE_URL}/presupuestos`, token, {
        method: 'POST',
        body: JSON.stringify(presupuesto)
      });
      setPresupuestos([result, ...presupuestos]);
      toast.success('Presupuesto creado');
      return result;
    } catch (error: any) {
      toast.error('Error al crear presupuesto', { description: error.message });
      throw error;
    }
  };

  const actualizarPresupuesto = async (id: string, updates: Partial<Presupuesto>) => {
    try {
      const result = await sendJson('actualizar presupuesto', `${BASE_URL}/presupuestos/${id}`, token, {
        method: 'PUT',
        body: JSON.stringify(updates)
      });
      setPresupuestos(prev => prev.map(p => p.id === id ? { ...p, ...result } : p));
      toast.success('Presupuesto actualizado');
      return result;
    } catch (error: any) {
      toast.error('Error al actualizar presupuesto', { description: error.message });
      throw error;
    }
  };

  const eliminarPresupuesto = async (id: string) => {
    try {
      await sendJson('eliminar presupuesto', `${BASE_URL}/presupuestos/${id}`, token, { method: 'DELETE' });
      setPresupuestos(prev => prev.filter(p => p.id !== id));
      toast.success('Presupuesto eliminado');
    } catch (error: any) {
      toast.error('Error al eliminar presupuesto', { description: error.message });
      throw error;
    }
  };

  const generarOrdenesDesdeCotizacion = async (cotizacionId: string, force: boolean = false) => {
      try {
        const results = await sendJson('generar ordenes', `${BASE_URL}/cotizaciones/${cotizacionId}/generar-ordenes`, token, {
          method: 'POST',
          body: JSON.stringify({ force })
        });
      // Volver a cargar para traer las relaciones (cliente, cotizacion) sin borrar datos previos si falla
      try {
        const ordenesReq = await fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token);
        if (Array.isArray(ordenesReq)) {
          setOrdenesTrabajo(ordenesReq);
        }
        setErroresCarga((prev) => actualizarErrorRecurso(prev, 'ordenes', null));
      } catch (refetchErr: any) {
        const mensaje = refetchErr instanceof Error ? refetchErr.message : 'No se pudieron actualizar las órdenes de trabajo';
        setErroresCarga((prev) =>
          actualizarErrorRecurso(prev, 'ordenes', {
            clave: 'ordenes',
            etiqueta: 'Órdenes de trabajo',
            mensaje,
          })
        );
        toast.warning('Órdenes generadas, pero no se pudo refrescar la lista', {
          description: mensaje,
        });
      }
      return results;
    } catch (error) {
      console.error('Error generating ordenes:', error);
      throw error;
    }
  };

  const moverOrdenKanban = async (id: string, fase_actual_id: string | null, estado_kanban: string) => {
    try {
      await sendJson('mover orden kanban', `${BASE_URL}/produccion/ordenes/${id}/mover`, token, {
        method: 'PUT',
        body: JSON.stringify({ fase_actual_id, estado_kanban })
      });
      const ordenesActualizadas = await fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token);
      setOrdenesTrabajo(ordenesActualizadas);
    } catch (error) {
      console.error('Error moving orden kanban:', error);
      throw error;
    }
  };

  const actualizarMaterialFaltante = async (id: string, material_faltante: string | null) => {
    try {
      await sendJson('actualizar material kanban', `${BASE_URL}/produccion/ordenes/${id}/material`, token, {
        method: 'PUT',
        body: JSON.stringify({ material_faltante })
      });
      const ordenesActualizadas = await fetchJson('ordenes', `${BASE_URL}/ordenes-trabajo`, token);
      setOrdenesTrabajo(ordenesActualizadas);
    } catch (error) {
      console.error('Error updating material kanban:', error);
      throw error;
    }
  };

  const importarExcelKanban = async (payload: any) => {
    try {
      await sendJson('importar excel kanban', `${BASE_URL}/produccion/import`, token, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadData();
    } catch (error) {
      console.error('Error importing excel kanban:', error);
      throw error;
    }
  };

  return {
    categoriasProducto,
    categoriasCliente,
    crearCategoriaCliente,
    actualizarCategoriaCliente,
    eliminarCategoriaCliente,
    crearCategoriaProducto,
    actualizarCategoriaProducto,
    eliminarCategoriaProducto,

    // Datos
    
    proveedores,

    pagosProveedor,
    crearPagoProveedor,
    comprasProveedor,
    cotizacionEventos,
    crearProveedor,
    actualizarProveedor,
    eliminarProveedor,
    crearCompraProveedor,
    actualizarCompraProveedor,
    crearCotizacionEvento,
    clientes,
    productos,
    cotizaciones: cotizacionesConClientes,
    pagos,
    ajustes,
    plantillas,
    equipo,
    invitaciones,
    notasList,
    loading,
    serverError,
    useLocalData,

    // CRUD notas simples
    crearNota,
    actualizarNota,
    eliminarNota,

    // CRUD clientes
    crearCliente,
    actualizarCliente,
    eliminarCliente,
    // Inventario
    obtenerMovimientosInventario,
    registrarMovimientoInventario,
    // CRUD productos
    crearProducto,
    actualizarProducto,
    eliminarProducto,
    // CRUD cotizaciones
    crearCotizacion,
    actualizarCotizacion,
    eliminarCotizacion,
    duplicarCotizacion,
    generarTokenPortal,
    // Pagos
    crearPago,
    obtenerPagosPorCotizacion,
    calcularSaldoPendiente,
    // Ajustes
    actualizarAjustes,
    // Plantillas
    crearPlantilla,
    actualizarPlantilla,
    eliminarPlantilla,
    guardarComoPlantilla,
    // Equipo e Invitaciones
    crearInvitacion,
    crearOrganizacionConInvitacion,
    eliminarInvitacion,

    // Super Admin y Módulos
    organizacion,
    organizacionesList,
    isSuperAdmin: organizacion?.id === '00000000-0000-0000-0000-000000000001',
    actualizarModulosOrganizacion,

    // Eventos
    onExportPDF,
    // Produccin
    ordenesTrabajo,
    lineasProducto,
    fasesProduccion,
    actualizarOrdenTrabajo,
    moverOrdenKanban,
    actualizarMaterialFaltante,
    importarExcelKanban,
    generarOrdenesDesdeCotizacion,
    presupuestos,
    crearPresupuesto,
    actualizarPresupuesto,
    eliminarPresupuesto,

    // Utilities
    erroresCarga,
    reintentandoCarga,
    reintentarRecursosFallidos,
    loadData
  };
}

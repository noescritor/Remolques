/**
 * Motor de "Pendientes por completar":
 * - Solo lectura de datos incompletos o marcados por confirmar.
 * - Pagina más allá de 1000 filas en Supabase (PostgREST) mediante .range().
 * - Excluye estrictamente equipos cancelados (cancelada_el IS NULL).
 * - Nunca oculta errores devolviendo listas vacías: propaga cualquier fallo.
 */

export class PendientesCompletarError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "PendientesCompletarError";
    this.status = status;
    this.codigo = codigo;
  }
}

export interface EquipoPendiente {
  id: string;
  proyecto_id?: string | null;
  nomenclatura_id: string | null;
  etiqueta: string | null;
  modelo: string | null;
  estado: string | null;
  origen: string | null;
  cliente_id: string | null;
  cliente_nombre: string | null;
  linea_clave: string | null;
  linea_nombre: string | null;
  fecha_pedido: string | null;
  fecha_compromiso: string | null;
  material_faltante: string | null;
}

export interface ProyectoPorConfirmarPendiente {
  id: string;
  folio: string;
  nombre: string;
  estado: string;
  origen: string | null;
  cliente_id: string | null;
  cliente_nombre: string | null;
  fecha_pedido: string | null;
  equipos_count: number;
}

export interface ProductoSinCostoPendiente {
  id: string;
  codigo: string | null;
  nombre: string;
  tipo_item: string | null;
  categoria: string | null;
  unidad: string | null;
  costo: number | null;
  precio_unitario: number | null;
}

export interface ResultadoPendientesCompletar {
  contadores: {
    proyectos_por_confirmar: number;
    por_confirmar: number;
    sin_cliente: number;
    sin_fecha_pedido: number;
    sin_fecha_compromiso: number;
    sin_modelo_medida: number;
    productos_sin_costo: number;
  };
  secciones: {
    proyectos_por_confirmar: ProyectoPorConfirmarPendiente[];
    por_confirmar: EquipoPendiente[];
    sin_cliente: EquipoPendiente[];
    sin_fecha_pedido: EquipoPendiente[];
    sin_fecha_compromiso: EquipoPendiente[];
    sin_modelo_medida: EquipoPendiente[];
    productos_sin_costo: ProductoSinCostoPendiente[];
  };
}

const PAGE_SIZE_DEFAULT = 1000;
const MAX_PAGES = 50;

/**
 * Detecta si una etiqueta tiene la marca "POR CONFIRMAR".
 */
export function esEquipoPorConfirmar(etiqueta?: string | null): boolean {
  if (!etiqueta) return false;
  return /POR\s+CONFIRMAR/i.test(String(etiqueta));
}

/**
 * Quita únicamente la marca "· POR CONFIRMAR" (o "POR CONFIRMAR") del final de la etiqueta.
 */
export function quitarMarcaPorConfirmar(etiqueta?: string | null): string {
  const s = String(etiqueta || "").trim();
  if (!s) return "";
  return s
    .replace(/\s*·?\s*POR\s+CONFIRMAR\s*$/i, "")
    .replace(/\s*·\s*$/, "")
    .trim();
}

/**
 * Lee todas las páginas de una consulta Supabase usando .range(from, to)
 * para no truncar resultados a las 1000 filas por defecto de PostgREST.
 */
export async function leerTodasLasPaginas<T>(
  ejecutarPagina: (from: number, to: number) => Promise<{ data: T[] | null; error: any }>,
  pageSize = PAGE_SIZE_DEFAULT
): Promise<T[]> {
  const acumulado: T[] = [];
  let page = 0;

  while (page < MAX_PAGES) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await ejecutarPagina(from, to);
    if (error) {
      throw error;
    }
    const lote = Array.isArray(data) ? data : [];
    acumulado.push(...lote);
    if (lote.length < pageSize) {
      break;
    }
    page += 1;
  }

  return acumulado;
}

/**
 * Consulta y clasifica todos los pendientes por completar de una organización.
 * Excluye equipos cancelados y pagina más allá de 1000 filas.
 */
export async function obtenerPendientesCompletar(
  supabase: any,
  orgId: string,
  serviceClientOrOpciones?: any,
  opcionesExtra?: { pageSize?: number }
): Promise<ResultadoPendientesCompletar> {
  if (!orgId) {
    throw new PendientesCompletarError(403, "sin_organizacion", "Organización no identificada.");
  }

  const esCliente = serviceClientOrOpciones && typeof serviceClientOrOpciones.from === "function";
  const clientProyectos = esCliente ? serviceClientOrOpciones : supabase;
  const opciones = esCliente ? opcionesExtra : serviceClientOrOpciones;
  const pageSize = opciones?.pageSize ?? PAGE_SIZE_DEFAULT;

  // 1. Equipos activos (cancelada_el IS NULL) paginados
  const ordenesRaw = await leerTodasLasPaginas<any>(async (from, to) => {
    return await supabase
      .from("ordenes_trabajo")
      .select(`
        id,
        proyecto_id,
        nomenclatura_id,
        etiqueta,
        modelo,
        estado,
        origen,
        cliente_id,
        fecha_pedido,
        fecha_compromiso,
        material_faltante,
        cancelada_el,
        cliente:clientes(id, nombre_razon_social),
        linea:lineas_producto(id, clave, nombre)
      `)
      .eq("organizacion_id", orgId)
      .is("cancelada_el", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  }, pageSize);

  // Defensa adicional en memoria: jamás incluir cancelados
  const equiposActivos: EquipoPendiente[] = ordenesRaw
    .filter((o: any) => !o?.cancelada_el)
    .map((o: any) => ({
      id: o.id,
      proyecto_id: o.proyecto_id ?? null,
      nomenclatura_id: o.nomenclatura_id ?? null,
      etiqueta: o.etiqueta ?? null,
      modelo: o.modelo ?? null,
      estado: o.estado ?? null,
      origen: o.origen ?? null,
      cliente_id: o.cliente_id ?? null,
      cliente_nombre: o.cliente?.nombre_razon_social ?? null,
      linea_clave: o.linea?.clave ?? null,
      linea_nombre: o.linea?.nombre ?? null,
      fecha_pedido: o.fecha_pedido ?? null,
      fecha_compromiso: o.fecha_compromiso ?? null,
      material_faltante: o.material_faltante ?? null,
    }));

  const equiposPorProyecto = new Map<string, number>();
  for (const eq of equiposActivos) {
    if (eq.proyecto_id) {
      equiposPorProyecto.set(eq.proyecto_id, (equiposPorProyecto.get(eq.proyecto_id) ?? 0) + 1);
    }
  }

  // 2. Proyectos activos marcados con "POR CONFIRMAR" en su nombre (paginados)
  // Nota: proyectos_pedido tiene RLS sin políticas para authenticated; se consulta con serviceClient.
  const proyectosRaw = await leerTodasLasPaginas<any>(async (from, to) => {
    return await clientProyectos
      .from("proyectos_pedido")
      .select(`
        id,
        folio,
        nombre,
        estado,
        origen,
        cliente_id,
        fecha_pedido,
        cliente:clientes(id, nombre_razon_social)
      `)
      .eq("organizacion_id", orgId)
      .eq("estado", "activo")
      .ilike("nombre", "%POR CONFIRMAR%")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  }, pageSize);

  const proyectosPorConfirmar: ProyectoPorConfirmarPendiente[] = proyectosRaw
    .filter((p: any) => p && p.estado === "activo" && esEquipoPorConfirmar(p.nombre))
    .map((p: any) => ({
      id: String(p.id),
      folio: String(p.folio || ""),
      nombre: String(p.nombre || ""),
      estado: String(p.estado || "activo"),
      origen: p.origen ?? null,
      cliente_id: p.cliente_id ?? null,
      cliente_nombre: p.cliente?.nombre_razon_social ?? null,
      fecha_pedido: p.fecha_pedido ?? null,
      equipos_count: equiposPorProyecto.get(String(p.id)) ?? 0,
    }));

  // 3. Productos sin costo (costo IS NULL OR costo <= 0) paginados
  const productosRaw = await leerTodasLasPaginas<any>(async (from, to) => {
    return await clientProyectos
      .from("productos")
      .select(`
        id,
        nombre,
        tipo_item,
        categoria_id,
        unidad,
        costo,
        precio_unitario,
        categoria_rel:categorias_producto(id, nombre)
      `)
      .eq("organizacion_id", orgId)
      .or("costo.is.null,costo.lte.0")
      .order("nombre", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  }, pageSize);

  const productosSinCosto: ProductoSinCostoPendiente[] = productosRaw
    .filter((p: any) => p && (p.costo === null || p.costo === undefined || Number(p.costo) <= 0))
    .map((p: any) => ({
      id: String(p.id),
      codigo: null,
      nombre: String(p.nombre || "Sin nombre"),
      tipo_item: p.tipo_item ?? null,
      categoria: p.categoria_rel?.nombre ?? p.categoria ?? null,
      unidad: p.unidad ?? null,
      costo: p.costo === null || p.costo === undefined ? null : Number(p.costo),
      precio_unitario:
        p.precio_unitario === null || p.precio_unitario === undefined
          ? null
          : Number(p.precio_unitario),
    }));

  const porConfirmar = equiposActivos.filter((e) => esEquipoPorConfirmar(e.etiqueta));
  const sinCliente = equiposActivos.filter((e) => !e.cliente_id);
  const sinFechaPedido = equiposActivos.filter((e) => !e.fecha_pedido);
  const sinFechaCompromiso = equiposActivos.filter((e) => !e.fecha_compromiso);
  const sinModeloMedida = equiposActivos.filter(
    (e) => !e.modelo || String(e.modelo).trim() === ""
  );

  return {
    contadores: {
      proyectos_por_confirmar: proyectosPorConfirmar.length,
      por_confirmar: porConfirmar.length,
      sin_cliente: sinCliente.length,
      sin_fecha_pedido: sinFechaPedido.length,
      sin_fecha_compromiso: sinFechaCompromiso.length,
      sin_modelo_medida: sinModeloMedida.length,
      productos_sin_costo: productosSinCosto.length,
    },
    secciones: {
      proyectos_por_confirmar: proyectosPorConfirmar,
      por_confirmar: porConfirmar,
      sin_cliente: sinCliente,
      sin_fecha_pedido: sinFechaPedido,
      sin_fecha_compromiso: sinFechaCompromiso,
      sin_modelo_medida: sinModeloMedida,
      productos_sin_costo: productosSinCosto,
    },
  };
}

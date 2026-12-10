export interface ContactoCliente {
  id: string;
  nombre: string;
  departamento?: string;
  puesto?: string;
  telefono?: string;
  correo?: string;
}

export interface Cliente {
  id: string;
  nombre_razon_social: string;
  nombre_contacto?: string;
  telefono?: string;
  correo?: string;
  direccion?: string;
  ciudad?: string;
  estado?: string;
  codigo_postal?: string;
  pais: string;
tipo_pago_preferido: 'Transferencia' | 'Tarjeta' | 'Efectivo' | 'PayPal' | 'Crédito 30 días';
  contactos?: ContactoCliente[];
  categoria_id?: string;
  origen_lead?: string;
  giro_empresa?: string;
  limite_credito?: number;
  saldo_usado?: number; // From view
}

export interface CategoriaProducto {
  id: string;
  organizacion_id: string;
  nombre: string;
  color?: string;
  icono?: string;
  orden?: number;
}

export interface CategoriaCliente {
  id: string;
  organizacion_id: string;
  nombre: string;
  color?: string;
  icono?: string;
  orden?: number;
}

export type ProductoTipo = 'bien' | 'servicio';
export type PeriodoCobro = 'mensual' | 'trimestral' | 'semestral' | 'anual';
export type ServicioModo = 'unico' | 'suscripcion' | 'hibrido';

export interface ServicioPlan {
  modo: ServicioModo;
  setup_precio?: number;
  setup_costo?: number;
  recur_precio?: number;
  recur_costo?: number;
  periodo?: PeriodoCobro;
  min_meses?: number;
  por_asiento?: boolean;
  asientos_incluidos?: number;
  precio_por_asiento?: number;
}

export interface Producto {
  id: string;
  tipo: ProductoTipo;
  tipo_item?: 'producto_terminado' | 'materia_prima';
  nombre: string;
  descripcion?: string;
  unidad: string;
  precio_unitario?: number;
  precio_manual?: boolean;
  costo?: number;
  tasa_iva: number;
  servicio?: ServicioPlan;
  stock_actual?: number;
  stock_minimo?: number;
  stock_reservado?: number;
  ultimo_costo_compra?: number | null;
  ultimo_costo_compra_fecha?: string | null;
  ultimo_costo_compra_factura_id?: string | null;
  categoria_id?: string;
  imagen_url?: string;
}

export interface ProductoMaterial {
  id: string;
  producto_id: string;
  material_id: string;
  cantidad_por_unidad: number;
  material?: Producto;
}

export interface MovimientoInventario {
  id: string;
  producto_id: string;
  organizacion_id: string;
  almacen_id?: string | null;
  orden_trabajo_id?: string | null;
  costo_unitario?: number | null;
  sentido?: '+' | '-';
  tipo_movimiento: 'Entrada' | 'Salida' | 'Reserva' | 'Liberacion' | 'Ajuste' | 'Devolucion_Interna' | 'Devolucion_Cliente' | 'Devolucion_Proveedor';
  cantidad: number;
  referencia?: string;
  cotizacion_id?: string;
  usuario_id?: string;
  created_at: string;
  producto?: { nombre: string }; // Join relation
  almacen?: { id: string; nombre: string; tipo: string } | null;
}

export interface SubItemCotizacion {
  material_id: string;
  nombre: string;
  cantidad: number;
  precio_unitario?: number;
}

export interface ItemCotizacion {
  sub_items?: SubItemCotizacion[];
  id: string;
  producto_id?: string;
  posicion: number;
  cantidad: number;
  unidad: string;
  descripcion: string;
  numero_proyecto?: string;
  precio_unitario?: number;
  costo_unitario?: number;
  incluir_setup?: boolean;
  meses_cobrados?: number;
  asientos_extra?: number;
  iva_item: number;
  total_item: number;
  configuracion?: any;
  metadata?: any;
  _expanded?: boolean;
}

export interface CostosIndirectos {
  mano_obra?: number;
  insumos_dtf?: number;
  empaque?: number;
  mermas?: number;
  envio?: number;
  otros?: number;
}

export interface ComisionesPago {
  porcentaje?: number;
  fijo?: number;
}

export interface Proveedor {
  id: string;
  organizacion_id: string;
  nombre: string;
  razon_social?: string;
  rfc?: string;
  moneda_default?: 'MXN' | 'USD';
  dias_credito?: number;
  limite_credito?: number;
  limite_credito_moneda?: 'MXN' | 'USD';
  notas_credito?: string;
  contacto?: string;
  telefono?: string;
  tiempo_entrega_dias?: number;
  condiciones_pago?: string;
  activo?: boolean;
  es_acero?: boolean;
  materiales?: ProveedorMaterial[];
}

export interface ProveedorMaterial {
  id: string;
  proveedor_id: string;
  material_id: string;
  material?: Producto;
}

export interface PagoProveedor {
  id: string;
  compra_id: string;
  monto: number;
  fecha_pago: string;
  metodo_pago: string;
  referencia?: string;
  comprobante_url?: string;
  notas?: string;
  usuario_id?: string;
  organizacion_id: string;
  created_at: string;
}

export interface CompraProveedor {
  id: string;
  organizacion_id: string;
  folio: string;
  cotizacion_id?: string;
  proveedor_id?: string;
  estado: 'Pendiente' | 'Recibida' | 'Cancelada';
  fecha: string;
  fecha_vencimiento_pago?: string;
  proveedor?: Proveedor;
  items?: CompraItem[];
}

export interface CompraItem {
  id: string;
  compra_id: string;
  material_id: string;
  cantidad: number;
  costo_unitario: number;
  material?: Producto;
}

export interface Cotizacion {
  id: string;
  folio: string;
  cliente_id: string;
  contacto_id?: string;
  cliente?: Cliente;
  fecha: string;
  validez_dias: number;
  estado: 'Borrador' | 'Enviada' | 'Aprobada' | 'Cancelada' | 'Pagada';
  con_factura: boolean;
  descripcion?: string;
  subtotal: number;
  iva: number;
  total: number;
  nota?: string;
  items: ItemCotizacion[];
// Nuevos campos para análisis de costos
  costos_indirectos?: CostosIndirectos;
  comisiones_pago?: ComisionesPago;
  
  // Producción y Entrega
  estado_produccion?: 'Pendiente' | 'En Producción' | 'Entregado' | string;
  fecha_entrega?: string;

  // Fase 2: Gestión de Versiones
  // Fase 2: Gestión de Versiones
  version?: number;
  cotizacion_padre_id?: string;
  // Fase 3: Portal de cliente y firma digital
  token_publico?: string;
  token_expira_en?: string;
  firma_imagen?: string;
  firma_nombre?: string;
  firma_fecha?: string;
  firma_ip?: string;
  comentario_cliente?: string;
}

export interface Pago {
  id: string;
  cotizacion_id: string;
  tipo_pago: 'Transferencia' | 'Tarjeta' | 'Efectivo' | 'Cheque' | 'PayPal' | 'Crédito 30 días' | 'Especie';
  referencia?: string;
  monto: number;
  fecha: string;
  estado?: 'vigente' | 'anulado';
  anulado_at?: string | null;
  motivo_anulacion?: string | null;
  notas?: string | null;
  descripcion_especie?: string | null;
}

export interface Ajustes {
  iva_por_defecto: number;
  validez_por_defecto: number;
  nota_por_defecto: string;
  prefijo_folio: string;
  offset_folio: number;
  // Jornada laboral en horas: tope de las horas estimadas por operario en el costo real de proyectos (por defecto 9)
  jornada_horas?: number;
  // Información de la empresa
  nombre_empresa?: string;
  rfc?: string;
  tagline?: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  sitio_web?: string;
  cuenta_bancaria?: string;
  cuentas_propias?: string[];
  // Logo de la empresa (Sub-bloque 2R-9)
  logo?: string; // data URL PNG para fondo oscuro (o logo general)
  logo_claro?: string; // data URL PNG opcional para fondo claro
  logo_mostrar_nombre?: boolean; // mostrar el nombre de la empresa junto al logo (por defecto false cuando hay logo)
  // Configuración de emails
  email_envio?: string; // Email desde el que se enviarán las cotizaciones (debe estar verificado en Resend)
  // Plantilla de tareas administrativas por proyecto (Proyectos B1)
  proyecto_tareas_plantilla?: string[];
  // Textos personalizables del resumen de servicios
  resumen_servicios?: {
    titulo?: string;
    pago_unico?: string;
    suscripcion?: string;
    hibrido?: string;
    setup_completo?: string;
    setup_inicial?: string;
    periodo_label?: string;
    meses_contratados_label?: string;
    permanencia_minima_label?: string;
    base_asientos_label?: string;
    asientos_adicionales_label?: string;
  };
}

// Fase 2.1 — Plantillas de cotización
export interface Plantilla {
  id: string;
  nombre: string;
  descripcion?: string;
  items: ItemCotizacion[];
  nota?: string;
  con_factura?: boolean;
  created_at?: string;
}

// Fase 2.3 — Historial de precios
export interface HistorialPrecio {
  id: string;
  producto_id: string;
  precio_anterior: number;
  precio_nuevo: number;
  fecha: string;
}

export type EstadoCotizacion = 'Borrador' | 'Enviada' | 'Aprobada' | 'Cancelada' | 'Pagada';

export const TRANSICIONES_ESTADO: Record<EstadoCotizacion, EstadoCotizacion[]> = {
  'Borrador': ['Enviada', 'Cancelada'],
  'Enviada': ['Aprobada', 'Cancelada'],
  'Aprobada': ['Pagada', 'Cancelada'],
  'Cancelada': [],
  'Pagada': []
};

export interface CotizacionEvento {
  id: string;
  organizacion_id: string;
  cotizacion_id: string;
  evento: string;
  usuario_id?: string;
  created_at: string;
  usuario?: { email: string };
}

// ─── Gestión de Equipo SaaS ───────────────────────────────────────────

export interface PerfilOrganizacion {
  id: string;
  organizacion_id: string;
  usuario_id: string;
  rol: 'propietario' | 'admin' | 'usuario';
  area_operativa?: 'Ventas' | 'Compras' | 'Almacén' | 'Gerencia' | 'General';
  created_at: string;
  email?: string; // Provisto por la Edge Function
  activo?: boolean;
  debe_cambiar_password?: boolean;
}

export interface InvitacionEquipo {
  id: string;
  organizacion_id: string;
  email: string;
  rol: 'propietario' | 'admin' | 'usuario';
  invitado_por?: string;
  created_at: string;
}

export interface ItemNotaSimple {
  concepto: string;
  cantidad: number;
  precio: number;
  total: number;
}

export interface NotaSimple {
  id?: string;
  organizacion_id?: string;
  folio?: number;
  cliente_nombre: string;
  items: ItemNotaSimple[];
  total: number;
  estado_taller: 'Pendiente' | 'En Proceso' | 'Listo' | 'Entregado';
  urgencia: 'Baja' | 'Media' | 'Alta' | 'Urgente';
  fecha_entrega?: string;
  creado_por_nombre: string;
  created_at?: string;
  updated_at?: string;
}

export interface LineaProducto {
  id: string;
  clave: string;
  nombre: string;
  grupo?: string;
  organizacion_id?: string;
}

export interface FaseProduccion {
  id: string;
  linea_producto_id: string;
  orden: number;
  nombre: string;
  grupo?: 'principal' | 'tina';
  requiere_grupo?: string | null;
  duracion_dias?: number;
  activo?: boolean;
  organizacion_id?: string;
}

export interface OrdenTrabajo {
  id: string;
  organizacion_id: string;
  cotizacion_id?: string | null;
  cliente_id?: string | null;
  etiqueta?: string | null;
  origen?: 'cotizacion' | 'manual';
  nomenclatura_id: string;
  niv: string | null;
  modelo: string | null;
  tipo_equipo: string;
  caracteristicas: any;
  estado: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  fecha_compromiso?: string | null;
  fecha_pedido?: string | null;
  cancelada_el?: string | null;
  cancelada_por?: string | null;
  cancelada_por_nombre?: string | null;
  motivo_cancelacion?: string | null;
  created_at: string;
  
  // Kanban extra fields
  linea_producto_id?: string;
  orden_relacionada_id?: string;
  fase_actual_id?: string | null;
  estado_kanban?: 'pendiente' | 'en_proceso' | 'pausada' | 'incompleta' | 'en_espera' | 'completada';
  material_faltante?: string;

  cliente?: Cliente;
  cotizacion?: Cotizacion;
  cotizaciones?: Cotizacion;
  linea?: LineaProducto;
  fase?: FaseProduccion;
}

export type SemaforoProduccion = 'terminado' | 'por_iniciar' | 'atrasado' | 'detenido' | 'en_tiempo';
export type EstadoFaseProduccion = 'pendiente' | 'en_proceso' | 'incompleta' | 'pausada' | 'terminada';

export interface CeldaFase {
  estado: EstadoFaseProduccion | string;
  fecha_propuesta: string | null;
  fecha_fin: string | null;
  nota: string | null;
}

export interface AvanceFases {
  terminadas: number;
  total: number;
}

export interface FilaMatriz {
  orden_id: string;
  etiqueta: string;
  cliente_nombre: string;
  cotizacion_folio: string;
  modelo: string | null;
  tipo_equipo: string;
  origen: 'cotizacion' | 'manual';
  fecha_compromiso: string | null;
  fecha_inicio: string | null;
  material_faltante: string | null;
  estado: string;
  estado_kanban: string;
  semaforo: SemaforoProduccion;
  avance: AvanceFases;
  tina: AvanceFases | null;
  celdas: Record<string, CeldaFase>;
}

export interface ResumenMatriz {
  en_planta: number;
  atrasados: number;
  con_material: number;
  con_pausa: number;
  wip_por_fase: Record<string, number>;
}

export interface FaseProduccionMatriz {
  id: string;
  orden: number;
  nombre: string;
  grupo: 'principal' | 'tina';
  requiere_grupo: string | null;
  duracion_dias: number;
}

export interface MatrizProduccion {
  linea: LineaProducto;
  fases: FaseProduccionMatriz[];
  filas: FilaMatriz[];
  resumen: ResumenMatriz;
}

export interface OrdenFase {
  id?: string;
  orden_trabajo_id: string;
  fase_id: string;
  estado: EstadoFaseProduccion | string;
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  fecha_propuesta?: string | null;
  nota?: string | null;
  created_at?: string;
  updated_at?: string;
  fase?: FaseProduccion;
}

export interface PresupuestoItem {
  pzas: number | string;
  material: string;
  cu: number;
  importe: number;
  sin_precio?: boolean;
}

export interface PresupuestoSeccion {
  items: PresupuestoItem[];
  total: number;
}

export interface PresupuestoDatos {
  acero: PresupuestoSeccion;
  piramide: PresupuestoSeccion;
  truckzone: PresupuestoSeccion;
  otros: PresupuestoSeccion;
  piso: PresupuestoSeccion;
  extras: PresupuestoSeccion;
  rines: PresupuestoSeccion;
  indirectos: PresupuestoSeccion;
  manoobra: PresupuestoSeccion;
  adicionales: PresupuestoSeccion;
  tornilleria?: PresupuestoSeccion;
  luz?: PresupuestoSeccion;
  aire?: PresupuestoSeccion;
  pintura?: PresupuestoSeccion;
  meta?: any;
}

export interface Presupuesto {
  id: string;
  organizacion_id: string;
  cliente_id: string | null;
  folio: string;
  nomenclatura_id: string | null;
  fecha: string;
  concepto: string | null;
  datos: PresupuestoDatos;
  total_costo: number;
  precio_venta: number;
  created_at: string;
  cliente?: Cliente;
}

export type EstadoProduccion = 'Nueva' | 'Requisición: falta material' | 'Compra en curso' | 'Listo para producción' | 'En producción' | 'Surtido';

export const ESTADOS_PRODUCCION: EstadoProduccion[] = [
  'Nueva',
  'Requisición: falta material',
  'Compra en curso',
  'Listo para producción',
  'En producción',
  'Surtido'
];

import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { parsearCFDI } from "./cfdi_parser.ts";
import {
  ComprasRecepcionError,
  crearCompraProveedorMotor,
  actualizarCompraProveedorMotor,
} from "./compras_recepcion.ts";
import {
  ProyectosError,
  LLAVES_COSTO_RESTRINGIDAS,
  listarProyectosMotor,
  obtenerDetalleProyectoMotor,
  obtenerBitacoraProyectoMotor,
  crearProyectoMotor,
  actualizarProyectoMotor,
  cambiarEstadoProyectoMotor,
  moverEquipoProyectoMotor,
  fusionarProyectosMotor,
  asociarCotizacionProyectoMotor,
  asociarCompraProyectoMotor,
  asociarFacturaProveedorProyectoMotor,
  registrarFacturaClienteMotor,
  cancelarFacturaClienteMotor,
} from "./proyectos.ts";

// ============================================================================
// Catálogo REAL de columnas (idéntico a information_schema en Postgres 17 rev_proy)
// Cualquier select/filter/insert/update con una columna ausente falla con 42703.
// ============================================================================

const ESQUEMA_REAL: Record<string, Set<string>> = {
  ajustes: new Set(["id", "data"]),
  perfiles_organizacion: new Set(["id", "organizacion_id", "usuario_id", "rol", "created_at", "area_operativa"]),
  clientes: new Set([
    "id", "nombre_razon_social", "nombre_contacto", "telefono", "correo",
    "direccion", "ciudad", "estado", "codigo_postal", "pais",
    "tipo_pago_preferido", "created_at", "updated_at", "organizacion_id",
    "contactos", "categoria_id", "origen_lead", "giro_empresa", "limite_credito",
  ]),
  proyectos_pedido: new Set([
    "id", "organizacion_id", "folio", "nombre", "cliente_id", "fecha_pedido",
    "estado", "fusionado_en", "origen", "notas", "creado_por", "created_at", "updated_at",
  ]),
  proyecto_eventos: new Set([
    "id", "organizacion_id", "proyecto_id", "evento", "detalle", "usuario_id", "creado_el",
  ]),
  proyecto_facturas_cliente: new Set([
    "id", "organizacion_id", "proyecto_id", "orden_trabajo_id", "uuid_fiscal",
    "serie", "folio", "tipo_comprobante", "fecha_emision", "rfc_emisor",
    "rfc_receptor", "nombre_receptor", "moneda", "subtotal", "iva", "total",
    "metodo_pago", "origen", "xml_contenido", "notas", "estado",
    "motivo_cancelacion", "cancelada_el", "cancelada_por", "creado_por", "created_at",
  ]),
  ordenes_trabajo: new Set([
    "id", "organizacion_id", "cotizacion_id", "cliente_id", "nomenclatura_id",
    "niv", "modelo", "tipo_equipo", "caracteristicas", "estado", "fecha_inicio",
    "fecha_fin", "created_at", "linea_producto_id", "orden_relacionada_id",
    "fase_actual_id", "estado_kanban", "material_faltante", "fecha_compromiso",
    "etiqueta", "origen", "cancelada_el", "cancelada_por", "motivo_cancelacion",
    "fecha_pedido", "proyecto_id", "etapa", "ingresada_el", "ingresada_por",
  ]),
  cotizaciones: new Set([
    "id", "folio", "cliente_id", "fecha", "validez_dias", "estado", "con_factura",
    "descripcion", "subtotal", "iva", "total", "nota", "costos_indirectos",
    "comisiones_pago", "token_publico", "token_expira_en", "firma_imagen",
    "firma_nombre", "firma_fecha", "firma_ip", "cotizacion_padre_id", "version",
    "created_at", "updated_at", "comentario_cliente", "organizacion_id",
    "contacto_id", "estado_produccion", "fecha_entrega", "proyecto_id",
  ]),
  cotizacion_eventos: new Set(["id", "organizacion_id", "cotizacion_id", "evento", "usuario_id", "created_at"]),
  presupuestos: new Set([
    "id", "organizacion_id", "cliente_id", "folio", "nomenclatura_id",
    "fecha", "concepto", "datos", "total_costo", "precio_venta", "created_at",
  ]),
  compras_proveedor: new Set([
    "id", "organizacion_id", "folio", "cotizacion_id", "proveedor_id", "estado",
    "fecha", "created_at", "fecha_vencimiento_pago", "proyecto_id", "orden_trabajo_id",
  ]),
  compra_items: new Set(["id", "compra_id", "material_id", "cantidad", "costo_unitario", "created_at"]),
  productos: new Set(["id", "organizacion_id", "nombre"]),
  proveedores: new Set(["id", "organizacion_id", "nombre", "razon_social", "rfc"]),
  facturas_proveedor: new Set([
    "id", "organizacion_id", "proveedor_id", "compra_id", "sucursal", "folio",
    "nota", "fecha_emision", "dias_credito", "fecha_vencimiento", "moneda",
    "importe", "tipo_cambio_emision", "concepto", "estado", "created_at",
    "updated_at", "uuid_fiscal", "subtotal", "descuento", "impuestos_trasladados",
    "impuestos_retenidos", "metodo_pago_manual", "tipo_documento",
    "nota_remision_id", "proyecto_id",
  ]),
  orden_fases: new Set([
    "id", "organizacion_id", "orden_trabajo_id", "fase_id", "estado",
    "fecha_propuesta", "fecha_inicio", "fecha_fin", "nota", "actualizado_por",
    "created_at", "updated_at",
  ]),
  fases_produccion: new Set([
    "id", "linea_producto_id", "orden", "nombre", "organizacion_id",
    "created_at", "grupo", "duracion_dias", "requiere_grupo", "activo",
  ]),
  historial_fases: new Set([
    "id", "orden_trabajo_id", "fase_id", "estado", "usuario_id",
    "organizacion_id", "fecha_cambio", "estado_anterior", "fecha_propuesta", "nota",
  ]),
  orden_despiece_lineas: new Set([
    "id", "organizacion_id", "orden_trabajo_id", "equipo_indice", "fase_id",
    "fase_clave", "kit", "material_id", "descripcion", "unidad",
    "cantidad_requerida", "origen", "sin_costo", "clave_origen", "notas",
    "created_at", "updated_at",
  ]),
  v_orden_despiece_avance: new Set([
    "linea_id", "organizacion_id", "orden_trabajo_id", "equipo_indice", "fase_id",
    "fase_clave", "fase_nombre", "fase_orden", "kit", "material_id", "descripcion",
    "unidad", "cantidad_requerida", "origen", "sin_costo", "cantidad_entregada",
    "cantidad_reposicion", "cantidad_pendiente", "estado_entrega", "ultima_entrega",
  ]),
  orden_despiece_entregas: new Set([
    "id", "organizacion_id", "orden_trabajo_id", "linea_id", "tipo", "cantidad",
    "operario_id", "operario_nombre", "entregado_por", "fecha", "hora", "motivo",
    "anulada", "anulada_por", "anulada_en", "motivo_anulacion", "created_at", "fase_produccion_id",
  ]),
  v_cobranza_cotizacion: new Set([
    "cotizacion_id", "organizacion_id", "cliente_id", "folio", "estado",
    "total", "cobrado", "saldo", "saldo_a_favor", "num_cobros", "ultimo_cobro_fecha",
  ]),
  v_plan_parcialidades_estado: new Set([
    "parcialidad_id", "plan_id", "organizacion_id", "cotizacion_id", "orden_trabajo_id",
    "numero", "fecha_vencimiento", "monto", "nota", "monto_cubierto", "monto_pendiente", "estatus",
  ]),
  proyecto_tareas: new Set([
    "id", "organizacion_id", "proyecto_id", "orden_trabajo_id", "titulo", "descripcion",
    "estado", "responsable_id", "fecha_limite", "posicion", "creado_por",
    "created_at", "updated_at", "completada_en",
  ]),
  orden_calidad_inspecciones: new Set([
    "id", "organizacion_id", "orden_trabajo_id", "plantilla_id", "formato",
    "folio", "intento", "estado", "evaluado_por", "fecha_inicio",
    "fecha_liberacion", "liberado_por", "nota", "actualizado_por",
    "created_at", "updated_at",
  ]),
  orden_cambios: new Set([
    "id", "organizacion_id", "orden_trabajo_id", "accion", "antes", "despues",
    "motivo", "usuario_id", "creado_el",
  ]),
};

function dividirTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function validarSelectCols(table: string, colsStr?: string): { code: string; message: string } | null {
  const schema = ESQUEMA_REAL[table];
  if (!schema) return { code: "42P01", message: `relation "${table}" does not exist` };
  if (!colsStr || colsStr.trim() === "*") return null;

  for (const raw of dividirTopLevel(colsStr)) {
    if (!raw || raw === "*") continue;
    const emb = raw.match(/^(?:(\w+):)?(\w+)\((.*)\)$/);
    if (emb) {
      const embTable = emb[2];
      const embCols = emb[3];
      const err = validarSelectCols(embTable, embCols);
      if (err) return err;
      continue;
    }
    const col = raw.split(":").pop()!.trim();
    if (!schema.has(col)) {
      return { code: "42703", message: `column ${table}.${col} does not exist` };
    }
  }
  return null;
}

function validarColumna(table: string, col: string): { code: string; message: string } | null {
  const schema = ESQUEMA_REAL[table];
  if (!schema) return { code: "42P01", message: `relation "${table}" does not exist` };
  if (!schema.has(col)) {
    return { code: "42703", message: `column ${table}.${col} does not exist` };
  }
  return null;
}

// ============================================================================
// Mock in-memory estricto contra ESQUEMA_REAL
// ============================================================================

interface DbState {
  perfiles_organizacion: any[];
  ajustes: any[];
  clientes: any[];
  proyectos_pedido: any[];
  proyecto_eventos: any[];
  proyecto_facturas_cliente: any[];
  ordenes_trabajo: any[];
  cotizaciones: any[];
  cotizacion_eventos: any[];
  presupuestos: any[];
  compras_proveedor: any[];
  compra_items: any[];
  productos: any[];
  facturas_proveedor: any[];
  orden_fases: any[];
  fases_produccion: any[];
  orden_despiece_lineas: any[];
  v_orden_despiece_avance: any[];
  orden_despiece_entregas: any[];
  orden_calidad_inspecciones: any[];
  orden_cambios: any[];
  historial_fases: any[];
  forzarFalloFusion?: boolean;
  forzarFolioVacio?: boolean;
  fallarTabla?: Record<string, string>;
  seqFolio: number;
}

const ORG_A = "11111111-1111-1111-1111-111111111111";
const ORG_B = "22222222-2222-2222-2222-222222222222";
const USER_ADMIN = "aaaa0000-0000-0000-0000-000000000001";
const USER_NORMAL = "aaaa0000-0000-0000-0000-000000000002";

const PROY_1 = "10000000-0000-0000-0000-000000000001";
const PROY_2 = "10000000-0000-0000-0000-000000000002";
const PROY_3 = "10000000-0000-0000-0000-000000000003";
const PROY_CANC = "10000000-0000-0000-0000-000000000004";
const PROY_ORG_B = "20000000-0000-0000-0000-000000000001";

const OT_1 = "30000000-0000-0000-0000-000000000001";
const OT_2 = "30000000-0000-0000-0000-000000000002";
const OT_COT = "30000000-0000-0000-0000-000000000003";
const COMP_1 = "40000000-0000-0000-0000-000000000001";
const COMP_COT = "40000000-0000-0000-0000-000000000002";
const FP_1 = "50000000-0000-0000-0000-000000000001";
const FP_LIBRE = "50000000-0000-0000-0000-000000000002";
const FC_1 = "60000000-0000-0000-0000-000000000001";
const FC_OT2 = "60000000-0000-0000-0000-000000000002";

function crearDbBase(): DbState {
  return {
    seqFolio: 10,
    perfiles_organizacion: [
      { organizacion_id: ORG_A, usuario_id: USER_ADMIN, rol: "admin" },
      { organizacion_id: ORG_A, usuario_id: USER_NORMAL, rol: "usuario" },
    ],
    ajustes: [
      { id: ORG_A, data: { rfc: "LEO990101AAA", nombre: "Leolca SA de CV" } },
    ],
    clientes: [
      { id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Transportes Norte", nombre_contacto: "Juan" },
      { id: "cli-2", organizacion_id: ORG_A, nombre_razon_social: "Logística Sur", nombre_contacto: "Ana" },
    ],
    productos: [{ id: "mat-1", organizacion_id: ORG_A, nombre: "Viga IPR" }],
    proyectos_pedido: [
      {
        id: PROY_1,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0001",
        nombre: "Transportes Norte — Plataforma",
        cliente_id: "cli-1",
        fecha_pedido: "2026-01-15",
        estado: "activo",
        origen: "manual",
        fusionado_en: null,
        notas: null,
        creado_por: USER_ADMIN,
        created_at: "2026-01-15T10:00:00Z",
        updated_at: "2026-01-15T10:00:00Z",
      },
      {
        id: PROY_2,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0002",
        nombre: "Transportes Norte — Dolly",
        cliente_id: "cli-1",
        fecha_pedido: "2026-01-16",
        estado: "activo",
        origen: "manual",
        fusionado_en: null,
        notas: null,
        creado_por: USER_ADMIN,
        created_at: "2026-01-16T10:00:00Z",
        updated_at: "2026-01-16T10:00:00Z",
      },
      {
        id: PROY_3,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0003",
        nombre: "Logística Sur — Gondola",
        cliente_id: "cli-2",
        fecha_pedido: "2026-01-17",
        estado: "activo",
        origen: "cotizacion",
        fusionado_en: null,
        notas: null,
        creado_por: USER_ADMIN,
        created_at: "2026-01-17T10:00:00Z",
        updated_at: "2026-01-17T10:00:00Z",
      },
      {
        id: PROY_CANC,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0004",
        nombre: "Cancelado",
        cliente_id: "cli-1",
        fecha_pedido: "2026-01-17",
        estado: "cancelado",
        origen: "manual",
        fusionado_en: null,
        notas: null,
        creado_por: USER_ADMIN,
        created_at: "2026-01-17T11:00:00Z",
        updated_at: "2026-01-17T11:00:00Z",
      },
      {
        id: PROY_ORG_B,
        organizacion_id: ORG_B,
        folio: "PROY-2026-0001",
        nombre: "Proyecto Ajeno",
        cliente_id: null,
        fecha_pedido: "2026-01-18",
        estado: "activo",
        origen: "manual",
        fusionado_en: null,
        notas: null,
        creado_por: null,
        created_at: "2026-01-18T10:00:00Z",
        updated_at: "2026-01-18T10:00:00Z",
      },
    ],
    proyecto_eventos: [],
    proyecto_facturas_cliente: [
      {
        id: FC_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        orden_trabajo_id: OT_1,
        uuid_fiscal: "11111111-2222-3333-4444-555555555555",
        serie: "A",
        folio: "100",
        fecha_emision: "2026-02-01",
        tipo_comprobante: "I",
        moneda: "MXN",
        subtotal: 500000,
        iva: 80000,
        total: 580000,
        rfc_emisor: "LEO990101AAA",
        rfc_receptor: "TNO900101BBB",
        nombre_receptor: "Transportes Norte",
        origen: "xml",
        estado: "vigente",
        creado_por: USER_ADMIN,
        created_at: "2026-02-01T12:00:00Z",
      },
      {
        id: FC_OT2,
        organizacion_id: ORG_A,
        proyecto_id: PROY_2,
        orden_trabajo_id: OT_2,
        uuid_fiscal: "22222222-2222-3333-4444-555555555555",
        serie: "A",
        folio: "101",
        fecha_emision: "2026-02-02",
        tipo_comprobante: "I",
        moneda: "MXN",
        subtotal: 100000,
        iva: 16000,
        total: 116000,
        rfc_emisor: "LEO990101AAA",
        rfc_receptor: "TNO900101BBB",
        nombre_receptor: "Transportes Norte",
        origen: "xml",
        estado: "vigente",
        creado_por: USER_ADMIN,
        created_at: "2026-02-02T12:00:00Z",
      },
    ],
    ordenes_trabajo: [
      {
        id: OT_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        cotizacion_id: null,
        cliente_id: "cli-1",
        nomenclatura_id: "101-TN010126-1",
        etiqueta: "Plataforma 40ft",
        modelo: "Plataforma 40 ft",
        tipo_equipo: "01",
        origen: "manual",
        estado: "En Proceso",
        created_at: "2026-01-15T10:00:00Z",
      },
      {
        id: OT_2,
        organizacion_id: ORG_A,
        proyecto_id: PROY_2,
        cotizacion_id: null,
        cliente_id: "cli-1",
        nomenclatura_id: "102-TN020126-1",
        etiqueta: "Dolly 2 ejes",
        modelo: "Dolly 2 ejes",
        tipo_equipo: "02",
        origen: "manual",
        estado: "Pendiente",
        created_at: "2026-01-16T10:00:00Z",
      },
      {
        id: OT_COT,
        organizacion_id: ORG_A,
        proyecto_id: PROY_3,
        cotizacion_id: "cot-1",
        cliente_id: "cli-2",
        nomenclatura_id: "103-LS030126-1",
        etiqueta: "Gondola",
        modelo: "Gondola 30m3",
        tipo_equipo: "03",
        origen: "cotizacion",
        estado: "Pendiente",
        created_at: "2026-01-17T10:00:00Z",
      },
    ],
    cotizaciones: [
      {
        id: "cot-1",
        organizacion_id: ORG_A,
        proyecto_id: PROY_3,
        folio: "COT-001",
        version: 1,
        cotizacion_padre_id: null,
        cliente_id: "cli-2",
        fecha: "2026-01-10",
        estado: "aprobada",
        descripcion: "Gondola",
        created_at: "2026-01-10T10:00:00Z",
      },
      {
        id: "cot-libre-v1",
        organizacion_id: ORG_A,
        proyecto_id: null,
        folio: "COT-002",
        version: 1,
        cotizacion_padre_id: null,
        cliente_id: "cli-1",
        fecha: "2026-01-12",
        estado: "borrador",
        created_at: "2026-01-12T10:00:00Z",
      },
      {
        id: "cot-libre-v2",
        organizacion_id: ORG_A,
        proyecto_id: null,
        folio: "COT-002-V2",
        version: 2,
        cotizacion_padre_id: "cot-libre-v1",
        cliente_id: "cli-1",
        fecha: "2026-01-13",
        estado: "aprobada",
        created_at: "2026-01-13T10:00:00Z",
      },
    ],
    cotizacion_eventos: [],
    presupuestos: [
      {
        id: "pre-1",
        organizacion_id: ORG_A,
        folio: "PRE-COT-001",
        nomenclatura_id: "103-LS030126-1",
        fecha: "2026-01-11",
        concepto: "Góndola 30m3",
        datos: { costos: 420000 },
        total_costo: 420000,
        precio_venta: 560000,
        created_at: "2026-01-11T10:00:00Z",
      },
    ],
    compras_proveedor: [
      {
        id: COMP_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        cotizacion_id: null,
        orden_trabajo_id: OT_1,
        folio: "OC-00001",
        estado: "Pendiente",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        items: [
          { id: "it-1", material_id: "mat-1", cantidad: 10, costo_unitario: 1500 },
        ],
        created_at: "2026-01-20T10:00:00Z",
      },
      {
        id: COMP_COT,
        organizacion_id: ORG_A,
        proyecto_id: null, // Sin proyecto_id directo, pero ligada a cot-1 de PROY_3 (C4)
        cotizacion_id: "cot-1",
        orden_trabajo_id: null,
        folio: "OC-00002",
        estado: "Pendiente",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        items: [
          { id: "it-2", material_id: "mat-1", cantidad: 5, costo_unitario: 2000 },
        ],
        created_at: "2026-01-21T10:00:00Z",
      },
    ],
    compra_items: [],
    facturas_proveedor: [
      {
        id: FP_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        compra_id: COMP_1,
        folio: "F-900",
        uuid_fiscal: "99999999-8888-7777-6666-555555555555",
        fecha_emision: "2026-01-22",
        moneda: "MXN",
        importe: 17400,
        tipo_cambio_emision: 1,
        subtotal: 15000,
        descuento: 0,
        impuestos_trasladados: 2400,
        impuestos_retenidos: 0,
        estado: "activa",
        metodo_pago_manual: "PUE",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        created_at: "2026-01-22T10:00:00Z",
      },
      {
        id: FP_LIBRE,
        organizacion_id: ORG_A,
        proyecto_id: null,
        compra_id: null,
        folio: "F-901",
        uuid_fiscal: "88888888-8888-7777-6666-555555555555",
        fecha_emision: "2026-01-23",
        moneda: "MXN",
        importe: 5000,
        tipo_cambio_emision: 1,
        subtotal: 4310.34,
        descuento: 0,
        impuestos_trasladados: 689.66,
        impuestos_retenidos: 0,
        estado: "activa",
        metodo_pago_manual: "PPD",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        created_at: "2026-01-23T10:00:00Z",
      },
    ],
    orden_fases: [],
    fases_produccion: [{ id: "f-1", organizacion_id: ORG_A, nombre: "Armado", orden: 1, grupo: "principal" }],
    orden_despiece_lineas: [
      {
        id: "dl-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_clave: "armado",
        descripcion: "Viga IPR 12",
        unidad: "pza",
        cantidad_requerida: 2,
      },
    ],
    v_orden_despiece_avance: [
      {
        linea_id: "dl-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_clave: "armado",
        fase_nombre: "Armado",
        descripcion: "Viga IPR 12",
        unidad: "pza",
        cantidad_requerida: 2,
        cantidad_entregada: 2,
        estado_entrega: "completo",
      },
      {
        linea_id: "dl-2",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_clave: "armado",
        fase_nombre: "Armado",
        descripcion: "Eje 30k",
        unidad: "pza",
        cantidad_requerida: 2,
        cantidad_entregada: 0,
        estado_entrega: "pendiente",
      },
    ],
    orden_despiece_entregas: [],
    orden_calidad_inspecciones: [
      {
        id: "ci-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        folio: "CAL-001",
        formato: "chasis",
        intento: 1,
        estado: "liberado",
        evaluado_por: "Inspector 1",
        fecha_inicio: "2026-01-25T10:00:00Z",
        fecha_liberacion: "2026-01-25T12:00:00Z",
        liberado_por: "Inspector 1",
        nota: "OK",
        created_at: "2026-01-25T10:00:00Z",
      },
    ],
    orden_cambios: [
      {
        id: "oc-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        accion: "actualizar_planeacion",
        antes: {},
        despues: {},
        motivo: "Ajuste fecha",
        usuario_id: USER_ADMIN,
        creado_el: "2026-01-26T10:00:00Z",
      },
    ],
    historial_fases: [
      {
        id: "hf-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_id: "f-1",
        estado: "en_proceso",
        estado_anterior: "pendiente",
        fecha_cambio: "2026-01-24T09:00:00Z",
        nota: "Inicio armado",
      },
    ],
  };
}

function crearMockClientEstricto(db: DbState) {
  function getTable(name: string): any[] {
    return (db as any)[name] || [];
  }

  function makeQuery(tableName: string) {
    const filters: Array<(row: any) => boolean> = [];
    const orderCols: Array<{ col: string; asc: boolean }> = [];
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let headOnly = false;
    let wantsCount = false;
    let action: "select" | "insert" | "update" = "select";
    let payload: any = null;
    let schemaError: { code: string; message: string } | null = null;

    const recordErr = (err: { code: string; message: string } | null) => {
      if (err && !schemaError) schemaError = err;
    };

    const execute = async () => {
      if (db.fallarTabla?.[tableName]) {
        return { data: null, error: { code: "XX000", message: db.fallarTabla[tableName] } };
      }
      if (schemaError) {
        return { data: null, error: schemaError };
      }
      const rows = getTable(tableName);

      if (action === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const it of items) {
          for (const k of Object.keys(it)) {
            const err = validarColumna(tableName, k);
            if (err) return { data: null, error: err };
          }
        }
        const inserted: any[] = [];
        for (const it of items) {
          const row = {
            id: it.id || crypto.randomUUID(),
            created_at: it.created_at || new Date().toISOString(),
            creado_el: it.creado_el || new Date().toISOString(),
            ...it,
          };
          rows.push(row);
          inserted.push(row);
        }
        return { data: inserted, error: null };
      }

      if (action === "update") {
        for (const k of Object.keys(payload || {})) {
          const err = validarColumna(tableName, k);
          if (err) return { data: null, error: err };
        }
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r)));

      if (action === "update") {
        for (const r of matched) {
          Object.assign(r, payload);
        }
        return { data: matched.map((r) => ({ ...r })), error: null };
      }

      if (orderCols.length > 0) {
        matched = [...matched].sort((a, b) => {
          for (const o of orderCols) {
            const va = a[o.col] ?? "";
            const vb = b[o.col] ?? "";
            if (va < vb) return o.asc ? -1 : 1;
            if (va > vb) return o.asc ? 1 : -1;
          }
          return 0;
        });
      }

      const totalCount = matched.length;
      if (rangeFrom !== null && rangeTo !== null) {
        matched = matched.slice(rangeFrom, rangeTo + 1);
      }

      if (headOnly) {
        return { data: null, count: totalCount, error: null };
      }

      return {
        data: matched.map((r) => ({ ...r })),
        count: wantsCount ? totalCount : undefined,
        error: null,
      };
    };

    const q: any = {
      select(cols?: string, opts?: { count?: string; head?: boolean }) {
        recordErr(validarSelectCols(tableName, cols));
        if (opts?.count === "exact") wantsCount = true;
        if (opts?.head) headOnly = true;
        return q;
      },
      insert(data: any) {
        action = "insert";
        payload = data;
        return q;
      },
      update(data: any) {
        action = "update";
        payload = data;
        return q;
      },
      eq(col: string, val: any) {
        recordErr(validarColumna(tableName, col));
        filters.push((r) => r[col] === val);
        return q;
      },
      neq(col: string, val: any) {
        recordErr(validarColumna(tableName, col));
        filters.push((r) => r[col] !== val);
        return q;
      },
      in(col: string, vals: any[]) {
        recordErr(validarColumna(tableName, col));
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return q;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        recordErr(validarColumna(tableName, col));
        orderCols.push({ col, asc: opts?.ascending !== false });
        return q;
      },
      limit(n: number) {
        rangeFrom = 0;
        rangeTo = n - 1;
        return q;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        return q;
      },
      async maybeSingle() {
        const res = await execute();
        if (res.error) return res;
        const arr = res.data || [];
        return { data: arr[0] ?? null, error: null };
      },
      async single() {
        const res = await execute();
        if (res.error) return res;
        const arr = res.data || [];
        if (arr.length === 0) return { data: null, error: { message: "No rows" } };
        return { data: arr[0], error: null };
      },
      then(resolve: any, reject: any) {
        return execute().then(resolve, reject);
      },
    };

    return q;
  }

  return {
    from(table: string) {
      return makeQuery(table);
    },
    async rpc(fn: string, params: Record<string, any>) {
      if (fn === "siguiente_folio_proyecto") {
        if (db.forzarFolioVacio) return { data: null, error: null };
        db.seqFolio += 1;
        return { data: `PROY-2026-${String(db.seqFolio).padStart(4, "0")}`, error: null };
      }
      if (fn === "fusionar_proyectos_pedido") {
        const { p_org, p_destino_id, p_origen_id } = params;
        const destino = db.proyectos_pedido.find((p) => p.id === p_destino_id && p.organizacion_id === p_org);
        const origen = db.proyectos_pedido.find((p) => p.id === p_origen_id && p.organizacion_id === p_org);
        if (!destino || !origen) {
          return { data: { exito: false, error: "no_encontrado", mensaje: "Proyecto no encontrado" }, error: null };
        }
        if (destino.cliente_id && origen.cliente_id && destino.cliente_id !== origen.cliente_id) {
          return { data: { exito: false, error: "clientes_distintos", mensaje: "No se pueden fusionar proyectos de clientes distintos" }, error: null };
        }
        if (db.forzarFalloFusion) {
          return { data: { exito: false, error: "error_interno", mensaje: "Fallo inyectado en transacción" }, error: null };
        }
        for (const ot of db.ordenes_trabajo) if (ot.proyecto_id === p_origen_id) ot.proyecto_id = p_destino_id;
        for (const c of db.cotizaciones) if (c.proyecto_id === p_origen_id) c.proyecto_id = p_destino_id;
        for (const cp of db.compras_proveedor) if (cp.proyecto_id === p_origen_id) cp.proyecto_id = p_destino_id;
        for (const fp of db.facturas_proveedor) if (fp.proyecto_id === p_origen_id) fp.proyecto_id = p_destino_id;
        for (const fc of db.proyecto_facturas_cliente) if (fc.proyecto_id === p_origen_id) fc.proyecto_id = p_destino_id;
        origen.estado = "fusionado";
        origen.fusionado_en = p_destino_id;
        db.proyecto_eventos.push({
          id: crypto.randomUUID(),
          organizacion_id: p_org,
          proyecto_id: p_destino_id,
          evento: "proyecto_fusionado",
          detalle: { proyecto_origen_id: p_origen_id },
          creado_el: new Date().toISOString(),
        });
        return { data: { exito: true, destino_id: p_destino_id, origen_id: p_origen_id }, error: null };
      }
      return { data: null, error: { message: `RPC ${fn} no soportada en mock` } };
    },
  };
}

function construirXmlCfdi(opts: {
  tipo?: string;
  rfcEmisor?: string;
  rfcReceptor?: string;
  nombreReceptor?: string;
  uuid?: string;
  total?: string;
}) {
  const tipo = opts.tipo ?? "I";
  const rfcEmisor = opts.rfcEmisor ?? "LEO990101AAA";
  const rfcReceptor = opts.rfcReceptor ?? "TNO900101BBB";
  const nombreReceptor = opts.nombreReceptor ?? "TRANSPORTES NORTE";
  const uuid = opts.uuid ?? "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE";
  const total = opts.total ?? "116000.00";
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante Version="4.0" Serie="A" Folio="501" Fecha="2026-03-01T12:00:00" TipoDeComprobante="${tipo}" Moneda="MXN" SubTotal="100000.00" Total="${total}">
  <cfdi:Emisor Rfc="${rfcEmisor}" Nombre="LEOLCA SA DE CV" RegimenFiscal="601" />
  <cfdi:Receptor Rfc="${rfcReceptor}" Nombre="${nombreReceptor}" UsoCFDI="G03" />
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="25101500" Cantidad="1" ClaveUnidad="H87" Descripcion="Plataforma 40 ft" ValorUnitario="100000.00" Importe="100000.00" />
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="16000.00">
    <cfdi:Traslados>
      <cfdi:Traslado Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="16000.00" />
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-03-01T12:05:00" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

function recolectarLlaves(obj: any, path = "", acc: string[] = []): string[] {
  if (!obj || typeof obj !== "object") return acc;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => recolectarLlaves(v, `${path}[${i}]`, acc));
    return acc;
  }
  for (const [k, v] of Object.entries(obj)) {
    acc.push(path ? `${path}.${k}` : k);
    recolectarLlaves(v, path ? `${path}.${k}` : k, acc);
  }
  return acc;
}

// ============================================================================
// PRUEBAS
// ============================================================================

Deno.test("C3: el simulador estricto rechaza columnas inexistentes con 42703", async () => {
  const sb = crearMockClientEstricto(crearDbBase());
  const res = await sb.from("clientes").select("id, rfc").eq("organizacion_id", ORG_A);
  assertEquals(res.error?.code, "42703");
});

Deno.test("C1 Permisos de costo: usuario NO recibe importe, tipo_cambio_emision, costo_unitario ni total_costo; admin SÍ", async () => {
  const db = crearDbBase();
  db.cotizaciones.push({
    id: "cot-p1",
    organizacion_id: ORG_A,
    proyecto_id: PROY_1,
    folio: "COT-P1",
    version: 1,
    cotizacion_padre_id: null,
    cliente_id: "cli-1",
  });
  db.presupuestos.push({
    id: "pre-p1",
    organizacion_id: ORG_A,
    folio: "PRE-COT-P1",
    nomenclatura_id: "101-TN010126-1",
    fecha: "2026-01-15",
    concepto: "Plataforma",
    datos: { total: 300000 },
    total_costo: 300000,
    precio_venta: 420000,
  });
  const sb = crearMockClientEstricto(db);

  const detUsuario = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL);
  assertEquals(detUsuario.permisos.puede_ver_costos, false);

  const llavesRestringidas = new Set<string>(LLAVES_COSTO_RESTRINGIDAS);
  assertEquals(llavesRestringidas.has("importe"), true);
  assertEquals(llavesRestringidas.has("tipo_cambio_emision"), true);

  for (const seccion of [detUsuario.compras, detUsuario.facturas_proveedor, detUsuario.presupuestos]) {
    const llaves = recolectarLlaves(seccion);
    for (const fullKey of llaves) {
      const ultima = fullKey.split(".").pop() || "";
      if (llavesRestringidas.has(ultima)) {
        throw new Error(`Fuga de llave de costo '${fullKey}' para rol usuario`);
      }
    }
  }

  // Facturas al cliente SÍ visibles para usuario
  assertEquals(detUsuario.facturas_cliente.length, 1);
  assertEquals(detUsuario.facturas_cliente[0].total, 580000);

  // Admin SÍ ve costos reales
  const detAdmin = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN);
  assertEquals(detAdmin.permisos.puede_ver_costos, true);
  assertEquals(detAdmin.compras[0].total, 15000);
  assertEquals(detAdmin.compras[0].items[0].costo_unitario, 1500);
  assertEquals(detAdmin.facturas_proveedor[0].importe, 17400);
  assertEquals(detAdmin.facturas_proveedor[0].tipo_cambio_emision, 1);
  assertEquals(detAdmin.presupuestos[0].total_costo, 300000);
});

Deno.test("C2: un error en una sección del detalle NO se convierte en lista vacía silenciosa; error en bitácora se propaga", async () => {
  const db = crearDbBase();
  db.fallarTabla = {
    orden_calidad_inspecciones: "fallo de prueba en calidad",
    v_orden_despiece_avance: "fallo de prueba en almacen",
  };
  const sb = crearMockClientEstricto(db);

  const det = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN);
  assertEquals(det.secciones_con_error.includes("calidad"), true);
  assertEquals(det.secciones_con_error.includes("almacen"), true);
  assertEquals(det.errores_secciones.calidad, "fallo de prueba en calidad");
  assertEquals(det.errores_secciones.almacen.includes("fallo de prueba en almacen"), true);

  // En bitácora, un error en cualquier consulta se propaga
  await assertRejects(() => obtenerBitacoraProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN));
});

Deno.test("C4: compras con cotizacion_id sin proyecto_id aparecen en detalle y listado del proyecto", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  const det3 = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_3, USER_ADMIN);
  assertEquals(det3.compras.some((c: any) => c.id === COMP_COT), true);

  const lista = await listarProyectosMotor(sb, ORG_A, { estado: "activo" });
  const item3 = lista.items.find((p: any) => p.id === PROY_3);
  assertEquals(item3?.conteos.compras, 1);
});

Deno.test("C5: crearCompraProveedorMotor y actualizarCompraProveedorMotor validan proyecto, estado, equipo y cotización", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db) as any;

  // 1. Proyecto de otra org -> 404
  const e404 = await assertRejects(() =>
    crearCompraProveedorMotor(sb, ORG_A, USER_ADMIN, {
      proyecto_id: PROY_ORG_B,
      items: [{ material_id: "mat-1", cantidad: 1, costo_unitario: 100 }],
    }, undefined, sb)
  , ComprasRecepcionError);
  assertEquals(e404.status, 404);

  // 2. Proyecto cancelado -> 409
  const eCanc = await assertRejects(() =>
    crearCompraProveedorMotor(sb, ORG_A, USER_ADMIN, {
      proyecto_id: PROY_CANC,
      items: [{ material_id: "mat-1", cantidad: 1, costo_unitario: 100 }],
    }, undefined, sb)
  , ComprasRecepcionError);
  assertEquals(eCanc.status, 409);

  // 3. Equipo no pertenece al proyecto -> 400
  const eEq = await assertRejects(() =>
    crearCompraProveedorMotor(sb, ORG_A, USER_ADMIN, {
      proyecto_id: PROY_1,
      orden_trabajo_id: OT_2,
      items: [{ material_id: "mat-1", cantidad: 1, costo_unitario: 100 }],
    }, undefined, sb)
  , ComprasRecepcionError);
  assertEquals(eEq.status, 400);

  // 4. Proyecto no coincide con el de la cotización -> 409
  const eCot = await assertRejects(() =>
    crearCompraProveedorMotor(sb, ORG_A, USER_ADMIN, {
      proyecto_id: PROY_1,
      cotizacion_id: "cot-1", // cot-1 pertenece a PROY_3
      items: [{ material_id: "mat-1", cantidad: 1, costo_unitario: 100 }],
    }, undefined, sb)
  , ComprasRecepcionError);
  assertEquals(eCot.status, 409);

  // 5. Actualizar compra existente con proyecto cancelado -> 409
  const eUpd = await assertRejects(() =>
    actualizarCompraProveedorMotor(sb, sb, ORG_A, USER_ADMIN, COMP_1, { proyecto_id: PROY_CANC })
  , ComprasRecepcionError);
  assertEquals(eUpd.status, 409);
});

Deno.test("C6: factura de proveedor ligada por compra con proyecto responde 409 con el folio del proyecto", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  // FP_1 tiene compra_id = COMP_1 (en PROY_1 con folio PROY-2026-0001)
  const err = await assertRejects(() =>
    asociarFacturaProveedorProyectoMotor(sb, ORG_A, PROY_2, USER_ADMIN, { factura_id: FP_1 })
  , ProyectosError);
  assertEquals(err.status, 409);
  assertEquals(err.codigo, "factura_ligada_a_compra");
  assertEquals(err.message.includes("PROY-2026-0001"), true);

  // Factura sin compra sí se puede ligar y desligar
  await asociarFacturaProveedorProyectoMotor(sb, ORG_A, PROY_2, USER_ADMIN, { factura_id: FP_LIBRE });
  assertEquals(db.facturas_proveedor.find((f) => f.id === FP_LIBRE)?.proyecto_id, PROY_2);
});

Deno.test("Mover equipo (N2): mueve el equipo + sus facturas al cliente y registra evento con columnas reales", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  // Equipo con cotización -> 409
  const errCot = await assertRejects(() =>
    moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN, { orden_trabajo_id: OT_COT })
  , ProyectosError);
  assertEquals(errCot.status, 409);

  // Cliente distinto -> 409
  const errCli = await assertRejects(() =>
    moverEquipoProyectoMotor(sb, ORG_A, PROY_3, USER_ADMIN, { orden_trabajo_id: OT_2 })
  , ProyectosError);
  assertEquals(errCli.status, 409);

  // Movimiento válido: OT_2 (con FC_OT2) -> PROY_1
  const res = await moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN, {
    orden_trabajo_id: OT_2,
    motivo: "Mismo pedido",
  });
  assertEquals(res.ok, true);
  assertEquals(db.ordenes_trabajo.find((o) => o.id === OT_2)?.proyecto_id, PROY_1);
  assertEquals(db.proyecto_facturas_cliente.find((f) => f.id === FC_OT2)?.proyecto_id, PROY_1);
  assertEquals(db.proyecto_eventos.some((e) => e.proyecto_id === PROY_1 && e.evento === "equipo_movido_entrada" && !!e.creado_el), true);
});

Deno.test("Permisos de escritura: usuario normal recibe 403 en mover, fusionar, cambiar estado y cancelar factura cliente", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  assertEquals((await assertRejects(() => moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { orden_trabajo_id: OT_2 }), ProyectosError)).status, 403);
  assertEquals((await assertRejects(() => fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_NORMAL, { proyecto_origen_id: PROY_2 }), ProyectosError)).status, 403);
  assertEquals((await assertRejects(() => cambiarEstadoProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { estado: "cerrado", motivo: "Fin" }), ProyectosError)).status, 403);
  assertEquals((await assertRejects(() => cancelarFacturaClienteMotor(sb, ORG_A, FC_1, USER_NORMAL, { motivo: "Error" }), ProyectosError)).status, 403);
});

Deno.test("Facturas al cliente: XML válido, otro emisor (400), tipo P (400), UUID repetido (409), aviso por nombre receptor, manual UUID mal formado (400) y cancelar con cancelada_el", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  // Otro emisor -> 400
  assertEquals((await assertRejects(() => registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { xml_contenido: construirXmlCfdi({ rfcEmisor: "OTR990101ZZZ" }) }), ProyectosError)).status, 400);
  // Tipo P -> 400
  assertEquals((await assertRejects(() => registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { xml_contenido: construirXmlCfdi({ tipo: "P" }) }), ProyectosError)).status, 400);
  // UUID repetido -> 409 con folio del proyecto
  const eDup = await assertRejects(() => registrarFacturaClienteMotor(sb, ORG_A, PROY_2, USER_NORMAL, { xml_contenido: construirXmlCfdi({ uuid: "11111111-2222-3333-4444-555555555555" }) }), ProyectosError);
  assertEquals(eDup.status, 409);
  assertEquals(eDup.message.includes("PROY-2026-0001"), true);

  // Mismo nombre de cliente (ignorando mayúsculas/espacios) -> sin aviso
  const resSinAviso = await registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, {
    xml_contenido: construirXmlCfdi({ nombreReceptor: "  TRANSPORTES   NORTE ", uuid: "12345678-1111-2222-3333-444444444444" }),
  });
  assertEquals(resSinAviso.advertencias.length, 0);

  // Nombre de receptor distinto -> OK con aviso
  const resConAviso = await registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, {
    xml_contenido: construirXmlCfdi({ nombreReceptor: "OTRA EMPRESA SA", uuid: "BBBBBBBB-1111-2222-3333-444444444444" }),
  });
  assertEquals(resConAviso.advertencias.length, 1);

  // Cancelar factura cliente usa cancelada_el
  const canc = await cancelarFacturaClienteMotor(sb, ORG_A, resConAviso.factura.id, USER_ADMIN, { motivo: "Sustituida" });
  assertEquals(canc.estado, "cancelada");
  assertEquals(Boolean(canc.cancelada_el), true);

  // Manual UUID mal formado -> 400
  assertEquals((await assertRejects(() => registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { uuid_fiscal: "MALO", fecha_emision: "2026-03-01", total: 100 }), ProyectosError)).status, 400);
});

Deno.test("N3 + crearProyecto + asociarCotizacion + bitácora + paginación > 1,000 + aislamiento 404", async () => {
  const db = crearDbBase();
  const sb = crearMockClientEstricto(db);

  // N3: si siguiente_folio_proyecto no devuelve folio -> error 500
  db.forzarFolioVacio = true;
  const eFol = await assertRejects(() => crearProyectoMotor(sb, ORG_A, USER_ADMIN, { nombre: "Sin folio" }), ProyectosError);
  assertEquals(eFol.status, 500);
  db.forzarFolioVacio = false;

  // Crear proyecto válido escribe creado_por y evento en proyecto_eventos
  const nuevo = await crearProyectoMotor(sb, ORG_A, USER_ADMIN, { nombre: "Pedido Nuevo", cliente_id: "cli-1" });
  assertEquals(nuevo.creado_por, USER_ADMIN);
  assertEquals(db.proyecto_eventos.some((e) => e.proyecto_id === nuevo.id && e.evento === "creado"), true);

  // Asociar cotización liga toda la familia
  const asoc = await asociarCotizacionProyectoMotor(sb, ORG_A, nuevo.id, USER_ADMIN, { cotizacion_id: "cot-libre-v2" });
  assertEquals(asoc.cotizaciones_actualizadas.length, 2);

  // Bitácora combina eventos reales (proyecto_eventos, historial_fases, calidad, cambios)
  const bit = await obtenerBitacoraProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN);
  assertEquals(bit.items.some((i) => i.tipo === "produccion" && i.titulo.includes("Armado")), true);
  assertEquals(bit.items.some((i) => i.tipo === "calidad"), true);
  assertEquals(bit.items.some((i) => i.tipo === "cambios"), true);

  // Cross-org 404
  assertEquals((await assertRejects(() => obtenerDetalleProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN), ProyectosError)).status, 404);
  assertEquals((await assertRejects(() => actualizarProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN, { nombre: "X" }), ProyectosError)).status, 404);

  // Paginación > 1,000
  db.proyectos_pedido = [];
  for (let i = 1; i <= 1050; i++) {
    db.proyectos_pedido.push({
      id: `90000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
      organizacion_id: ORG_A,
      folio: `PROY-2026-${String(i).padStart(4, "0")}`,
      nombre: `Pedido #${i}`,
      cliente_id: null,
      fecha_pedido: "2026-03-01",
      estado: "activo",
      origen: "manual",
      fusionado_en: null,
      created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
    });
  }
  const pag = await listarProyectosMotor(sb, ORG_A, { pagina: 21, limite: 50 });
  assertEquals(pag.total, 1050);
  assertEquals(pag.items.length, 50);
});

Deno.test("Regresión parsearCFDI: modo emisor valida emisor y admite tipo E sin alterar modo receptor de CxP", () => {
  const xmlE = construirXmlCfdi({ tipo: "E", rfcEmisor: "LEO990101AAA", rfcReceptor: "TNO900101BBB" });
  assertEquals(parsearCFDI(xmlE, "TNO900101BBB").ok, false);
  assertEquals(parsearCFDI(xmlE, "LEO990101AAA", { validarComo: "emisor", tiposPermitidos: ["I", "E"] }).ok, true);
});

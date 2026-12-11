import { Hono } from "npm:hono";
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";

import { cargarDatosModelo } from "./motor/cargar_datos.ts";
import { resolverReceta } from "./motor/resolver_receta.ts";
import { armarConfiguracionModelo } from "./motor/armar_configuracion.ts";
import { construirMetadata, desenvolverMetadata } from "./motor/item_metadata.ts";
import { generarEspecificacion } from "./motor/texto_especificacion.ts";
import { cargarDatosCosteo } from "./motor/cargar_costos.ts";
import { costear, validarAjustes } from "./motor/costeo.ts";
import { generarPresupuestoDesdeCosteo } from "./motor/presupuesto_desde_costeo.ts";
import { generarPresupuestoDeCotizacion, ejecutarAprobacionCotizacion, generarPresupuestoAlAprobar } from "./motor/generar_presupuesto_cotizacion.ts";
import { aprobarPorPortal, rechazarPorPortal, solicitarCambiosPorPortal } from "./motor/portal_aprobacion.ts";
import { construirRespuestaPortalPublico, esRutaPublicaPortalOHealth } from "./motor/portal_publico.ts";
import {
  generarOrdenesDeCotizacion,
  actualizarOrdenTrabajoSegura,
  regenerarFichaDeOrden
} from "./motor/generar_ordenes_cotizacion.ts";
import { construirFichaOrdenTrabajo } from "./motor/ficha_orden_trabajo.ts";
import { resumenEntregasOrdenesMotor } from "./motor/resumen_entregas.ts";
import {
  obtenerResumenCatalogo,
  guardarOpcionCosto,
  obtenerCostosModeloYProcesos,
  guardarKitCosto,
  guardarProcesoManufactura,
  obtenerParametrosCosteo,
  guardarParametrosCosteo,
  obtenerHistorialCostos,
  recalcularPreciosVenta,
  verificarPermisoEdicion
} from "./motor/catalogo_costos.ts";
import {
  obtenerCatalogoAcero,
  guardarPrecioAcero,
  crearMaterialAcero,
  actualizarMaterialAcero,
  eliminarPrecioAcero,
  obtenerHistorialAcero
} from "./motor/acero.ts";
import {
  obtenerPropuestaAceroCfdi,
  aplicarPreciosAceroCfdi,
  renombrarProveedorAcero,
  listarCatalogoAlias,
  eliminarCatalogoAlias,
  AceroCfdiError
} from "./motor/acero_cfdi.ts";
import {
  obtenerPropuestaRecepcionAlmacen,
  recibirFacturaAlmacen,
  listarRecepcionesAlmacen,
  anularRecepcionAlmacen,
  AlmacenRecepcionError
} from "./motor/almacen_recepcion.ts";
import {
  mapearErrorAlmacen,
  listarAlmacenesMotor,
  listarExistenciasMotor,
  registrarMovimientoManualMotor,
} from "./motor/almacenes.ts";
import {
  listarValesAlmacenMotor,
  registrarValeAlmacenMotor,
  cancelarValeAlmacenMotor,
  mapearErrorVales,
  extraerFaltantesDeDetalle,
  exigirPermisoValesAlmacen,
} from "./motor/vales.ts";
import {
  obtenerMatrizProduccion,
  obtenerPorEntrarMotor,
  cambiarEtapaOrdenMotor,
  marcarSalidaOrdenMotor,
  deshacerSalidaOrdenMotor,
  mapearErrorEtapa,
  mapearErrorSalida,
  TableroEtapaError,
  actualizarFaseMotor,
  actualizarPlaneacionMotor,
  obtenerHistorialOrdenMotor,
  moverOrdenMotor,
  crearOrdenManualMotor,
  sembrarTableroMotor,
} from "./motor/tablero_produccion.ts";
import {
  CuentasPermisosError,
  exigirSuperAdminOrgPrincipal,
  crearInvitacionSegura,
  eliminarInvitacionSegura,
  listarEquipoOrganizacion,
  eliminarClienteSeguro,
  altaCuentaEquipo,
  restablecerPasswordMiembro,
  cambiarEstadoActivoMiembro,
  cambiarPasswordPropio,
  decidirAccesoPorPerfil,
} from "./motor/cuentas_permisos.ts";
import {
  EquiposGestionError,
  cancelarOrdenTrabajoMotor,
  reactivarOrdenTrabajoMotor,
  cambiarClienteOrdenTrabajoMotor,
  listarOrdenesTrabajoMotor,
  listarCambiosOrdenMotor,
} from "./motor/equipos_gestion.ts";
import {
  AceroKilosError,
  obtenerReporteKilosAceroMotor,
} from "./motor/acero_kilos.ts";
import {
  mapearErrorCostos,
  obtenerCostosProyectoMotor,
  obtenerMargenesProyectosMotor,
  listarCostosHoraMotor,
  crearCostoHoraMotor,
  eliminarCostoHoraMotor,
  listarGastosMotor,
  crearGastoMotor,
  anularGastoMotor,
  capturarHorasTareaMotor,
} from "./motor/proyecto_costos.ts";
import {
  PendientesCompletarError,
  obtenerPendientesCompletar,
} from "./motor/pendientes_completar.ts";
import {
  AvisosError,
  mapearErrorAvisos,
  actualizarAreaMiembroMotor,
  contarAvisosNoLeidosMotor,
  listarAvisosMotor,
  crearAvisoManualMotor,
  marcarAvisoLeidoMotor,
  marcarTodosAvisosLeidosMotor,
  emitirAvisoAutomaticoSeguro,
  resolverEquiposVinculadosRecepcion,
  nombreAutor,
} from "./motor/avisos.ts";
import {
  ProveedoresPagosError,
  listarProveedoresMotor,
  crearProveedorMotor,
  actualizarProveedorMotor,
  eliminarProveedorMotor,
  listarPagosProveedorMotor,
  crearPagoProveedorMotor,
} from "./motor/proveedores_pagos.ts";
import {
  CalidadError,
  listarPlantillasCalidad,
  obtenerPlantillaCalidad,
  crearPlantillaCalidad,
  guardarPlantillaCalidad,
  nuevaVersionPlantillaCalidad,
  publicarPlantillaCalidad,
  eliminarPlantillaCalidad,
  crearInspeccionCalidad,
  listarInspeccionesCalidad,
  obtenerInspeccionCalidad,
  actualizarEncabezadoInspeccion,
  guardarResultadosCalidad,
  cerrarInspeccionCalidad,
  reabrirInspeccionCalidad,
  obtenerResumenCalidadOrdenes,
} from "./motor/calidad.ts";
import {
  CobrosError,
  listarPagosPaginados,
  registrarCobro,
  anularCobro,
  obtenerCobranzaCotizacion,
  obtenerCobranzaEquipo,
  guardarValorEquipo,
  listarPlanesPago,
  crearPlanPago,
  actualizarPlanPago,
  eliminarPlanPago,
} from "./motor/cobros.ts";
import {
  CarteraError,
  obtenerResumenCartera,
  obtenerCartera,
  obtenerCarteraCliente,
  listarSeguimientosPaginado,
  registrarSeguimiento,
  anularSeguimiento,
} from "./motor/cartera.ts";
import {
  ReparacionError,
  listarEquiposCliente,
  crearEquipoCliente,
  actualizarEquipoCliente,
  listarTiposReparacion,
  crearTipoReparacion,
  actualizarTipoReparacion,
  listarReparaciones,
  obtenerReparacionDetalle,
  crearReparacionMotor,
  actualizarReparacionMotor,
  cancelarReparacionMotor,
  listarCotizacionesReparacion,
  crearCotizacionReparacionMotor,
  actualizarCotizacionReparacionMotor,
  cambiarEstadoCotizacionReparacionMotor,
} from "./motor/reparaciones.ts";
import {
  exportarPrecios,
  previsualizarCambios,
  aplicarLote,
  obtenerLotes,
  obtenerLoteDetalle,
  revertirLote
} from "./motor/lotes_precios.ts";
import {
  listarOperarios,
  crearOperario,
  actualizarOperario,
  obtenerEstructuraProduccion,
  guardarArea,
  guardarFrente,
  obtenerPlanSemanal,
  guardarTarea,
  cambiarEstadoTarea,
  eliminarTarea,
  duplicarSemanaProduccion,
  obtenerTrazabilidadOrden,
  obtenerTrazabilidadOperario,
} from "./motor/plan_produccion.ts";
import {
  obtenerResumenCxp,
  listarFacturas,
  crearFactura,
  actualizarFactura,
  cancelarFactura,
  registrarPago,
  anularPago,
  listarPagos,
  listarTiposCambio,
  guardarTipoCambio,
  obtenerCreditoProveedor,
  actualizarCreditoProveedor,
  listarEstadosCuentaProveedor,
  guardarEstadoCuentaProveedor,
  obtenerConciliacionProveedor,
  formatearErrorRespuesta,
  guardarFacturaConPartidasMotor,
  obtenerPartidasFactura,
  previsualizarCFDIsMotor,
  importarCFDIsMotor,
  obtenerReporteFacturacion,
} from "./motor/cuentas_por_pagar.ts";
import {
  registrarPagoProveedorMotor,
  reaplicarPagoProveedorMotor,
  anularPagoProveedorMotor,
  previsualizarImportacionPagosMotor,
  importarPagosProveedorMotor,
  importarComplementosPagoMotor,
  obtenerConciliacionGeneralMotor,
  obtenerDetalleConciliacionProveedorMotor,
  marcarMetodoPagoFacturaMotor,
} from "./motor/conciliacion_cxp.ts";
import {
  registrarNotaCreditoMotor,
  aplicarNotaCreditoMotor,
  cancelarNotaCreditoMotor,
  importarNotasCreditoXMLMotor,
  listarNotasCreditoMotor,
  listarCuentasBancariasProveedorMotor,
  guardarCuentaBancariaProveedorMotor,
  eliminarCuentaBancariaProveedorMotor,
  obtenerMapeosBancoMotor,
  guardarMapeoBancoMotor,
  importarMovimientosBancariosMotor,
  listarMovimientosBancariosMotor,
  asignarMovimientoBancarioMotor,
  descartarMovimientoBancarioMotor,
  sugerirNotasRemisionParaXmlMotor,
  convertirNotaRemisionAFacturaMotor,
  obtenerComplementosPorPedirMotor,
} from "./motor/conciliacion_cxp_bloque2.ts";
import {
  crearRespaldoNotaMotor,
  vincularFacturaComoRespaldoMotor,
  desvincularRespaldoNotaMotor,
  obtenerPosiblesDuplicadosNotasMotor,
  obtenerFacturasPorPedirMotor,
  obtenerSaldoAFavorProveedorMotor,
  aplicarSaldoAFavorADocumentoMotor,
  dejarPagoComoAnticipoMotor,
  listarDevolucionesProveedorMotor,
  crearDevolucionProveedorMotor,
  marcarDevolucionRepuestaMotor,
  descontarDevolucionProveedorMotor,
  religarComplementosHuerfanosMotor,
} from "./motor/conciliacion_cxp_bloque3.ts";
import {
  listarDespieceOT,
  obtenerEstadoProduccionOTMotor,
  generarDespieceOT,
  registrarEntrega,
  entregarFaseCompleta,
  anularEntrega,
  agregarLineaManual,
  ajustarCantidadRequerida,
  eliminarLineaManual,
} from "./motor/checklist_almacen.ts";
import {
  clonarRecetaMotor,
  obtenerRecetaMotor,
  guardarLineaRecetaMotor,
  eliminarLineaRecetaMotor,
  obtenerHistorialRecetaMotor,
} from "./motor/recetas_editor.ts";
import {
  listarProductosPaginados,
  obtenerCatalogoCotizador,
} from "./motor/catalogo_productos.ts";
import {
  listarSolicitudesProveedorMotor,
  crearSolicitudProveedorMotor,
  obtenerSolicitudProveedorMotor,
  actualizarSolicitudProveedorMotor,
  cancelarSolicitudProveedorMotor,
  agregarInvitadosSolicitudMotor,
  eliminarInvitadoSolicitudMotor,
  marcarInvitadoEnviadaMotor,
  capturarRespuestaInvitadoMotor,
  marcarInvitadoNoCotizoMotor,
  guardarGanadoresSolicitudMotor,
  generarComprasDesdeSolicitudMotor,
  obtenerComparativoSolicitudMotor,
  sugerirProveedoresMotor,
  mapearErrorSolicitud,
} from "./motor/solicitudes_proveedor.ts";
import {
  ComprasRecepcionError,
  crearCompraProveedorMotor,
  actualizarCompraProveedorMotor,
} from "./motor/compras_recepcion.ts";
import {
  ProyectosError,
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
} from "./motor/proyectos.ts";
import {
  listarTareasProyectoMotor,
  crearTareaProyectoMotor,
  actualizarTareaProyectoMotor,
  moverTareaProyectoMotor,
  eliminarTareaProyectoMotor,
  agregarTareasPlantillaMotor,
} from "./motor/proyecto_tareas.ts";

import { Cliente, Cotizacion, ItemCotizacion, Producto, EstadoCotizacion, Ajustes, Pago, Plantilla } from "../../../src/app/types/index.ts";



async function registrarEvento(supabase: any, evento: any) {
  const { error } = await supabase.from('cotizacion_eventos').insert([evento]);
  if (error) console.error("Error registrando evento:", error);
}

async function aplicarAprobacion(supabase: any, cotizacionId: string, orgId: string, usuarioId: string | null) {
  let serviceClient = null;
  try {
    serviceClient = getServiceClient();
  } catch (_e) {
    // fallback
  }
  await ejecutarAprobacionCotizacion(supabase, cotizacionId, orgId, usuarioId, serviceClient || supabase);
}

async function calcularRequisicion(supabase, cotizacionId, orgId) {
  // 2R-0: Leer items desde la tabla correcta y verificar configuración
  const { data: items, error } = await supabase.from('items_cotizacion')
    .select('producto_id, cantidad, descripcion, metadata, producto:productos(tipo_item)')
    .eq('cotizacion_id', cotizacionId);
    if (error) throw error;
    
  if (!items || items.length === 0) return [];

  // Verificamos si hay productos terminados sin configuración resuelta
  const faltanConfiguracion = items.filter(item => 
    item.producto?.tipo_item === 'producto_terminado' &&
    (!item.metadata || !item.metadata.configuracion || !item.metadata.configuracion.resuelta)
  );

  if (faltanConfiguracion.length > 0) {
    // Si falta configuración en algún equipo, fallamos a la vista
    return faltanConfiguracion.map(item => ({
      estado: 'sin_receta',
      mensaje: `Falta configurar el equipo: ${item.descripcion}`,
        faltante: 0
    }));
  }

  // Hasta 2R-2 esto es solo contención. No calculamos nada porque no tenemos motor.
  return [];
}

const app = new Hono();

app.use('*', logger(console.log));

app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

// ─── Portal público (SIN autenticación) ───────────────────────────────────────


app.get("/health", (c) => c.json({ ok: true }));
app.get("/make-server-feea4382/health", (c) => c.json({ ok: true }));

// ─── Proxy transparente hacia Supabase (resuelve mixed-content HTTP→HTTPS) ────
const SUPA_URL = Deno.env.get("SUPABASE_URL") ?? "";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-client-info, x-supabase-api-version",
  "Access-Control-Max-Age": "86400",
};

// Interceptar preflight OPTIONS antes de reenviar a Supabase
app.options("/supa-proxy/*", (c) => {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
});

app.all("/supa-proxy/*", async (c) => {
  const path = c.req.path.replace("/supa-proxy", "");
  const urlObj = new URL(c.req.url);
  const targetUrl = `${SUPA_URL}${path}${urlObj.search}`;

  const headers = new Headers();
  for (const [key, val] of Object.entries(c.req.header())) {
    const lower = key.toLowerCase();
    if (lower !== "host" && lower !== "origin" && lower !== "referer") {
      headers.set(key, val as string);
    }
  }

  const body = ["GET", "HEAD", "OPTIONS"].includes(c.req.method) ? undefined : await c.req.raw.blob();

  const res = await fetch(targetUrl, { method: c.req.method, headers, body });

  const resHeaders = new Headers(res.headers);
  Object.entries(CORS_HEADERS).forEach(([k, v]) => resHeaders.set(k, v));

  return new Response(res.body, { status: res.status, headers: resHeaders });
});

const getServiceClient = () => {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  return createClient(url, key);
};

const toItemCotizacionRow = (item: any, cotizacionId: string, orgId?: string) => construirMetadata(item, cotizacionId, orgId);

const toLegacyItemCotizacionRow = (item: any, cotizacionId: string, orgId?: string) => {
  const { metadata, ...row } = toItemCotizacionRow(item, cotizacionId, orgId);
  return row;
};

const insertItemsCotizacion = async (supabase: SupabaseClient, items: any[], cotizacionId: string, orgId?: string) => {
  if (items.length === 0) return;

  const itemsToInsert = items.map((item: any) => toItemCotizacionRow(item, cotizacionId, orgId));
  let { error } = await supabase.from('items_cotizacion').insert(itemsToInsert);

  if (error && String(error.message || "").includes("metadata")) {
    const legacyItems = items.map((item: any) => toLegacyItemCotizacionRow(item, cotizacionId));
    const retry = await supabase.from('items_cotizacion').insert(legacyItems);
    error = retry.error;
  }

  if (error) throw error;
};

// Frontend analysis fields that must never reach the DB (not columns in cotizaciones)
const CLIENT_ONLY_FIELDS = new Set(["costo", "utilidad", "margen", "cliente", "items"]);

const optionalCotizacionColumns = [
  "costos_indirectos",
  "comisiones_pago",
  "token_publico",
  "token_expira_en",
  "firma_imagen",
  "firma_nombre",
  "firma_fecha",
  "firma_ip",
  "comentario_cliente",
  "cotizacion_padre_id",
  "version",
];

const retryWithoutMissingCotizacionColumns = async (
  supabase: SupabaseClient,
  cotizacionData: Record<string, unknown>,
) => {
  let payload = { ...cotizacionData };

  for (let attempt = 0; attempt <= optionalCotizacionColumns.length; attempt++) {
    const result = await supabase
      .from('cotizaciones')
      .insert(payload)
      .select()
      .single();

    if (!result.error) return result;

    const message = String(result.error.message || "");
    const missingColumn = optionalCotizacionColumns.find(column => message.includes(`'${column}'`) || message.includes(`"${column}"`) || message.includes(column));

    if (!missingColumn || !(missingColumn in payload)) {
      return result;
    }

    const { [missingColumn]: _removed, ...nextPayload } = payload;
    payload = nextPayload;
  }

  return supabase
    .from('cotizaciones')
    .insert(payload)
    .select()
    .single();
};

app.get("/portal/:token", async (c) => {
  try {
    const token = c.req.param("token");
    const supabase = getServiceClient();
    const { data, error } = await supabase
      .from("cotizaciones")
      .select(
        "organizacion_id, folio, fecha, estado, validez_dias, descripcion, nota, con_factura, subtotal, iva, total, token_expira_en, items:items_cotizacion(id, producto_id, posicion, cantidad, unidad, descripcion, precio_unitario, total_item, iva_item, numero_proyecto, incluir_setup, meses_cobrados, asientos_extra, metadata), cliente:clientes(nombre_razon_social, nombre_contacto, correo, telefono, ciudad, estado)"
      )
      .eq("token_publico", token)
      .single();
    if (error || !data) return c.json({ error: "Cotización no encontrada o token inválido." }, 404);
    if (data.token_expira_en && new Date(data.token_expira_en) < new Date()) {
      return c.json({ error: "Este link ha expirado." }, 410);
    }
    // Incluir ajustes públicos de empresa para el PDF del portal
    const { data: ajustesRow } = await supabase
      .from("ajustes")
      .select("data")
      .eq("id", data.organizacion_id)
      .single();
    // Incluir solo los productos usados en las partidas de esta cotización
    const productoIds = Array.from(
      new Set(
        (Array.isArray(data.items) ? data.items : [])
          .map((it: any) => it?.producto_id)
          .filter((id: any): id is string => typeof id === "string" && id.trim().length > 0),
      ),
    );
    let productosData: any[] = [];
    if (productoIds.length > 0) {
      const { data: prods } = await supabase
        .from("productos")
        .select("id, nombre, tipo, descripcion, servicio")
        .eq("organizacion_id", data.organizacion_id)
        .in("id", productoIds);
      productosData = prods || [];
    }
    return c.json(construirRespuestaPortalPublico(data, ajustesRow?.data, productosData));
  } catch (e) {
    return c.json({ error: "Error interno" }, 500);
  }
});

app.post("/portal/:token/aprobar", async (c) => {
  try {
    const token = c.req.param("token");
    const body = await c.req.json();
    const headerIp = c.req.header("x-forwarded-for") || c.req.header("remote-addr");
    const firma_ip = headerIp || body?.firma_ip || "unknown";
    const supabase = getServiceClient();

    const resultado = await aprobarPorPortal(
      supabase,
      {
        token,
        firma_imagen: body?.firma_imagen,
        firma_nombre: body?.firma_nombre,
        firma_ip,
      },
      { aplicarEfectos: aplicarAprobacion },
    );

    return c.json(resultado.body, resultado.status as any);
  } catch (e) {
    console.error("[portal/aprobar] Error inesperado:", e);
    return c.json({ error: "Error al aprobar" }, 500);
  }
});

app.post("/portal/:token/rechazar", async (c) => {
  try {
    const token = c.req.param("token");
    const body = await c.req.json();
    const firma_ip = c.req.header("x-forwarded-for") || c.req.header("remote-addr") || "unknown";
    const supabase = getServiceClient();

    const resultado = await rechazarPorPortal(supabase, {
      token,
      comentario: body?.comentario,
      firma_ip,
    });

    return c.json(resultado.body, resultado.status as any);
  } catch (e) {
    console.error("[portal/rechazar] Error inesperado:", e);
    return c.json({ error: "Error al rechazar" }, 500);
  }
});

app.post("/portal/:token/solicitar-cambios", async (c) => {
  try {
    const token = c.req.param("token");
    const body = await c.req.json();
    const firma_ip = c.req.header("x-forwarded-for") || c.req.header("remote-addr") || "unknown";
    const supabase = getServiceClient();

    const resultado = await solicitarCambiosPorPortal(supabase, {
      token,
      comentario: body?.comentario,
      firma_ip,
    });

    return c.json(resultado.body, resultado.status as any);
  } catch (e) {
    console.error("[portal/solicitar-cambios] Error inesperado:", e);
    return c.json({ error: "Error al guardar comentario" }, 500);
  }
});

// Generar/renovar token y preparar link del portal (requiere auth)
app.post("/cotizaciones/:id/generar-token-portal", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    if (!authHeader) {
      return c.json({ error: "No autorizado. Token faltante." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return c.json({ error: "No autorizado. Token inválido." }, 401);
    }

    const id = c.req.param("id");
    const { data: cot } = await supabase.from("cotizaciones").select("validez_dias").eq("id", id).single();
    if (!cot) return c.json({ error: "Cotización no encontrada" }, 404);
    const token = crypto.randomUUID();
    const expira = new Date();
    expira.setDate(expira.getDate() + (cot.validez_dias || 30));
    const { error } = await supabase.from("cotizaciones").update({
      token_publico: token,
      token_expira_en: expira.toISOString(),
      estado: "Enviada",
    }).eq("id", id);
    if (error) throw error;
    return c.json({ token, expira: expira.toISOString() });
  } catch (e) {
    return c.json({ error: "Error al generar token" }, 500);
  }
});

const authMiddleware = async (c: any, next: any) => {
  if (esRutaPublicaPortalOHealth(c.req.method, c.req.path)) {
    return next();
  }

  const authHeader = c.req.header("Authorization");
  if (!authHeader) {
    return c.json({ error: "No autorizado. Token faltante." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

  if (!supabaseUrl || !supabaseAnonKey) {
    // If not running in Supabase environment, pass through for local dev if needed
    // or fail. Better to fail securely.
    return c.json({ error: "Error de configuración de servidor." }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return c.json({ error: "No autorizado. Token inválido." }, 401);
  }

  // Extraer organización (Saas Phase 2)
  // Usamos el Service Client para bypasear RLS (evita dependencia circular)
  const adminClient = getServiceClient();
  const { data: orgData } = await adminClient
    .from('perfiles_organizacion')
    .select('*')
    .eq('usuario_id', user.id)
    .limit(1)
    .maybeSingle();

  if (orgData?.organizacion_id) {
    c.set("organizacionId", orgData.organizacion_id);
  } else {
    return c.json({ error: "El usuario no pertenece a ninguna organización." }, 403);
  }

  // Cuenta desactivada → 403 en todo; contraseña temporal pendiente → 403 salvo POST /cuenta/password
  const bloqueo = decidirAccesoPorPerfil(orgData, c.req.method, c.req.path);
  if (bloqueo) {
    return c.json({ error: bloqueo.mensaje, codigo: bloqueo.codigo }, bloqueo.status);
  }

  c.set("user", user);
  c.set("supabase", supabase);
  await next();
};

app.use("/*", authMiddleware);

// --- CONFIGURADOR (CPQ) ---

app.get("/modelos", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const { data, error } = await supabase
      .from("modelos")
      .select("id, tipo, largo_ft, num_ejes, producto_id, productos(nombre)");
    
    if (error) throw error;
    
    // Map the result to include `nombre` as a top-level property for the frontend
    const mappedData = (data || []).map((m: any) => ({
      ...m,
      nombre: m.productos?.nombre || ""
    }));

    return c.json(mappedData);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

app.get("/modelos/:id/configuracion", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const modeloId = c.req.param("id");

    const { data: modelo, error: modErr } = await supabase
      .from("modelos")
      .select("id, tipo, largo_ft, num_ejes, producto_id, productos(nombre)")
      .eq("id", modeloId)
      .single();
    if (modErr || !modelo) return c.json({ error: "Modelo no encontrado" }, 404);

    const { data: grupos, error: grpErr } = await supabase
      .from("grupos_configuracion")
      .select("id, clave, nombre, seleccion, regla, aplica_a, depende_de, cantidad, unidad_precio, medidas, orden");
    if (grpErr) throw grpErr;

    const { data: opciones, error: optErr } = await supabase
      .from("opciones_configuracion")
      .select("id, grupo_id, clave, nombre, marcas, medidas, activo, aliases, precio_venta, clase");
    if (optErr) throw optErr;

    const { data: componentes, error: compErr } = await supabase
      .from("opcion_componentes")
      .select("opcion_id");
    if (compErr) throw compErr;

    const config = armarConfiguracionModelo(modelo, grupos, opciones, componentes);
    return c.json(config);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

app.post("/configuracion/resolver", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const body = await c.req.json();
    if (!body.modelo_id || !body.configuracion) {
      return c.json({ error: "Parámetros inválidos (modelo_id, configuracion requeridos)" }, 400);
    }

    try {
      const datos = await cargarDatosModelo(supabase, body.modelo_id);
      const resultado = resolverReceta(datos, body.configuracion);
      
      const { texto, resumen_lineas } = generarEspecificacion(datos.modelo, body.configuracion, datos.grupos, datos.opciones);

      return c.json({
        ...resultado,
        texto_especificacion: texto,
        resumen_lineas
      });
    } catch (e: any) {
      if (e.message === "Modelo no encontrado") return c.json({ error: e.message }, 404);
      throw e;
    }
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

app.post("/configuracion/costear", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const body = await c.req.json();
    if (!body || !body.modelo_id || !body.configuracion || typeof body.configuracion !== "object") {
      return c.json({ error: "Parámetros inválidos (modelo_id, configuracion requeridos)" }, 400);
    }

    const valAjustes = validarAjustes(body.ajustes);
    if (!valAjustes.valido) {
      return c.json({ error: valAjustes.error }, 400);
    }

    try {
      const datos = await cargarDatosCosteo(supabase, body.modelo_id);
      const resultado = costear(datos, body.configuracion, body.ajustes || []);
      return c.json(resultado);
    } catch (e: any) {
      if (e.message === "Modelo no encontrado") return c.json({ error: e.message }, 404);
      throw e;
    }
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

// --- CATÁLOGO DE COSTOS ADMINISTRABLE (2R-7) ---

app.get("/catalogo-costos/resumen", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const tipoModelo = c.req.query("tipo_modelo");
    if (!tipoModelo) {
      return c.json({ error: "Parámetro tipo_modelo requerido" }, 400);
    }
    const data = await obtenerResumenCatalogo(supabase, orgId, tipoModelo);
    return c.json(data);
  } catch (error: any) {
    const es400 = error.message.includes("inválid");
    return c.json({ error: error.message }, es400 ? 400 : 500);
  }
});

app.put("/catalogo-costos/opciones/:opcionId", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const opcionId = c.req.param("opcionId");
    const body = await c.req.json();
    const res = await guardarOpcionCosto(adminClient, orgId, user.id, opcionId, body);
    return c.json(res);
  } catch (error: any) {
    const es400 =
      error.message.includes("inválid") ||
      error.message.includes("debe ser") ||
      error.message.includes("no existe");
    return c.json({ error: error.message }, es400 ? 400 : 500);
  }
});

app.get("/catalogo-costos/modelos/:modeloId", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const modeloId = c.req.param("modeloId");
    const data = await obtenerCostosModeloYProcesos(supabase, orgId, modeloId);
    return c.json(data);
  } catch (error: any) {
    if (error.message === "Modelo no encontrado") return c.json({ error: error.message }, 404);
    return c.json({ error: error.message }, 500);
  }
});

app.put("/catalogo-costos/modelos/:modeloId/kits/:id", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const modeloId = c.req.param("modeloId");
    const kitId = c.req.param("id");
    const body = await c.req.json();
    const res = await guardarKitCosto(adminClient, orgId, user.id, modeloId, kitId, body);
    return c.json(res);
  } catch (error: any) {
    const es400 = error.message.includes("inválid") || error.message.includes("debe ser");
    const es404 = error.message.includes("no encontrado");
    return c.json({ error: error.message }, es404 ? 404 : es400 ? 400 : 500);
  }
});

app.put("/catalogo-costos/procesos/:id", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const procesoId = c.req.param("id");
    const body = await c.req.json();
    const res = await guardarProcesoManufactura(adminClient, orgId, user.id, procesoId, body);
    return c.json(res);
  } catch (error: any) {
    const es400 = error.message.includes("inválid") || error.message.includes("debe ser");
    const es404 = error.message.includes("no encontrado");
    return c.json({ error: error.message }, es404 ? 404 : es400 ? 400 : 500);
  }
});

app.get("/catalogo-costos/parametros", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const data = await obtenerParametrosCosteo(supabase, orgId);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

app.put("/catalogo-costos/parametros", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const body = await c.req.json();
    const res = await guardarParametrosCosteo(adminClient, orgId, user.id, body);
    return c.json(res);
  } catch (error: any) {
    const es400 = error.message.includes("requerid") || error.message.includes("debe ser");
    return c.json({ error: error.message }, es400 ? 400 : 500);
  }
});

app.post("/catalogo-costos/recalcular-precios-venta", async (c) => {
  try {
    // La organización sale siempre del contexto autenticado; el cuerpo se ignora.
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }
    const res = await recalcularPreciosVenta(adminClient, orgId);
    return c.json(res);
  } catch (error: any) {
    console.error("[make-server] Error recalculando precios de venta:", error);
    return c.json({ error: "No se pudieron recalcular los precios.", codigo: "recalculo_fallido" }, 500);
  }
});

app.get("/catalogo-costos/historial", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const limite = Number(c.req.query("limite")) || 100;
    const data = await obtenerHistorialCostos(supabase, orgId, limite);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

// --- CALCULADORAS Y PRECIOS DE ACERO (2R-13) ---

app.get("/acero/catalogo", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const data = await obtenerCatalogoAcero(supabase, orgId);
    return c.json(data);
  } catch (error: any) {
    console.error("[acero] Error fetching catalogo:", error);
    return c.json({ error: error.message }, 500);
  }
});

app.put("/acero/precios", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const payload = await c.req.json().catch(() => ({}));
    const res = await guardarPrecioAcero(adminClient, orgId, user?.id || null, payload);
    return c.json(res);
  } catch (error: any) {
    const status = error.status || (error.message.includes("no encontrado") ? 404 : 400);
    return c.json({ error: error.message }, status);
  }
});

app.post("/acero/materiales", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const adminClient = getServiceClient();
    const payload = await c.req.json().catch(() => ({}));
    const res = await crearMaterialAcero(adminClient, orgId, payload);
    return c.json(res, 201);
  } catch (error: any) {
    const status = error.status || (error.message.includes("Ya existe") ? 409 : 400);
    return c.json({ error: error.message }, status);
  }
});

app.put("/acero/materiales/:id", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const adminClient = getServiceClient();
    const id = c.req.param("id");
    const payload = await c.req.json().catch(() => ({}));
    const res = await actualizarMaterialAcero(adminClient, orgId, id, payload);
    return c.json(res);
  } catch (error: any) {
    const status = error.status || (error.message.includes("no encontrado") ? 404 : error.message.includes("Ya existe") ? 409 : 400);
    return c.json({ error: error.message }, status);
  }
});

app.delete("/acero/precios/:materialId/:proveedor", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const materialId = c.req.param("materialId");
    const proveedor = c.req.param("proveedor");
    const res = await eliminarPrecioAcero(adminClient, orgId, user?.id || null, materialId, decodeURIComponent(proveedor));
    return c.json(res);
  } catch (error: any) {
    const status = error.status || (error.message.includes("no encontrado") ? 404 : 400);
    return c.json({ error: error.message }, status);
  }
});

app.get("/acero/historial", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const materialId = c.req.query("material_id");
    const limite = Number(c.req.query("limite")) || 50;
    const data = await obtenerHistorialAcero(supabase, orgId, materialId, limite);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

// --- ACERO DESDE XML CFDI, RENOMBRE DE PROVEEDORES Y ALIAS (Bloque F) ---

app.get("/acero/cfdi/:facturaId/propuesta", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const facturaId = c.req.param("facturaId");
    const proveedorQuery = c.req.query("proveedor") || undefined;
    const data = await obtenerPropuestaAceroCfdi(supabase, orgId, facturaId, proveedorQuery);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AceroCfdiError ? error.status : (error.status || 500);
    return c.json({ error: error.message || "Error al generar propuesta", codigo: error.codigo }, status);
  }
});

app.post("/acero/cfdi/:facturaId/aplicar", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const facturaId = c.req.param("facturaId");
    const payload = await c.req.json().catch(() => ({}));
    const lineas = Array.isArray(payload?.lineas) ? payload.lineas : [];
    const data = await aplicarPreciosAceroCfdi(adminClient, orgId, user?.id || null, facturaId, lineas);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AceroCfdiError ? error.status : (error.status || 400);
    return c.json({ error: error.message || "Error al aplicar precios", codigo: error.codigo }, status);
  }
});

app.post("/acero/proveedores/renombrar", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const adminClient = getServiceClient();
    const payload = await c.req.json().catch(() => ({}));
    const de = payload?.de ?? payload?.nombre_actual;
    const a = payload?.a ?? payload?.nombre_nuevo;
    const data = await renombrarProveedorAcero(adminClient, orgId, de, a);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AceroCfdiError ? error.status : (error.status || 400);
    return c.json({ error: error.message || "Error al renombrar proveedor", codigo: error.codigo }, status);
  }
});

app.get("/catalogo-alias", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const destinoTipo = c.req.query("destino_tipo") || undefined;
    const data = await listarCatalogoAlias(supabase, orgId, destinoTipo);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AceroCfdiError ? error.status : (error.status || 500);
    return c.json({ error: error.message || "Error al consultar alias" }, status);
  }
});

app.delete("/catalogo-alias/:id", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const adminClient = getServiceClient();
    const id = c.req.param("id");
    const data = await eliminarCatalogoAlias(adminClient, orgId, id);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AceroCfdiError ? error.status : (error.status || 400);
    return c.json({ error: error.message || "Error al eliminar alias" }, status);
  }
});

// --- RECEPCIÓN DE FACTURA EN ALMACÉN (Bloque G) ---

app.get("/almacen/facturas/:facturaId/propuesta", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const facturaId = c.req.param("facturaId");
    const data = await obtenerPropuestaRecepcionAlmacen(supabase, orgId, facturaId);
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AlmacenRecepcionError ? error.status : (error.status || 500);
    return c.json({ error: error.message || "Error al generar propuesta de almacén", codigo: error.codigo }, status);
  }
});

app.post("/almacen/facturas/:facturaId/recibir", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const facturaId = c.req.param("facturaId");
    const payload = await c.req.json().catch(() => ({}));
    const lineas = Array.isArray(payload?.lineas) ? payload.lineas : [];
    const confirmoDoble = Boolean(payload?.confirmo_doble);
    const notas = payload?.notas ?? null;
    // K1: la recepción siempre entra al Almacén Principal; se ignora cualquier almacen_id en el payload
    const data = await recibirFacturaAlmacen(adminClient, orgId, user?.id || null, facturaId, lineas, confirmoDoble, notas);

    // Aviso automático (fuera de transacción): material recibido ligado a cotización/equipo -> Producción
    let equiposVinculados: Array<{ id: string; nomenclatura_id: string | null; etiqueta: string | null; proyecto_id: string | null }> = [];
    try {
      const resEq = await resolverEquiposVinculadosRecepcion(adminClient, orgId, { facturaId });
      equiposVinculados = resEq.equipos;
      if (equiposVinculados.length > 0) {
        const nombres = equiposVinculados
          .map((e) => e.nomenclatura_id || e.etiqueta || e.id.slice(0, 8))
          .slice(0, 6)
          .join(", ");
        const extra = equiposVinculados.length > 6 ? ` (+${equiposVinculados.length - 6} más)` : "";
        const refFac = resEq.folioReferencia ? `Factura ${resEq.folioReferencia}` : "Factura recibida";
        const recepcionKey = (data as any)?.recepcion_id || facturaId;
        await emitirAvisoAutomaticoSeguro(adminClient, {
          orgId,
          autorId: user?.id || null,
          autorNombre: nombreAutor(user, "Almacén"),
          areasDestino: ["Producción"],
          eventoCodigo: "material_recibido",
          claveDedupBase: `material_recibido_factura:${recepcionKey}`,
          titulo: `Material recibido (${refFac})`,
          mensaje: `Llegó material en almacén (${refFac}) para equipo(s): ${nombres}${extra}.`,
          ordenTrabajoId: equiposVinculados.length === 1 ? equiposVinculados[0].id : null,
          proyectoId: resEq.proyectoId,
        });
      }
    } catch (avisoErr) {
      console.error("[POST /almacen/facturas/:facturaId/recibir] Aviso no bloqueante falló:", avisoErr);
    }

    if (data && typeof data === "object" && !Array.isArray(data)) {
      return c.json({ ...(data as Record<string, unknown>), equipos_vinculados: equiposVinculados }, 201);
    }
    return c.json(data, 201);
  } catch (error: any) {
    const status = error instanceof AlmacenRecepcionError ? error.status : (error.status || 400);
    return c.json({ error: error.message || "Error al recibir factura en almacén", codigo: error.codigo }, status);
  }
});

app.get("/almacen/recepciones", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const data = await listarRecepcionesAlmacen(supabase, orgId, {
      facturaId: c.req.query("factura_id") || undefined,
      productoId: c.req.query("producto_id") || undefined,
      estado: c.req.query("estado") || undefined,
      limite: c.req.query("limite") ? Number(c.req.query("limite")) : undefined,
      offset: c.req.query("offset") ? Number(c.req.query("offset")) : undefined,
    });
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AlmacenRecepcionError ? error.status : (error.status || 500);
    return c.json({ error: error.message || "Error al listar recepciones de almacén" }, status);
  }
});

app.post("/almacen/recepciones/:id/anular", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();
    const id = c.req.param("id");
    const payload = await c.req.json().catch(() => ({}));
    const data = await anularRecepcionAlmacen(adminClient, orgId, user?.id || null, id, payload?.motivo || "");
    return c.json(data);
  } catch (error: any) {
    const status = error instanceof AlmacenRecepcionError ? error.status : (error.status || 400);
    return c.json({ error: error.message || "Error al anular recepción de almacén", codigo: error.codigo }, status);
  }
});

// --- ACTUALIZACIÓN MASIVA DE PRECIOS (2R-14) ---

app.get("/precios/exportar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const fuente = c.req.query("fuente") || "productos";
    const q = c.req.query("q");
    const proveedor = c.req.query("proveedor");
    const tipo = c.req.query("tipo");
    const grupo = c.req.query("grupo");
    const tipo_modelo = c.req.query("tipo_modelo");
    const solo_sin_precio = c.req.query("solo_sin_precio") === "true";

    const filas = await exportarPrecios(supabase, orgId, {
      fuente,
      q,
      proveedor,
      tipo,
      grupo,
      tipo_modelo,
      solo_sin_precio,
    });
    return c.json(filas);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 400);
  }
});

app.post("/precios/previsualizar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const body = await c.req.json();
    const cambios = Array.isArray(body?.cambios) ? body.cambios : [];

    const resultado = await previsualizarCambios(supabase, orgId, cambios);
    return c.json(resultado);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 400);
  }
});

app.post("/precios/aplicar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const body = await c.req.json();
    // Lista blanca estricta
    const payload = {
      origen: body.origen,
      descripcion: body.descripcion,
      cambios: body.cambios,
    };

    const res = await aplicarLote(adminClient, orgId, user?.id || null, payload);
    return c.json(res.data, res.status as any);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/precios/lotes", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const limite = Number(c.req.query("limite")) || 50;

    const data = await obtenerLotes(supabase, orgId, limite);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/precios/lotes/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const loteId = c.req.param("id");

    const data = await obtenerLoteDetalle(supabase, orgId, loteId);
    if (!data) {
      return c.json({ error: "Lote no encontrado" }, 404);
    }
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/precios/lotes/:id/revertir", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(adminClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar costos" }, 403);
    }

    const loteId = c.req.param("id");
    const res = await revertirLote(adminClient, orgId, user?.id || null, loteId);
    return c.json(res.data, res.status as any);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

// --- PLAN SEMANAL DE PRODUCCIÓN ---

app.get("/produccion/operarios", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const activos = c.req.query("activos") === "1";
    const operarios = await listarOperarios(supabase, orgId, activos);
    return c.json({ operarios });
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/operarios", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      nombre: body.nombre,
      puesto: body.puesto,
      telefono: body.telefono,
      activo: body.activo,
      notas: body.notas,
    };
    const data = await crearOperario(supabase, orgId, payload);
    return c.json(data, 201);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.put("/produccion/operarios/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      nombre: body.nombre,
      puesto: body.puesto,
      telefono: body.telefono,
      activo: body.activo,
      notas: body.notas,
    };
    const data = await actualizarOperario(supabase, orgId, id, payload);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/produccion/estructura", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const areas = await obtenerEstructuraProduccion(supabase, orgId);
    return c.json({ areas });
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/areas", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      clave: body.clave,
      nombre: body.nombre,
      orden: body.orden,
      activo: body.activo,
    };
    const data = await guardarArea(supabase, orgId, null, payload);
    return c.json(data, 201);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.put("/produccion/areas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      nombre: body.nombre,
      orden: body.orden,
      activo: body.activo,
    };
    const data = await guardarArea(supabase, orgId, id, payload);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/frentes", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      area_id: body.area_id,
      nombre: body.nombre,
      orden: body.orden,
      activo: body.activo,
    };
    const data = await guardarFrente(supabase, orgId, null, payload);
    return c.json(data, 201);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.put("/produccion/frentes/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      nombre: body.nombre,
      orden: body.orden,
      activo: body.activo,
    };
    const data = await guardarFrente(supabase, orgId, id, payload);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/produccion/plan", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const desde = c.req.query("desde") || "";
    const hasta = c.req.query("hasta") || "";
    const area = c.req.query("area") || undefined;
    if (!desde || !hasta) {
      return c.json({ error: "Parámetros desde y hasta son obligatorios" }, 400);
    }
    const tareas = await obtenerPlanSemanal(supabase, orgId, desde, hasta, area);
    return c.json({ tareas });
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/tareas", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const serviceClient = getServiceClient();
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      fecha: body.fecha,
      frente_id: body.frente_id,
      orden_trabajo_id: body.orden_trabajo_id,
      descripcion: body.descripcion,
      movilidad: body.movilidad,
      observaciones: body.observaciones,
      material_faltante: body.material_faltante,
      operarios: body.operarios,
      materiales: body.materiales,
    };
    const res = await guardarTarea(serviceClient, orgId, user?.id || null, null, payload);
    return c.json(res, 201);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.put("/produccion/tareas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const payload = {
      fecha: body.fecha,
      frente_id: body.frente_id,
      orden_trabajo_id: body.orden_trabajo_id,
      descripcion: body.descripcion,
      movilidad: body.movilidad,
      observaciones: body.observaciones,
      material_faltante: body.material_faltante,
      operarios: body.operarios,
      materiales: body.materiales,
    };
    const res = await guardarTarea(serviceClient, orgId, user?.id || null, id, payload);
    return c.json(res);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.delete("/produccion/tareas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const confirmado = c.req.query("confirmado") === "1" || c.req.query("confirmado") === "true";
    const res = await eliminarTarea(serviceClient, supabase, orgId, user?.id || null, id, confirmado);
    return c.json(res);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/tareas/:id/estado", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const nuevoEstado = body.estado;
    const confirmarReapertura = Boolean(body.confirmar_reapertura);
    const res = await cambiarEstadoTarea(serviceClient, supabase, orgId, user?.id || null, id, nuevoEstado, confirmarReapertura);
    return c.json(res);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.post("/produccion/plan/duplicar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const serviceClient = getServiceClient();
    const body = await c.req.json().catch(() => ({}));
    const res = await duplicarSemanaProduccion(serviceClient, supabase, orgId, user?.id || null, {
      desde: body.desde,
      hasta: body.hasta,
      areaIdOClave: body.area,
    });
    return c.json(res);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/produccion/trazabilidad/orden/:ordenId", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const ordenId = c.req.param("ordenId");
    const data = await obtenerTrazabilidadOrden(supabase, orgId, ordenId);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

app.get("/produccion/trazabilidad/operario/:operarioId", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const operarioId = c.req.param("operarioId");
    const desde = c.req.query("desde");
    const hasta = c.req.query("hasta");
    const data = await obtenerTrazabilidadOperario(supabase, orgId, operarioId, desde, hasta);
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, error.status || 500);
  }
});

function responderErrorCalidad(c: any, error: any) {
  if (error instanceof CalidadError) {
    return c.json(
      { error: error.message, codigo: error.codigo, ...(error.extra || {}) },
      error.status as any,
    );
  }
  return c.json({ error: error?.message || "Error inesperado en calidad" }, error?.status || 500);
}

// --- CALIDAD ---

app.get("/calidad/plantillas", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await listarPlantillasCalidad(
      supabase,
      orgId,
      {
        formato: c.req.query("formato"),
        linea: c.req.query("linea"),
        estado: c.req.query("estado"),
      },
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.get("/calidad/plantillas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const data = await obtenerPlantillaCalidad(supabase, orgId, c.req.param("id"));
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/plantillas", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const data = await crearPlantillaCalidad(supabase, orgId, body, serviceClient);
    return c.json(data, 201);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.put("/calidad/plantillas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const data = await guardarPlantillaCalidad(supabase, orgId, c.req.param("id"), body, serviceClient);
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/plantillas/:id/nueva-version", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await nuevaVersionPlantillaCalidad(supabase, orgId, c.req.param("id"), serviceClient);
    return c.json(data, 201);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/plantillas/:id/publicar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await publicarPlantillaCalidad(supabase, orgId, c.req.param("id"), serviceClient);
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.delete("/calidad/plantillas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await eliminarPlantillaCalidad(supabase, orgId, c.req.param("id"), serviceClient);
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/inspecciones", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const data = await crearInspeccionCalidad(supabase, orgId, body, user?.id || null, serviceClient);
    return c.json(data, 201);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.get("/calidad/inspecciones", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await listarInspeccionesCalidad(
      supabase,
      orgId,
      {
        orden_trabajo_id: c.req.query("orden_trabajo_id"),
        formato: c.req.query("formato"),
        estado: c.req.query("estado"),
        con_no_conformes: c.req.query("con_no_conformes"),
      },
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.get("/calidad/inspecciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const data = await obtenerInspeccionCalidad(supabase, orgId, c.req.param("id"));
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.put("/calidad/inspecciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const data = await actualizarEncabezadoInspeccion(
      supabase,
      orgId,
      c.req.param("id"),
      body,
      user?.id || null,
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.put("/calidad/inspecciones/:id/resultados", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultados = Array.isArray(body) ? body : (body?.resultados || []);
    const data = await guardarResultadosCalidad(
      supabase,
      orgId,
      c.req.param("id"),
      resultados,
      user?.id || null,
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/inspecciones/:id/cerrar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();
    const body = await c.req.json().catch(() => ({}));
    const data = await cerrarInspeccionCalidad(
      supabase,
      orgId,
      c.req.param("id"),
      body,
      user?.id || null,
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.post("/calidad/inspecciones/:id/reabrir", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();
    const data = await reabrirInspeccionCalidad(
      supabase,
      orgId,
      c.req.param("id"),
      user?.id || null,
      serviceClient,
    );
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

app.get("/calidad/resumen-ordenes", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const serviceClient = getServiceClient();
    const data = await obtenerResumenCalidadOrdenes(supabase, orgId, serviceClient);
    return c.json(data);
  } catch (error: any) {
    return responderErrorCalidad(c, error);
  }
});

// --- PRESUPUESTOS ---

app.get("/presupuestos", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const { data, error } = await supabase
      .from("presupuestos")
      .select("*, cliente:clientes(*)")
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return c.json(data || []);
  } catch (error: any) {
    console.error("[make-server] Error fetching presupuestos:", error);
    return c.json({ error: error.message }, 500);
  }
});

app.post("/presupuestos", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const payload = await c.req.json();
    payload.organizacion_id = orgId;
    const { data, error } = await supabase
      .from("presupuestos")
      .insert(payload)
      .select("*, cliente:clientes(*)")
      .single();
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error creating presupuesto:", error);
    return c.json({ error: error.message }, 500);
  }
});

app.put("/presupuestos/:id", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const payload = await c.req.json();
    
    const { data, error } = await supabase
      .from("presupuestos")
      .update(payload)
      .eq("id", id)
      .eq("organizacion_id", orgId)
      .select("*, cliente:clientes(*)")
      .single();
      
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error updating presupuesto:", error);
    return c.json({ error: error.message }, 500);
  }
});

app.delete("/presupuestos/:id", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    
    const { error } = await supabase
      .from("presupuestos")
      .delete()
      .eq("id", id)
      .eq("organizacion_id", orgId);
      
    if (error) throw error;
    return c.json({ success: true });
  } catch (error: any) {
    console.error("[make-server] Error deleting presupuesto:", error);
    return c.json({ error: error.message }, 500);
  }
});


// ==========================================
// M+dulo de Tablero de Producci+n (Kanban)
// ==========================================

app.get("/produccion/lineas", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const supabase = c.get("supabase") as any;
    const { data, error } = await supabase
      .from("lineas_producto")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("nombre");
    if (error) throw error;
    return c.json(data);
  } catch (err: any) {
    return c.json({ error: err.message }, 400);
  }
});

app.get("/produccion/fases", async (c) => {
  try {
    const orgId = c.get("organizacionId");
    const supabase = c.get("supabase") as any;
    const { data, error } = await supabase
      .from("fases_produccion")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("orden");
    if (error) throw error;
    return c.json(data);
  } catch (err: any) {
    return c.json({ error: err.message }, 400);
  }
});

// --- PRODUCCION ---


app.get("/productos/:id/materiales", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    
    const { data, error } = await supabase
      .from("producto_materiales")
      .select("*, material:material_id(*)")
      .eq("producto_id", id)
      .eq("organizacion_id", orgId);
      
    if (error) throw error;
    return c.json(data);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

app.put("/productos/:id/materiales", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const materiales = await c.req.json(); // Array of { material_id, cantidad, organizacion_id }
    
    // Verify product belongs to org
    const { data: prod } = await supabase.from("productos").select("id").eq("id", id).eq("organizacion_id", orgId).single();
    if (!prod) return c.json({ error: "Producto no encontrado o no autorizado" }, 404);
    
    // Replace all
    await supabase.from("producto_materiales").delete().eq("producto_id", id).eq("organizacion_id", orgId);
    
    if (materiales && materiales.length > 0) {
      // Validar materia prima
      const matIds = materiales.map((m: any) => m.material_id);
      const { data: validMats } = await supabase.from("productos")
        .select("id, tipo_item")
        .in("id", matIds)
        .eq("organizacion_id", orgId);
        
      const validIds = new Set(validMats?.filter((m: any) => m.tipo_item === 'materia_prima').map((m: any) => m.id));
      
      const toInsert = materiales.filter((m: any) => validIds.has(m.material_id)).map((m: any) => ({
        producto_id: id,
        material_id: m.material_id,
        cantidad: m.cantidad,
        organizacion_id: orgId
      }));
      
      if (toInsert.length > 0) {
        const { error } = await supabase.from("producto_materiales").insert(toInsert);
        if (error) throw error;
      }
    }
    return c.json({ success: true });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});


app.get("/cotizaciones/:id/historial", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    
    const { data, error } = await supabase
      .from("cotizacion_eventos")
      .select("*, usuario:usuarios(email)")
      .eq("cotizacion_id", id)
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false });
      
    if (error) throw error;
    return c.json(data);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

app.get("/cotizaciones/:id/requisicion", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    
    const faltantes = await calcularRequisicion(supabase, id, orgId);
    return c.json(faltantes);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

app.post("/cotizaciones/:id/presupuesto", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const res = await generarPresupuestoDeCotizacion(supabase, {
      cotizacionId: id,
      orgId,
      usuarioId: user?.id || null,
      reemplazar: Boolean(body?.reemplazar)
    });

    if (res.estado === "existe") {
      return c.json({
        existe: true,
        presupuesto_id: res.presupuesto_id,
        mensaje: res.mensaje || `Ya existe un presupuesto con folio ${res.folio}`
      }, 409);
    }

    if (res.estado === "sin_equipos") {
      return c.json({
        error: "Configura al menos un equipo con costos cargados",
        conceptos_omitidos: res.conceptos_omitidos || []
      }, 400);
    }

    return c.json({
      success: true,
      presupuesto: res.presupuesto,
      reemplazado: res.estado === "reemplazado",
      total_costo: res.total_costo,
      confianza: res.confianza,
      equipos_incluidos: res.equipos_incluidos,
      conceptos_omitidos: res.conceptos_omitidos
    });
  } catch (error: any) {
    if (error.message === "Cotización no encontrada") {
      return c.json({ error: "Cotización no encontrada" }, 404);
    }
    console.error("[make-server] Error generando presupuesto desde cotización:", error);
    return c.json({ error: error.message }, 500);
  }
});




app.get("/clientes", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const { data, error } = await supabase.from('clientes').select('*');
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error('[make-server] Error fetching clientes:', error);
    return c.json({ error: 'Error fetching clientes', details: error?.message || String(error), code: error?.code }, 500);
  }
});

app.post("/clientes", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const cliente: any = await c.req.json();
    cliente.organizacion_id = c.get("organizacionId");

    const { data, error } = await supabase.from('clientes').insert(cliente).select().single();
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error('[make-server] Error creating cliente:', error);
    return c.json({ error: 'Error creating cliente' }, 500);
  }
});

app.put("/clientes/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');
    const updates: Partial<Cliente> = await c.req.json();

    const { data, error } = await supabase.from('clientes').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error('[make-server] Error updating cliente:', error);
    return c.json({ error: 'Error updating cliente' }, 500);
  }
});

app.delete("/clientes/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param('id');

    const resultado = await eliminarClienteSeguro(supabase, {
      orgId,
      clienteId: id,
    });
    return c.json(resultado);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error('[make-server] Error deleting cliente:', error);
    return c.json({ error: 'Error deleting cliente' }, 500);
  }
});

app.get("/productos", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query("busqueda") || c.req.query("q");
    const tipo = c.req.query("tipo") || c.req.query("tipo_item");
    const categoria = c.req.query("categoria");
    const sinCosto = c.req.query("sin_costo");
    const paginado = c.req.query("paginado");
    const page = c.req.query("page") ? parseInt(c.req.query("page")!, 10) : undefined;
    const limit = c.req.query("limit") ? parseInt(c.req.query("limit")!, 10) : undefined;

    const resultado = await listarProductosPaginados(supabase, orgId, {
      q,
      busqueda: q,
      tipo,
      tipo_item: tipo,
      categoria,
      sinCosto,
      paginado,
      page,
      limit,
    });

    if (Array.isArray(resultado)) {
      c.header("X-Total-Count", String(resultado.length));
      return c.json(resultado);
    }

    return c.json(resultado);
  } catch (error: any) {
    console.error("[make-server] Error fetching productos:", error);
    const { status, body } = formatearErrorRespuesta(error);
    return c.json(body, status as any);
  }
});

app.get("/catalogo-cotizador", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const catalogo = await obtenerCatalogoCotizador(supabase, orgId);
    return c.json(catalogo);
  } catch (error: any) {
    console.error("[make-server] Error fetching catalogo-cotizador:", error);
    const { status, body } = formatearErrorRespuesta(error);
    return c.json(body, status as any);
  }
});

app.get("/fases-despiece", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const { data, error } = await supabase
      .from("fases_despiece")
      .select("id, clave, nombre, subtitulo, orden, descripcion, activo")
      .eq("organizacion_id", orgId)
      .eq("activo", true)
      .order("orden", { ascending: true });

    if (error) throw error;
    return c.json({ fases: data || [] });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/productos", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const producto: any = await c.req.json();
    producto.organizacion_id = c.get("organizacionId");
    // K1: ninguna ruta escribe existencia directo; todo cambio de stock pasa por mover_inventario()
    delete producto.stock_actual;
    delete producto.stock_reservado;

    const { data, error } = await supabase.from('productos').insert(producto).select().single();
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error('[make-server] Error creating producto:', error);
    return c.json({ error: 'Error creating producto' }, 500);
  }
});

app.put("/productos/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');
    const updates: Partial<Producto> = await c.req.json();
    // K1: ignorar stock_actual y stock_reservado al editar producto; las existencias se mueven por mover_inventario()
    delete (updates as any).stock_actual;
    delete (updates as any).stock_reservado;

    const { data, error } = await supabase.from('productos').update(updates).eq('id', id).select().single();
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error('[make-server] Error updating producto:', error);
    return c.json({ error: 'Error updating producto' }, 500);
  }
});

app.delete("/productos/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');

    const { error } = await supabase.from('productos').delete().eq('id', id);
    if (error) throw error;
    return c.json({ success: true });
  } catch (error) {
    console.error('[make-server] Error deleting producto:', error);
    return c.json({ error: 'Error deleting producto' }, 500);
  }
});

// Unwrap metadata fields stored in JSONB back to root-level item properties
const unwrapItemMetadata = (item: any) => desenvolverMetadata(item);

// Las respuestas de crear/actualizar/duplicar deben devolver los items igual que el GET (desenvueltos).
// Si no, el frontend guarda items con la configuración solo dentro de `metadata` y al volver a guardar se perdía.
const cotizacionConItemsDesenvueltos = (cot: any) =>
  cot ? { ...cot, items: (cot.items || []).map(unwrapItemMetadata) } : cot;

// Obtiene el siguiente número secuencial de folio de cotización de forma atómica en BD (L6)
const obtenerSiguienteFolioNumero = async (serviceClient: SupabaseClient, orgId: string): Promise<number> => {
  const { data, error } = await serviceClient.rpc("siguiente_folio_cotizacion", { p_org: orgId });
  const num = typeof data === "number" ? data : Number(data);
  if (error || !Number.isFinite(num) || num <= 0) {
    console.error("[make-server] Error obteniendo siguiente_folio_cotizacion:", error);
    throw new Error("No se pudo generar el folio de la cotización.");
  }
  return num;
};

app.get("/cotizaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const { data, error } = await supabase.from('cotizaciones').select('*, items:items_cotizacion(*)');
    if (error) throw error;
    const result = (data || []).map((cot: any) => ({
      ...cot,
      items: (cot.items || []).map(unwrapItemMetadata)
    }));
    return c.json(result);
  } catch (error) {
    console.error('[make-server] Error fetching cotizaciones:', error);
    return c.json({ error: 'Error fetching cotizaciones' }, 500);
  }
});

app.post("/cotizaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const payload = await c.req.json();
    const items = payload.items || [];
    const cotizacionData: any = { ...payload };
    cotizacionData.organizacion_id = c.get("organizacionId");
    delete cotizacionData.items;

    const orgId = c.get("organizacionId") as string;
    const { data: ajustes } = await supabase.from('ajustes').select('data').eq('id', orgId).single();
    const prefijo = ajustes?.data?.prefijo_folio || '';

    if (cotizacionData.cotizacion_padre_id) {
      // Es una nueva versión (no consume folio del contador)
      const { data: padre } = await supabase.from('cotizaciones').select('folio').eq('id', cotizacionData.cotizacion_padre_id).single();
      if (padre) {
        const baseFolio = padre.folio.split('-V')[0];
        cotizacionData.folio = `${baseFolio}-V${cotizacionData.version || 2}`;
      } else {
        // Fallback si el padre no existe por alguna razón
        const siguienteNum = await obtenerSiguienteFolioNumero(getServiceClient(), orgId);
        const año = new Date().getFullYear();
        const numeroFormateado = siguienteNum.toString().padStart(5, '0');
        cotizacionData.folio = prefijo ? `${prefijo}-${año}-${numeroFormateado}` : `${año}-${numeroFormateado}`;
      }
    } else {
      // Generación de folio estándar correlativo atómico (RPC siguiente_folio_cotizacion)
      const siguienteNum = await obtenerSiguienteFolioNumero(getServiceClient(), orgId);
      const año = new Date().getFullYear();
      const numeroFormateado = siguienteNum.toString().padStart(5, '0');
      cotizacionData.folio = prefijo ? `${prefijo}-${año}-${numeroFormateado}` : `${año}-${numeroFormateado}`;
    }

    // Remove frontend-only fields that have no column in the cotizaciones table
    for (const key of CLIENT_ONLY_FIELDS) {
      delete (cotizacionData as any)[key];
    }

    const { data: nuevaCotizacion, error: insertError } = await retryWithoutMissingCotizacionColumns(supabase, cotizacionData);

    if (insertError) throw insertError;

    if (items.length > 0) {
      try {
        await insertItemsCotizacion(supabase, items, nuevaCotizacion.id, c.get("organizacionId"));
      } catch (itemsError) {
        await supabase.from('cotizaciones').delete().eq('id', nuevaCotizacion.id);
        throw itemsError;
      }
    }

    const { data: finalCotizacion } = await supabase
      .from('cotizaciones')
      .select('*, items:items_cotizacion(*)')
      .eq('id', nuevaCotizacion.id)
      .single();

    return c.json(cotizacionConItemsDesenvueltos(finalCotizacion));
  } catch (error) {
    console.error('[make-server] Error creating cotizacion:', error);
    const details = error instanceof Error ? error.message : JSON.stringify(error);
    return c.json({ error: 'Error creating cotizacion', details }, 500);
  }
});

app.put("/cotizaciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any; const userId = user?.id || null;
    const id = c.req.param('id');
    const payload = await c.req.json();
    
    // Leer estado previo
    const { data: previous } = await supabase.from('cotizaciones').select('estado, estado_produccion').eq('id', id).single();
    const wasApproved = previous?.estado === 'Aprobada';
    const isNowApproved = payload.estado === 'Aprobada';


    const items = payload.items;
    const cotizacionData = { ...payload };
    delete cotizacionData.items;
    for (const key of CLIENT_ONLY_FIELDS) delete (cotizacionData as any)[key];

    let { error: updateError } = await supabase
      .from('cotizaciones')
      .update(cotizacionData)
      .eq('id', id);

    if (updateError) {
      const message = String(updateError.message || "");
      const missingColumn = optionalCotizacionColumns.find(column => message.includes(`'${column}'`) || message.includes(`"${column}"`) || message.includes(column));

      if (missingColumn && missingColumn in cotizacionData) {
        const { [missingColumn]: _removed, ...legacyCotizacionData } = cotizacionData;
        const retry = await supabase
          .from('cotizaciones')
          .update(legacyCotizacionData)
          .eq('id', id);
        updateError = retry.error;
      }
    }

    if (updateError) throw updateError;

    if (items !== undefined) {
      // Reemplazo completo de items: borrar existentes y crear nuevos
      await supabase.from('items_cotizacion').delete().eq('cotizacion_id', id);
      if (items.length > 0) {
        await insertItemsCotizacion(supabase, items, id, c.get("organizacionId"));
      }
    }

    if (!wasApproved && isNowApproved) {
      let serviceClient = null;
      try {
        serviceClient = getServiceClient();
      } catch (_e) {
        // fallback
      }
      await generarPresupuestoAlAprobar(supabase, id, orgId, userId, serviceClient || supabase);
    }

    const { data: finalCotizacion } = await supabase
      .from('cotizaciones')
      .select('*, items:items_cotizacion(*)')
      .eq('id', id)
      .single();

    return c.json(cotizacionConItemsDesenvueltos(finalCotizacion));
  } catch (error) {
    console.error('[make-server] Error updating cotizacion:', error);
    const details = error instanceof Error ? error.message : JSON.stringify(error);
    return c.json({ error: 'Error updating cotizacion', details }, 500);
  }
});

app.delete("/cotizaciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');

    // Verificar si alguna orden de trabajo asociada a esta cotización tiene entregas registradas
    const { data: ots } = await supabase
      .from('ordenes_trabajo')
      .select('id')
      .eq('cotizacion_id', id);

    if (ots && ots.length > 0) {
      const otIds = ots.map((o: any) => o.id);
      const { count: entregasCount } = await supabase
        .from('orden_despiece_entregas')
        .select('id', { count: 'exact', head: true })
        .in('orden_trabajo_id', otIds);

      if (entregasCount && entregasCount > 0) {
        return c.json({
          error: 'No se puede eliminar la cotización porque sus órdenes de trabajo ya cuentan con entregas de material registradas en almacén.',
          codigo: 'cotizacion_con_entregas'
        }, 409);
      }
    }

    // items and pagos should be cascade deleted by FK, but let's be safe for pagos
    await supabase.from('pagos').delete().eq('cotizacion_id', id);
    const { error } = await supabase.from('cotizaciones').delete().eq('id', id);
    if (error) {
      if ((error as any).code === '23503' || (error as any).message?.includes('violates foreign key constraint') || (error as any).message?.includes('orden_despiece_entregas')) {
        return c.json({
          error: 'No se puede eliminar la cotización porque sus órdenes de trabajo tienen entregas de almacén asociadas.',
          codigo: 'cotizacion_con_entregas'
        }, 409);
      }
      throw error;
    }

    return c.json({ success: true });
  } catch (error: any) {
    if (error?.code === '23503' || error?.message?.includes('violates foreign key constraint') || error?.message?.includes('orden_despiece_entregas')) {
      return c.json({
        error: 'No se puede eliminar la cotización porque sus órdenes de trabajo tienen entregas de almacén asociadas.',
        codigo: 'cotizacion_con_entregas'
      }, 409);
    }
    console.error('[make-server] Error deleting cotizacion:', error);
    return c.json({ error: 'Error deleting cotizacion' }, 500);
  }
});

app.post("/cotizaciones/:id/duplicate", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');

    const { data: cotizacionExistente, error: getError } = await supabase
      .from('cotizaciones')
      .select('*, items:items_cotizacion(*)')
      .eq('id', id)
      .single();

    if (getError || !cotizacionExistente) {
      return c.json({ error: 'Cotizacion not found' }, 404);
    }

    // Obtener siguiente folio atómico vía RPC (L6)
    const orgId = c.get("organizacionId") as string;
    const siguienteNum = await obtenerSiguienteFolioNumero(getServiceClient(), orgId);

    // Get ajustes
    const { data: ajustesWrapper } = await supabase.from('ajustes').select('data').eq('id', orgId).single();
    const prefijo = ajustesWrapper?.data?.prefijo_folio || '';

    const año = new Date().getFullYear();
    const numeroFormateado = siguienteNum.toString().padStart(5, '0');

    const cotizacionDuplicadaPayload: any = {
      ...cotizacionExistente,
      folio: prefijo ? `${prefijo}-${año}-${numeroFormateado}` : `${año}-${numeroFormateado}`,
      estado: 'Borrador',
      fecha: new Date().toISOString().split('T')[0],
      organizacion_id: c.get("organizacionId")
    };

    delete cotizacionDuplicadaPayload.id;
    delete cotizacionDuplicadaPayload.created_at;
    delete cotizacionDuplicadaPayload.updated_at;
    const items = cotizacionDuplicadaPayload.items;
    delete cotizacionDuplicadaPayload.items;

    const { data: nuevaCotizacion, error: insertError } = await supabase
      .from('cotizaciones')
      .insert(cotizacionDuplicadaPayload)
      .select()
      .single();

    if (insertError) throw insertError;

    if (items && items.length > 0) {
      const itemsToInsert = items.map((item: any) => {
        const { id: itemId, cotizacion_id, ...itemData } = item;
        return { ...itemData, cotizacion_id: nuevaCotizacion.id, organizacion_id: c.get("organizacionId") };
      });
      await supabase.from('items_cotizacion').insert(itemsToInsert);
    }

    const { data: finalCotizacion } = await supabase
      .from('cotizaciones')
      .select('*, items:items_cotizacion(*)')
      .eq('id', nuevaCotizacion.id)
      .single();

    return c.json(cotizacionConItemsDesenvueltos(finalCotizacion));
  } catch (error) {
    console.error('[make-server] Error duplicating cotizacion:', error);
    return c.json({ error: 'Error duplicating cotizacion' }, 500);
  }
});

const responderErrorCobros = (c: any, error: unknown, fallback: string) => {
  if (error instanceof CobrosError) {
    return c.json(
      { error: error.message, codigo: error.codigo, ...(error.extra || {}) },
      error.status,
    );
  }
  console.error(`[make-server] ${fallback}:`, error);
  return c.json({ error: fallback }, 500);
};

app.get("/pagos", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const incluirAnulados = c.req.query("incluir_anulados") === "1";
    const data = await listarPagosPaginados(supabase, organizacionId, { incluirAnulados });
    return c.json(data);
  } catch (error) {
    return responderErrorCobros(c, error, "Error fetching pagos");
  }
});

app.get("/pagos/cotizacion/:cotizacionId", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const cotizacionId = c.req.param("cotizacionId");
    const incluirAnulados = c.req.query("incluir_anulados") === "1";
    const data = await listarPagosPaginados(supabase, organizacionId, { cotizacionId, incluirAnulados });
    return c.json(data);
  } catch (error) {
    return responderErrorCobros(c, error, "Error fetching pagos for cotizacion");
  }
});

app.post("/pagos", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const body = await c.req.json();
    const res = await registrarCobro(getServiceClient(), organizacionId, user?.id ?? null, body);
    return c.json(res?.pago ?? res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error creating pago");
  }
});

app.get("/cobros", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const cotizacionId = c.req.query("cotizacion_id") || undefined;
    const incluirAnulados = c.req.query("incluir_anulados") === "1";
    const data = await listarPagosPaginados(supabase, organizacionId, { cotizacionId, incluirAnulados });
    return c.json(data);
  } catch (error) {
    return responderErrorCobros(c, error, "Error listando cobros");
  }
});

app.post("/cobros", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const body = await c.req.json();
    const res = await registrarCobro(getServiceClient(), organizacionId, user?.id ?? null, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorCobros(c, error, "Error registrando cobro");
  }
});

app.post("/cobros/:id/anular", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const pagoId = c.req.param("id");
    const body = await c.req.json();
    const res = await anularCobro(getServiceClient(), organizacionId, user?.id ?? null, pagoId, String(body?.motivo || ""));
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error anulando cobro");
  }
});

app.get("/cobranza/cotizacion/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const cotizacionId = c.req.param("id");
    const res = await obtenerCobranzaCotizacion(supabase, organizacionId, cotizacionId);
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error obteniendo cobranza de cotización");
  }
});

app.get("/cobranza/equipo/:ordenId", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const ordenId = c.req.param("ordenId");
    const res = await obtenerCobranzaEquipo(supabase, organizacionId, ordenId);
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error obteniendo cobranza de equipo");
  }
});

app.put("/cobranza/equipo/:ordenId/valor", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const ordenId = c.req.param("ordenId");
    const body = await c.req.json();
    const valor = body?.valor_pactado === null || body?.valor_pactado === "" ? null : Number(body?.valor_pactado);
    const res = await guardarValorEquipo(supabase, organizacionId, ordenId, valor, body?.notas ?? null);
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error guardando valor del equipo");
  }
});

app.get("/planes-pago", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const cotizacionId = c.req.query("cotizacion_id") || undefined;
    const ordenId = c.req.query("orden_trabajo_id") || undefined;
    const res = await listarPlanesPago(supabase, organizacionId, { cotizacionId, ordenId });
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error listando planes de pago");
  }
});

app.post("/planes-pago", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const body = await c.req.json();
    const res = await crearPlanPago(getServiceClient(), organizacionId, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorCobros(c, error, "Error creando plan de pago");
  }
});

app.put("/planes-pago/:id", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const planId = c.req.param("id");
    const body = await c.req.json();
    const res = await actualizarPlanPago(getServiceClient(), organizacionId, planId, body);
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error actualizando plan de pago");
  }
});

app.delete("/planes-pago/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const planId = c.req.param("id");
    const res = await eliminarPlanPago(supabase, organizacionId, planId);
    return c.json(res);
  } catch (error) {
    return responderErrorCobros(c, error, "Error eliminando plan de pago");
  }
});

const responderErrorCartera = (c: any, error: unknown, fallback: string) => {
  if (error instanceof CarteraError) {
    return c.json({ error: error.message, codigo: error.codigo }, error.status);
  }
  console.error(`[make-server] ${fallback}:`, error);
  return c.json({ error: fallback }, 500);
};

app.get("/cartera/resumen", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const res = await obtenerResumenCartera(supabase, organizacionId);
    return c.json(res);
  } catch (error) {
    return responderErrorCartera(c, error, "Error consultando resumen de cartera");
  }
});

app.get("/cartera", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const soloVencidos = c.req.query("solo_vencidos") === "1";
    const q = c.req.query("q") || undefined;
    const bucket = c.req.query("bucket") || undefined;
    const res = await obtenerCartera(supabase, organizacionId, { soloVencidos, q, bucket });
    return c.json(res);
  } catch (error) {
    return responderErrorCartera(c, error, "Error consultando cartera de cobranza");
  }
});

app.get("/cartera/cliente/:clienteId", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const clienteId = c.req.param("clienteId");
    const res = await obtenerCarteraCliente(supabase, organizacionId, clienteId);
    return c.json(res);
  } catch (error) {
    return responderErrorCartera(c, error, "Error consultando cartera del cliente");
  }
});

app.get("/cobranza/seguimientos", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const clienteId = c.req.query("cliente_id") || undefined;
    const res = await listarSeguimientosPaginado(supabase, organizacionId, clienteId);
    return c.json(res);
  } catch (error) {
    return responderErrorCartera(c, error, "Error listando seguimientos de cobranza");
  }
});

app.post("/cobranza/seguimientos", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const body = await c.req.json();
    const res = await registrarSeguimiento(getServiceClient(), organizacionId, user?.id ?? null, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorCartera(c, error, "Error registrando seguimiento de cobranza");
  }
});

app.post("/cobranza/seguimientos/:id/anular", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const seguimientoId = c.req.param("id");
    const body = await c.req.json();
    const res = await anularSeguimiento(getServiceClient(), organizacionId, user?.id ?? null, seguimientoId, String(body?.motivo || ""));
    return c.json(res);
  } catch (error) {
    return responderErrorCartera(c, error, "Error anulando seguimiento de cobranza");
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// Bloque D1: Reparaciones de equipos de clientes
// ═══════════════════════════════════════════════════════════════════════════
const responderErrorReparacion = (c: any, error: unknown, fallback: string) => {
  if (error instanceof ReparacionError) {
    return c.json({ error: error.message, codigo: error.codigo }, error.status);
  }
  console.error(`[make-server] ${fallback}:`, error);
  return c.json({ error: fallback, codigo: "error_interno" }, 500);
};

app.get("/equipos-cliente", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const clienteId = c.req.query("cliente_id") || undefined;
    const q = c.req.query("q") || undefined;
    const incluirInactivos = c.req.query("incluir_inactivos") === "1";
    const res = await listarEquiposCliente(supabase, organizacionId, { clienteId, q, incluirInactivos });
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error consultando equipos de clientes");
  }
});

app.post("/equipos-cliente", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const body = await c.req.json();
    const res = await crearEquipoCliente(getServiceClient(), organizacionId, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error creando equipo del cliente");
  }
});

app.put("/equipos-cliente/:id", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const res = await actualizarEquipoCliente(getServiceClient(), organizacionId, id, body);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error actualizando equipo del cliente");
  }
});

app.get("/reparacion-tipos", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const incluirInactivos = c.req.query("incluir_inactivos") === "1";
    const res = await listarTiposReparacion(supabase, organizacionId, getServiceClient(), incluirInactivos);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error consultando tipos de reparación");
  }
});

app.post("/reparacion-tipos", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const body = await c.req.json();
    const res = await crearTipoReparacion(getServiceClient(), organizacionId, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error creando tipo de reparación");
  }
});

app.put("/reparacion-tipos/:id", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const res = await actualizarTipoReparacion(getServiceClient(), organizacionId, id, body);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error actualizando tipo de reparación");
  }
});

app.get("/reparaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const estatus = c.req.query("estatus") || undefined;
    const clienteId = c.req.query("cliente_id") || undefined;
    const garantia = c.req.query("garantia") === "1" || c.req.query("garantia") === "true";
    const q = c.req.query("q") || undefined;
    const res = await listarReparaciones(supabase, organizacionId, { estatus, clienteId, garantia, q });
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error consultando reparaciones");
  }
});

app.get("/reparaciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const res = await obtenerReparacionDetalle(supabase, organizacionId, id);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error consultando detalle de reparación");
  }
});

app.post("/reparaciones", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const user = c.get("user") as { id?: string } | undefined;
    const body = await c.req.json();
    const res = await crearReparacionMotor(getServiceClient(), organizacionId, user?.id ?? null, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error creando reparación");
  }
});

app.put("/reparaciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const res = await actualizarReparacionMotor(supabase, getServiceClient(), organizacionId, id, body);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error actualizando reparación");
  }
});

app.post("/reparaciones/:id/cancelar", async (c) => {
  try {
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const res = await cancelarReparacionMotor(getServiceClient(), organizacionId, id, String(body?.motivo || ""));
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error cancelando reparación");
  }
});

app.get("/reparaciones/:id/cotizaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const res = await listarCotizacionesReparacion(supabase, organizacionId, id);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error consultando cotizaciones de reparación");
  }
});

app.post("/reparaciones/:id/cotizaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const res = await crearCotizacionReparacionMotor(supabase, getServiceClient(), organizacionId, id, body);
    return c.json(res, 201);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error creando cotización de reparación");
  }
});

app.put("/reparaciones/:id/cotizaciones/:cid", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const cid = c.req.param("cid");
    const body = await c.req.json();
    const res = await actualizarCotizacionReparacionMotor(supabase, getServiceClient(), organizacionId, id, cid, body);
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error actualizando cotización de reparación");
  }
});

app.post("/reparaciones/:id/cotizaciones/:cid/estado", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const organizacionId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const cid = c.req.param("cid");
    const body = await c.req.json();
    const res = await cambiarEstadoCotizacionReparacionMotor(
      supabase,
      getServiceClient(),
      organizacionId,
      id,
      cid,
      body?.estado,
    );
    return c.json(res);
  } catch (error) {
    return responderErrorReparacion(c, error, "Error cambiando estado de cotización de reparación");
  }
});

app.get("/ajustes", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const orgId = c.get("organizacionId");
    const { data, error } = await supabase.from('ajustes').select('data').eq('id', orgId).single();
    if (error) {
      // Return defaults if none
      return c.json({
        iva_por_defecto: 0.16,
        validez_por_defecto: 30,
        nota_por_defecto: 'Gracias por su preferencia.',
        prefijo_folio: '',
        offset_folio: 1,
        nombre_empresa: 'IDEALLY'
      });
    }
    return c.json(data.data);
  } catch (error) {
    console.error('[make-server] Error fetching ajustes:', error);
    return c.json({ error: 'Error fetching ajustes' }, 500);
  }
});

app.put("/ajustes", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const updates: Partial<Ajustes> = await c.req.json();
    const orgId = c.get("organizacionId");

    const { data: currentAjustes } = await supabase.from('ajustes').select('data').eq('id', orgId).single();
    const ajustesActualizados = { ...(currentAjustes?.data || {}), ...updates };

    const { error } = await supabase.from('ajustes').upsert({ id: orgId, data: ajustesActualizados });
    if (error) throw error;

    return c.json(ajustesActualizados);
  } catch (error) {
    console.error('[make-server] Error updating ajustes:', error);
    return c.json({ error: 'Error updating ajustes' }, 500);
  }
});

app.post("/enviar-email", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const { destinatario, asunto, mensaje, cotizacionId } = await c.req.json();

    if (!destinatario || !asunto || !cotizacionId) {
      return c.json({ error: 'Faltan campos requeridos' }, 400);
    }

    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey || resendApiKey === '' || resendApiKey === 'your-resend-api-key-here') {
      console.error('[make-server] Error enviando email: RESEND_API_KEY no configurada correctamente');
      return c.json({
        error: 'API key de Resend no configurada',
        hint: 'Obtén una API key gratis en https://resend.com/api-keys y configúrala en los secretos de Supabase'
      }, 500);
    }

    const { data: cotizacion, error: getCotError } = await supabase.from('cotizaciones').select('*').eq('id', cotizacionId).single();
    if (getCotError || !cotizacion) {
      return c.json({ error: 'Cotización no encontrada' }, 404);
    }

    const { data: cliente } = await supabase.from('clientes').select('*').eq('id', cotizacion.cliente_id).single();
    const orgId = c.get("organizacionId");
    const { data: ajustesData } = await supabase.from('ajustes').select('data').eq('id', orgId).single();
    const ajustes = ajustesData?.data || {};

    const emailHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; }
    .content { background: #f9fafb; padding: 30px; border: 1px solid #e5e7eb; }
    .footer { background: #f3f4f6; padding: 20px; text-align: center; font-size: 12px; color: #6b7280; border-radius: 0 0 8px 8px; }
    .info-row { margin: 10px 0; }
    .label { font-weight: bold; color: #4b5563; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 style="margin: 0; font-size: 28px;">${ajustes.nombre_empresa || 'IDEALLY'}</h1>
      <p style="margin: 5px 0 0 0; opacity: 0.9;">${ajustes.tagline || 'Arte . Diseño . Ingeniería'}</p>
    </div>
    
    <div class="content">
      ${mensaje ? `<p>${mensaje.replace(/\n/g, '<br>')}</p>` : ''}
      
      <div style="background: white; padding: 20px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #667eea;">
        <h2 style="margin-top: 0; color: #667eea;">Detalles de la Cotización</h2>
        
        <div class="info-row">
          <span class="label">Folio:</span> ${cotizacion.folio}
        </div>
        <div class="info-row">
          <span class="label">Fecha:</span> ${new Date(cotizacion.fecha).toLocaleDateString('es-MX')}
        </div>
        <div class="info-row">
          <span class="label">Cliente:</span> ${cliente?.nombre_razon_social || 'N/A'}
        </div>
        ${cotizacion.descripcion ? `
        <div class="info-row">
          <span class="label">Descripción:</span> ${cotizacion.descripcion}
        </div>
        ` : ''}
        <div class="info-row">
          <span class="label">Total:</span> <strong style="color: #059669; font-size: 18px;">${cotizacion.total.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cotizacion.con_factura ? '+ IVA' : ''}</strong>
        </div>
        <div class="info-row">
          <span class="label">Validez:</span> ${cotizacion.validez_dias} días
        </div>
      </div>
      
      ${cotizacion.nota ? `
      <div style="background: #fef3c7; padding: 15px; border-radius: 6px; margin: 20px 0; border-left: 4px solid #f59e0b;">
        <p style="margin: 0; color: #92400e;"><strong>Nota:</strong> ${cotizacion.nota}</p>
      </div>
      ` : ''}
    </div>
    
    <div class="footer">
      <p><strong>${ajustes.nombre_empresa || 'IDEALLY'}</strong></p>
      ${ajustes.direccion ? `<p>${ajustes.direccion}</p>` : ''}
      ${ajustes.telefono ? `<p>Tel: ${ajustes.telefono}</p>` : ''}
      ${ajustes.email ? `<p>Email: ${ajustes.email}</p>` : ''}
      ${ajustes.sitio_web ? `<p>Web: ${ajustes.sitio_web}</p>` : ''}
    </div>
  </div>
</body>
</html>
    `.trim();

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${resendApiKey}`
      },
      body: JSON.stringify({
        from: ajustes.email_envio || 'onboarding@resend.dev',
        to: destinatario,
        subject: asunto,
        html: emailHtml
      })
    });

    const result = await response.json();

    if (!response.ok) {
      console.error('[make-server] Error from Resend API:', result);

      let errorMessage = 'Error al enviar el email';
      let hint = '';

      if (response.status === 401) {
        errorMessage = 'API key de Resend inválida';
        hint = 'Verifica que hayas ingresado una API key válida de Resend. Obtén una en https://resend.com/api-keys';
      } else if (response.status === 403) {
        errorMessage = 'Acceso denegado por Resend';
        hint = 'Verifica que tu cuenta de Resend esté activa y el dominio verificado';
      } else if (response.status === 422) {
        errorMessage = 'Datos de email inválidos';
        hint = result.message || 'Verifica el email del destinatario y que el dominio "from" esté verificado en Resend';
      }

      return c.json({
        error: errorMessage,
        hint: hint,
        details: result
      }, response.status);
    }

    return c.json({
      success: true,
      messageId: result.id
    });

  } catch (error) {
    console.error('[make-server] Error sending email:', error);
    return c.json({
      error: 'Error al enviar el email: ' + error.message,
      hint: 'Verifica tu conexión a internet y la configuración de Resend'
    }, 500);
  }
});

// ─── IA — Redacción con Claude ───────────────────────────────────────────────

app.post("/ia/mejorar-descripcion", async (c) => {
  try {
    const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!anthropicKey) {
      return c.json({ error: "ANTHROPIC_API_KEY no configurada en los secretos de Supabase." }, 500);
    }

    const { descripcion, contexto } = await c.req.json();
    if (!descripcion?.trim()) {
      return c.json({ error: "descripcion es requerida" }, 400);
    }

    const prompt = `Eres un redactor profesional de cotizaciones para IDEALLY, una empresa mexicana de Arte, Diseño e Ingeniería. Tu tarea es reformular descripciones técnicas de servicios/productos para que sean claras, profesionales y orientadas al valor que recibe el cliente (no técnicas).

Descripción original: "${descripcion}"${contexto ? `\nContexto adicional: ${contexto}` : ""}

Responde ÚNICAMENTE con la descripción reformulada. Sin explicaciones, sin comillas, sin listas. Máximo 2 oraciones concisas.`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 300,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!response.ok) {
      const err = await response.json();
      console.error("[make-server] Anthropic API error:", err);
      return c.json({ error: "Error al llamar a Claude API" }, 500);
    }

    const result = await response.json();
    const mejora = result.content?.[0]?.text?.trim() || descripcion;
    return c.json({ descripcion_mejorada: mejora });
  } catch (error) {
    console.error("[make-server] Error en /ia/mejorar-descripcion:", error);
    return c.json({ error: "Error interno" }, 500);
  }
});

app.post("/ia/generar-nota", async (c) => {
  try {
    const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!anthropicKey) {
      return c.json({ error: "ANTHROPIC_API_KEY no configurada" }, 500);
    }

    const { cliente, descripcion, items } = await c.req.json();

    const prompt = `Eres un redactor profesional de IDEALLY (Arte, Diseño e Ingeniería, México). Genera una nota de cierre cálida y profesional para una cotización.

Cliente: ${cliente || "cliente"}
Proyecto: ${descripcion || "proyecto"}
Servicios incluidos: ${Array.isArray(items) ? items.map((i: any) => i.descripcion).join(", ") : "servicios"}

Escribe una nota de cierre de 2-3 oraciones que exprese disposición para responder dudas y proyecte confianza. Tono: profesional pero cercano. Solo la nota, sin saludos ni despedidas formales.`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    const result = await response.json();
    const nota = result.content?.[0]?.text?.trim() || "";
    return c.json({ nota });
  } catch (error) {
    console.error("[make-server] Error en /ia/generar-nota:", error);
    return c.json({ error: "Error interno" }, 500);
  }
});

// ─── Plantillas de cotización ────────────────────────────────────────────────

app.get("/plantillas", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const { data, error } = await supabase
      .from("plantillas_cotizacion")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error("[make-server] Error fetching plantillas:", error);
    return c.json({ error: "Error fetching plantillas" }, 500);
  }
});

app.post("/plantillas", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const body: Omit<Plantilla, "id" | "created_at"> = await c.req.json();
    const payload: Record<string, unknown> = {
      nombre: body.nombre,
      descripcion: body.descripcion || null,
      items: body.items || [],
      nota: body.nota || null,
      con_factura: body.con_factura ?? true,
      updated_at: new Date().toISOString(),
      organizacion_id: c.get("organizacionId"),
    };

    let { data, error } = await supabase
      .from("plantillas_cotizacion")
      .insert(payload)
      .select()
      .single();

    if (error && String(error.message || "").includes("con_factura")) {
      const { con_factura, updated_at, ...legacyPayload } = payload;
      const retry = await supabase
        .from("plantillas_cotizacion")
        .insert(legacyPayload)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error("[make-server] Error creating plantilla:", error);
    const details = error instanceof Error ? error.message : JSON.stringify(error);
    return c.json({
      error: "Error creating plantilla",
      details
    }, 500);
  }
});

app.put("/plantillas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param("id");
    const body: Partial<Plantilla> = await c.req.json();
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.nombre !== undefined) payload.nombre = body.nombre;
    if (body.descripcion !== undefined) payload.descripcion = body.descripcion || null;
    if (body.items !== undefined) payload.items = body.items;
    if (body.nota !== undefined) payload.nota = body.nota || null;
    if (body.con_factura !== undefined) payload.con_factura = body.con_factura;

    let { data, error } = await supabase
      .from("plantillas_cotizacion")
      .update(payload)
      .eq("id", id)
      .select()
      .single();

    if (error && String(error.message || "").includes("con_factura")) {
      const { con_factura, updated_at, ...legacyPayload } = payload;
      const retry = await supabase
        .from("plantillas_cotizacion")
        .update(legacyPayload)
        .eq("id", id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error("[make-server] Error updating plantilla:", error);
    const details = error instanceof Error ? error.message : JSON.stringify(error);
    return c.json({
      error: "Error updating plantilla",
      details
    }, 500);
  }
});

app.delete("/plantillas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param("id");
    const { error } = await supabase
      .from("plantillas_cotizacion")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return c.json({ success: true });
  } catch (error) {
    console.error("[make-server] Error deleting plantilla:", error);
    return c.json({ error: "Error deleting plantilla" }, 500);
  }
});

// ─── Historial de precios ─────────────────────────────────────────────────────

app.post("/productos/:id/historial-precio", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const productoId = c.req.param("id");
    const { precio_anterior, precio_nuevo } = await c.req.json();
    const { error } = await supabase.from("historial_precios").insert({
      producto_id: productoId,
      precio_anterior,
      precio_nuevo,
      organizacion_id: c.get("organizacionId")
    });
    if (error) throw error;
    return c.json({ success: true });
  } catch (error) {
    console.error("[make-server] Error saving historial precio:", error);
    return c.json({ error: "Error saving historial" }, 500);
  }
});

app.get("/productos/:id/historial-precios", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const productoId = c.req.param("id");
    const { data, error } = await supabase
      .from("historial_precios")
      .select("*")
      .eq("producto_id", productoId)
      .order("fecha", { ascending: false })
      .limit(20);
    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error("[make-server] Error fetching historial precios:", error);
    return c.json({ error: "Error fetching historial" }, 500);
  }
});

// ─── Gestión de Equipo e Invitaciones (SaaS) ────────────────────────────────

app.get("/equipo", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const orgId = c.get("organizacionId");
    const adminSupabase = getServiceClient();
    const equipoConEmails = await listarEquipoOrganizacion(adminSupabase, orgId);
    return c.json(equipoConEmails);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error fetching equipo:", error);
    return c.json({ error: "Error fetching equipo" }, 500);
  }
});

app.put("/equipo/:usuarioId/area", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const usuarioId = c.req.param("usuarioId");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();

    const resultado = await actualizarAreaMiembroMotor(serviceClient, {
      orgId,
      actorId: user?.id,
      usuarioId,
      areaOperativa: body?.area_operativa ?? null,
    });
    return c.json(resultado);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

function responderErrorCuentas(c: any, error: any, ruta: string) {
  if (error instanceof CuentasPermisosError) {
    return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
  }
  // Nunca se registra el cuerpo de la petición ni el error completo (podría traer contraseñas).
  console.error(`[make-server] ${ruta} falló (código: ${error?.code ?? "n/a"})`);
  return c.json({ error: "No se pudo completar la operación.", codigo: "error_interno" }, 500);
}

app.post("/equipo/alta", async (c) => {
  try {
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const resultado = await altaCuentaEquipo(getServiceClient(), {
      orgId,
      actorId: user?.id || null,
      nombre: body?.nombre,
      email: body?.email,
      rol: body?.rol,
      areaOperativa: body?.area_operativa,
      passwordTemporal: body?.password_temporal,
    });
    return c.json(resultado);
  } catch (error: any) {
    return responderErrorCuentas(c, error, "POST /equipo/alta");
  }
});

app.post("/equipo/:usuarioId/restablecer-password", async (c) => {
  try {
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const resultado = await restablecerPasswordMiembro(getServiceClient(), {
      orgId,
      actorId: user?.id || null,
      usuarioId: c.req.param("usuarioId"),
      passwordTemporal: body?.password_temporal,
    });
    return c.json(resultado);
  } catch (error: any) {
    return responderErrorCuentas(c, error, "POST /equipo/:usuarioId/restablecer-password");
  }
});

app.post("/equipo/:usuarioId/desactivar", async (c) => {
  try {
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const resultado = await cambiarEstadoActivoMiembro(getServiceClient(), {
      orgId,
      actorId: user?.id || null,
      usuarioId: c.req.param("usuarioId"),
      activo: false,
    });
    return c.json(resultado);
  } catch (error: any) {
    return responderErrorCuentas(c, error, "POST /equipo/:usuarioId/desactivar");
  }
});

app.post("/equipo/:usuarioId/reactivar", async (c) => {
  try {
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const resultado = await cambiarEstadoActivoMiembro(getServiceClient(), {
      orgId,
      actorId: user?.id || null,
      usuarioId: c.req.param("usuarioId"),
      activo: true,
    });
    return c.json(resultado);
  } catch (error: any) {
    return responderErrorCuentas(c, error, "POST /equipo/:usuarioId/reactivar");
  }
});

// Cambio de contraseña propio (cualquier usuario autenticado, también con contraseña temporal pendiente)
app.post("/cuenta/password", async (c) => {
  try {
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const resultado = await cambiarPasswordPropio(getServiceClient(), {
      usuarioId: user?.id || null,
      email: user?.email || null,
      actual: body?.actual,
      nueva: body?.nueva,
      // Cliente anónimo aparte: no toca la sesión del usuario ni usa service role
      verificarActual: async (email: string, password: string) => {
        const anon = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        });
        const { data, error } = await anon.auth.signInWithPassword({ email, password });
        return !error && Boolean(data?.user);
      },
    });
    return c.json(resultado);
  } catch (error: any) {
    return responderErrorCuentas(c, error, "POST /cuenta/password");
  }
});

app.get("/invitaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const orgId = c.get("organizacionId");

    const { data, error } = await supabase
      .from('invitaciones_equipo')
      .select('*')
      .eq('organizacion_id', orgId);

    if (error) throw error;
    return c.json(data);
  } catch (error) {
    console.error("[make-server] Error fetching invitaciones:", error);
    return c.json({ error: "Error fetching invitaciones" }, 500);
  }
});

app.post("/invitaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const { email, rol } = await c.req.json().catch(() => ({}));
    const adminClient = getServiceClient();

    const data = await crearInvitacionSegura(adminClient, {
      orgId,
      usuarioId: user?.id || null,
      email,
      rol,
    });
    return c.json(data);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error creating invitacion:", error);
    return c.json({ error: "Error creating invitacion" }, 500);
  }
});

app.delete("/invitaciones/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const id = c.req.param("id");
    const adminClient = getServiceClient();

    const res = await eliminarInvitacionSegura(adminClient, {
      orgId,
      usuarioId: user?.id || null,
      invitacionId: id,
    });
    return c.json(res);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error deleting invitacion:", error);
    return c.json({ error: "Error deleting invitacion" }, 500);
  }
});

const ORG_PRINCIPAL_ID = "00000000-0000-0000-0000-000000000001";

app.post("/organizaciones/crear-con-invitacion", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const user = c.get("user");
    const currentOrgId = c.get("organizacionId");
    const adminClient = getServiceClient();

    // Restringir a admin/propietario de la Organización Principal (Super-Admin)
    await exigirSuperAdminOrgPrincipal(adminClient, {
      orgId: currentOrgId,
      usuarioId: user?.id || null,
      orgPrincipalId: ORG_PRINCIPAL_ID,
    });

    const { nombre, email } = await c.req.json();

    if (!nombre || !email) {
      return c.json({ error: "Nombre de organización y correo son requeridos" }, 400);
    }

    // 1. Crear la nueva organización
    const { data: org, error: orgError } = await adminClient
      .from('organizaciones')
      .insert({ nombre })
      .select()
      .single();

    if (orgError) {
      console.error("[make-server] Error al crear la organización:", orgError);
      throw orgError;
    }

    // 2. Crear la invitación para esa organización
    const { data: inv, error: invError } = await adminClient
      .from('invitaciones_equipo')
      .insert({
        organizacion_id: org.id,
        email: email.toLowerCase(),
        rol: 'propietario', // El nuevo usuario es el propietario de esta nueva organización
        invitado_por: user.id
      })
      .select()
      .single();

    if (invError) {
      console.error("[make-server] Error al crear la invitación para la nueva organización:", invError);
      // Intentar limpiar la organización creada para evitar registros huérfanos
      await adminClient.from('organizaciones').delete().eq('id', org.id);
      throw invError;
    }

    // 3. Inicializar unos ajustes básicos para la nueva organización
    const { error: ajustesError } = await adminClient
      .from('ajustes')
      .insert({
        id: org.id,
        data: {
          iva_por_defecto: 0.16,
          validez_por_defecto: 30,
          nota_por_defecto: 'Gracias por su preferencia.',
          prefijo_folio: '',
          offset_folio: 1,
          nombre_empresa: nombre
        }
      });

    if (ajustesError) {
      console.error("[make-server] Advertencia: no se pudieron inicializar los ajustes de la nueva organización:", ajustesError);
    }

    return c.json({ success: true, organizacion: org, invitacion: inv });
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error in /organizaciones/crear-con-invitacion:", error);
    return c.json({ error: error.message || "Error al crear la organización y la invitación" }, 500);
  }
});

// Obtener datos de la organización actual
app.get("/organizacion", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const orgId = c.get("organizacionId");

    const { data, error } = await supabase
      .from("organizaciones")
      .select("id, nombre, modulos")
      .eq("id", orgId)
      .single();

    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error fetching /organizacion:", error);
    return c.json({ error: error.message || "Error al obtener la organización" }, 500);
  }
});

// Listar todas las organizaciones (Solo Super-Admin: Org Principal + rol admin/propietario)
app.get("/organizaciones", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const currentOrgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();

    await exigirSuperAdminOrgPrincipal(adminClient, {
      orgId: currentOrgId,
      usuarioId: user?.id || null,
      orgPrincipalId: ORG_PRINCIPAL_ID,
    });

    const { data, error } = await adminClient
      .from("organizaciones")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error fetching /organizaciones:", error);
    return c.json({ error: error.message || "Error al obtener las organizaciones" }, 500);
  }
});

// Actualizar módulos de una organización (Solo Super-Admin: Org Principal + rol admin/propietario)
app.put("/organizaciones/:id/modulos", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    void supabase;
    const currentOrgId = c.get("organizacionId");
    const user = c.get("user");
    const adminClient = getServiceClient();

    await exigirSuperAdminOrgPrincipal(adminClient, {
      orgId: currentOrgId,
      usuarioId: user?.id || null,
      orgPrincipalId: ORG_PRINCIPAL_ID,
    });

    const id = c.req.param("id");
    const { modulos } = await c.req.json();

    if (!modulos) {
      return c.json({ error: "Módulos son requeridos" }, 400);
    }

    const { data, error } = await adminClient
      .from("organizaciones")
      .update({ modulos })
      .eq("id", id)
      .select()
      .single();

    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    if (error instanceof CuentasPermisosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error updating /organizaciones/:id/modulos:", error);
    return c.json({ error: error.message || "Error al actualizar los módulos" }, 500);
  }
});


// --- NOTAS SIMPLES ---

app.get("/notas", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const { data, error } = await supabase
      .from('notas_simples')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error('[make-server] Error fetching notas:', error);
    return c.json({ error: error.message || 'Error al obtener las notas' }, 500);
  }
});

app.post("/notas", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const nota = await c.req.json();
    
    // Quitar campos de control de fecha/hora para forzar el uso de now() de la base de datos
    delete nota.created_at;
    delete nota.updated_at;
    
    nota.organizacion_id = c.get("organizacionId");

    const { data, error } = await supabase
      .from('notas_simples')
      .insert(nota)
      .select()
      .single();
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error('[make-server] Error creating nota:', error);
    return c.json({ error: error.message || 'Error al crear la nota' }, 500);
  }
});

app.put("/notas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');
    const updates = await c.req.json();

    // No permitir alterar fecha de creación ni organización asociada
    delete updates.created_at;
    delete updates.organizacion_id;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('notas_simples')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error('[make-server] Error updating nota:', error);
    return c.json({ error: error.message || 'Error al actualizar la nota' }, 500);
  }
});

app.delete("/notas/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const id = c.req.param('id');

    const { data, error } = await supabase
      .from('notas_simples')
      .delete()
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error('[make-server] Error deleting nota:', error);
    return c.json({ error: error.message || 'Error al eliminar la nota' }, 500);
  }
});
// --- PROVEEDORES ---

app.get("/proveedores", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const soloActivos = c.req.query("solo_activos");
    const soloAcero = c.req.query("solo_acero");
    const data = await listarProveedoresMotor(supabase, orgId, {
      solo_activos: soloActivos,
      solo_acero: soloAcero,
    });
    return c.json(data);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    return c.json({ error: error?.message || "No se pudieron consultar los proveedores." }, 500);
  }
});

app.post("/proveedores", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const payload = await c.req.json();
    const data = await crearProveedorMotor(supabase, orgId, payload);
    return c.json(data);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    return c.json({ error: error?.message || "No se pudo crear el proveedor." }, 500);
  }
});

app.put("/proveedores/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const payload = await c.req.json();
    const data = await actualizarProveedorMotor(supabase, orgId, id, payload);
    return c.json(data);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    return c.json({ error: error?.message || "No se pudo actualizar el proveedor." }, 500);
  }
});

app.delete("/proveedores/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const data = await eliminarProveedorMotor(supabase, orgId, id);
    return c.json(data);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json(
        { error: error.message, codigo: error.codigo, ...(error.detalles || {}) },
        error.status as any
      );
    }
    return c.json({ error: error?.message || "No se pudo eliminar el proveedor." }, 500);
  }
});

// --- COMPRAS PROVEEDOR ---

app.get("/compras-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const orgId = c.get("organizacionId");
    const { data, error } = await supabase
      .from("compras_proveedor")
      .select("*, items:compra_items(*), proveedor:proveedores(*)")
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    return c.json({ error: error.message }, 500);
  }
});

app.post("/compras-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const userId = c.get("user")?.id || null;
    const payload = await c.req.json();

    const compra = await crearCompraProveedorMotor(
      supabase,
      orgId,
      userId,
      payload,
      registrarEvento,
      serviceClient,
    );
    return c.json(compra);
  } catch (err: any) {
    if (err instanceof ComprasRecepcionError) {
      return c.json({ error: err.message, codigo: err.codigo }, err.status as any);
    }
    console.error("[POST /compras-proveedor] Error inesperado:", err);
    return c.json({ error: "No se pudo crear la compra." }, 500);
  }
});

app.put("/compras-proveedor/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as SupabaseClient;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const userId = c.get("user")?.id || null;
    const id = c.req.param("id");
    const payload = await c.req.json();

    const compra = await actualizarCompraProveedorMotor(
      supabase,
      serviceClient,
      orgId,
      userId,
      id,
      payload,
      {
        calcularRequisicion,
        registrarEvento,
      },
    );

    // Aviso automático (fuera de transacción): compra recibida ligada a cotización/equipo -> Producción
    if (payload?.estado === "Recibida" && !(compra as any)?.recepcion?.ya_recibida) {
      let equiposVinculados: Array<{ id: string; nomenclatura_id: string | null; etiqueta: string | null; proyecto_id: string | null }> = [];
      try {
        const resEq = await resolverEquiposVinculadosRecepcion(serviceClient, orgId, {
          compraId: id,
          ordenTrabajoId: (compra as any)?.orden_trabajo_id ?? null,
          cotizacionId: (compra as any)?.cotizacion_id ?? null,
          proyectoId: (compra as any)?.proyecto_id ?? null,
        });
        equiposVinculados = resEq.equipos;
        if (equiposVinculados.length > 0) {
          const nombres = equiposVinculados
            .map((e) => e.nomenclatura_id || e.etiqueta || e.id.slice(0, 8))
            .slice(0, 6)
            .join(", ");
          const extra = equiposVinculados.length > 6 ? ` (+${equiposVinculados.length - 6} más)` : "";
          const folioCompra = (compra as any)?.folio || resEq.folioReferencia || id.slice(0, 8);
          await emitirAvisoAutomaticoSeguro(serviceClient, {
            orgId,
            autorId: userId,
            autorNombre: nombreAutor(c.get("user") as any, "Compras"),
            areasDestino: ["Producción"],
            eventoCodigo: "material_recibido",
            claveDedupBase: `material_recibido_compra:${id}`,
            titulo: `Material recibido (Compra ${folioCompra})`,
            mensaje: `Se recibió la compra ${folioCompra} para equipo(s): ${nombres}${extra}.`,
            ordenTrabajoId: equiposVinculados.length === 1 ? equiposVinculados[0].id : null,
            proyectoId: resEq.proyectoId,
          });
        }
      } catch (avisoErr) {
        console.error("[PUT /compras-proveedor/:id] Aviso no bloqueante falló:", avisoErr);
      }
      if (compra && typeof compra === "object") {
        (compra as Record<string, unknown>).equipos_vinculados = equiposVinculados;
      }
    }

    return c.json(compra);
  } catch (err: any) {
    if (err instanceof ComprasRecepcionError) {
      return c.json({ error: err.message, codigo: err.codigo }, err.status as any);
    }
    console.error("[PUT /compras-proveedor/:id] Error inesperado:", err);
    return c.json({ error: "No se pudo actualizar la compra." }, 500);
  }
});

app.get("/pagos-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const pagos = await listarPagosProveedorMotor(supabase, orgId);
    return c.json(pagos);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    return c.json({ error: error?.message || "No se pudieron consultar los pagos a proveedor." }, 500);
  }
});

app.post("/pagos-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const userId = (c.get("user") as any)?.id || null;
    const payload = await c.req.json();
    const pago = await crearPagoProveedorMotor(supabase, orgId, userId, payload);
    return c.json(pago);
  } catch (error: any) {
    if (error instanceof ProveedoresPagosError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    return c.json({ error: error?.message || "No se pudo registrar el pago a proveedor." }, 500);
  }
});

// --- INVENTARIO Y ALMACENES (K1) ---

app.get("/almacenes", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const data = await listarAlmacenesMotor(adminClient, orgId);
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAlmacen(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.get("/inventario/existencias", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const data = await listarExistenciasMotor(adminClient, orgId, {
      productoId: c.req.query("producto_id") || undefined,
      almacenId: c.req.query("almacen_id") || undefined,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAlmacen(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.get("/vales-almacen", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const data = await listarValesAlmacenMotor(adminClient, orgId, {
      tipo: c.req.query("tipo") || undefined,
      estado: c.req.query("estado") || undefined,
      orden_trabajo_id: c.req.query("orden_trabajo_id") || undefined,
      almacen_id: c.req.query("almacen_id") || undefined,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorVales(error);
    return c.json(
      { error: mapped.message, codigo: mapped.codigo, ...(mapped.faltantes ? { faltantes: mapped.faltantes } : {}) },
      mapped.status as any,
    );
  }
});

app.post("/vales-almacen", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const data = await registrarValeAlmacenMotor(adminClient, orgId, user?.id || null, body);
    return c.json(data, 200);
  } catch (error: any) {
    const mapped = mapearErrorVales(error);
    return c.json(
      { error: mapped.message, codigo: mapped.codigo, ...(mapped.faltantes ? { faltantes: mapped.faltantes } : {}) },
      mapped.status as any,
    );
  }
});

app.post("/vales-almacen/:id/cancelar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const valeId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const data = await cancelarValeAlmacenMotor(adminClient, orgId, user?.id || null, valeId, body?.motivo);
    return c.json(data, 200);
  } catch (error: any) {
    const mapped = mapearErrorVales(error);
    return c.json(
      { error: mapped.message, codigo: mapped.codigo, ...(mapped.faltantes ? { faltantes: mapped.faltantes } : {}) },
      mapped.status as any,
    );
  }
});

app.get("/inventario/movimientos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const { data, error } = await adminClient
      .from('movimientos_inventario')
      .select('*, producto:productos(nombre), almacen:almacenes(id, nombre, tipo)')
      .eq('organizacion_id', orgId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAlmacen(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.post("/inventario/movimientos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const payload = await c.req.json();
    const mov = await registrarMovimientoManualMotor(adminClient, {
      orgId,
      usuarioId: user?.id || null,
      payload,
    });
    return c.json(mov);
  } catch (error: any) {
    const mapped = mapearErrorAlmacen(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});



// --- TRAZABILIDAD (EVENTOS COTIZACION) ---
app.get("/cotizacion-eventos", async (c) => {
  try {
    const adminClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const { data, error } = await adminClient
      .from("cotizacion_eventos")
      .select("*")
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return c.json(data || []);
  } catch (error: any) {
    console.error("[make-server] Error fetching cotizacion_eventos:", error);
    return c.json({ error: error.message || "Error al obtener eventos" }, 500);
  }
});

app.post("/cotizacion-eventos", async (c) => {
  try {
    const adminClient = getServiceClient();
    const payload = await c.req.json();
    payload.organizacion_id = c.get("organizacionId");
    
    // El usuario auth id
    const authHeader = c.req.header("Authorization");
    if (authHeader) {
      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await adminClient.auth.getUser(token);
      if (user) {
        payload.usuario_id = user.id;
      }
    }

    const { data, error } = await adminClient
      .from("cotizacion_eventos")
      .insert(payload)
      .select()
      .single();
      
    if (error) throw error;
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error creating cotizacion_evento:", error);
    return c.json({ error: error.message || "Error al registrar evento" }, 500);
  }
});



// --- ORDENES DE TRABAJO ---
app.get("/ordenes-trabajo", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const canceladasParam = (c.req.query("canceladas") || "").toLowerCase();
    const soloCanceladas = canceladasParam === "true" || canceladasParam === "1";
    const data = await listarOrdenesTrabajoMotor(supabase, orgId, { soloCanceladas });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error fetching ordenes_trabajo:", error);
    return c.json({ error: error.message }, 500);
  }
});

app.put("/ordenes-trabajo/:id", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const rawPayload = await c.req.json().catch(() => ({}));

    const data = await actualizarOrdenTrabajoSegura(supabase, {
      id,
      orgId,
      rawPayload,
    });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error updating orden_trabajo:", error);
    const status = error.status || (error.message?.includes("no encontrada") ? 404 : 500);
    return c.json({ error: error.message, ...(error.codigo ? { codigo: error.codigo } : {}) }, status);
  }
});

function manejarErrorEquiposGestion(c: any, error: any) {
  if (error instanceof EquiposGestionError) {
    return c.json(
      {
        error: error.message,
        codigo: error.codigo,
        ...(error.detalle ? { detalle: error.detalle } : {}),
      },
      error.status as any
    );
  }
  const { status, body } = formatearErrorRespuesta(error);
  return c.json(body, status as any);
}

app.post("/ordenes-trabajo/:id/cancelar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const resultado = await cancelarOrdenTrabajoMotor(serviceClient, {
      orgId,
      usuarioId: user?.id || null,
      ordenId: id,
      motivo: body?.motivo ?? "",
      confirmoMaterialEntregado: Boolean(body?.confirmo_material_entregado),
    });

    if (!(resultado as any)?.ya_cancelada) {
      const ord = (resultado as any)?.orden || {};
      const nom = ord.nomenclatura_id || ord.etiqueta || id.slice(0, 8);
      const motivoTxt = String(body?.motivo || "").trim();
      const eventoKey = ord.cancelada_el || crypto.randomUUID();
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Sistema"),
        areasDestino: ["Producción", "Almacén", "Cuentas por cobrar"],
        eventoCodigo: "equipo_cancelado",
        claveDedupBase: `equipo_cancelado:${id}:${eventoKey}`,
        titulo: `Equipo cancelado: ${nom}`,
        mensaje: motivoTxt
          ? `Se canceló el equipo ${nom}. Motivo: ${motivoTxt}.`
          : `Se canceló el equipo ${nom}.`,
        ordenTrabajoId: id,
        proyectoId: ord.proyecto_id ?? null,
      });
    }

    return c.json(resultado);
  } catch (error: any) {
    console.error("[make-server] Error cancelando orden_trabajo:", error);
    return manejarErrorEquiposGestion(c, error);
  }
});

app.post("/ordenes-trabajo/:id/reactivar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const resultado = await reactivarOrdenTrabajoMotor(serviceClient, {
      orgId,
      usuarioId: user?.id || null,
      ordenId: id,
      motivo: body?.motivo ?? null,
    });

    if (!(resultado as any)?.ya_activa) {
      const ord = (resultado as any)?.orden || {};
      const nom = ord.nomenclatura_id || ord.etiqueta || id.slice(0, 8);
      const motivoTxt = String(body?.motivo || "").trim();
      const eventoKey = crypto.randomUUID();
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Sistema"),
        areasDestino: ["Producción", "Almacén", "Cuentas por cobrar"],
        eventoCodigo: "equipo_reactivado",
        claveDedupBase: `equipo_reactivado:${id}:${eventoKey}`,
        titulo: `Equipo reactivado: ${nom}`,
        mensaje: motivoTxt
          ? `Se reactivó el equipo ${nom}. Motivo: ${motivoTxt}.`
          : `Se reactivó el equipo ${nom}.`,
        ordenTrabajoId: id,
        proyectoId: ord.proyecto_id ?? null,
      });
    }

    return c.json(resultado);
  } catch (error: any) {
    console.error("[make-server] Error reactivando orden_trabajo:", error);
    return manejarErrorEquiposGestion(c, error);
  }
});

app.put("/ordenes-trabajo/:id/cliente", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const resultado = await cambiarClienteOrdenTrabajoMotor(serviceClient, {
      orgId,
      usuarioId: user?.id || null,
      ordenId: id,
      clienteId: body?.cliente_id ?? null,
      etiqueta: body?.etiqueta ?? null,
      motivo: body?.motivo ?? null,
    });

    if (!(resultado as any)?.sin_cambios) {
      const ord = (resultado as any)?.orden || {};
      const nom = ord.nomenclatura_id || ord.etiqueta || id.slice(0, 8);
      const motivoTxt = String(body?.motivo || "").trim();
      const eventoKey = crypto.randomUUID();
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Sistema"),
        areasDestino: ["Producción", "Almacén", "Cuentas por cobrar"],
        eventoCodigo: "equipo_cambio_cliente",
        claveDedupBase: `equipo_cambio_cliente:${id}:${eventoKey}`,
        titulo: `Cambio de cliente en equipo: ${nom}`,
        mensaje: motivoTxt
          ? `Cambió el cliente asignado al equipo ${nom}. Motivo: ${motivoTxt}.`
          : `Cambió el cliente asignado al equipo ${nom}.`,
        ordenTrabajoId: id,
        proyectoId: ord.proyecto_id ?? null,
      });
    }

    return c.json(resultado);
  } catch (error: any) {
    console.error("[make-server] Error cambiando cliente de orden_trabajo:", error);
    return manejarErrorEquiposGestion(c, error);
  }
});

app.get("/ordenes-trabajo/:id/cambios", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");
    const data = await listarCambiosOrdenMotor(supabase, orgId, id);
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error listando cambios de orden_trabajo:", error);
    return manejarErrorEquiposGestion(c, error);
  }
});

app.post("/ordenes-trabajo/:id/regenerar-ficha", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const id = c.req.param("id");

    const resultado = await regenerarFichaDeOrden(supabase, { id, orgId });
    return c.json(resultado);
  } catch (error: any) {
    console.error("[make-server] Error regenerando ficha:", error);
    const status =
      error.status ||
      (error.message.includes("no encontrada")
        ? 404
        : error.message.includes("No se puede determinar")
        ? 409
        : 500);
    return c.json({ error: error.message }, status);
  }
});

// --- Checklist de Entregas Almacén -> Producción (T3) ---

function manejarErrorDespiece(c: any, error: any) {
  const msg = error?.message || "";
  if (msg.includes("bom_ambiguo") || msg.includes("concepto_sin_bom")) {
    const limpio = msg.split(":").slice(1).join(":").trim() || msg;
    return c.json({
      error: limpio,
      codigo: msg.includes("concepto_sin_bom") ? "concepto_sin_bom" : "bom_ambiguo",
      conceptos: (error as any).conceptos || [],
    }, 409);
  }
  if (msg.includes("existencia_insuficiente")) {
    const limpio = msg.split(":").slice(1).join(":").trim() || msg;
    const faltantes = extraerFaltantesDeDetalle((error as any)?.details);
    return c.json({
      error: limpio,
      codigo: "existencia_insuficiente",
      ...(faltantes ? { faltantes } : {}),
    }, 409);
  }
  if (error?.codigo === "sin_permiso_vales" || msg.includes("sin_permiso_vales")) {
    const limpio = msg.includes(":") ? (msg.split(":").slice(1).join(":").trim() || msg) : msg;
    return c.json({ error: limpio, codigo: "sin_permiso_vales" }, 403);
  }
  if (
    msg.includes("excede_requerido") ||
    msg.includes("excede_entregado") ||
    msg.includes("linea_con_historial") ||
    msg.includes("orden_cancelada") ||
    msg.includes("almacen_inactivo") ||
    msg.includes("vale_ya_cancelado") ||
    msg.includes("vale_de_despiece")
  ) {
    const limpio = msg.split(":").slice(1).join(":").trim() || msg;
    return c.json({ error: limpio, codigo: msg.split(":")[0].trim() }, 409);
  }
  if (
    msg.includes("motivo_requerido") ||
    msg.includes("motivo_ajuste_requerido") ||
    msg.includes("almacen_invalido") ||
    msg.includes("cantidad_invalida") ||
    msg.includes("tipo_invalido") ||
    msg.includes("descripcion_requerida") ||
    msg.includes("linea_no_eliminable") ||
    msg.includes("operario_requerido") ||
    msg.includes("operario_no_encontrado") ||
    msg.includes("material_no_encontrado") ||
    msg.includes("ya_anulada")
  ) {
    const limpio = msg.split(":").slice(1).join(":").trim() || msg;
    return c.json({ error: limpio, codigo: msg.split(":")[0].trim() }, 400);
  }
  if (
    msg.includes("linea_no_encontrada") ||
    msg.includes("ot_no_encontrada") ||
    msg.includes("fase_no_encontrada") ||
    msg.includes("entrega_no_encontrada") ||
    msg.includes("almacen_no_encontrado")
  ) {
    const limpio = msg.split(":").slice(1).join(":").trim() || msg;
    return c.json({ error: limpio, codigo: msg.split(":")[0].trim() }, 404);
  }
  const { status, body } = formatearErrorRespuesta(error);
  return c.json(body, status as any);
}

app.get("/ordenes-trabajo/resumen-entregas", async (c) => {
  try {
    const supabase = (c.get("supabase") || getServiceClient()) as any;
    const orgId = c.get("organizacionId");
    const data = await resumenEntregasOrdenesMotor(supabase, orgId);
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error en resumen-entregas:", error);
    return c.json({ error: error?.message || "Error consultando resumen de entregas" }, 500);
  }
});

app.get("/ordenes-trabajo/:id/despiece", async (c) => {
  try {
    const supabase = (c.get("supabase") || getServiceClient()) as any;
    const orgId = c.get("organizacionId");
    const otId = c.req.param("id");
    const equipoRaw = c.req.query("equipo") || c.req.query("equipo_indice");
    const equipo = equipoRaw ? parseInt(equipoRaw, 10) : undefined;

    const data = await listarDespieceOT(supabase, { otId, orgId, equipoIndice: equipo });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error listando despiece OT:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.get("/ordenes-trabajo/:id/estado-produccion", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const serviceClient = getServiceClient();
    const orgId = c.get("organizacionId") as string;
    const otId = c.req.param("id");
    const data = await obtenerEstadoProduccionOTMotor(serviceClient, { otId, orgId });
    return c.json(data);
  } catch (error: any) {
    const status = error?.status || 500;
    const codigo = error?.codigo || "error_estado_produccion";
    return c.json({ error: error?.message || "No se pudo consultar la fase de producción del equipo.", codigo }, status);
  }
});

app.post("/ordenes-trabajo/:id/despiece/generar", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const otId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const data = await generarDespieceOT(supabase, { otId, orgId, forzar: !!body.forzar });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error generando despiece OT:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.post("/ordenes-trabajo/:id/despiece/entregar", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const otId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    if (!body.linea_id) return c.json({ error: "linea_id es requerido", codigo: "parametro_faltante" }, 400);
    if (!body.cantidad || body.cantidad <= 0) return c.json({ error: "cantidad inválida", codigo: "cantidad_invalida" }, 400);

    // B4: ajustar existencia por faltante desde despiece exige permiso de vales (admin/propietario o Almacén/Producción)
    if (body.ajustar_faltante === true) {
      await exigirPermisoValesAlmacen(supabase, orgId, user?.id || null);
    }

    const data = await registrarEntrega(supabase, {
      orgId,
      otId,
      lineaId: body.linea_id,
      cantidad: parseFloat(body.cantidad),
      tipo: body.tipo || "entrega",
      operarioId: body.operario_id || null,
      operarioNombre: body.operario_nombre || null,
      motivo: body.motivo || null,
      usuarioId: user?.id || null,
      almacenId: body.almacen_id || null,
      ajustarFaltante: body.ajustar_faltante === true,
      motivoAjuste: body.motivo_ajuste || null,
    });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error registrando entrega:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.post("/ordenes-trabajo/:id/despiece/entregar-fase", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const otId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    if (!body.fase_clave) return c.json({ error: "fase_clave es requerida", codigo: "parametro_faltante" }, 400);

    // B4: ajustar existencia por faltante desde entrega de fase exige permiso de vales
    if (body.ajustar_faltante === true) {
      await exigirPermisoValesAlmacen(supabase, orgId, user?.id || null);
    }

    const data = await entregarFaseCompleta(supabase, {
      orgId,
      otId,
      faseClave: body.fase_clave,
      equipoIndice: body.equipo_indice ? parseInt(body.equipo_indice, 10) : undefined,
      operarioId: body.operario_id || null,
      operarioNombre: body.operario_nombre || null,
      usuarioId: user?.id || null,
      almacenId: body.almacen_id || null,
      ajustarFaltante: body.ajustar_faltante === true,
      motivoAjuste: body.motivo_ajuste || null,
    });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error entregando fase completa:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.post("/ordenes-trabajo/:id/despiece/anular-entrega", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const otId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    if (!body.entrega_id) return c.json({ error: "entrega_id es requerido", codigo: "parametro_faltante" }, 400);
    if (!body.motivo || !body.motivo.trim()) return c.json({ error: "motivo es obligatorio", codigo: "motivo_requerido" }, 400);

    const data = await anularEntrega(supabase, {
      orgId,
      otId,
      entregaId: body.entrega_id,
      motivo: body.motivo,
      usuarioId: user?.id || null,
    });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error anulando entrega:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.post("/ordenes-trabajo/:id/despiece/lineas", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const otId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    if (!body.descripcion || !body.descripcion.trim()) return c.json({ error: "descripcion es requerida", codigo: "descripcion_requerida" }, 400);
    if (!body.fase_clave) return c.json({ error: "fase_clave es requerida", codigo: "parametro_faltante" }, 400);
    if (!body.cantidad || body.cantidad <= 0) return c.json({ error: "cantidad inválida", codigo: "cantidad_invalida" }, 400);

    const data = await agregarLineaManual(supabase, {
      orgId,
      otId,
      equipoIndice: body.equipo_indice ? parseInt(body.equipo_indice, 10) : 1,
      faseClave: body.fase_clave,
      materialId: body.material_id || null,
      descripcion: body.descripcion,
      unidad: body.unidad || "pz",
      cantidadRequerida: parseFloat(body.cantidad),
      notas: body.notas || null,
    });
    return c.json(data, 201);
  } catch (error: any) {
    console.error("[make-server] Error agregando línea manual:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.put("/ordenes-trabajo/:id/despiece/lineas/:lineaId", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const user = c.get("user");
    const otId = c.req.param("id");
    const lineaId = c.req.param("lineaId");
    const body = await c.req.json().catch(() => ({}));

    if (body.nueva_cantidad === undefined || body.nueva_cantidad < 0) {
      return c.json({ error: "nueva_cantidad inválida", codigo: "cantidad_invalida" }, 400);
    }
    if (!body.motivo || !body.motivo.trim()) {
      return c.json({ error: "motivo del ajuste es requerido", codigo: "motivo_requerido" }, 400);
    }

    const data = await ajustarCantidadRequerida(supabase, {
      orgId,
      otId,
      lineaId,
      nuevaCantidad: parseFloat(body.nueva_cantidad),
      motivo: body.motivo,
      usuarioId: user?.id || null,
    });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error ajustando cantidad requerida:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.delete("/ordenes-trabajo/:id/despiece/lineas/:lineaId", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const otId = c.req.param("id");
    const lineaId = c.req.param("lineaId");

    const data = await eliminarLineaManual(supabase, { orgId, otId, lineaId });
    return c.json(data);
  } catch (error: any) {
    console.error("[make-server] Error eliminando línea manual:", error);
    return manejarErrorDespiece(c, error);
  }
});

app.post("/cotizaciones/:id/generar-ordenes", async (c) => {
  try {
    const supabase = getServiceClient();
    const orgId = c.get("organizacionId");
    const cotizacionId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const user = c.get("user");

    const resultado = await generarOrdenesDeCotizacion(supabase, {
      cotizacionId,
      orgId,
      usuarioId: user?.id || null,
      force: !!body.force
    });

    // Aviso automático (fuera de transacción): cotización aprobada y equipos creados -> Producción, Almacén
    if (!resultado.ya_existian && resultado.creadas > 0) {
      const ords = Array.isArray(resultado.ordenes) ? resultado.ordenes : [];
      const nombres = ords
        .map((o: any) => o.nomenclatura_id || o.etiqueta || String(o.id || "").slice(0, 8))
        .slice(0, 6)
        .join(", ");
      const extra = ords.length > 6 ? ` (+${ords.length - 6} más)` : "";
      const primerOrd = ords[0] || null;
      await emitirAvisoAutomaticoSeguro(supabase, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Ventas"),
        areasDestino: ["Producción", "Almacén"],
        eventoCodigo: "cotizacion_aprobada",
        claveDedupBase: `cotizacion_ordenes:${cotizacionId}`,
        titulo: `Nuevos equipos de cotización (${resultado.creadas})`,
        mensaje: `Se aprobaron y crearon ${resultado.creadas} equipo(s) en Por entrar: ${nombres}${extra}.`,
        ordenTrabajoId: ords.length === 1 ? (primerOrd?.id ?? null) : null,
        proyectoId: primerOrd?.proyecto_id ?? null,
      });
    }

    return c.json(resultado);
  } catch (error: any) {
    const msg = error?.message || "Error al generar órdenes de trabajo";
    const esValidacion =
      msg.includes("Aprueba la cotización") ||
      msg.includes("No se encontraron equipos");
    return c.json({ error: msg }, esValidacion ? 400 : 500);
  }
});
// ══════════════════════════════════════════════════════════
// RUTAS DEL TABLERO DE PRODUCCIÓN (Bloque 1 de 2: Matriz, Fases y Órdenes Manuales)
// ══════════════════════════════════════════════════════════

// 1. Matriz completa de producción por línea (solo etapa = 'en_produccion', o salidos si ver_salidos=true)
app.get("/produccion/matriz", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const linea = c.req.query("linea") || "plataforma";
    const verSalidos = c.req.query("ver_salidos") === "true";
    const serviceClient = getServiceClient();

    const data = await obtenerMatrizProduccion(supabase, orgId, linea, serviceClient, { verSalidos });
    return c.json(data);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 500;
    return c.json(
      {
        error: status >= 500 ? "No se pudo cargar el tablero." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 1b. Lista de órdenes "Por entrar" de la línea (paginado si supera 1,000 filas)
app.get("/produccion/por-entrar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const linea = c.req.query("linea") || "plataforma";
    const serviceClient = getServiceClient();

    const data = await obtenerPorEntrarMotor(supabase, orgId, linea, serviceClient);
    return c.json(data);
  } catch (err: any) {
    const mapped = mapearErrorEtapa(err);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// 1c. Cambiar etapa de una orden ('por_entrar' <-> 'en_produccion')
app.post("/produccion/ordenes/:id/etapa", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();

    const resultado = await cambiarEtapaOrdenMotor(
      serviceClient,
      orgId,
      id,
      body?.etapa,
      user?.id || null
    );

    // Aviso automático (fuera de transacción): solo al ingresar a producción y si hubo cambio real
    if (body?.etapa === "en_produccion" && !resultado?.sin_cambios) {
      const ord = resultado?.orden || {};
      const nom = ord.nomenclatura_id || ord.etiqueta || id.slice(0, 8);
      const ingresadaKey = ord.ingresada_el || "1";
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Producción"),
        areasDestino: ["Almacén", "Producción"],
        eventoCodigo: "equipo_ingresado_produccion",
        claveDedupBase: `equipo_ingresado_produccion:${id}:${ingresadaKey}`,
        titulo: `Equipo ingresado a producción: ${nom}`,
        mensaje: `El equipo ${nom} ingresó a producción y ya está activo en el tablero.`,
        ordenTrabajoId: id,
        proyectoId: ord.proyecto_id ?? null,
      });
    }

    return c.json(resultado);
  } catch (err: any) {
    const mapped = mapearErrorEtapa(err);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// 1d. Marcar salida de un equipo desde el tablero ("Ya salió")
app.post("/produccion/ordenes/:id/salida", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();

    const resultado = await marcarSalidaOrdenMotor(
      serviceClient,
      orgId,
      id,
      user?.id || null
    );
    return c.json(resultado);
  } catch (err: any) {
    const mapped = mapearErrorSalida(err);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// 1e. Deshacer salida de un equipo marcado desde el tablero
app.post("/produccion/ordenes/:id/salida/deshacer", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();

    const resultado = await deshacerSalidaOrdenMotor(
      serviceClient,
      orgId,
      id,
      user?.id || null
    );
    return c.json(resultado);
  } catch (err: any) {
    const mapped = mapearErrorSalida(err);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// 2. Crear orden de trabajo manual ("Nuevo equipo en planta")
app.post("/produccion/ordenes", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json();
    const serviceClient = getServiceClient();

    const resultado = await crearOrdenManualMotor(supabase, orgId, body, serviceClient, user?.id || null);

    // N1: Aviso automático si el equipo nuevo nació directo en producción
    const ordCreada = (resultado as any)?.orden;
    if (ordCreada?.etapa === "en_produccion") {
      const nom = ordCreada.nomenclatura_id || ordCreada.etiqueta || String(ordCreada.id || "").slice(0, 8);
      const ingresadaKey = ordCreada.ingresada_el || ordCreada.created_at || "1";
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Producción"),
        areasDestino: ["Almacén", "Producción"],
        eventoCodigo: "equipo_ingresado_produccion",
        claveDedupBase: `equipo_ingresado_produccion:${ordCreada.id}:${ingresadaKey}`,
        titulo: `Equipo ingresado a producción: ${nom}`,
        mensaje: `El equipo ${nom} se registró directamente en producción y ya está activo en el tablero.`,
        ordenTrabajoId: ordCreada.id ?? null,
        proyectoId: ordCreada.proyecto_id ?? null,
      });
    }

    return c.json(resultado, 201);
  } catch (err: any) {
    if (err instanceof TableroEtapaError) {
      return c.json({ error: err.message, codigo: err.codigo }, err.status as any);
    }
    const status = err.status || 400;
    return c.json({ error: err.message }, status);
  }
});

// 3. Actualizar estado de una fase de una orden (RPC actualizar_fase_orden)
app.put("/produccion/ordenes/:id/fases/:faseId", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const faseId = c.req.param("faseId");
    const body = await c.req.json();
    const serviceClient = getServiceClient();

    // N1: Detectar etapa previa para saber si actualizar_fase_orden auto-ingresó la orden a producción
    let etapaPrevia: string | null = null;
    try {
      const { data: ordPrev } = await serviceClient
        .from("ordenes_trabajo")
        .select("etapa")
        .eq("id", id)
        .eq("organizacion_id", orgId)
        .maybeSingle();
      if (ordPrev?.etapa) etapaPrevia = String(ordPrev.etapa);
    } catch {
      // no bloquear actualización de fase
    }

    const resultado = await actualizarFaseMotor(
      supabase,
      orgId,
      id,
      faseId,
      body,
      user?.id || null,
      serviceClient
    );

    // N1: Si estaba en 'por_entrar' y pasó a 'en_produccion' al iniciar fase, avisar a Almacén y Producción
    const etapaNueva = (resultado as any)?.orden?.etapa;
    if (etapaPrevia === "por_entrar" && etapaNueva === "en_produccion") {
      let nom = id.slice(0, 8);
      let proyectoIdIng: string | null = null;
      try {
        const { data: ordInfoIng } = await serviceClient
          .from("ordenes_trabajo")
          .select("nomenclatura_id, etiqueta, proyecto_id")
          .eq("id", id)
          .eq("organizacion_id", orgId)
          .maybeSingle();
        if (ordInfoIng) {
          nom = ordInfoIng.nomenclatura_id || ordInfoIng.etiqueta || nom;
          proyectoIdIng = ordInfoIng.proyecto_id ?? null;
        }
      } catch {
        // continuar con id corto
      }
      const ingresadaKey = (resultado as any)?.orden?.ingresada_el || "1";
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Producción"),
        areasDestino: ["Almacén", "Producción"],
        eventoCodigo: "equipo_ingresado_produccion",
        claveDedupBase: `equipo_ingresado_produccion:${id}:${ingresadaKey}`,
        titulo: `Equipo ingresado a producción: ${nom}`,
        mensaje: `El equipo ${nom} ingresó a producción al iniciar fase y ya está activo en el tablero.`,
        ordenTrabajoId: id,
        proyectoId: proyectoIdIng,
      });
    }

    // Aviso automático (fuera de transacción): equipo termina su última fase -> Ventas, Cuentas por cobrar
    const estadoOrden = (resultado as any)?.orden?.estado;
    const estadoKanban = (resultado as any)?.orden?.estado_kanban;
    if ((body?.estado === "terminada" || body?.no_aplica === true) && (estadoOrden === "Terminado" || estadoKanban === "completada")) {
      let nom = id.slice(0, 8);
      let proyectoId: string | null = null;
      try {
        const { data: ordInfo } = await serviceClient
          .from("ordenes_trabajo")
          .select("nomenclatura_id, etiqueta, proyecto_id")
          .eq("id", id)
          .eq("organizacion_id", orgId)
          .maybeSingle();
        if (ordInfo) {
          nom = ordInfo.nomenclatura_id || ordInfo.etiqueta || nom;
          proyectoId = ordInfo.proyecto_id ?? null;
        }
      } catch {
        // continuar con identificador corto
      }
      await emitirAvisoAutomaticoSeguro(serviceClient, {
        orgId,
        autorId: user?.id || null,
        autorNombre: nombreAutor(user, "Producción"),
        areasDestino: ["Ventas", "Cuentas por cobrar"],
        eventoCodigo: "equipo_terminado",
        claveDedupBase: `equipo_terminado:${id}`,
        titulo: `Equipo terminado: ${nom}`,
        mensaje: `El equipo ${nom} terminó su última fase de producción y está listo para cierre/entrega.`,
        ordenTrabajoId: id,
        proyectoId,
      });
    }

    return c.json(resultado);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "Error interno al actualizar la fase." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 4. Actualizar planeación de una orden (lista blanca: fecha_compromiso, etiqueta, material_faltante)
app.put("/produccion/ordenes/:id/planeacion", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const resultado = await actualizarPlaneacionMotor(supabase, orgId, id, body);
    return c.json(resultado);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "No se pudo guardar la planeación." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 5. Alias retrocompatible: PUT /produccion/ordenes/:id/material
app.put("/produccion/ordenes/:id/material", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const resultado = await actualizarPlaneacionMotor(supabase, orgId, id, {
      material_faltante: body.material_faltante,
    });
    return c.json({ success: true, orden: resultado.orden });
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "No se pudo actualizar el material faltante." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 6. Historial de cambios de fase de una orden
app.get("/produccion/ordenes/:id/historial", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");

    const resultado = await obtenerHistorialOrdenMotor(supabase, orgId, id);
    return c.json(resultado);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "No se pudo cargar el historial del equipo." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 7. Mover orden a una fase (compatibilidad con Kanban actual)
app.put("/produccion/ordenes/:id/mover", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const body = await c.req.json();
    const serviceClient = getServiceClient();

    const faseId = body.fase_actual_id || body.faseId || body.fase_id;
    const resultado = await moverOrdenMotor(
      supabase,
      orgId,
      id,
      faseId,
      user?.id || null,
      serviceClient
    );
    return c.json({ success: true, ...resultado });
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "No se pudo mover el equipo de fase." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// 8. Sembrar líneas y fases canónicas para la organización (admin / propietario)
app.post("/produccion/sembrar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();

    if (user?.id) {
      const { data: perfil } = await supabase
        .from("perfiles_organizacion")
        .select("rol")
        .eq("organizacion_id", orgId)
        .eq("usuario_id", user.id)
        .maybeSingle();

      if (perfil && perfil.rol !== "admin" && perfil.rol !== "propietario") {
        return c.json(
          { error: "Solo administradores o propietarios pueden sembrar el tablero" },
          403
        );
      }
    }

    const resultado = await sembrarTableroMotor(supabase, orgId, serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const status = typeof err?.status === "number" ? err.status : 400;
    return c.json(
      {
        error: status >= 500 ? "No se pudo sembrar el tablero de producción." : err.message,
        ...(err?.codigo ? { codigo: err.codigo } : {}),
      },
      status,
    );
  }
});

// ══════════════════════════════════════════════════════════
// RUTAS DE CUENTAS POR PAGAR (Sub-bloque 2R-16)
// ══════════════════════════════════════════════════════════

// 1. Resumen global y por proveedor
app.get("/cxp/resumen", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const corte = c.req.query("corte") || null;
    const tcQuery = c.req.query("tc");
    const tc = tcQuery ? parseFloat(tcQuery) : null;

    const data = await obtenerResumenCxp(supabase, orgId, corte, tc);
    return c.json(data);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 2. Facturas de proveedor (listado paginado con filtros/búsqueda en BD y creación)
app.get("/cxp/facturas", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const proveedor_id = c.req.query("proveedor_id");
    const estado = c.req.query("estado");
    const moneda = c.req.query("moneda");
    const vencidas = c.req.query("vencidas");
    const desde = c.req.query("desde");
    const hasta = c.req.query("hasta");
    const corte = c.req.query("corte");
    const busqueda = c.req.query("busqueda") || c.req.query("q");
    const orden = c.req.query("orden") || "recientes";
    const page = c.req.query("page") ? parseInt(c.req.query("page")!, 10) : 1;
    const page_size = c.req.query("page_size") ? parseInt(c.req.query("page_size")!, 10) : 50;

    const resultado = await listarFacturas(supabase, orgId, {
      proveedor_id,
      estado,
      moneda,
      vencidas,
      desde,
      hasta,
      corte,
      busqueda,
      orden,
      page,
      page_size,
    });
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();

    const payload = {
      proveedor_id: body.proveedor_id,
      compra_id: body.compra_id || null,
      sucursal: body.sucursal || null,
      folio: body.folio,
      nota: body.nota || null,
      fecha_emision: body.fecha_emision,
      dias_credito: body.dias_credito !== undefined ? body.dias_credito : 30,
      fecha_vencimiento: body.fecha_vencimiento || undefined,
      moneda: body.moneda,
      importe: body.importe,
      tipo_cambio_emision: body.tipo_cambio_emision || null,
      concepto: body.concepto || null,
      tipo_documento: body.tipo_documento,
      confirmo_duplicado: body.confirmo_duplicado === true,
    };

    if (body.partidas && Array.isArray(body.partidas) && body.partidas.length > 0) {
      const serviceClient = getServiceClient();
      const resultado = await guardarFacturaConPartidasMotor(serviceClient, orgId, null, {
        ...payload,
        uuid_fiscal: body.uuid_fiscal,
        subtotal: body.subtotal,
        descuento: body.descuento,
        impuestos_trasladados: body.impuestos_trasladados,
        impuestos_retenidos: body.impuestos_retenidos,
        partidas: body.partidas,
      });
      return c.json({ factura: resultado }, 201);
    }

    const factura = await crearFactura(supabase, orgId, payload);
    return c.json({ factura }, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/facturas/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const payload = {
      proveedor_id: body.proveedor_id,
      compra_id: body.compra_id,
      sucursal: body.sucursal,
      folio: body.folio,
      nota: body.nota,
      fecha_emision: body.fecha_emision,
      dias_credito: body.dias_credito,
      fecha_vencimiento: body.fecha_vencimiento,
      moneda: body.moneda,
      importe: body.importe,
      tipo_cambio_emision: body.tipo_cambio_emision,
      concepto: body.concepto,
      tipo_documento: body.tipo_documento,
    };

    if (body.partidas !== undefined && Array.isArray(body.partidas)) {
      const serviceClient = getServiceClient();
      const resultado = await guardarFacturaConPartidasMotor(serviceClient, orgId, id, {
        ...payload,
        uuid_fiscal: body.uuid_fiscal,
        subtotal: body.subtotal,
        descuento: body.descuento,
        impuestos_trasladados: body.impuestos_trasladados,
        impuestos_retenidos: body.impuestos_retenidos,
        partidas: body.partidas,
      });
      return c.json({ factura: resultado });
    }

    const factura = await actualizarFactura(supabase, orgId, id, payload);
    return c.json({ factura });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas/:id/cancelar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");

    const factura = await cancelarFactura(supabase, orgId, id);
    return c.json({ success: true, factura });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 3. Pagos de factura
app.post("/cxp/facturas/:id/pagos", async (c) => {
  try {
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const payload = {
      fecha_pago: body.fecha_pago,
      monto: body.monto,
      tipo_cambio: body.tipo_cambio !== undefined ? body.tipo_cambio : null,
      metodo_pago: body.metodo_pago || "Transferencia",
      referencia: body.referencia || null,
      recibido_por: body.recibido_por || null,
      complemento_pago: body.complemento_pago || null,
      notas: body.notas || null,
      asignaciones: body.asignaciones || null,
    };

    const resultado = await registrarPago(serviceClient, orgId, id, payload);
    return c.json(resultado, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos/:id/anular", async (c) => {
  try {
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));

    const resultado = await anularPago(serviceClient, orgId, id, body.motivo);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/pagos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const page = c.req.query("page") ? parseInt(c.req.query("page")!, 10) : 1;
    const page_size = c.req.query("page_size") ? parseInt(c.req.query("page_size")!, 10) : 50;
    const solo_validos = c.req.query("solo_validos");
    const busqueda = c.req.query("busqueda") || c.req.query("q");
    const resultado = await listarPagos(supabase, orgId, {
      page,
      page_size,
      solo_validos,
      busqueda,
    });
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 4. Tipos de cambio
app.get("/cxp/tipos-cambio", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const tipos_cambio = await listarTiposCambio(supabase, orgId);
    return c.json({ tipos_cambio });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/tipos-cambio", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();

    const payload = {
      fecha: body.fecha,
      valor: body.valor,
      fuente: body.fuente || "manual",
      notas: body.notas || null,
    };

    const tipo_cambio = await guardarTipoCambio(supabase, orgId, payload);
    return c.json({ tipo_cambio });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 5. Ficha de crédito de proveedor
app.get("/cxp/proveedores/:id/credito", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");

    const credito = await obtenerCreditoProveedor(supabase, orgId, id);
    return c.json({ credito });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/proveedores/:id/credito", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const payload = {
      razon_social: body.razon_social,
      rfc: body.rfc,
      moneda_default: body.moneda_default,
      dias_credito: body.dias_credito,
      limite_credito: body.limite_credito,
      limite_credito_moneda: body.limite_credito_moneda,
      notas_credito: body.notas_credito,
    };

    const credito = await actualizarCreditoProveedor(supabase, orgId, id, payload);
    return c.json({ credito });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 6. Estados de cuenta y conciliación
app.get("/cxp/proveedores/:id/estados-cuenta", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");

    const estados_cuenta = await listarEstadosCuentaProveedor(supabase, orgId, id);
    return c.json({ estados_cuenta });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/proveedores/:id/estados-cuenta", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    const payload = {
      fecha: body.fecha,
      moneda: body.moneda,
      saldo: body.saldo,
      notas: body.notas || null,
    };

    const estado_cuenta = await guardarEstadoCuentaProveedor(supabase, orgId, id, payload);
    return c.json({ estado_cuenta }, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/proveedores/:id/conciliacion", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const corte = c.req.query("corte") || null;

    const conciliacion = await obtenerConciliacionProveedor(supabase, orgId, id, corte);
    return c.json(conciliacion);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 7. Partidas por factura (T4a)
app.get("/cxp/facturas/:id/partidas", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");

    const partidas = await obtenerPartidasFactura(supabase, orgId, id);
    return c.json({ partidas });
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas/:id/partidas", async (c) => {
  try {
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    if (!body || !Array.isArray(body.partidas)) {
      return c.json({ error: "El campo 'partidas' es requerido y debe ser un arreglo" }, 400);
    }

    const resultado = await guardarFacturaConPartidasMotor(serviceClient, orgId, id, body);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/facturas/:id/partidas", async (c) => {
  try {
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();

    if (!body || !Array.isArray(body.partidas)) {
      return c.json({ error: "El campo 'partidas' es requerido y debe ser un arreglo" }, 400);
    }

    // Obtener factura existente
    const { data: facturaExistente, error: errFactura } = await serviceClient
      .from("facturas_proveedor")
      .select("*")
      .eq("id", id)
      .eq("organizacion_id", orgId)
      .single();

    if (errFactura || !facturaExistente) {
      return c.json({ error: "La factura no existe o pertenece a otra organización" }, 404);
    }

    // Verificar si la factura ya tiene pagos activos asignados a partidas o recepciones activas en almacén
    const { count: pagosAsignadosActivos } = await serviceClient
      .from("pagos_factura_partidas")
      .select("id, pago:pagos_factura!inner(id, factura_id, anulado)", { count: "exact", head: true })
      .eq("organizacion_id", orgId)
      .eq("pago.factura_id", id)
      .eq("pago.anulado", false);

    const { count: recepcionesAlmacenActivas } = await serviceClient
      .from("almacen_recepciones")
      .select("id", { count: "exact", head: true })
      .eq("organizacion_id", orgId)
      .eq("factura_id", id)
      .eq("estado", "recibida");

    const tienePagosAsignados = Boolean(pagosAsignadosActivos && pagosAsignadosActivos > 0);
    const tieneRecepcionActiva = Boolean(recepcionesAlmacenActivas && recepcionesAlmacenActivas > 0);

    if (tienePagosAsignados || tieneRecepcionActiva) {
      // Consultar partidas actuales
      const { data: partidasActuales } = await serviceClient
        .from("factura_proveedor_partidas")
        .select("*")
        .eq("factura_id", id)
        .eq("organizacion_id", orgId)
        .order("orden", { ascending: true });

      let soloCambiaDescripcion = false;
      if (partidasActuales && partidasActuales.length === body.partidas.length) {
        const coinciden = body.partidas.every((nuevaPartida: any, idx: number) => {
          const act = partidasActuales[idx];
          return (
            act &&
            act.tipo === nuevaPartida.tipo &&
            Number(act.cantidad) === Number(nuevaPartida.cantidad) &&
            Number(act.precio_unitario) === Number(nuevaPartida.precio_unitario) &&
            Number(act.importe) === Number(nuevaPartida.importe)
          );
        });
        if (coinciden) {
          soloCambiaDescripcion = true;
        }
      }

      if (!soloCambiaDescripcion) {
        if (tieneRecepcionActiva) {
          return c.json(
            { error: "La factura ya fue recibida en almacén; anula la recepción antes de modificar sus partidas" },
            409,
          );
        }
        return c.json({ error: "Anula los pagos asignados antes de modificar las partidas" }, 409);
      }

      // Si solo cambia la descripción, actualizar descripciones en sitio sin borrar ni alterar montos
      for (let i = 0; i < body.partidas.length; i++) {
        const act = partidasActuales![i];
        const nueva = body.partidas[i];
        await serviceClient
          .from("factura_proveedor_partidas")
          .update({
            descripcion: nueva.descripcion,
            clave_sat: nueva.clave_sat,
            clave_unidad: nueva.clave_unidad,
          })
          .eq("id", act.id)
          .eq("organizacion_id", orgId);
      }
      return c.json({ ok: true, mensaje: "Descripciones de partidas actualizadas" });
    }

    const payloadCompleto = {
      ...facturaExistente,
      ...body,
      partidas: body.partidas,
    };

    const resultado = await guardarFacturaConPartidasMotor(serviceClient, orgId, id, payloadCompleto);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 8. Importación de XML CFDI 3.3 / 4.0 (T4b)
app.post("/cxp/cfdi/previsualizar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();

    const resultado = await previsualizarCFDIsMotor(supabase, orgId, body.archivos);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/acero/kilos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const q = c.req.query();
    const data = await obtenerReporteKilosAceroMotor(supabase, orgId, {
      desde: q.desde || undefined,
      hasta: q.hasta || undefined,
      serviceClient,
    });
    return c.json(data);
  } catch (err: any) {
    if (err instanceof AceroKilosError) {
      return c.json({ error: err.message, codigo: err.codigo }, err.status as any);
    }
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 8b. Conciliación de proveedores (enero a la fecha), pagos sin factura, Excel/CSV y REP (2026-12-02)
app.get("/cxp/conciliacion", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const q = c.req.query();
    const resultado = await obtenerConciliacionGeneralMotor(supabase, orgId, {
      desde: q.desde || undefined,
      hasta: q.hasta || undefined,
      periodo: q.periodo || undefined,
      proveedor_id: q.proveedor_id || undefined,
      moneda: (q.moneda as any) || "todas",
      estado_fiscal: q.estado_fiscal || "todos",
      busqueda: q.busqueda || undefined,
      page: q.page ? Number(q.page) : 1,
      page_size: q.page_size ? Number(q.page_size) : 50,
      exportar: q.exportar === "1" || q.exportar === "true",
      serviceClient,
    });
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/conciliacion/proveedores/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const q = c.req.query();
    const resultado = await obtenerDetalleConciliacionProveedorMotor(supabase, orgId, id, {
      desde: q.desde || undefined,
      hasta: q.hasta || undefined,
      periodo: q.periodo || undefined,
      moneda: (q.moneda as any) || "todas",
      estado_fiscal: q.estado_fiscal || "todos",
      page: q.page ? Number(q.page) : 1,
      page_size: q.page_size ? Number(q.page_size) : 50,
      exportar: q.exportar === "1" || q.exportar === "true",
      serviceClient,
    });
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos-proveedor", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultado = await registrarPagoProveedorMotor(supabase, orgId, userId, body, serviceClient);
    return c.json(resultado, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/pagos-proveedor/:id/aplicacion", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    const resultado = await reaplicarPagoProveedorMotor(
      supabase,
      orgId,
      id,
      body?.aplicaciones || [],
      serviceClient,
      body?.tipo_cambio ?? null
    );
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos-proveedor/:id/anular", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    const resultado = await anularPagoProveedorMotor(supabase, orgId, id, body?.motivo || "", serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos-proveedor/importar/previsualizar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();
    const resultado = await previsualizarImportacionPagosMotor(supabase, orgId, body?.filas || []);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos-proveedor/importar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultado = await importarPagosProveedorMotor(supabase, orgId, userId, body?.filas || [], serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/rep/importar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultado = await importarComplementosPagoMotor(supabase, orgId, body?.archivos || [], undefined, serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.patch("/cxp/facturas/:id/metodo-pago", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    const resultado = await marcarMetodoPagoFacturaMotor(supabase, orgId, id, body?.metodo_pago_manual ?? null);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// ── Conciliación CxP Bloque 2: Notas de crédito, Banco, Notas de remisión y Complementos por pedir ──

app.get("/cxp/notas-credito", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query();
    const data = await listarNotasCreditoMotor(supabase, orgId, {
      proveedor_id: q.proveedor_id || undefined,
      solo_sin_aplicar: q.solo_sin_aplicar === "1" || q.solo_sin_aplicar === "true",
    });
    return c.json(data);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/notas-credito", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultado = await registrarNotaCreditoMotor(supabase, orgId, userId, body, serviceClient);
    return c.json(resultado, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/notas-credito/importar-xml", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    const resultado = await importarNotasCreditoXMLMotor(supabase, orgId, userId, body?.archivos || [], undefined, serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/notas-credito/:id/aplicacion", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    const resultado = await aplicarNotaCreditoMotor(supabase, orgId, id, body?.aplicaciones || [], serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/notas-credito/:id/cancelar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    const resultado = await cancelarNotaCreditoMotor(supabase, orgId, id, body?.motivo || "", serviceClient);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/proveedores/:id/cuentas-bancarias", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    return c.json(await listarCuentasBancariasProveedorMotor(supabase, orgId, id));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/proveedores/:id/cuentas-bancarias", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json();
    return c.json(await guardarCuentaBancariaProveedorMotor(supabase, orgId, id, body), 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.delete("/cxp/proveedores/:id/cuentas-bancarias/:cuentaId", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const cuentaId = c.req.param("cuentaId");
    return c.json(await eliminarCuentaBancariaProveedorMotor(supabase, orgId, cuentaId));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/banco/mapeos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    return c.json(await obtenerMapeosBancoMotor(supabase, orgId));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/cxp/banco/mapeos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();
    return c.json(await guardarMapeoBancoMotor(supabase, orgId, body?.banco || "", body?.mapeo || {}));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/banco/importar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const body = await c.req.json();
    return c.json(await importarMovimientosBancariosMotor(supabase, orgId, userId, body, serviceClient));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/banco/movimientos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const estado = (c.req.query("estado") || "pendiente") as any;
    return c.json(await listarMovimientosBancariosMotor(supabase, orgId, estado));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/banco/movimientos/:id/asignar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    return c.json(await asignarMovimientoBancarioMotor(supabase, orgId, userId, id, body, serviceClient));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/banco/movimientos/:id/descartar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    return c.json(await descartarMovimientoBancarioMotor(supabase, orgId, id, body?.motivo));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/notas-remision/sugerencias", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();
    return c.json(await sugerirNotasRemisionParaXmlMotor(supabase, orgId, body?.xml || ""));
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/notas-remision/:id/convertir", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json();
    return c.json(
      await convertirNotaRemisionAFacturaMotor(
        supabase,
        orgId,
        id,
        body?.xml || "",
        Boolean(body?.confirmar_diferencia),
        serviceClient
      )
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/conciliacion/complementos-por-pedir", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query();
    return c.json(
      await obtenerComplementosPorPedirMotor(supabase, orgId, {
        desde: q.desde || undefined,
        hasta: q.hasta || undefined,
        proveedor_id: q.proveedor_id || undefined,
      })
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// ── Conciliación CxP Bloque 3: Respaldos de notas, anticipos, devoluciones sin NC y re-ligado REP ──

app.post("/cxp/facturas/:id/respaldo-xml", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const notaId = c.req.param("id");
    const body = await c.req.json();
    return c.json(
      await crearRespaldoNotaMotor(supabase, orgId, notaId, body?.xml || "", serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas/:id/vincular-respaldo", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const facturaId = c.req.param("id");
    const body = await c.req.json();
    return c.json(
      await vincularFacturaComoRespaldoMotor(supabase, orgId, facturaId, body?.nota_remision_id, serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas/:id/desvincular-respaldo", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const facturaId = c.req.param("id");
    return c.json(
      await desvincularRespaldoNotaMotor(supabase, orgId, facturaId, serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/conciliacion/posibles-duplicados", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query();
    return c.json(
      await obtenerPosiblesDuplicadosNotasMotor(supabase, orgId, {
        proveedor_id: q.proveedor_id || undefined,
      })
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/conciliacion/facturas-por-pedir", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query();
    return c.json(
      await obtenerFacturasPorPedirMotor(supabase, orgId, {
        proveedor_id: q.proveedor_id || undefined,
      })
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/proveedores/:id/saldo-a-favor", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const proveedorId = c.req.param("id");
    const moneda = (c.req.query("moneda") || "MXN").toUpperCase() === "USD" ? "USD" : "MXN";
    return c.json(
      await obtenerSaldoAFavorProveedorMotor(supabase, orgId, proveedorId, moneda)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/facturas/:id/aplicar-anticipo", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const facturaId = c.req.param("id");
    const body = await c.req.json();
    const moneda = (body?.moneda || "MXN").toUpperCase() === "USD" ? "USD" : "MXN";
    return c.json(
      await aplicarSaldoAFavorADocumentoMotor(supabase, orgId, body?.proveedor_id, facturaId, moneda, serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/pagos-proveedor/:id/dejar-como-anticipo", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const pagoId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    return c.json(
      await dejarPagoComoAnticipoMotor(supabase, orgId, pagoId, body?.referencia_anticipo ?? null, serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/cxp/devoluciones", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const q = c.req.query();
    return c.json(
      await listarDevolucionesProveedorMotor(supabase, orgId, {
        proveedor_id: q.proveedor_id || undefined,
        estado: q.estado || undefined,
      })
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/devoluciones", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("userId") as string | null;
    const body = await c.req.json();
    return c.json(await crearDevolucionProveedorMotor(supabase, orgId, userId, body), 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/devoluciones/:id/repuesta", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    return c.json(
      await marcarDevolucionRepuestaMotor(supabase, orgId, id, body?.fecha_resolucion ?? null, body?.notas ?? null)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/devoluciones/:id/descontar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("userId") as string | null;
    const serviceClient = getServiceClient();
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    return c.json(
      await descontarDevolucionProveedorMotor(
        supabase,
        orgId,
        userId,
        id,
        body?.factura_id ?? null,
        body?.fecha ?? null,
        serviceClient
      )
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/complementos-pago/religar-huerfanos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const body = await c.req.json().catch(() => ({}));
    return c.json(
      await religarComplementosHuerfanosMotor(supabase, orgId, body?.factura_id ?? null, serviceClient)
    );
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/cxp/cfdi/importar", async (c) => {
  try {
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const body = await c.req.json();

    const resultado = await importarCFDIsMotor(serviceClient, orgId, body.lotes);
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// 9. Reporte de facturación de proveedores (T4c — totales completos en lotes de 1000 + tabla paginada o CSV completo)
app.get("/cxp/reportes/facturacion", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const queryParams = c.req.query();

    const resultado = await obtenerReporteFacturacion(supabase, orgId, {
      desde: queryParams.desde || queryParams.fecha_desde || undefined,
      hasta: queryParams.hasta || queryParams.fecha_hasta || undefined,
      filtro_fecha_tipo: (queryParams.filtro_fecha_tipo || queryParams.criterio_fecha as any) || "emision",
      proveedor_id: queryParams.proveedor_id || undefined,
      moneda: queryParams.moneda || undefined,
      estado: queryParams.estado || undefined,
      corte: queryParams.corte || undefined,
      busqueda: queryParams.busqueda || queryParams.q || undefined,
      page: queryParams.page ? parseInt(queryParams.page, 10) : 1,
      page_size: queryParams.page_size ? parseInt(queryParams.page_size, 10) : 50,
      exportar: queryParams.exportar === "1" || queryParams.exportar === "true" || queryParams.todo === "1",
    });
    return c.json(resultado);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

// --- EDITOR DE RECETAS (T6) ---

app.post("/recetas/clonar", async (c) => {
  try {
    const orgId = (c as any).get("organizacionId") as string;
    const user = (c as any).get("user");
    const serviceClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(serviceClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para clonar recetas o modelos" }, 403);
    }

    const body = await c.req.json();
    const result = await clonarRecetaMotor(serviceClient, {
      ...body,
      organizacionId: orgId,
      usuarioId: user?.id || null,
    });
    return c.json(result, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/recetas/:modeloId", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const modeloId = c.req.param("modeloId");
    const result = await obtenerRecetaMotor(supabase, orgId, modeloId);
    return c.json(result);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.post("/recetas/:modeloId/lineas", async (c) => {
  try {
    const orgId = (c as any).get("organizacionId") as string;
    const user = (c as any).get("user");
    const serviceClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(serviceClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar recetas" }, 403);
    }

    const modeloId = c.req.param("modeloId");
    const body = await c.req.json();
    const result = await guardarLineaRecetaMotor(serviceClient, {
      ...body,
      modeloId,
      organizacionId: orgId,
      usuarioId: user?.id || null,
    });
    return c.json(result, 201);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.put("/recetas/:modeloId/lineas/:id", async (c) => {
  try {
    const orgId = (c as any).get("organizacionId") as string;
    const user = (c as any).get("user");
    const serviceClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(serviceClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar recetas" }, 403);
    }

    const modeloId = c.req.param("modeloId");
    const lineaId = c.req.param("id");
    const body = await c.req.json();
    const result = await guardarLineaRecetaMotor(serviceClient, {
      ...body,
      modeloId,
      lineaId,
      organizacionId: orgId,
      usuarioId: user?.id || null,
    });
    return c.json(result);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.delete("/recetas/:modeloId/lineas/:id", async (c) => {
  try {
    const orgId = (c as any).get("organizacionId") as string;
    const user = (c as any).get("user");
    const serviceClient = getServiceClient();

    const autorizado = await verificarPermisoEdicion(serviceClient, orgId, user?.id);
    if (!autorizado) {
      return c.json({ error: "No tienes permiso para editar recetas" }, 403);
    }

    const modeloId = c.req.param("modeloId");
    const lineaId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const result = await eliminarLineaRecetaMotor(serviceClient, {
      lineaId,
      modeloId,
      organizacionId: orgId,
      usuarioId: user?.id || null,
      motivo: body?.motivo || null,
    });
    return c.json(result);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});

app.get("/recetas/:modeloId/historial", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const orgId = (c as any).get("organizacionId") as string;
    const modeloId = c.req.param("modeloId");
    const result = await obtenerHistorialRecetaMotor(supabase, orgId, modeloId);
    return c.json(result);
  } catch (err: any) {
    const { status, body } = formatearErrorRespuesta(err);
    return c.json(body, status as any);
  }
});


// ============================================================================
// MÓDULO PROYECTOS — BLOQUE T (TRAZABILIDAD)
// ============================================================================

function responderErrorProyecto(c: any, err: any, contexto: string) {
  if (err instanceof ProyectosError) {
    return c.json({ error: err.message, codigo: err.codigo }, err.status as any);
  }
  console.error(`[${contexto}] Error inesperado:`, err);
  return c.json(
    { error: err?.message || "Error interno en módulo Proyectos.", codigo: "error_interno" },
    500,
  );
}

app.get("/proyectos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const resultado = await listarProyectosMotor(serviceClient, orgId, {
      estado: c.req.query("estado") || undefined,
      cliente_id: c.req.query("cliente_id") || undefined,
      origen: c.req.query("origen") || undefined,
      busqueda: c.req.query("busqueda") || undefined,
      situacion: c.req.query("situacion") || undefined,
      atrasado: c.req.query("atrasado") === "1" || c.req.query("atrasado") === "true",
      con_saldo: c.req.query("con_saldo") === "1" || c.req.query("con_saldo") === "true",
      pagina: c.req.query("pagina") ? Number(c.req.query("pagina")) : 1,
      limite: c.req.query("limite") ? Number(c.req.query("limite")) : 50,
      incluir_fusionados: c.req.query("incluir_fusionados") === "true",
    }, userId);
    return c.json(resultado);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "GET /proyectos");
  }
});

app.post("/proyectos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const payload = await c.req.json();
    const proyecto = await crearProyectoMotor(serviceClient, orgId, userId, payload);
    return c.json(proyecto, 201);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos");
  }
});

// Registrada antes de GET /proyectos/:id para que "margenes" no se tome como id.
app.get("/proyectos/margenes", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    void supabase;
    const data = await obtenerMargenesProyectosMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      idsRaw: c.req.query("ids"),
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.get("/proyectos/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const detalle = await obtenerDetalleProyectoMotor(serviceClient, orgId, id, userId);
    return c.json(detalle);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "GET /proyectos/:id");
  }
});

app.put("/proyectos/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const proyecto = await actualizarProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(proyecto);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "PUT /proyectos/:id");
  }
});

app.put("/proyectos/:id/estado", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const proyecto = await cambiarEstadoProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(proyecto);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "PUT /proyectos/:id/estado");
  }
});

app.get("/proyectos/:id/bitacora", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const bitacora = await obtenerBitacoraProyectoMotor(serviceClient, orgId, id, userId, {
      tipo: c.req.query("tipo") || undefined,
      orden_trabajo_id: c.req.query("orden_trabajo_id") || undefined,
      pagina: c.req.query("pagina") ? Number(c.req.query("pagina")) : 1,
      limite: c.req.query("limite") ? Number(c.req.query("limite")) : 50,
    });
    return c.json(bitacora);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "GET /proyectos/:id/bitacora");
  }
});

app.post("/proyectos/:id/equipos", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await moverEquipoProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/equipos");
  }
});

app.post("/proyectos/:id/fusionar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await fusionarProyectosMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/fusionar");
  }
});

app.post("/proyectos/:id/cotizaciones", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await asociarCotizacionProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/cotizaciones");
  }
});

app.post("/proyectos/:id/compras", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await asociarCompraProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/compras");
  }
});

app.post("/proyectos/:id/facturas-proveedor", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await asociarFacturaProveedorProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/facturas-proveedor");
  }
});

app.post("/proyectos/:id/facturas-cliente", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await registrarFacturaClienteMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res, 201);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/facturas-cliente");
  }
});

app.put("/proyecto-facturas-cliente/:id/cancelar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const res = await cancelarFacturaClienteMotor(serviceClient, orgId, id, userId, payload);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "PUT /proyecto-facturas-cliente/:id/cancelar");
  }
});

// ─── Tareas administrativas por proyecto (Proyectos B1) ─────────────────────
app.get("/proyectos/:id/tareas", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    void supabase;

    const id = c.req.param("id");
    const res = await listarTareasProyectoMotor(serviceClient, orgId, id);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "GET /proyectos/:id/tareas");
  }
});

app.post("/proyectos/:id/tareas", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const tarea = await crearTareaProyectoMotor(serviceClient, orgId, id, userId, payload);
    return c.json(tarea, 201);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/tareas");
  }
});

app.post("/proyectos/:id/tareas/plantilla", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const userId = (c as any).get("user")?.id || null;
    void supabase;

    const id = c.req.param("id");
    const res = await agregarTareasPlantillaMotor(serviceClient, orgId, id, userId);
    return c.json(res, 201);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "POST /proyectos/:id/tareas/plantilla");
  }
});

app.put("/proyecto-tareas/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const tarea = await actualizarTareaProyectoMotor(serviceClient, orgId, id, payload);
    return c.json(tarea);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "PUT /proyecto-tareas/:id");
  }
});

app.put("/proyecto-tareas/:id/mover", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    void supabase;

    const id = c.req.param("id");
    const payload = await c.req.json();
    const tarea = await moverTareaProyectoMotor(serviceClient, orgId, id, payload);
    return c.json(tarea);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "PUT /proyecto-tareas/:id/mover");
  }
});

app.delete("/proyecto-tareas/:id", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    void supabase;

    const id = c.req.param("id");
    const res = await eliminarTareaProyectoMotor(serviceClient, orgId, id);
    return c.json(res);
  } catch (err: any) {
    return responderErrorProyecto(c, err, "DELETE /proyecto-tareas/:id");
  }
});

// ─── Pendientes por completar (solo lectura, paginado >1000 filas) ──────────
app.get("/pendientes-completar", async (c) => {
  try {
    const supabase = (c as any).get("supabase") as any;
    const serviceClient = getServiceClient();
    const orgId = (c as any).get("organizacionId") as string;
    const resultado = await obtenerPendientesCompletar(supabase, orgId, serviceClient);
    return c.json(resultado);
  } catch (error: any) {
    if (error instanceof PendientesCompletarError) {
      return c.json({ error: error.message, codigo: error.codigo }, error.status as any);
    }
    console.error("[make-server] Error en GET /pendientes-completar:", error);
    return c.json(
      { error: error?.message || "No se pudieron consultar los pendientes por completar." },
      500
    );
  }
});

// ─── Avisos entre áreas ─────────────────────────────────────────────────────
app.get("/avisos/conteo", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();

    const data = await contarAvisosNoLeidosMotor(serviceClient, {
      orgId,
      usuarioId: user?.id,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// === PROYECTOS B2 — COSTOS ===
// Solo propietario y admin ven costos, sueldos y margen (la validación vive en el motor, no en el front).
// La captura de horas por operario es la excepción: no es dato sensible y la hace cualquier usuario.
function responderErrorCostos(c: any, err: unknown) {
  const mapped = mapearErrorCostos(err);
  return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
}

app.get("/proyectos/:id/costos", async (c) => {
  try {
    const data = await obtenerCostosProyectoMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      proyectoId: c.req.param("id"),
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.get("/operarios/costos-hora", async (c) => {
  try {
    const data = await listarCostosHoraMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.post("/operarios/:id/costos-hora", async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const data = await crearCostoHoraMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      operarioId: c.req.param("id"),
      body,
    });
    return c.json(data, 201);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.delete("/operario-costos-hora/:id", async (c) => {
  try {
    const data = await eliminarCostoHoraMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      id: c.req.param("id"),
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.get("/proyectos/:id/gastos", async (c) => {
  try {
    const data = await listarGastosMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      proyectoId: c.req.param("id"),
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.post("/proyectos/:id/gastos", async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const data = await crearGastoMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      proyectoId: c.req.param("id"),
      body,
    });
    return c.json(data, 201);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.put("/proyecto-gastos/:id/anular", async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const data = await anularGastoMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      gastoId: c.req.param("id"),
      body,
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.put("/produccion/tareas/:id/horas", async (c) => {
  try {
    const body = await c.req.json().catch(() => ({}));
    const data = await capturarHorasTareaMotor(getServiceClient(), {
      orgId: c.get("organizacionId") as string,
      usuarioId: (c.get("user") as any)?.id,
      tareaId: c.req.param("id"),
      body,
    });
    return c.json(data);
  } catch (err) {
    return responderErrorCostos(c, err);
  }
});

app.get("/avisos", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const limite = c.req.query("limite") ? Number(c.req.query("limite")) : 50;
    const soloNoLeidos = c.req.query("solo_no_leidos") === "true";
    const serviceClient = getServiceClient();

    const data = await listarAvisosMotor(serviceClient, {
      orgId,
      usuarioId: user?.id,
      limite,
      soloNoLeidos,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.post("/avisos", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();

    const data = await crearAvisoManualMotor(serviceClient, {
      orgId,
      autorId: user?.id,
      autorNombre: nombreAutor(user, null),
      areasDestino: body?.areas_destino ?? body?.area_destino,
      mensaje: body?.mensaje,
      titulo: body?.titulo,
      ordenTrabajoId: body?.orden_trabajo_id ?? null,
      proyectoId: body?.proyecto_id ?? null,
    });
    return c.json(data, 201);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.post("/avisos/:id/leer", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const avisoId = c.req.param("id");
    const serviceClient = getServiceClient();

    const data = await marcarAvisoLeidoMotor(serviceClient, {
      orgId,
      usuarioId: user?.id,
      avisoId,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

app.post("/avisos/leer-todos", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const serviceClient = getServiceClient();

    const data = await marcarTodosAvisosLeidosMotor(serviceClient, {
      orgId,
      usuarioId: user?.id,
    });
    return c.json(data);
  } catch (error: any) {
    const mapped = mapearErrorAvisos(error);
    return c.json({ error: mapped.message, codigo: mapped.codigo }, mapped.status as any);
  }
});

// ══════════════════════════════════════════════════════════
// SOLICITUDES DE COTIZACIÓN A PROVEEDORES
// ══════════════════════════════════════════════════════════

const responderErrorSolicitud = (c: any, error: unknown) => {
  const mapped = mapearErrorSolicitud(error);
  if (mapped.status >= 500) {
    console.error("[solicitudes-proveedor] Error interno:", error);
  }
  return c.json(
    { error: mapped.message, codigo: mapped.codigo, ...(mapped.detalles || {}) },
    mapped.status as any,
  );
};

// Sugerencias (registrada antes de /:id)
app.get("/solicitudes-proveedor/sugerencias", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const producto_id = c.req.query("producto_id") || null;
    const texto = c.req.query("texto") || null;
    const sugerencias = await sugerirProveedoresMotor(serviceClient, orgId, { producto_id, texto });
    return c.json({ sugerencias });
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.get("/solicitudes-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const serviceClient = getServiceClient();
    const solicitudes = await listarSolicitudesProveedorMotor(serviceClient, orgId);
    return c.json({ solicitudes });
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();
    const solicitud = await crearSolicitudProveedorMotor(serviceClient, orgId, user?.id || null, body);
    return c.json(solicitud, 201);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.get("/solicitudes-proveedor/:id/comparativo", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();
    const comparativo = await obtenerComparativoSolicitudMotor(serviceClient, orgId, id);
    return c.json(comparativo);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.get("/solicitudes-proveedor/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();
    const solicitud = await obtenerSolicitudProveedorMotor(serviceClient, orgId, id);
    return c.json(solicitud);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.put("/solicitudes-proveedor/:id", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();
    const solicitud = await actualizarSolicitudProveedorMotor(serviceClient, orgId, id, body);
    return c.json(solicitud);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor/:id/cancelar", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();
    const res = await cancelarSolicitudProveedorMotor(serviceClient, orgId, id);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor/:id/invitados", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();
    const res = await agregarInvitadosSolicitudMotor(serviceClient, orgId, id, body?.proveedor_ids);
    return c.json(res, 201);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.delete("/solicitudes-proveedor/:id/invitados/:invId", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const invId = c.req.param("invId");
    const serviceClient = getServiceClient();
    const res = await eliminarInvitadoSolicitudMotor(serviceClient, orgId, id, invId);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor/:id/invitados/:invId/enviada", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const invId = c.req.param("invId");
    const serviceClient = getServiceClient();
    const res = await marcarInvitadoEnviadaMotor(serviceClient, orgId, id, invId);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.put("/solicitudes-proveedor/:id/invitados/:invId/respuesta", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const invId = c.req.param("invId");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();
    const res = await capturarRespuestaInvitadoMotor(serviceClient, orgId, id, invId, body);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor/:id/invitados/:invId/no-cotizo", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const invId = c.req.param("invId");
    const serviceClient = getServiceClient();
    const res = await marcarInvitadoNoCotizoMotor(serviceClient, orgId, id, invId);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.put("/solicitudes-proveedor/:id/ganadores", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const id = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const serviceClient = getServiceClient();
    const res = await guardarGanadoresSolicitudMotor(serviceClient, orgId, id, body?.ganadores);
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

app.post("/solicitudes-proveedor/:id/generar-compras", async (c) => {
  try {
    const supabase = c.get("supabase") as any;
    void supabase;
    const orgId = c.get("organizacionId") as string;
    const user = c.get("user") as any;
    const id = c.req.param("id");
    const serviceClient = getServiceClient();
    const res = await generarComprasDesdeSolicitudMotor(
      serviceClient,
      orgId,
      id,
      user?.id || null,
      registrarEvento,
    );
    return c.json(res);
  } catch (error: any) {
    return responderErrorSolicitud(c, error);
  }
});

export { app };

if (import.meta.main) {
  Deno.serve({ port: 8000, hostname: "0.0.0.0" }, (req) => {
    const url = new URL(req.url);
    const prefix = "/make-server-feea4382";

    if (url.pathname.startsWith(`${prefix}/`)) {
      url.pathname = url.pathname.slice(prefix.length);
      return app.fetch(new Request(url.toString(), req));
    }

    return app.fetch(req);
  });
}

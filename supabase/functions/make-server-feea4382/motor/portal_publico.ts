import { desenvolverMetadata } from "./item_metadata.ts";

const CLAVES_SENSIBLES_GRUPO = /(costo|cost|margen|utilidad|ganancia)/i;

function sanitizarValorGrupo(valor: unknown): string | number | boolean | null | Array<string | number | boolean> | undefined {
  if (valor === null) return null;
  if (typeof valor === "string" || typeof valor === "boolean") return valor;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : undefined;
  if (Array.isArray(valor)) {
    const limpios = valor.filter(
      (v): v is string | number | boolean =>
        typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)),
    );
    return limpios;
  }
  return undefined;
}

export function sanitizarGruposConfiguracion(gruposRaw: unknown): Record<string, unknown> {
  if (!gruposRaw || typeof gruposRaw !== "object" || Array.isArray(gruposRaw)) {
    return {};
  }
  const resultado: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(gruposRaw as Record<string, unknown>)) {
    if (CLAVES_SENSIBLES_GRUPO.test(clave)) continue;
    const limpio = sanitizarValorGrupo(valor);
    if (limpio !== undefined) {
      resultado[clave] = limpio;
    }
  }
  return resultado;
}

export function sanitizarResumenLineas(lineasRaw: unknown): Array<string | { etiqueta: string; valor: string }> {
  if (!Array.isArray(lineasRaw)) return [];
  const salida: Array<string | { etiqueta: string; valor: string }> = [];
  for (const linea of lineasRaw) {
    if (typeof linea === "string") {
      salida.push(linea);
    } else if (linea && typeof linea === "object" && !Array.isArray(linea)) {
      const obj = linea as Record<string, unknown>;
      if (obj.etiqueta !== undefined || obj.valor !== undefined) {
        salida.push({
          etiqueta: obj.etiqueta !== undefined && obj.etiqueta !== null ? String(obj.etiqueta) : "",
          valor: obj.valor !== undefined && obj.valor !== null ? String(obj.valor) : "",
        });
      }
    }
  }
  return salida;
}

export function sanitizarConfiguracionPortal(configRaw: unknown): {
  grupos: Record<string, unknown>;
  resumen_lineas: Array<string | { etiqueta: string; valor: string }>;
} | undefined {
  let cfg: any = configRaw;
  if (typeof cfg === "string") {
    try {
      cfg = JSON.parse(cfg);
    } catch {
      return undefined;
    }
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
    return undefined;
  }
  return {
    grupos: sanitizarGruposConfiguracion(cfg.grupos),
    resumen_lineas: sanitizarResumenLineas(cfg.resumen_lineas),
  };
}

export function sanitizarItemPortal(itemRaw: any) {
  const item = desenvolverMetadata(itemRaw || {});
  const configuracion = sanitizarConfiguracionPortal(item.configuracion);
  return {
    id: item.id ?? null,
    producto_id: item.producto_id ?? null,
    posicion: item.posicion ?? null,
    cantidad: item.cantidad ?? 0,
    unidad: item.unidad ?? "",
    descripcion: item.descripcion ?? "",
    precio_unitario: item.precio_unitario ?? 0,
    total_item: item.total_item ?? 0,
    iva_item: item.iva_item ?? 0,
    numero_proyecto: item.numero_proyecto ?? null,
    incluir_setup: item.incluir_setup ?? null,
    meses_cobrados: item.meses_cobrados ?? null,
    asientos_extra: item.asientos_extra ?? null,
    ...(configuracion ? { configuracion } : {}),
  };
}

export function sanitizarClientePortal(clienteRaw: any) {
  if (!clienteRaw || typeof clienteRaw !== "object") return null;
  return {
    nombre_razon_social: clienteRaw.nombre_razon_social ?? "",
    nombre_contacto: clienteRaw.nombre_contacto ?? null,
    correo: clienteRaw.correo ?? null,
    telefono: clienteRaw.telefono ?? null,
    ciudad: clienteRaw.ciudad ?? null,
    estado: clienteRaw.estado ?? null,
  };
}

export function sanitizarServicioPortal(servicioRaw: any) {
  if (!servicioRaw || typeof servicioRaw !== "object" || Array.isArray(servicioRaw)) {
    return undefined;
  }
  const out: Record<string, unknown> = {};
  if (servicioRaw.modo !== undefined) out.modo = servicioRaw.modo;
  if (servicioRaw.periodo !== undefined) out.periodo = servicioRaw.periodo;
  if (servicioRaw.min_meses !== undefined) out.min_meses = servicioRaw.min_meses;
  if (servicioRaw.setup_precio !== undefined) out.setup_precio = servicioRaw.setup_precio;
  if (servicioRaw.recur_precio !== undefined) out.recur_precio = servicioRaw.recur_precio;
  if (servicioRaw.por_asiento !== undefined) out.por_asiento = servicioRaw.por_asiento;
  if (servicioRaw.precio_por_asiento !== undefined) out.precio_por_asiento = servicioRaw.precio_por_asiento;
  if (servicioRaw.asientos_incluidos !== undefined) out.asientos_incluidos = servicioRaw.asientos_incluidos;
  return out;
}

export function sanitizarProductoPortal(productoRaw: any) {
  const servicio = sanitizarServicioPortal(productoRaw?.servicio);
  const out: Record<string, unknown> = {
    id: productoRaw?.id ?? null,
    nombre: productoRaw?.nombre ?? "",
    tipo: productoRaw?.tipo ?? null,
  };
  if (productoRaw?.descripcion !== undefined && productoRaw?.descripcion !== null) {
    out.descripcion = productoRaw.descripcion;
  }
  if (servicio !== undefined) {
    out.servicio = servicio;
  }
  return out;
}

export function sanitizarAjustesPortal(ajustesRaw: any) {
  const src = ajustesRaw && typeof ajustesRaw === "object" ? ajustesRaw : {};
  const out: Record<string, unknown> = {
    nombre_empresa: src.nombre_empresa ?? null,
    tagline: src.tagline ?? null,
    direccion: src.direccion ?? null,
    telefono: src.telefono ?? null,
    email: src.email ?? null,
    sitio_web: src.sitio_web ?? null,
    logo_url: src.logo_url ?? null,
    cuenta_bancaria: src.cuenta_bancaria ?? null,
    iva_por_defecto: src.iva_por_defecto ?? null,
  };
  if (src.logo !== undefined) out.logo = src.logo;
  if (src.logo_claro !== undefined) out.logo_claro = src.logo_claro;
  if (src.logo_mostrar_nombre !== undefined) out.logo_mostrar_nombre = src.logo_mostrar_nombre;
  return out;
}

export function construirRespuestaPortalPublico(
  cotizacionRaw: any,
  ajustesRaw: any,
  productosRaw: any[],
) {
  const itemsRaw = Array.isArray(cotizacionRaw?.items) ? cotizacionRaw.items : [];
  const items = itemsRaw.map((item: any) => sanitizarItemPortal(item));

  const productoIdsUsados = new Set<string>(
    items
      .map((item) => item.producto_id)
      .filter((id): id is string => typeof id === "string" && id.trim().length > 0),
  );

  const productos = (Array.isArray(productosRaw) ? productosRaw : [])
    .filter((p) => p && typeof p.id === "string" && productoIdsUsados.has(p.id))
    .map((p) => sanitizarProductoPortal(p));

  return {
    folio: cotizacionRaw?.folio ?? null,
    fecha: cotizacionRaw?.fecha ?? null,
    estado: cotizacionRaw?.estado ?? null,
    validez_dias: cotizacionRaw?.validez_dias ?? null,
    descripcion: cotizacionRaw?.descripcion ?? null,
    nota: cotizacionRaw?.nota ?? null,
    con_factura: cotizacionRaw?.con_factura ?? true,
    subtotal: cotizacionRaw?.subtotal ?? 0,
    iva: cotizacionRaw?.iva ?? 0,
    total: cotizacionRaw?.total ?? 0,
    token_expira_en: cotizacionRaw?.token_expira_en ?? null,
    cliente: sanitizarClientePortal(cotizacionRaw?.cliente),
    items,
    ajustes: sanitizarAjustesPortal(ajustesRaw),
    productos,
  };
}

const PREFIJO_FUNCION = "/make-server-feea4382";
const REGEX_PORTAL_GET = /^\/portal\/[^/]+$/;
const REGEX_PORTAL_ACCION_POST = /^\/portal\/[^/]+\/(aprobar|rechazar|solicitar-cambios)$/;

/**
 * Exime únicamente `/health` y las 4 rutas públicas exactas del portal
 * (con o sin prefijo `/make-server-feea4382`), comparando ruta completa y método HTTP.
 */
export function esRutaPublicaPortalOHealth(method: string, pathname: string): boolean {
  const m = (method || "").toUpperCase();
  const ruta = pathname.startsWith(`${PREFIJO_FUNCION}/`)
    ? pathname.slice(PREFIJO_FUNCION.length)
    : pathname;

  if (m === "GET" && ruta === "/health") return true;
  if (m === "GET" && REGEX_PORTAL_GET.test(ruta)) return true;
  if (m === "POST" && REGEX_PORTAL_ACCION_POST.test(ruta)) return true;
  return false;
}

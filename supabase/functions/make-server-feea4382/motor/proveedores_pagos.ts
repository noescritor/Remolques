/**
 * Motor de Proveedores y Pagos por Compras (Bloque Proveedores y CxP):
 * - Proveedores: listado paginado >1000, filtro solo_activos, CRUD con filtro organizacion_id,
 *   404 si no existe/no afecta filas, 409 con conteo de facturas y estados de cuenta al borrar,
 *   desactivar/reactivar (activo = false/true).
 * - Pagos por compras (pagos_proveedor): filtro directo en SQL por organizacion_id (nunca leer
 *   todas las orgs con service_role), inyección server-side de organizacion_id y usuario_id,
 *   validación de monto > 0 y pertenencia de la compra a la organización.
 */

export class ProveedoresPagosError extends Error {
  status: number;
  codigo: string;
  detalles?: Record<string, any>;

  constructor(status: number, codigo: string, message: string, detalles?: Record<string, any>) {
    super(message);
    this.name = "ProveedoresPagosError";
    this.status = status;
    this.codigo = codigo;
    this.detalles = detalles;
  }
}

const CAMPOS_PROVEEDOR_EDITABLES = [
  "nombre",
  "razon_social",
  "rfc",
  "moneda_default",
  "dias_credito",
  "limite_credito",
  "limite_credito_moneda",
  "contacto",
  "telefono",
  "tiempo_entrega_dias",
  "condiciones_pago",
  "notas_credito",
  "activo",
  "es_acero",
] as const;

export async function listarProveedoresMotor(
  supabase: any,
  orgId: string,
  opciones: { solo_activos?: boolean | string; solo_acero?: boolean | string } = {}
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }

  const soloActivos =
    opciones.solo_activos === true ||
    opciones.solo_activos === "1" ||
    opciones.solo_activos === "true";
  const soloAcero =
    opciones.solo_acero === true ||
    opciones.solo_acero === "1" ||
    opciones.solo_acero === "true";

  const acumulado: any[] = [];
  const BATCH = 1000;
  let offset = 0;

  while (true) {
    let q = supabase
      .from("proveedores")
      .select("*")
      .eq("organizacion_id", orgId);

    if (soloActivos) {
      q = q.eq("activo", true);
    }
    if (soloAcero) {
      q = q.eq("es_acero", true);
    }

    q = q.order("created_at", { ascending: false });
    if (typeof q.order === "function") {
      q = q.order("id", { ascending: false });
    }
    if (typeof q.range === "function") {
      q = q.range(offset, offset + BATCH - 1);
    }

    const { data, error } = await q;
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    acumulado.push(...rows);

    if (rows.length < BATCH || typeof q.range !== "function") {
      break;
    }
    offset += BATCH;
  }

  return acumulado;
}

function sanitizarCamposProveedor(raw: Record<string, any>): Record<string, any> {
  const limpio: Record<string, any> = {};
  for (const campo of CAMPOS_PROVEEDOR_EDITABLES) {
    if (campo in raw && raw[campo] !== undefined) {
      limpio[campo] = raw[campo];
    }
  }
  if ("nombre" in limpio) {
    limpio.nombre = String(limpio.nombre || "").trim();
  }
  if ("rfc" in limpio) {
    const r = String(limpio.rfc || "").trim().toUpperCase();
    limpio.rfc = r || null;
  }
  if ("razon_social" in limpio) {
    const rz = String(limpio.razon_social || "").trim();
    limpio.razon_social = rz || null;
  }
  if ("activo" in limpio) {
    limpio.activo = Boolean(limpio.activo);
  }
  if ("es_acero" in limpio) {
    limpio.es_acero = Boolean(limpio.es_acero);
  }
  return limpio;
}

export async function crearProveedorMotor(
  supabase: any,
  orgId: string,
  payload: Record<string, any>
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }
  if (!payload || typeof payload !== "object") {
    throw new ProveedoresPagosError(400, "payload_invalido", "Datos del proveedor inválidos.");
  }

  const limpio = sanitizarCamposProveedor(payload);
  if (!limpio.nombre) {
    throw new ProveedoresPagosError(400, "nombre_requerido", "El nombre del proveedor es obligatorio.");
  }
  if (limpio.activo === undefined) {
    limpio.activo = true;
  }

  const { data, error } = await supabase
    .from("proveedores")
    .insert({ ...limpio, organizacion_id: orgId })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new ProveedoresPagosError(409, "proveedor_duplicado", "Ya existe un proveedor con esos datos.");
    }
    if (error.code === "23514") {
      throw new ProveedoresPagosError(400, "validacion_proveedor", "Alguno de los valores de crédito o moneda no es válido.");
    }
    throw error;
  }

  return data;
}

export async function actualizarProveedorMotor(
  supabase: any,
  orgId: string,
  id: string,
  payload: Record<string, any>
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }
  if (!id) {
    throw new ProveedoresPagosError(400, "id_requerido", "ID de proveedor requerido.");
  }
  if (!payload || typeof payload !== "object") {
    throw new ProveedoresPagosError(400, "payload_invalido", "Datos de actualización inválidos.");
  }

  const limpio = sanitizarCamposProveedor(payload);
  if ("nombre" in limpio && !limpio.nombre) {
    throw new ProveedoresPagosError(400, "nombre_requerido", "El nombre del proveedor no puede estar vacío.");
  }
  if (Object.keys(limpio).length === 0) {
    throw new ProveedoresPagosError(400, "sin_cambios", "No se proporcionaron campos válidos para actualizar.");
  }

  const { data, error } = await supabase
    .from("proveedores")
    .update(limpio)
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .select()
    .maybeSingle();

  if (error) {
    if (error.code === "23514") {
      throw new ProveedoresPagosError(400, "validacion_proveedor", "Alguno de los valores de crédito o moneda no es válido.");
    }
    throw error;
  }

  if (!data) {
    throw new ProveedoresPagosError(404, "proveedor_no_encontrado", "Proveedor no encontrado en tu organización.");
  }

  return data;
}

export async function eliminarProveedorMotor(
  supabase: any,
  orgId: string,
  id: string
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }
  if (!id) {
    throw new ProveedoresPagosError(400, "id_requerido", "ID de proveedor requerido.");
  }

  // 1. Verificar existencia dentro de la organización
  const { data: existente, error: errExist } = await supabase
    .from("proveedores")
    .select("id, nombre")
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errExist) throw errExist;
  if (!existente) {
    throw new ProveedoresPagosError(404, "proveedor_no_encontrado", "Proveedor no encontrado en tu organización.");
  }

  // 2. Contar facturas y estados de cuenta asociados
  const { count: facturasCount, error: errFac } = await supabase
    .from("facturas_proveedor")
    .select("id", { count: "exact", head: true })
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", id);
  if (errFac) throw errFac;

  const { count: estadosCount, error: errEdo } = await supabase
    .from("estados_cuenta_proveedor")
    .select("id", { count: "exact", head: true })
    .eq("organizacion_id", orgId)
    .eq("proveedor_id", id);
  if (errEdo) throw errEdo;

  const numFacturas = Number(facturasCount || 0);
  const numEstados = Number(estadosCount || 0);

  if (numFacturas > 0 || numEstados > 0) {
    const partes: string[] = [];
    if (numFacturas > 0) {
      partes.push(`${numFacturas} ${numFacturas === 1 ? "factura" : "facturas"}`);
    }
    if (numEstados > 0) {
      partes.push(`${numEstados} ${numEstados === 1 ? "estado de cuenta" : "estados de cuenta"}`);
    }
    throw new ProveedoresPagosError(
      409,
      "proveedor_con_historial",
      `No se puede eliminar "${existente.nombre}" porque tiene ${partes.join(" y ")} registrados. Puedes desactivarlo para conservar su historial.`,
      { facturas: numFacturas, estados_cuenta: numEstados }
    );
  }

  // 3. Eliminar filtrando estrictamente por organización
  const { data: borrados, error: errDel } = await supabase
    .from("proveedores")
    .delete()
    .eq("id", id)
    .eq("organizacion_id", orgId)
    .select("id");

  if (errDel) {
    if (errDel.code === "23503") {
      throw new ProveedoresPagosError(
        409,
        "proveedor_con_historial",
        `No se puede eliminar "${existente.nombre}" porque tiene facturas o estados de cuenta registrados. Puedes desactivarlo para conservar su historial.`
      );
    }
    throw errDel;
  }

  if (!borrados || borrados.length === 0) {
    throw new ProveedoresPagosError(404, "proveedor_no_encontrado", "Proveedor no encontrado en tu organización.");
  }

  return { success: true };
}

/**
 * Lista pagos por compras filtrando directamente por organizacion_id en la consulta
 * y paginando en lotes de 1000 para superar el límite por defecto de PostgREST.
 */
export async function listarPagosProveedorMotor(
  supabase: any,
  orgId: string
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }

  const acumulado: any[] = [];
  const BATCH = 1000;
  let offset = 0;

  while (true) {
    let q = supabase
      .from("pagos_proveedor")
      .select("*, compra:compras_proveedor(*)")
      .eq("organizacion_id", orgId)
      .order("created_at", { ascending: false });

    if (typeof q.order === "function") {
      q = q.order("id", { ascending: false });
    }
    if (typeof q.range === "function") {
      q = q.range(offset, offset + BATCH - 1);
    }

    const { data, error } = await q;
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    acumulado.push(...rows);

    if (rows.length < BATCH || typeof q.range !== "function") {
      break;
    }
    offset += BATCH;
  }

  return acumulado;
}

/**
 * Registra un pago sobre una compra a proveedor:
 * - Valida compra_id, monto > 0 y metodo_pago
 * - Valida que la compra pertenezca a la organización
 * - Inyecta organizacion_id y usuario_id SIEMPRE desde el servidor (nunca desde el cliente)
 */
export async function crearPagoProveedorMotor(
  supabase: any,
  orgId: string,
  usuarioId: string | null,
  payload: Record<string, any>
) {
  if (!orgId) {
    throw new ProveedoresPagosError(403, "sin_organizacion", "Organización no identificada.");
  }
  if (!payload || typeof payload !== "object") {
    throw new ProveedoresPagosError(400, "payload_invalido", "Datos de pago inválidos.");
  }

  const compraId = String(payload.compra_id || "").trim();
  if (!compraId) {
    throw new ProveedoresPagosError(400, "compra_requerida", "La compra es obligatoria para registrar el pago.");
  }

  const montoNum = Number(payload.monto);
  if (!Number.isFinite(montoNum) || Number.isNaN(montoNum) || montoNum <= 0) {
    throw new ProveedoresPagosError(400, "monto_invalido", "El monto del pago debe ser un número mayor a 0.");
  }
  const monto = Math.round(montoNum * 100) / 100;

  const metodoPago = String(payload.metodo_pago || "").trim();
  if (!metodoPago) {
    throw new ProveedoresPagosError(400, "metodo_requerido", "El método de pago es obligatorio.");
  }

  // Verificar que la compra exista y pertenezca a la organización
  const { data: compra, error: errCompra } = await supabase
    .from("compras_proveedor")
    .select("id, organizacion_id, estado")
    .eq("id", compraId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errCompra) throw errCompra;
  if (!compra || compra.organizacion_id !== orgId) {
    throw new ProveedoresPagosError(404, "compra_no_encontrada", "La compra no existe o no pertenece a tu organización.");
  }
  if (compra.estado === "Cancelada") {
    throw new ProveedoresPagosError(409, "compra_cancelada", "No se puede registrar un pago a una compra cancelada.");
  }

  // Inyectar organizacion_id y usuario_id desde el servidor (nunca confiar en el cliente)
  const insertRow = {
    compra_id: compraId,
    monto,
    metodo_pago: metodoPago,
    fecha_pago: payload.fecha_pago || new Date().toISOString(),
    referencia: payload.referencia ? String(payload.referencia).trim() : null,
    comprobante_url: payload.comprobante_url ? String(payload.comprobante_url).trim() : null,
    notas: payload.notas ? String(payload.notas).trim() : null,
    organizacion_id: orgId,
    usuario_id: usuarioId || null,
  };

  const { data, error } = await supabase
    .from("pagos_proveedor")
    .insert(insertRow)
    .select("*, compra:compras_proveedor(*)")
    .single();

  if (error) {
    if (error.code === "42501") {
      throw new ProveedoresPagosError(403, "sin_permiso", "No tienes permiso para registrar pagos en esta organización.");
    }
    throw error;
  }

  return data;
}

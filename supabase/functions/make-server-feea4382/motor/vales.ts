/**
 * Bloque K2 — Vales de almacén (traspasos, salidas a equipo, apartados y liberaciones).
 *
 * Reglas:
 * - Solo pueden operar vales (registrar / cancelar): admin, propietario y miembros con
 *   area_operativa 'Almacén' o 'Producción' en perfiles_organizacion. Los demás reciben 403.
 * - Todo movimiento de inventario ocurre en una sola transacción dentro de las RPC
 *   `registrar_vale_almacen` y `cancelar_vale_almacen` (que invocan `mover_inventario`).
 * - Errores mapeados a { error, codigo, faltantes? } con status 400/403/404/409/500 sin texto interno.
 */

export interface OtroAlmacenStock {
  almacen_id: string;
  almacen_nombre: string;
  disponible_libre: number;
}

export interface FaltanteLinea {
  producto_id: string;
  producto_nombre: string;
  almacen_id: string;
  almacen_nombre: string;
  disponible: number;
  disponible_libre?: number;
  disponible_apartado?: number;
  pedido: number;
  faltante: number;
  en_otros_almacenes?: OtroAlmacenStock[];
}

export class ValesAlmacenError extends Error {
  status: number;
  codigo: string;
  faltantes?: FaltanteLinea[];

  constructor(status: number, codigo: string, message: string, faltantes?: FaltanteLinea[]) {
    super(message);
    this.name = "ValesAlmacenError";
    this.status = status;
    this.codigo = codigo;
    if (faltantes) this.faltantes = faltantes;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAM_PAGINA = 1000;
const TAM_LOTE_IN = 150;

const ROLES_ADMIN = new Set(["admin", "propietario"]);
const AREAS_VALES = new Set(["almacen", "produccion"]);

function normalizarTexto(s: unknown): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function tienePermisoVales(rol: unknown, areaOperativa: unknown): boolean {
  const r = normalizarTexto(rol);
  if (ROLES_ADMIN.has(r)) return true;
  const a = normalizarTexto(areaOperativa);
  return AREAS_VALES.has(a);
}

/**
 * Exige que el usuario sea admin/propietario o tenga área operativa Almacén o Producción
 * en la organización actual.
 */
export async function exigirPermisoValesAlmacen(
  serviceClient: any,
  orgId: string,
  usuarioId?: string | null,
): Promise<{ rol: string; area_operativa: string | null }> {
  if (!orgId || !usuarioId) {
    throw new ValesAlmacenError(
      403,
      "sin_permiso_vales",
      "No tienes permiso para operar vales de almacén. Requiere rol admin/propietario o área Almacén o Producción.",
    );
  }

  const { data, error } = await serviceClient
    .from("perfiles_organizacion")
    .select("rol, area_operativa")
    .eq("organizacion_id", orgId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (error || !data) {
    throw new ValesAlmacenError(
      403,
      "sin_permiso_vales",
      "No tienes permiso para operar vales de almacén en esta organización.",
    );
  }

  if (!tienePermisoVales(data.rol, data.area_operativa)) {
    throw new ValesAlmacenError(
      403,
      "sin_permiso_vales",
      "Solo personal de Almacén, Producción o administradores pueden registrar o cancelar vales.",
    );
  }

  return {
    rol: String(data.rol || "").trim().toLowerCase(),
    area_operativa: data.area_operativa ? String(data.area_operativa) : null,
  };
}

const MAPA_CODIGOS_VALES: Record<string, number> = {
  sin_permiso_vales: 403,
  existencia_insuficiente: 409,
  vale_ya_cancelado: 409,
  vale_de_despiece: 409,
  almacen_inactivo: 409,
  orden_cancelada: 409,
  stock_actual_protegido: 409,
  vale_no_encontrado: 404,
  almacen_no_encontrado: 404,
  producto_no_encontrado: 404,
  orden_no_encontrada: 404,
  linea_no_encontrada: 404,
  tipo_vale_invalido: 400,
  almacen_origen_requerido: 400,
  almacen_destino_requerido: 400,
  almacenes_iguales: 400,
  destino_no_aplica: 400,
  orden_requerida: 400,
  motivo_ajuste_requerido: 400,
  ajuste_no_permitido: 400,
  lineas_requeridas: 400,
  producto_requerido: 400,
  cantidad_invalida: 400,
  motivo_requerido: 400,
  almacen_invalido: 400,
  orden_invalida: 400,
  despiece_linea_invalida: 400,
  vale_invalido: 400,
  org_requerida: 400,
};

export function extraerFaltantesDeDetalle(details: unknown): FaltanteLinea[] | undefined {
  if (!details) return undefined;
  try {
    const parsed = typeof details === "string" ? JSON.parse(details) : details;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((f: any) => ({
        producto_id: String(f.producto_id || ""),
        producto_nombre: String(f.producto_nombre || f.producto_id || ""),
        almacen_id: String(f.almacen_id || ""),
        almacen_nombre: String(f.almacen_nombre || ""),
        disponible: Number(f.disponible ?? 0),
        disponible_libre: f.disponible_libre != null ? Number(f.disponible_libre) : undefined,
        disponible_apartado: f.disponible_apartado != null ? Number(f.disponible_apartado) : undefined,
        pedido: Number(f.pedido ?? 0),
        faltante: Number(f.faltante ?? 0),
        en_otros_almacenes: Array.isArray(f.en_otros_almacenes)
          ? f.en_otros_almacenes.map((o: any) => ({
            almacen_id: String(o.almacen_id || ""),
            almacen_nombre: String(o.almacen_nombre || ""),
            disponible_libre: Number(o.disponible_libre ?? 0),
          }))
          : [],
      }));
    }
  } catch {
    // No es JSON estructurado
  }
  return undefined;
}

export function mapearErrorVales(err: unknown): {
  status: number;
  codigo: string;
  message: string;
  faltantes?: FaltanteLinea[];
} {
  if (err instanceof ValesAlmacenError) {
    return {
      status: err.status,
      codigo: err.codigo,
      message: err.message,
      ...(err.faltantes ? { faltantes: err.faltantes } : {}),
    };
  }
  const msg = String((err as any)?.message || "");
  const details = (err as any)?.details;
  const m = /^([a-z0-9_]+):\s*(.+)$/i.exec(msg.trim());
  if (m) {
    const codigo = m[1].toLowerCase();
    const status = MAPA_CODIGOS_VALES[codigo];
    if (status) {
      const faltantes = codigo === "existencia_insuficiente"
        ? extraerFaltantesDeDetalle(details)
        : undefined;
      return {
        status,
        codigo,
        message: m[2].trim(),
        ...(faltantes ? { faltantes } : {}),
      };
    }
  }
  console.error("[vales] Error inesperado:", err);
  return {
    status: 500,
    codigo: "error_interno",
    message: "Error interno al procesar el vale de almacén. Intenta de nuevo o avisa a soporte.",
  };
}

async function traerTodo<T>(
  armar: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: any }>,
): Promise<T[]> {
  const todo: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await armar(desde, desde + TAM_PAGINA - 1);
    if (error) throw error;
    const filas = data || [];
    todo.push(...filas);
    if (filas.length < TAM_PAGINA) break;
  }
  return todo;
}

function lotes<T>(items: T[], tam = TAM_LOTE_IN): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += tam) out.push(items.slice(i, i + tam));
  return out;
}

async function resolverNombresUsuarios(serviceClient: any, userIds: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const unicos = new Set(userIds.filter(Boolean));
  if (unicos.size === 0) return mapa;
  if (typeof serviceClient?.auth?.admin?.listUsers !== "function") return mapa;

  try {
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await serviceClient.auth.admin.listUsers({ page, perPage: 1000 });
      if (error || !data?.users?.length) break;
      for (const u of data.users) {
        if (unicos.has(u.id)) {
          const nombre = String(u.user_metadata?.nombre || u.user_metadata?.full_name || u.email || u.id).trim();
          mapa.set(u.id, nombre);
        }
      }
      if (mapa.size >= unicos.size || data.users.length < 1000) break;
    }
  } catch {
    // Fallback silencioso a IDs si auth.admin no está disponible
  }
  return mapa;
}

export interface FiltrosVales {
  tipo?: string | null;
  estado?: string | null;
  orden_trabajo_id?: string | null;
  almacen_id?: string | null;
}

export async function listarValesAlmacenMotor(
  serviceClient: any,
  orgId: string,
  filtros: FiltrosVales = {},
) {
  const tipo = filtros.tipo ? String(filtros.tipo).trim().toLowerCase() : null;
  const estado = filtros.estado ? String(filtros.estado).trim().toLowerCase() : null;
  const ordenId = filtros.orden_trabajo_id ? String(filtros.orden_trabajo_id).trim() : null;
  const almacenId = filtros.almacen_id ? String(filtros.almacen_id).trim() : null;

  if (ordenId && !UUID_RE.test(ordenId)) {
    throw new ValesAlmacenError(400, "orden_invalida", "Identificador de equipo inválido.");
  }
  if (almacenId && !UUID_RE.test(almacenId)) {
    throw new ValesAlmacenError(400, "almacen_invalido", "Identificador de almacén inválido.");
  }

  const vales = await traerTodo<any>((d, h) => {
    let q = serviceClient
      .from("vales_almacen")
      .select(
        "id, organizacion_id, folio, tipo, almacen_origen_id, almacen_destino_id, orden_trabajo_id, estado, solicitado_por_texto, entregado_por, entregado_at, cancelado_por, cancelado_at, motivo_cancelacion, motivo_ajuste, notas, created_at",
      )
      .eq("organizacion_id", orgId);

    if (tipo && ["traspaso", "salida", "apartar", "liberar"].includes(tipo)) {
      q = q.eq("tipo", tipo);
    }
    if (estado && ["entregado", "cancelado"].includes(estado)) {
      q = q.eq("estado", estado);
    }
    if (ordenId) {
      q = q.eq("orden_trabajo_id", ordenId);
    }
    if (almacenId) {
      q = q.or(`almacen_origen_id.eq.${almacenId},almacen_destino_id.eq.${almacenId}`);
    }

    return q
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(d, h);
  });

  if (vales.length === 0) {
    return { vales: [] };
  }

  const valeIds = vales.map((v) => String(v.id));
  const lineasTodas: any[] = [];
  for (const lote of lotes(valeIds)) {
    const parte = await traerTodo<any>((d, h) =>
      serviceClient
        .from("vales_almacen_lineas")
        .select(
          "id, vale_id, producto_id, cantidad, despiece_linea_id, ajuste_faltante, cantidad_de_apartado, cantidad_de_libre",
        )
        .eq("organizacion_id", orgId)
        .in("vale_id", lote)
        .order("id", { ascending: true })
        .range(d, h),
    );
    lineasTodas.push(...parte);
  }

  const almIds = Array.from(
    new Set(
      vales.flatMap((v) => [v.almacen_origen_id, v.almacen_destino_id]).filter(Boolean).map(String),
    ),
  );
  const ordIds = Array.from(new Set(vales.map((v) => v.orden_trabajo_id).filter(Boolean).map(String)));
  const prodIds = Array.from(new Set(lineasTodas.map((l) => l.producto_id).filter(Boolean).map(String)));
  const usrIds = Array.from(
    new Set(vales.flatMap((v) => [v.entregado_por, v.cancelado_por]).filter(Boolean).map(String)),
  );

  const [almacenesList, ordenesList, productosList, nombresUsuarios] = await Promise.all([
    almIds.length > 0
      ? traerTodo<any>((d, h) =>
        serviceClient
          .from("almacenes")
          .select("id, nombre, tipo")
          .eq("organizacion_id", orgId)
          .in("id", almIds)
          .order("id", { ascending: true })
          .range(d, h),
      )
      : Promise.resolve([]),
    ordIds.length > 0
      ? (async () => {
        const acc: any[] = [];
        for (const lote of lotes(ordIds)) {
          const { data, error } = await serviceClient
            .from("ordenes_trabajo")
            .select("id, nomenclatura_id, etiqueta, modelo")
            .eq("organizacion_id", orgId)
            .in("id", lote);
          if (error) throw error;
          acc.push(...(data || []));
        }
        return acc;
      })()
      : Promise.resolve([]),
    prodIds.length > 0
      ? (async () => {
        const acc: any[] = [];
        for (const lote of lotes(prodIds)) {
          const { data, error } = await serviceClient
            .from("productos")
            .select("id, nombre, unidad")
            .eq("organizacion_id", orgId)
            .in("id", lote);
          if (error) throw error;
          acc.push(...(data || []));
        }
        return acc;
      })()
      : Promise.resolve([]),
    resolverNombresUsuarios(serviceClient, usrIds),
  ]);

  const almMap = new Map(almacenesList.map((a) => [String(a.id), a]));
  const ordMap = new Map(ordenesList.map((o) => [String(o.id), o]));
  const prodMap = new Map(productosList.map((p) => [String(p.id), p]));

  const lineasPorVale = new Map<string, any[]>();
  for (const l of lineasTodas) {
    const vid = String(l.vale_id);
    const prod = prodMap.get(String(l.producto_id));
    const arr = lineasPorVale.get(vid) || [];
    arr.push({
      id: String(l.id),
      producto_id: String(l.producto_id),
      producto_nombre: prod?.nombre || String(l.producto_id),
      producto_unidad: prod?.unidad || "PZA",
      cantidad: Number(l.cantidad || 0),
      despiece_linea_id: l.despiece_linea_id ? String(l.despiece_linea_id) : null,
      ajuste_faltante: Number(l.ajuste_faltante || 0),
      cantidad_de_apartado: Number(l.cantidad_de_apartado || 0),
      cantidad_de_libre: Number(l.cantidad_de_libre || 0),
    });
    lineasPorVale.set(vid, arr);
  }

  const resultado = vales.map((v) => {
    const orig = almMap.get(String(v.almacen_origen_id));
    const dest = v.almacen_destino_id ? almMap.get(String(v.almacen_destino_id)) : null;
    const ord = v.orden_trabajo_id ? ordMap.get(String(v.orden_trabajo_id)) : null;
    return {
      id: String(v.id),
      folio: String(v.folio),
      tipo: String(v.tipo),
      estado: String(v.estado),
      almacen_origen_id: String(v.almacen_origen_id),
      almacen_origen_nombre: orig?.nombre || "Almacén",
      almacen_destino_id: v.almacen_destino_id ? String(v.almacen_destino_id) : null,
      almacen_destino_nombre: dest?.nombre || null,
      orden_trabajo_id: v.orden_trabajo_id ? String(v.orden_trabajo_id) : null,
      equipo_etiqueta: ord?.etiqueta || ord?.nomenclatura_id || ord?.modelo || null,
      equipo_nomenclatura: ord?.nomenclatura_id || null,
      solicitado_por_texto: v.solicitado_por_texto || null,
      entregado_por: v.entregado_por ? String(v.entregado_por) : null,
      entregado_por_nombre: v.entregado_por ? (nombresUsuarios.get(String(v.entregado_por)) || null) : null,
      entregado_at: v.entregado_at,
      cancelado_por: v.cancelado_por ? String(v.cancelado_por) : null,
      cancelado_por_nombre: v.cancelado_por ? (nombresUsuarios.get(String(v.cancelado_por)) || null) : null,
      cancelado_at: v.cancelado_at || null,
      motivo_cancelacion: v.motivo_cancelacion || null,
      motivo_ajuste: v.motivo_ajuste || null,
      notas: v.notas || null,
      created_at: v.created_at,
      lineas: lineasPorVale.get(String(v.id)) || [],
    };
  });

  return { vales: resultado };
}

export async function registrarValeAlmacenMotor(
  serviceClient: any,
  orgId: string,
  userId: string | null,
  payload: Record<string, unknown>,
) {
  await exigirPermisoValesAlmacen(serviceClient, orgId, userId);

  const tipo = String(payload?.tipo || "").trim().toLowerCase();
  if (!["traspaso", "salida", "apartar", "liberar"].includes(tipo)) {
    throw new ValesAlmacenError(400, "tipo_vale_invalido", "Tipo de vale no válido.");
  }

  const origenId = String(payload?.almacen_origen_id || "").trim();
  if (!origenId || !UUID_RE.test(origenId)) {
    throw new ValesAlmacenError(400, "almacen_origen_requerido", "Debes seleccionar un almacén de origen válido.");
  }

  const destinoRaw = payload?.almacen_destino_id ? String(payload.almacen_destino_id).trim() : null;
  if (tipo === "traspaso") {
    if (!destinoRaw || !UUID_RE.test(destinoRaw)) {
      throw new ValesAlmacenError(400, "almacen_destino_requerido", "El traspaso requiere un almacén destino válido.");
    }
    if (destinoRaw === origenId) {
      throw new ValesAlmacenError(400, "almacenes_iguales", "El almacén origen y el almacén destino no pueden ser el mismo.");
    }
  } else if (destinoRaw) {
    throw new ValesAlmacenError(400, "destino_no_aplica", "Solo los vales de traspaso llevan almacén destino.");
  }

  const ordenRaw = payload?.orden_trabajo_id ? String(payload.orden_trabajo_id).trim() : null;
  if (ordenRaw && !UUID_RE.test(ordenRaw)) {
    throw new ValesAlmacenError(400, "orden_invalida", "Identificador de equipo inválido.");
  }
  if (!ordenRaw && ["salida", "apartar", "liberar"].includes(tipo)) {
    throw new ValesAlmacenError(400, "orden_requerida", "Este tipo de vale requiere seleccionar un equipo.");
  }

  const ajustarFaltante = Boolean(payload?.ajustar_faltante);
  const motivoAjuste = payload?.motivo_ajuste ? String(payload.motivo_ajuste).trim() : null;
  if (ajustarFaltante && !motivoAjuste) {
    throw new ValesAlmacenError(400, "motivo_ajuste_requerido", "Debes indicar el motivo del ajuste por faltante.");
  }

  const lineas = Array.isArray(payload?.lineas) ? payload.lineas : [];
  if (lineas.length === 0) {
    throw new ValesAlmacenError(400, "lineas_requeridas", "El vale debe incluir al menos una línea de producto.");
  }

  const lineasLimpias = lineas.map((l: any) => {
    const prodId = String(l?.producto_id || "").trim();
    const cant = Number(l?.cantidad);
    if (!prodId) {
      throw new ValesAlmacenError(400, "producto_requerido", "Todas las líneas deben incluir producto_id.");
    }
    if (!Number.isFinite(cant) || cant <= 0) {
      throw new ValesAlmacenError(400, "cantidad_invalida", "Todas las líneas deben tener una cantidad mayor a cero.");
    }
    return {
      producto_id: prodId,
      cantidad: Math.round((cant + Number.EPSILON) * 10000) / 10000,
      ...(l?.despiece_linea_id ? { despiece_linea_id: String(l.despiece_linea_id).trim() } : {}),
    };
  });

  const valePayload = {
    tipo,
    almacen_origen_id: origenId,
    ...(destinoRaw ? { almacen_destino_id: destinoRaw } : {}),
    ...(ordenRaw ? { orden_trabajo_id: ordenRaw } : {}),
    ajustar_faltante: ajustarFaltante,
    ...(motivoAjuste ? { motivo_ajuste: motivoAjuste } : {}),
    ...(payload?.solicitado_por_texto ? { solicitado_por_texto: String(payload.solicitado_por_texto).trim() } : {}),
    ...(payload?.notas ? { notas: String(payload.notas).trim() } : {}),
    lineas: lineasLimpias,
  };

  const { data, error } = await serviceClient.rpc("registrar_vale_almacen", {
    p_org: orgId,
    p_usuario: userId,
    p_vale: valePayload,
  });

  if (error) {
    const mapped = mapearErrorVales(error);
    throw new ValesAlmacenError(mapped.status, mapped.codigo, mapped.message, mapped.faltantes);
  }

  return data;
}

export async function cancelarValeAlmacenMotor(
  serviceClient: any,
  orgId: string,
  userId: string | null,
  valeId: string,
  motivo: unknown,
) {
  await exigirPermisoValesAlmacen(serviceClient, orgId, userId);

  const idLimpio = String(valeId || "").trim();
  if (!UUID_RE.test(idLimpio)) {
    throw new ValesAlmacenError(400, "vale_invalido", "Identificador de vale inválido.");
  }

  const motivoLimpio = String(motivo || "").trim();
  if (!motivoLimpio) {
    throw new ValesAlmacenError(400, "motivo_requerido", "Debes indicar el motivo de cancelación.");
  }

  const { data, error } = await serviceClient.rpc("cancelar_vale_almacen", {
    p_org: orgId,
    p_usuario: userId,
    p_vale_id: idLimpio,
    p_motivo: motivoLimpio,
  });

  if (error) {
    const mapped = mapearErrorVales(error);
    throw new ValesAlmacenError(mapped.status, mapped.codigo, mapped.message, mapped.faltantes);
  }

  return data;
}

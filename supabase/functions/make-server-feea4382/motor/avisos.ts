import type { SupabaseClient } from "npm:@supabase/supabase-js";
import { exigirAdminOPropietario } from "./cuentas_permisos.ts";

export const AREAS_OPERATIVAS = [
  "Dirección",
  "Cotizaciones",
  "Ventas",
  "Producción",
  "Almacén",
  "Calidad",
  "Cuentas por cobrar",
  "Cobranza",
  "Cuentas por pagar",
  "Personal",
] as const;

export type AreaOperativa = (typeof AREAS_OPERATIVAS)[number];
export const AREA_DESTINO_TODOS = "Todos" as const;
export type AreaDestinoAviso = AreaOperativa | typeof AREA_DESTINO_TODOS;

const SET_AREAS_OPERATIVAS = new Set<string>(AREAS_OPERATIVAS);
const SET_AREAS_DESTINO = new Set<string>([AREA_DESTINO_TODOS, ...AREAS_OPERATIVAS]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * L2: Resuelve el nombre legible del autor de un aviso (manual o automático):
 * primero user_metadata.nombre, luego correo electrónico y por último respaldo.
 */
export function nombreAutor(
  user: {
    email?: string | null;
    user_metadata?: { nombre?: string | null; full_name?: string | null } | null;
  } | null | undefined,
  respaldo: string | null = null,
): string | null {
  const nombre = String(user?.user_metadata?.nombre ?? "").trim();
  if (nombre) return nombre;
  const email = String(user?.email ?? "").trim();
  if (email) return email;
  return respaldo;
}

export class AvisosError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

export function mapearErrorAvisos(err: unknown): AvisosError {
  if (err instanceof AvisosError) return err;
  const anyErr = err as { status?: number; codigo?: string; code?: string; message?: string };
  if (typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 600) {
    return new AvisosError(anyErr.status, anyErr.codigo || "error_avisos", anyErr.message || "Error en avisos");
  }
  const msg = String(anyErr?.message || err || "Error interno en avisos");
  const pgCode = String(anyErr?.code || "");

  if (msg.includes("permiso_denegado") || msg.includes("Solo administradores")) {
    return new AvisosError(403, "permiso_denegado", "Solo administradores o propietarios pueden asignar el área de un miembro.");
  }
  if (msg.includes("sin_acceso_org")) {
    return new AvisosError(403, "sin_acceso_org", "No tienes acceso a esta organización.");
  }
  if (msg.includes("aviso_otra_area")) {
    return new AvisosError(403, "aviso_otra_area", "El aviso no corresponde a tu área.");
  }
  if (msg.includes("miembro_no_encontrado") || msg.includes("aviso_no_encontrado")) {
    return new AvisosError(404, msg.split(":")[0]?.trim() || "no_encontrado", msg);
  }
  if (
    msg.includes("orden_trabajo_otra_org") ||
    msg.includes("proyecto_otra_org") ||
    msg.includes("aviso_otra_org")
  ) {
    return new AvisosError(404, msg.split(":")[0]?.trim() || "no_encontrado", msg);
  }
  if (
    msg.includes("parametro_invalido") ||
    msg.includes("org_requerida") ||
    pgCode === "22P02" ||
    pgCode === "23514"
  ) {
    return new AvisosError(400, "parametro_invalido", "Los datos enviados no son válidos.");
  }
  return new AvisosError(500, "error_interno", msg);
}

export function esAreaOperativaValida(valor: unknown): valor is AreaOperativa {
  return typeof valor === "string" && SET_AREAS_OPERATIVAS.has(valor);
}

export function normalizarAreasDestino(raw: unknown): AreaDestinoAviso[] {
  const lista = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const limpias: AreaDestinoAviso[] = [];
  const vistas = new Set<string>();

  for (const item of lista) {
    const s = String(item ?? "").trim();
    if (!s) continue;
    if (!SET_AREAS_DESTINO.has(s)) {
      throw new AvisosError(400, "area_invalida", `Área de destino no válida: "${s}".`);
    }
    if (s === AREA_DESTINO_TODOS) {
      return [AREA_DESTINO_TODOS];
    }
    if (!vistas.has(s)) {
      vistas.add(s);
      limpias.push(s as AreaDestinoAviso);
    }
  }

  if (limpias.length === 0) {
    throw new AvisosError(400, "areas_requeridas", "Selecciona al menos un área de destino o 'Todos'.");
  }
  return limpias;
}

export async function actualizarAreaMiembroMotor(
  serviceClient: SupabaseClient,
  params: {
    orgId: string;
    actorId: string;
    usuarioId: string;
    areaOperativa: string | null;
  },
) {
  const { orgId, actorId, usuarioId } = params;
  if (!UUID_RE.test(String(usuarioId || ""))) {
    throw new AvisosError(400, "usuario_invalido", "Identificador de usuario no válido.");
  }

  const rawArea = params.areaOperativa === null || params.areaOperativa === undefined
    ? null
    : String(params.areaOperativa).trim() || null;

  if (rawArea !== null && !SET_AREAS_OPERATIVAS.has(rawArea)) {
    throw new AvisosError(400, "area_invalida", `El área "${rawArea}" no pertenece al catálogo oficial.`);
  }

  // Solo admin o propietario puede cambiar el área de un miembro
  await exigirAdminOPropietario(serviceClient as any, orgId, actorId);

  const { data, error } = await serviceClient.rpc("actualizar_area_miembro", {
    p_org: orgId,
    p_actor_id: actorId,
    p_usuario_id: usuarioId,
    p_area_operativa: rawArea,
  });

  if (error) throw mapearErrorAvisos(error);
  return { ok: true, miembro: data };
}

export async function contarAvisosNoLeidosMotor(
  serviceClient: SupabaseClient,
  params: {
    orgId: string;
    usuarioId: string;
  },
): Promise<{ no_leidos: number }> {
  const { orgId, usuarioId } = params;
  const { data, error } = await serviceClient.rpc("contar_avisos_no_leidos", {
    p_org: orgId,
    p_usuario_id: usuarioId,
  });
  if (error) throw mapearErrorAvisos(error);
  return { no_leidos: Number(data ?? 0) };
}

export async function listarAvisosMotor(
  serviceClient: SupabaseClient,
  params: {
    orgId: string;
    usuarioId: string;
    limite?: number;
    soloNoLeidos?: boolean;
  },
) {
  const { orgId, usuarioId, soloNoLeidos = false } = params;
  const limite = Math.min(100, Math.max(1, Number(params.limite || 50)));

  const { data: perfil, error: errPerfil } = await serviceClient
    .from("perfiles_organizacion")
    .select("rol, area_operativa")
    .eq("organizacion_id", orgId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (errPerfil) throw mapearErrorAvisos(errPerfil);
  if (!perfil) {
    throw new AvisosError(403, "sin_acceso_org", "No perteneces a esta organización.");
  }

  const rolNorm = String(perfil.rol || "").trim().toLowerCase();
  const esAdmin = rolNorm === "propietario" || rolNorm === "admin";
  const areaUsuario: string | null = perfil.area_operativa ?? null;

  const aplicarFiltroArea = (q: any) => {
    if (!esAdmin) {
      if (areaUsuario) {
        return q.in("area_destino", [AREA_DESTINO_TODOS, areaUsuario]);
      }
      return q.eq("area_destino", AREA_DESTINO_TODOS);
    }
    return q;
  };

  let lista: Array<Record<string, unknown>> = [];
  let lecturasMap = new Map<string, string>();

  if (soloNoLeidos) {
    // L1: filtrar avisos leídos ANTES del límite para no devolver vacío si los N más recientes ya fueron leídos
    const leidosIds: string[] = [];
    const batchSize = 1000;
    let offsetLec = 0;
    while (true) {
      const { data: lecRows, error: errLec } = await serviceClient
        .from("avisos_lecturas")
        .select("aviso_id")
        .eq("organizacion_id", orgId)
        .eq("usuario_id", usuarioId)
        .order("aviso_id", { ascending: true })
        .range(offsetLec, offsetLec + batchSize - 1);
      if (errLec) throw mapearErrorAvisos(errLec);
      const batch = (lecRows || []) as Array<Record<string, unknown>>;
      for (const r of batch) leidosIds.push(String(r.aviso_id));
      if (batch.length < batchSize) break;
      offsetLec += batchSize;
    }

    const leidosSet = new Set(leidosIds);
    if (leidosIds.length <= 200) {
      let query = serviceClient
        .from("avisos_area")
        .select("id, organizacion_id, autor_id, autor_nombre, tipo, evento_codigo, area_destino, orden_trabajo_id, proyecto_id, titulo, mensaje, created_at")
        .eq("organizacion_id", orgId);
      query = aplicarFiltroArea(query);
      if (leidosIds.length > 0) {
        query = query.not("id", "in", `(${leidosIds.join(",")})`);
      }
      query = query.order("created_at", { ascending: false }).limit(limite);
      const { data: rows, error: errRows } = await query;
      if (errRows) throw mapearErrorAvisos(errRows);
      lista = ((rows || []) as Array<Record<string, unknown>>).filter((r) => !leidosSet.has(String(r.id)));
    } else {
      // Con >200 lecturas, paginamos en bloques sin exceder el largo de URL de PostgREST
      const pageSize = Math.max(limite, 100);
      let offsetAv = 0;
      while (lista.length < limite) {
        let query = serviceClient
          .from("avisos_area")
          .select("id, organizacion_id, autor_id, autor_nombre, tipo, evento_codigo, area_destino, orden_trabajo_id, proyecto_id, titulo, mensaje, created_at")
          .eq("organizacion_id", orgId);
        query = aplicarFiltroArea(query);
        query = query.order("created_at", { ascending: false }).range(offsetAv, offsetAv + pageSize - 1);
        const { data: rows, error: errRows } = await query;
        if (errRows) throw mapearErrorAvisos(errRows);
        const batch = (rows || []) as Array<Record<string, unknown>>;
        for (const r of batch) {
          if (!leidosSet.has(String(r.id))) {
            lista.push(r);
            if (lista.length >= limite) break;
          }
        }
        if (batch.length < pageSize) break;
        offsetAv += pageSize;
      }
    }
  } else {
    let query = serviceClient
      .from("avisos_area")
      .select("id, organizacion_id, autor_id, autor_nombre, tipo, evento_codigo, area_destino, orden_trabajo_id, proyecto_id, titulo, mensaje, created_at")
      .eq("organizacion_id", orgId);
    query = aplicarFiltroArea(query);
    query = query.order("created_at", { ascending: false }).limit(limite);

    const { data: rows, error: errRows } = await query;
    if (errRows) throw mapearErrorAvisos(errRows);
    lista = (rows || []) as Array<Record<string, unknown>>;
  }

  if (lista.length === 0) {
    return {
      avisos: [],
      no_leidos: 0,
      area_usuario: areaUsuario,
      rol_usuario: perfil.rol,
    };
  }

  const avisoIds = lista.map((r) => String(r.id));
  const ordenIds = Array.from(new Set(lista.map((r) => r.orden_trabajo_id).filter(Boolean).map(String)));
  const proyIds = Array.from(new Set(lista.map((r) => r.proyecto_id).filter(Boolean).map(String)));

  const [lecturasRes, ordenesRes, proysRes] = await Promise.all([
    soloNoLeidos
      ? Promise.resolve({ data: [], error: null })
      : serviceClient
          .from("avisos_lecturas")
          .select("aviso_id, leido_at")
          .eq("organizacion_id", orgId)
          .eq("usuario_id", usuarioId)
          .in("aviso_id", avisoIds),
    ordenIds.length > 0
      ? serviceClient
          .from("ordenes_trabajo")
          .select("id, nomenclatura_id, etiqueta, modelo, proyecto_id")
          .eq("organizacion_id", orgId)
          .in("id", ordenIds)
      : Promise.resolve({ data: [], error: null }),
    proyIds.length > 0
      ? serviceClient
          .from("proyectos_pedido")
          .select("id, folio, nombre")
          .eq("organizacion_id", orgId)
          .in("id", proyIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (lecturasRes.error) throw mapearErrorAvisos(lecturasRes.error);

  lecturasMap = new Map<string, string>(
    ((lecturasRes.data || []) as Array<Record<string, unknown>>).map((l) => [String(l.aviso_id), String(l.leido_at)]),
  );
  const ordenesMap = new Map<string, Record<string, unknown>>(
    ((ordenesRes.data || []) as Array<Record<string, unknown>>).map((o) => [String(o.id), o]),
  );
  const proysMap = new Map<string, Record<string, unknown>>(
    ((proysRes.data || []) as Array<Record<string, unknown>>).map((p) => [String(p.id), p]),
  );

  let noLeidos = 0;
  const enriquecidos = lista.map((a) => {
    const id = String(a.id);
    const leidoAt = lecturasMap.get(id) || null;
    const leido = Boolean(leidoAt);
    if (!leido) noLeidos++;

    const ord = a.orden_trabajo_id ? ordenesMap.get(String(a.orden_trabajo_id)) : null;
    const proy = a.proyecto_id ? proysMap.get(String(a.proyecto_id)) : null;

    return {
      ...a,
      leido,
      leido_at: leidoAt,
      orden_nomenclatura: ord ? String(ord.nomenclatura_id || "") : null,
      orden_etiqueta: ord ? (ord.etiqueta ? String(ord.etiqueta) : null) : null,
      orden_modelo: ord ? (ord.modelo ? String(ord.modelo) : null) : null,
      proyecto_folio: proy ? (proy.folio ? String(proy.folio) : null) : null,
      proyecto_nombre: proy ? (proy.nombre ? String(proy.nombre) : null) : null,
    };
  });

  return {
    avisos: soloNoLeidos ? enriquecidos.filter((a) => !a.leido) : enriquecidos,
    no_leidos: noLeidos,
    area_usuario: areaUsuario,
    rol_usuario: perfil.rol,
  };
}

export async function crearAvisoManualMotor(
  serviceClient: SupabaseClient,
  params: {
    orgId: string;
    autorId: string;
    autorNombre: string | null;
    areasDestino: unknown;
    mensaje: unknown;
    titulo?: unknown;
    ordenTrabajoId?: unknown;
    proyectoId?: unknown;
  },
) {
  const { orgId, autorId, autorNombre } = params;
  const areas = normalizarAreasDestino(params.areasDestino);

  const mensaje = String(params.mensaje ?? "").trim();
  if (!mensaje) {
    throw new AvisosError(400, "mensaje_requerido", "Escribe el mensaje del aviso.");
  }
  if (mensaje.length > 500) {
    throw new AvisosError(400, "mensaje_muy_largo", "El mensaje no puede exceder 500 caracteres.");
  }

  let ordenTrabajoId: string | null = null;
  let proyectoId: string | null = null;
  let etiquetaEquipo = "";

  if (params.ordenTrabajoId !== undefined && params.ordenTrabajoId !== null && String(params.ordenTrabajoId).trim() !== "") {
    const oid = String(params.ordenTrabajoId).trim();
    if (!UUID_RE.test(oid)) {
      throw new AvisosError(400, "orden_invalida", "El identificador del equipo no es válido.");
    }
    const { data: orden, error: errOrd } = await serviceClient
      .from("ordenes_trabajo")
      .select("id, nomenclatura_id, etiqueta, proyecto_id")
      .eq("id", oid)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errOrd) throw mapearErrorAvisos(errOrd);
    if (!orden) {
      throw new AvisosError(404, "orden_no_encontrada", "El equipo seleccionado no existe en esta organización.");
    }
    ordenTrabajoId = String(orden.id);
    if (orden.proyecto_id) proyectoId = String(orden.proyecto_id);
    etiquetaEquipo = String(orden.nomenclatura_id || orden.etiqueta || "").trim();
  }

  if (params.proyectoId !== undefined && params.proyectoId !== null && String(params.proyectoId).trim() !== "") {
    const pid = String(params.proyectoId).trim();
    if (!UUID_RE.test(pid)) {
      throw new AvisosError(400, "proyecto_invalido", "El identificador del proyecto no es válido.");
    }
    const { data: proy, error: errProy } = await serviceClient
      .from("proyectos_pedido")
      .select("id")
      .eq("id", pid)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errProy) throw mapearErrorAvisos(errProy);
    if (!proy) {
      throw new AvisosError(404, "proyecto_no_encontrado", "El proyecto seleccionado no existe en esta organización.");
    }
    proyectoId = String(proy.id);
  }

  const tituloRaw = String(params.titulo ?? "").trim();
  const tituloFinal = (tituloRaw || (etiquetaEquipo ? `Aviso sobre ${etiquetaEquipo}` : "Aviso manual")).slice(0, 160);

  const avisosCreados: Array<Record<string, unknown>> = [];
  for (const area of areas) {
    const { data, error } = await serviceClient.rpc("crear_aviso_area", {
      p_org: orgId,
      p_autor_id: autorId,
      p_autor_nombre: autorNombre,
      p_tipo: "manual",
      p_area_destino: area,
      p_titulo: tituloFinal,
      p_mensaje: mensaje,
      p_orden_trabajo_id: ordenTrabajoId,
      p_proyecto_id: proyectoId,
      p_evento_codigo: "manual",
      p_clave_dedup: null,
    });
    if (error) throw mapearErrorAvisos(error);
    if (data?.aviso) avisosCreados.push(data.aviso as Record<string, unknown>);
  }

  return {
    ok: true,
    creados: avisosCreados.length,
    avisos: avisosCreados,
  };
}

export async function marcarAvisoLeidoMotor(
  serviceClient: SupabaseClient,
  params: { orgId: string; usuarioId: string; avisoId: string },
) {
  const { orgId, usuarioId, avisoId } = params;
  if (!UUID_RE.test(String(avisoId || ""))) {
    throw new AvisosError(400, "aviso_invalido", "El identificador del aviso no es válido.");
  }
  const { data, error } = await serviceClient.rpc("marcar_aviso_leido", {
    p_org: orgId,
    p_usuario_id: usuarioId,
    p_aviso_id: avisoId,
  });
  if (error) throw mapearErrorAvisos(error);
  return data;
}

export async function marcarTodosAvisosLeidosMotor(
  serviceClient: SupabaseClient,
  params: { orgId: string; usuarioId: string },
) {
  const { orgId, usuarioId } = params;
  const { data, error } = await serviceClient.rpc("marcar_todos_avisos_leidos", {
    p_org: orgId,
    p_usuario_id: usuarioId,
  });
  if (error) throw mapearErrorAvisos(error);
  return data;
}

/**
 * Emite avisos automáticos SIEMPRE fuera de la transacción principal.
 * Cualquier fallo aquí se registra en consola pero NUNCA revierte ni falla la operación principal.
 */
export async function emitirAvisoAutomaticoSeguro(
  serviceClient: SupabaseClient | null | undefined,
  params: {
    orgId: string;
    autorId?: string | null;
    autorNombre?: string | null;
    areasDestino: AreaDestinoAviso[];
    eventoCodigo: string;
    claveDedupBase: string;
    titulo: string;
    mensaje: string;
    ordenTrabajoId?: string | null;
    proyectoId?: string | null;
  },
): Promise<{ ok: boolean; insertados: number; duplicados: number; error?: string }> {
  if (!serviceClient || !params.orgId || !Array.isArray(params.areasDestino) || params.areasDestino.length === 0) {
    return { ok: false, insertados: 0, duplicados: 0, error: "parametros_incompletos" };
  }

  let insertados = 0;
  let duplicados = 0;
  const titulo = String(params.titulo || "Aviso del sistema").trim().slice(0, 160);
  const mensaje = String(params.mensaje || "").trim().slice(0, 500);
  if (!mensaje) {
    return { ok: false, insertados: 0, duplicados: 0, error: "mensaje_vacio" };
  }

  try {
    const areasUnicas = Array.from(new Set(params.areasDestino));
    for (const area of areasUnicas) {
      const claveDedup = `${params.claveDedupBase}:${area}`;
      const { data, error } = await serviceClient.rpc("crear_aviso_area", {
        p_org: params.orgId,
        p_autor_id: params.autorId ?? null,
        p_autor_nombre: params.autorNombre ?? "Sistema",
        p_tipo: "automatico",
        p_area_destino: area,
        p_titulo: titulo,
        p_mensaje: mensaje,
        p_orden_trabajo_id: params.ordenTrabajoId ?? null,
        p_proyecto_id: params.proyectoId ?? null,
        p_evento_codigo: params.eventoCodigo,
        p_clave_dedup: claveDedup,
      });
      if (error) {
        console.error(`[avisos] Error no bloqueante en evento ${params.eventoCodigo} (${area}):`, error.message || error);
        continue;
      }
      if (data?.insertado) insertados++;
      else if (data?.duplicado) duplicados++;
    }
    return { ok: true, insertados, duplicados };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[avisos] Excepción no bloqueante en evento ${params.eventoCodigo}:`, msg);
    return { ok: false, insertados, duplicados, error: msg };
  }
}

export interface EquipoVinculadoResumen {
  id: string;
  nomenclatura_id: string | null;
  etiqueta: string | null;
  proyecto_id: string | null;
}

/**
 * Resuelve equipos realmente ligados a una factura o compra de proveedor.
 * Si no hay vínculo explícito (orden_trabajo_id, cotizacion_id o proyecto_id), devuelve lista vacía
 * sin inventar ningún vínculo.
 */
export async function resolverEquiposVinculadosRecepcion(
  serviceClient: SupabaseClient,
  orgId: string,
  opts: {
    facturaId?: string | null;
    compraId?: string | null;
    ordenTrabajoId?: string | null;
    cotizacionId?: string | null;
    proyectoId?: string | null;
  },
): Promise<{ equipos: EquipoVinculadoResumen[]; folioReferencia: string | null; proyectoId: string | null }> {
  let compraId = opts.compraId ? String(opts.compraId) : null;
  let ordenTrabajoId = opts.ordenTrabajoId ? String(opts.ordenTrabajoId) : null;
  let cotizacionId = opts.cotizacionId ? String(opts.cotizacionId) : null;
  let proyectoId = opts.proyectoId ? String(opts.proyectoId) : null;
  let folioReferencia: string | null = null;

  if (opts.facturaId) {
    const { data: fac } = await serviceClient
      .from("facturas_proveedor")
      .select("id, folio, compra_id, proyecto_id")
      .eq("id", opts.facturaId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (fac) {
      folioReferencia = fac.folio ? String(fac.folio) : null;
      if (!compraId && fac.compra_id) compraId = String(fac.compra_id);
      if (!proyectoId && fac.proyecto_id) proyectoId = String(fac.proyecto_id);
    }
  }

  if (compraId && (!ordenTrabajoId || !cotizacionId || !proyectoId || !folioReferencia)) {
    const { data: comp } = await serviceClient
      .from("compras_proveedor")
      .select("id, folio, orden_trabajo_id, cotizacion_id, proyecto_id")
      .eq("id", compraId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (comp) {
      if (!folioReferencia && comp.folio) folioReferencia = String(comp.folio);
      if (!ordenTrabajoId && comp.orden_trabajo_id) ordenTrabajoId = String(comp.orden_trabajo_id);
      if (!cotizacionId && comp.cotizacion_id) cotizacionId = String(comp.cotizacion_id);
      if (!proyectoId && comp.proyecto_id) proyectoId = String(comp.proyecto_id);
    }
  }

  if (!ordenTrabajoId && !cotizacionId && !proyectoId) {
    return { equipos: [], folioReferencia, proyectoId: null };
  }

  let q = serviceClient
    .from("ordenes_trabajo")
    .select("id, nomenclatura_id, etiqueta, proyecto_id")
    .eq("organizacion_id", orgId)
    .is("cancelada_el", null);

  if (ordenTrabajoId) {
    q = q.eq("id", ordenTrabajoId);
  } else if (cotizacionId) {
    q = q.eq("cotizacion_id", cotizacionId);
  } else if (proyectoId) {
    q = q.eq("proyecto_id", proyectoId);
  }

  const { data: ords } = await q.limit(20);
  const equipos = ((ords || []) as Array<Record<string, unknown>>).map((o) => ({
    id: String(o.id),
    nomenclatura_id: o.nomenclatura_id ? String(o.nomenclatura_id) : null,
    etiqueta: o.etiqueta ? String(o.etiqueta) : null,
    proyecto_id: o.proyecto_id ? String(o.proyecto_id) : null,
  }));

  return {
    equipos,
    folioReferencia,
    proyectoId: proyectoId || equipos[0]?.proyecto_id || null,
  };
}

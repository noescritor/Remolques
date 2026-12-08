/**
 * Motor de Tareas de Oficina por Proyecto — Proyectos B1 (Parte 2).
 *
 * Reglas:
 * - Todo pasa por el API con service_role filtrando por organizacion_id (404 si otra org).
 * - Sin campos de costo.
 * - Al pasar a 'hecha' se llena completada_en; al salir de 'hecha' vuelve a null.
 * - orden_trabajo_id debe pertenecer al mismo proyecto (400 equipo_otro_proyecto).
 * - responsable_id debe pertenecer a perfiles_organizacion de la org (400 responsable_invalido).
 * - Proyecto cancelado o fusionado: lectura permitida, escritura/movimiento 409 proyecto_no_editable.
 * - Proyecto cerrado: solo permite marcar tareas como 'hecha'.
 * - Plantilla: dos clics no duplican tareas abiertas con el mismo título normalizado.
 */

import { ProyectosError, normalizarNombreComparacion, validarFechaISO } from "./proyectos.ts";
import { hoyMexicoIso } from "./proyectos_seguimiento.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ESTADOS_TAREA_PROYECTO = ["pendiente", "en_proceso", "bloqueada", "hecha"] as const;
export type EstadoTareaProyecto = (typeof ESTADOS_TAREA_PROYECTO)[number];
const SET_ESTADOS_TAREA = new Set<string>(ESTADOS_TAREA_PROYECTO);

export const PLANTILLA_TAREAS_PROYECTO_DEFAULT = [
  "Confirmar anticipo",
  "Pedir ejes y rines",
  "Enviar planos al cliente",
  "Trámite de placas",
  "Agendar entrega",
] as const;

export function validarTituloTarea(raw: unknown): string {
  const t = String(raw ?? "").trim();
  if (t.length < 1 || t.length > 200) {
    throw new ProyectosError(400, "titulo_invalido", "El título de la tarea debe tener entre 1 y 200 caracteres.");
  }
  return t;
}

export function validarEstadoTarea(raw: unknown, defecto: EstadoTareaProyecto = "pendiente"): EstadoTareaProyecto {
  if (raw === undefined || raw === null || String(raw).trim() === "") return defecto;
  const s = String(raw).trim().toLowerCase();
  if (!SET_ESTADOS_TAREA.has(s)) {
    throw new ProyectosError(400, "estado_invalido", "Estado de tarea no válido.");
  }
  return s as EstadoTareaProyecto;
}

async function obtenerProyectoDeOrgParaTareas(serviceClient: any, orgId: string, proyectoId: string) {
  if (!proyectoId || !UUID_RE.test(proyectoId)) {
    throw new ProyectosError(404, "proyecto_no_encontrado", "El proyecto no existe o pertenece a otra organización.");
  }
  const { data, error } = await serviceClient
    .from("proyectos_pedido")
    .select("id, organizacion_id, folio, nombre, estado")
    .eq("id", proyectoId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new ProyectosError(404, "proyecto_no_encontrado", "El proyecto no existe o pertenece a otra organización.");
  }
  return data;
}

async function validarEquipoDelProyecto(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  ordenTrabajoId: unknown,
): Promise<string | null> {
  if (ordenTrabajoId === undefined || ordenTrabajoId === null || String(ordenTrabajoId).trim() === "") {
    return null;
  }
  const oid = String(ordenTrabajoId).trim();
  if (!UUID_RE.test(oid)) {
    throw new ProyectosError(400, "equipo_otro_proyecto", "El equipo seleccionado no pertenece a este proyecto.");
  }
  const { data, error } = await serviceClient
    .from("ordenes_trabajo")
    .select("id, proyecto_id")
    .eq("id", oid)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (error) throw error;
  if (!data || String(data.proyecto_id || "") !== proyectoId) {
    throw new ProyectosError(400, "equipo_otro_proyecto", "El equipo seleccionado no pertenece a este proyecto.");
  }
  return oid;
}

async function validarResponsableDeOrg(
  serviceClient: any,
  orgId: string,
  responsableId: unknown,
): Promise<string | null> {
  if (responsableId === undefined || responsableId === null || String(responsableId).trim() === "") {
    return null;
  }
  const uid = String(responsableId).trim();
  if (!UUID_RE.test(uid)) {
    throw new ProyectosError(400, "responsable_invalido", "El responsable seleccionado no pertenece a tu organización.");
  }
  const { data, error } = await serviceClient
    .from("perfiles_organizacion")
    .select("usuario_id")
    .eq("organizacion_id", orgId)
    .eq("usuario_id", uid)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new ProyectosError(400, "responsable_invalido", "El responsable seleccionado no pertenece a tu organización.");
  }
  return uid;
}

export function mapearErrorRpcTarea(err: unknown): ProyectosError {
  if (err instanceof ProyectosError) return err;
  const msg = String((err as { message?: string })?.message || err || "Error en tareas del proyecto");
  if (msg.includes("tarea_no_encontrada")) {
    return new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }
  if (msg.includes("proyecto_no_encontrado")) {
    return new ProyectosError(404, "proyecto_no_encontrado", "El proyecto no existe o pertenece a otra organización.");
  }
  if (msg.includes("proyecto_no_editable")) {
    return new ProyectosError(409, "proyecto_no_editable", msg.replace(/^proyecto_no_editable:\s*/i, "").trim() || "El proyecto no permite modificar tareas.");
  }
  if (msg.includes("estado_invalido")) {
    return new ProyectosError(400, "estado_invalido", "Estado de tarea no válido.");
  }
  return new ProyectosError(500, "error_interno", "No se pudo completar la operación en la tarea.");
}

export function enriquecerTareaConVencimiento(tarea: any, hoyIso: string) {
  const fechaLim = tarea?.fecha_limite ? String(tarea.fecha_limite).slice(0, 10) : null;
  const vencida = Boolean(fechaLim && tarea?.estado !== "hecha" && fechaLim < hoyIso);
  return {
    ...tarea,
    fecha_limite: fechaLim,
    vencida,
  };
}

export async function listarTareasProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  hoyIso: string = hoyMexicoIso(),
) {
  const proyecto = await obtenerProyectoDeOrgParaTareas(serviceClient, orgId, proyectoId);

  const [tareasRes, equiposRes] = await Promise.all([
    serviceClient
      .from("proyecto_tareas")
      .select("id, organizacion_id, proyecto_id, orden_trabajo_id, titulo, descripcion, estado, responsable_id, fecha_limite, posicion, creado_por, created_at, updated_at, completada_en")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId)
      .order("posicion", { ascending: true })
      .order("created_at", { ascending: true }),
    serviceClient
      .from("ordenes_trabajo")
      .select("id, nomenclatura_id, etiqueta, modelo")
      .eq("organizacion_id", orgId)
      .eq("proyecto_id", proyectoId),
  ]);

  if (tareasRes.error) throw tareasRes.error;
  if (equiposRes.error) throw equiposRes.error;

  const eqMap = new Map<string, any>();
  for (const e of equiposRes.data || []) eqMap.set(String(e.id), e);

  const items = (tareasRes.data || []).map((t: any) => {
    const eq = t.orden_trabajo_id ? eqMap.get(String(t.orden_trabajo_id)) : null;
    const base = enriquecerTareaConVencimiento(t, hoyIso);
    return {
      ...base,
      equipo_label: eq ? (eq.nomenclatura_id || eq.etiqueta || eq.modelo || null) : null,
    };
  });

  const abiertas = items.filter((t: any) => t.estado !== "hecha").length;
  const vencidas = items.filter((t: any) => t.vencida).length;

  return {
    proyecto_id: proyecto.id,
    proyecto_estado: proyecto.estado,
    resumen: { abiertas, vencidas, total: items.length },
    items,
  };
}

export async function crearTareaProyectoMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
  payload: {
    titulo?: unknown;
    descripcion?: unknown;
    estado?: unknown;
    responsable_id?: unknown;
    fecha_limite?: unknown;
    orden_trabajo_id?: unknown;
  },
) {
  const proyecto = await obtenerProyectoDeOrgParaTareas(serviceClient, orgId, proyectoId);
  const estado = validarEstadoTarea(payload?.estado, "pendiente");

  if (proyecto.estado === "cancelado" || proyecto.estado === "fusionado") {
    throw new ProyectosError(409, "proyecto_no_editable", `No se pueden crear tareas en un proyecto ${proyecto.estado}.`);
  }
  if (proyecto.estado === "cerrado" && estado !== "hecha") {
    throw new ProyectosError(409, "proyecto_no_editable", "En un proyecto cerrado solo se permiten tareas en estado hecha.");
  }

  const titulo = validarTituloTarea(payload?.titulo);
  const descripcion = payload?.descripcion !== undefined && payload?.descripcion !== null
    ? String(payload.descripcion).trim() || null
    : null;
  const fechaLimite = validarFechaISO(payload?.fecha_limite, "fecha_limite");
  const ordenTrabajoId = await validarEquipoDelProyecto(serviceClient, orgId, proyectoId, payload?.orden_trabajo_id);
  const responsableId = await validarResponsableDeOrg(serviceClient, orgId, payload?.responsable_id);

  // Calcular siguiente posición en la columna
  const { data: existentes, error: errPos } = await serviceClient
    .from("proyecto_tareas")
    .select("posicion")
    .eq("organizacion_id", orgId)
    .eq("proyecto_id", proyectoId)
    .eq("estado", estado)
    .order("posicion", { ascending: false })
    .limit(1);
  if (errPos) throw errPos;
  const nextPos = existentes && existentes.length > 0 ? Number(existentes[0].posicion || 0) + 1 : 0;

  const { data, error } = await serviceClient
    .from("proyecto_tareas")
    .insert({
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      orden_trabajo_id: ordenTrabajoId,
      titulo,
      descripcion,
      estado,
      responsable_id: responsableId,
      fecha_limite: fechaLimite,
      posicion: nextPos,
      creado_por: userId || null,
      completada_en: estado === "hecha" ? new Date().toISOString() : null,
    })
    .select("id, organizacion_id, proyecto_id, orden_trabajo_id, titulo, descripcion, estado, responsable_id, fecha_limite, posicion, creado_por, created_at, updated_at, completada_en")
    .single();

  if (error) throw error;
  return enriquecerTareaConVencimiento(data, hoyMexicoIso());
}

export async function actualizarTareaProyectoMotor(
  serviceClient: any,
  orgId: string,
  tareaId: string,
  payload: {
    titulo?: unknown;
    descripcion?: unknown;
    responsable_id?: unknown;
    fecha_limite?: unknown;
    orden_trabajo_id?: unknown;
  },
) {
  if (!tareaId || !UUID_RE.test(tareaId)) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }

  const { data: actual, error: errGet } = await serviceClient
    .from("proyecto_tareas")
    .select("id, organizacion_id, proyecto_id, estado")
    .eq("id", tareaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errGet) throw errGet;
  if (!actual) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }

  const proyecto = await obtenerProyectoDeOrgParaTareas(serviceClient, orgId, String(actual.proyecto_id));
  if (proyecto.estado === "cancelado" || proyecto.estado === "fusionado") {
    throw new ProyectosError(409, "proyecto_no_editable", `No se pueden editar tareas en un proyecto ${proyecto.estado}.`);
  }

  const patch: Record<string, unknown> = {};
  if (payload.titulo !== undefined) patch.titulo = validarTituloTarea(payload.titulo);
  if (payload.descripcion !== undefined) {
    patch.descripcion = payload.descripcion === null ? null : String(payload.descripcion).trim() || null;
  }
  if (payload.fecha_limite !== undefined) {
    patch.fecha_limite = validarFechaISO(payload.fecha_limite, "fecha_limite");
  }
  if (payload.orden_trabajo_id !== undefined) {
    patch.orden_trabajo_id = await validarEquipoDelProyecto(
      serviceClient,
      orgId,
      String(actual.proyecto_id),
      payload.orden_trabajo_id,
    );
  }
  if (payload.responsable_id !== undefined) {
    patch.responsable_id = await validarResponsableDeOrg(serviceClient, orgId, payload.responsable_id);
  }

  if (Object.keys(patch).length === 0) {
    const { data: full, error: errFull } = await serviceClient
      .from("proyecto_tareas")
      .select("id, organizacion_id, proyecto_id, orden_trabajo_id, titulo, descripcion, estado, responsable_id, fecha_limite, posicion, creado_por, created_at, updated_at, completada_en")
      .eq("id", tareaId)
      .eq("organizacion_id", orgId)
      .single();
    if (errFull) throw errFull;
    return enriquecerTareaConVencimiento(full, hoyMexicoIso());
  }

  const { data, error } = await serviceClient
    .from("proyecto_tareas")
    .update(patch)
    .eq("id", tareaId)
    .eq("organizacion_id", orgId)
    .select("id, organizacion_id, proyecto_id, orden_trabajo_id, titulo, descripcion, estado, responsable_id, fecha_limite, posicion, creado_por, created_at, updated_at, completada_en")
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }
  return enriquecerTareaConVencimiento(data, hoyMexicoIso());
}

export async function moverTareaProyectoMotor(
  serviceClient: any,
  orgId: string,
  tareaId: string,
  payload: { estado?: unknown; posicion?: unknown },
) {
  if (!tareaId || !UUID_RE.test(tareaId)) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }
  const estado = validarEstadoTarea(payload?.estado);
  const posNum = payload?.posicion !== undefined && payload?.posicion !== null ? Number(payload.posicion) : 0;
  const posicion = Number.isFinite(posNum) && posNum >= 0 ? Math.floor(posNum) : 0;

  const { data, error } = await serviceClient.rpc("mover_proyecto_tarea", {
    p_org: orgId,
    p_tarea_id: tareaId,
    p_nuevo_estado: estado,
    p_nueva_posicion: posicion,
  });
  if (error) throw mapearErrorRpcTarea(error);
  return enriquecerTareaConVencimiento(data, hoyMexicoIso());
}

export async function eliminarTareaProyectoMotor(
  serviceClient: any,
  orgId: string,
  tareaId: string,
) {
  if (!tareaId || !UUID_RE.test(tareaId)) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }
  const { data: actual, error: errGet } = await serviceClient
    .from("proyecto_tareas")
    .select("id, proyecto_id")
    .eq("id", tareaId)
    .eq("organizacion_id", orgId)
    .maybeSingle();
  if (errGet) throw errGet;
  if (!actual) {
    throw new ProyectosError(404, "tarea_no_encontrada", "La tarea no existe o pertenece a otra organización.");
  }

  const proyecto = await obtenerProyectoDeOrgParaTareas(serviceClient, orgId, String(actual.proyecto_id));
  if (proyecto.estado === "cancelado" || proyecto.estado === "fusionado") {
    throw new ProyectosError(409, "proyecto_no_editable", `No se pueden eliminar tareas en un proyecto ${proyecto.estado}.`);
  }

  const { error } = await serviceClient
    .from("proyecto_tareas")
    .delete()
    .eq("id", tareaId)
    .eq("organizacion_id", orgId);
  if (error) throw error;
  return { ok: true, id: tareaId };
}

export async function agregarTareasPlantillaMotor(
  serviceClient: any,
  orgId: string,
  proyectoId: string,
  userId: string | null,
) {
  const proyecto = await obtenerProyectoDeOrgParaTareas(serviceClient, orgId, proyectoId);
  if (proyecto.estado === "cancelado" || proyecto.estado === "fusionado" || proyecto.estado === "cerrado") {
    throw new ProyectosError(409, "proyecto_no_editable", `No se pueden agregar tareas de plantilla en un proyecto ${proyecto.estado}.`);
  }

  // Leer plantilla en ajustes.data.proyecto_tareas_plantilla (o 5 títulos propuestos por defecto)
  const { data: ajRow, error: errAj } = await serviceClient
    .from("ajustes")
    .select("data")
    .eq("id", orgId)
    .maybeSingle();
  if (errAj) throw errAj;

  const customRaw = ajRow?.data?.proyecto_tareas_plantilla;
  const titulosPlantilla: string[] =
    Array.isArray(customRaw) && customRaw.some((x) => String(x || "").trim().length > 0)
      ? customRaw.map((x) => String(x || "").trim()).filter((x) => x.length > 0 && x.length <= 200)
      : [...PLANTILLA_TAREAS_PROYECTO_DEFAULT];

  // Leer tareas actuales del proyecto (para no duplicar abiertas con el mismo título normalizado)
  const { data: existentes, error: errEx } = await serviceClient
    .from("proyecto_tareas")
    .select("id, titulo, estado, posicion")
    .eq("organizacion_id", orgId)
    .eq("proyecto_id", proyectoId);
  if (errEx) throw errEx;

  const abiertasNorm = new Set<string>();
  let maxPosPendiente = -1;
  for (const t of existentes || []) {
    if (t.estado !== "hecha") {
      abiertasNorm.add(normalizarNombreComparacion(t.titulo));
    }
    if (t.estado === "pendiente") {
      maxPosPendiente = Math.max(maxPosPendiente, Number(t.posicion ?? 0));
    }
  }

  const aInsertar: Array<Record<string, unknown>> = [];
  let omitidas = 0;
  for (const titulo of titulosPlantilla) {
    const norm = normalizarNombreComparacion(titulo);
    if (!norm || abiertasNorm.has(norm)) {
      omitidas += 1;
      continue;
    }
    abiertasNorm.add(norm);
    maxPosPendiente += 1;
    aInsertar.push({
      organizacion_id: orgId,
      proyecto_id: proyectoId,
      titulo,
      estado: "pendiente",
      posicion: maxPosPendiente,
      creado_por: userId || null,
    });
  }

  if (aInsertar.length === 0) {
    return { creadas: 0, omitidas, tareas: [] };
  }

  const { data: insertadas, error: errIns } = await serviceClient
    .from("proyecto_tareas")
    .insert(aInsertar)
    .select("id, organizacion_id, proyecto_id, orden_trabajo_id, titulo, descripcion, estado, responsable_id, fecha_limite, posicion, creado_por, created_at, updated_at, completada_en");
  if (errIns) throw errIns;

  const hoyIso = hoyMexicoIso();
  return {
    creadas: (insertadas || []).length,
    omitidas,
    tareas: (insertadas || []).map((t: any) => enriquecerTareaConVencimiento(t, hoyIso)),
  };
}

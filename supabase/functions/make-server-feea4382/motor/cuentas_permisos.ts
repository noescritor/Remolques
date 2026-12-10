/**
 * Motor de Cuentas y Permisos:
 * - Validación de rol real (admin / propietario) en perfiles_organizacion
 * - Invitaciones: solo admin/propietario; nunca rol 'propietario' desde esta vía
 * - Rutas de organizaciones (Super-Admin): exige organización principal + rol admin/propietario
 * - Listado de equipo de la organización desde service_role (sin abrir po_select) con
 *   paginación completa de auth.admin.listUsers (de 50 en 50) para no perder correos.
 */

import { AREAS_OPERATIVAS } from "./avisos.ts";

export class CuentasPermisosError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "CuentasPermisosError";
    this.status = status;
    this.codigo = codigo;
  }
}

export const ROLES_ADMINISTRADORES = new Set(["admin", "propietario"]);
export const ROLES_INVITACION_PERMITIDOS = new Set(["admin", "usuario"]);

/**
 * Consulta perfiles_organizacion y exige rol admin o propietario para la organización dada.
 */
export async function exigirAdminOPropietario(
  serviceClient: any,
  orgId: string,
  usuarioId?: string | null,
  mensajePersonalizado?: string
): Promise<string> {
  if (!orgId || !usuarioId) {
    throw new CuentasPermisosError(
      403,
      "sin_permiso",
      mensajePersonalizado ||
        "Solo administradores o propietarios pueden realizar esta acción."
    );
  }

  const { data, error } = await serviceClient
    .from("perfiles_organizacion")
    .select("rol")
    .eq("organizacion_id", orgId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (error || !data) {
    throw new CuentasPermisosError(
      403,
      "sin_permiso",
      mensajePersonalizado ||
        "No tienes permisos suficientes en esta organización."
    );
  }

  const rol = String(data.rol || "").trim().toLowerCase();
  if (!ROLES_ADMINISTRADORES.has(rol)) {
    throw new CuentasPermisosError(
      403,
      "sin_permiso",
      mensajePersonalizado ||
        "Solo administradores o propietarios pueden realizar esta acción."
    );
  }

  return rol;
}

/**
 * Exige pertenecer a la organización principal Y tener rol admin o propietario en ella.
 */
export async function exigirSuperAdminOrgPrincipal(
  serviceClient: any,
  params: {
    orgId: string;
    usuarioId?: string | null;
    orgPrincipalId: string;
  }
): Promise<string> {
  if (!params.orgId || params.orgId !== params.orgPrincipalId) {
    throw new CuentasPermisosError(
      403,
      "solo_org_principal",
      "No autorizado. Solo la Organización Principal puede administrar organizaciones."
    );
  }

  return await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.usuarioId,
    "No autorizado. Solo administradores o propietarios de la Organización Principal pueden realizar esta acción."
  );
}

/**
 * Crea una invitación de equipo validando rol admin/propietario y prohibiendo rol 'propietario'.
 */
export async function crearInvitacionSegura(
  serviceClient: any,
  params: {
    orgId: string;
    usuarioId?: string | null;
    email?: string | null;
    rol?: string | null;
  }
) {
  await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.usuarioId,
    "Solo administradores o propietarios pueden invitar miembros al equipo."
  );

  const emailNorm = String(params.email || "").trim().toLowerCase();
  const rolNorm = String(params.rol || "").trim().toLowerCase();

  if (!emailNorm || !rolNorm) {
    throw new CuentasPermisosError(
      400,
      "datos_requeridos",
      "Email y rol son requeridos."
    );
  }

  if (rolNorm === "propietario") {
    throw new CuentasPermisosError(
      403,
      "rol_propietario_prohibido",
      "No se puede invitar con rol propietario desde esta vía."
    );
  }

  if (!ROLES_INVITACION_PERMITIDOS.has(rolNorm)) {
    throw new CuentasPermisosError(
      400,
      "rol_invalido",
      "Rol inválido. Solo se permite invitar como 'admin' o 'usuario'."
    );
  }

  const { data, error } = await serviceClient
    .from("invitaciones_equipo")
    .insert({
      organizacion_id: params.orgId,
      email: emailNorm,
      rol: rolNorm,
      invitado_por: params.usuarioId || null,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new CuentasPermisosError(
        409,
        "invitacion_duplicada",
        "Ya existe una invitación pendiente para ese correo."
      );
    }
    throw error;
  }

  return data;
}

/**
 * Elimina una invitación de equipo validando rol admin/propietario y aislamiento por organización.
 */
export async function eliminarInvitacionSegura(
  serviceClient: any,
  params: {
    orgId: string;
    usuarioId?: string | null;
    invitacionId: string;
  }
) {
  await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.usuarioId,
    "Solo administradores o propietarios pueden eliminar invitaciones."
  );

  if (!params.invitacionId) {
    throw new CuentasPermisosError(400, "id_requerido", "ID de invitación requerido.");
  }

  const { error } = await serviceClient
    .from("invitaciones_equipo")
    .delete()
    .eq("id", params.invitacionId)
    .eq("organizacion_id", params.orgId);

  if (error) throw error;
  return { success: true };
}

/**
 * Recorre todas las páginas de auth.admin.listUsers() (de 50 en 50) para mapear id -> email
 * sin perder correos cuando existen más de 50 usuarios en el proyecto.
 */
export async function mapearCorreosUsuariosAuth(
  serviceClient: any,
  perPage = 50
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  if (!serviceClient?.auth?.admin?.listUsers) return mapa;

  let page = 1;
  const maxPages = 200; // Cota de seguridad ante posibles loops infinitos

  while (page <= maxPages) {
    const { data, error } = await serviceClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw error;

    const users: any[] = data?.users || [];
    for (const u of users) {
      if (u?.id && u?.email) {
        mapa.set(u.id, u.email);
      }
    }

    if (users.length < perPage) {
      break;
    }
    page += 1;
  }

  return mapa;
}

/**
 * Lista todos los miembros de la organización del token usando service_role
 * (sin abrir la política po_select en perfiles_organizacion) y mapeando correos paginados.
 */
export async function listarEquipoOrganizacion(
  serviceClient: any,
  orgId: string
) {
  if (!orgId) {
    throw new CuentasPermisosError(403, "sin_organizacion", "Organización no identificada.");
  }

  const { data: perfiles, error } = await serviceClient
    .from("perfiles_organizacion")
    .select("*")
    .eq("organizacion_id", orgId);

  if (error) throw error;

  const lista = perfiles || [];
  if (lista.length === 0) return [];

  const correos = await mapearCorreosUsuariosAuth(serviceClient, 50);

  return lista.map((p: any) => ({
    ...p,
    activo: p.activo !== false,
    debe_cambiar_password: p.debe_cambiar_password === true,
    email: correos.get(p.usuario_id) || "Usuario Desconocido",
  }));
}

/**
 * Elimina un cliente solo si no tiene equipos (ordenes_trabajo, incluyendo cancelados).
 * Si tiene equipos asociados o Postgres devuelve 23503, lanza CuentasPermisosError(409).
 */
export async function eliminarClienteSeguro(
  supabaseClient: any,
  params: {
    orgId: string;
    clienteId: string;
  }
) {
  if (!params.orgId || !params.clienteId) {
    throw new CuentasPermisosError(400, "datos_requeridos", "ID de cliente requerido.");
  }

  const { count, error: countError } = await supabaseClient
    .from("ordenes_trabajo")
    .select("id", { count: "exact", head: true })
    .eq("organizacion_id", params.orgId)
    .eq("cliente_id", params.clienteId);

  if (countError) throw countError;

  const totalEquipos = Number(count || 0);
  if (totalEquipos > 0) {
    throw new CuentasPermisosError(
      409,
      "cliente_con_equipos",
      `No se puede eliminar este cliente porque tiene ${totalEquipos} ${
        totalEquipos === 1 ? "equipo asociado" : "equipos asociados"
      } (incluyendo cancelados).`
    );
  }

  const { error } = await supabaseClient
    .from("clientes")
    .delete()
    .eq("id", params.clienteId)
    .eq("organizacion_id", params.orgId);

  if (error) {
    if (error.code === "23503") {
      throw new CuentasPermisosError(
        409,
        "cliente_con_registros_asociados",
        "No se puede eliminar este cliente porque tiene equipos o registros asociados."
      );
    }
    throw error;
  }

  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// Alta de cuentas con contraseña temporal (20261217_01_alta_cuentas)
//
// Reglas:
// - Solo admin/propietario; un admin no toca a un propietario; nadie se desactiva a sí mismo;
//   no se desactiva al último admin/propietario activo.
// - Ninguna contraseña se guarda, se loguea ni vuelve en una respuesta. Los errores de estas
//   rutas son mensajes fijos: nunca repiten lo que mandó el usuario.
// ═══════════════════════════════════════════════════════════════════════════


export const PASSWORD_MIN_LARGO = 8;
export const BAN_DESACTIVADO = "876000h";
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Código del error de auth sin tocar el mensaje (que podría traer datos del usuario). */
function codigoAuth(err: any): string {
  return String(err?.code || err?.error_code || err?.status || "desconocido");
}

function logSeguro(ruta: string, err: any) {
  // Solo código y status: jamás el objeto de error completo ni el cuerpo de la petición.
  console.error(`[cuentas] ${ruta} falló (código: ${codigoAuth(err)}, status: ${err?.status ?? "n/a"})`);
}

function passwordValida(valor: unknown): valor is string {
  return typeof valor === "string" && valor.length >= PASSWORD_MIN_LARGO;
}

const MSG_PASSWORD_CORTA = `La contraseña debe tener al menos ${PASSWORD_MIN_LARGO} caracteres.`;

async function cargarPerfilMiembro(serviceClient: any, orgId: string, usuarioId: string) {
  const { data, error } = await serviceClient
    .from("perfiles_organizacion")
    .select("*")
    .eq("organizacion_id", orgId)
    .eq("usuario_id", usuarioId)
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new CuentasPermisosError(404, "miembro_no_encontrado", "Esa persona no pertenece a tu organización.");
  }
  return data;
}

/** Un admin no puede tocar a un propietario. */
function exigirPuedeTocar(actorRol: string, perfilObjetivo: any) {
  const rolObjetivo = String(perfilObjetivo?.rol || "").trim().toLowerCase();
  if (rolObjetivo === "propietario" && actorRol !== "propietario") {
    throw new CuentasPermisosError(
      403,
      "propietario_protegido",
      "Un administrador no puede modificar la cuenta de un propietario.",
    );
  }
}

/**
 * Alta de cuenta: invitación + auth.admin.createUser + perfil con área y debe_cambiar_password = true.
 * Si algo falla a medias, se deshace: ni invitación huérfana ni cuenta sin perfil.
 */
export async function altaCuentaEquipo(
  serviceClient: any,
  params: {
    orgId: string;
    actorId?: string | null;
    nombre?: unknown;
    email?: unknown;
    rol?: unknown;
    areaOperativa?: unknown;
    passwordTemporal?: unknown;
  },
) {
  const actorRol = await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.actorId,
    "Solo administradores o propietarios pueden dar de alta cuentas.",
  );

  const nombre = typeof params.nombre === "string" ? params.nombre.trim() : "";
  const email = typeof params.email === "string" ? params.email.trim().toLowerCase() : "";
  const rol = typeof params.rol === "string" ? params.rol.trim().toLowerCase() : "";
  const area = params.areaOperativa === undefined || params.areaOperativa === null || params.areaOperativa === ""
    ? null
    : params.areaOperativa;

  if (!nombre) {
    throw new CuentasPermisosError(400, "nombre_requerido", "El nombre es requerido.");
  }
  if (!email || !REGEX_EMAIL.test(email)) {
    throw new CuentasPermisosError(400, "correo_invalido", "El correo no tiene un formato válido.");
  }
  if (rol === "propietario") {
    throw new CuentasPermisosError(403, "rol_propietario_prohibido", "No se puede dar de alta a un propietario desde esta vía.");
  }
  if (!ROLES_INVITACION_PERMITIDOS.has(rol)) {
    throw new CuentasPermisosError(400, "rol_invalido", "Rol inválido. Solo se permite 'admin' o 'usuario'.");
  }
  if (area !== null && !(typeof area === "string" && (AREAS_OPERATIVAS as readonly string[]).includes(area))) {
    throw new CuentasPermisosError(400, "area_invalida", "El área no pertenece al catálogo.");
  }
  if (!passwordValida(params.passwordTemporal)) {
    throw new CuentasPermisosError(400, "password_invalida", MSG_PASSWORD_CORTA);
  }
  const password = params.passwordTemporal;
  void actorRol;

  // Correo que ya tiene cuenta (en cualquier organización: auth.users es único por correo)
  const correos = await mapearCorreosUsuariosAuth(serviceClient, 50);
  for (const existente of correos.values()) {
    if (String(existente).trim().toLowerCase() === email) {
      throw new CuentasPermisosError(409, "correo_con_cuenta", "Ese correo ya tiene una cuenta.");
    }
  }

  // 1) Invitación (misma lógica y validaciones que /invitaciones)
  const invitacion = await crearInvitacionSegura(serviceClient, {
    orgId: params.orgId,
    usuarioId: params.actorId,
    email,
    rol,
  });

  const deshacer = async (usuarioCreadoId: string | null) => {
    let limpio = true;
    if (usuarioCreadoId) {
      try {
        const { error } = await serviceClient.auth.admin.deleteUser(usuarioCreadoId);
        if (error) { limpio = false; logSeguro("alta/deshacer-cuenta", error); }
      } catch (e) { limpio = false; logSeguro("alta/deshacer-cuenta", e); }
      try {
        await serviceClient
          .from("perfiles_organizacion")
          .delete()
          .eq("organizacion_id", params.orgId)
          .eq("usuario_id", usuarioCreadoId);
      } catch (e) { logSeguro("alta/deshacer-perfil", e); }
    }
    try {
      const { error } = await serviceClient
        .from("invitaciones_equipo")
        .delete()
        .eq("id", invitacion.id)
        .eq("organizacion_id", params.orgId);
      if (error) { limpio = false; logSeguro("alta/deshacer-invitacion", error); }
    } catch (e) { limpio = false; logSeguro("alta/deshacer-invitacion", e); }
    return limpio;
  };

  // 2) Cuenta confirmada; el trigger on_auth_user_created crea el perfil con el rol de la invitación
  let usuarioCreadoId: string | null = null;
  try {
    const { data, error } = await serviceClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nombre },
    });
    usuarioCreadoId = data?.user?.id ?? null;
    if (error || !usuarioCreadoId) {
      logSeguro("alta/createUser", error);
      await deshacer(usuarioCreadoId);
      const esDuplicado = String(error?.code || error?.error_code || "") === "email_exists";
      if (esDuplicado) {
        throw new CuentasPermisosError(409, "correo_con_cuenta", "Ese correo ya tiene una cuenta.");
      }
      throw new CuentasPermisosError(500, "alta_fallida", "No se pudo crear la cuenta. No se guardó nada.");
    }
  } catch (e) {
    if (e instanceof CuentasPermisosError) throw e;
    logSeguro("alta/createUser", e);
    await deshacer(usuarioCreadoId);
    throw new CuentasPermisosError(500, "alta_fallida", "No se pudo crear la cuenta. No se guardó nada.");
  }

  // 3) Área y bandera de cambio de contraseña en el perfil creado por el trigger
  try {
    const { data: filas, error } = await serviceClient
      .from("perfiles_organizacion")
      .update({ area_operativa: area, debe_cambiar_password: true })
      .eq("organizacion_id", params.orgId)
      .eq("usuario_id", usuarioCreadoId)
      .select();
    if (error) throw error;
    if (!Array.isArray(filas) || filas.length === 0) {
      throw new Error("perfil_no_creado");
    }
  } catch (e) {
    logSeguro("alta/perfil", e);
    const limpio = await deshacer(usuarioCreadoId);
    throw new CuentasPermisosError(
      500,
      limpio ? "alta_fallida" : "alta_incompleta",
      limpio
        ? "No se pudo completar el alta. No se guardó nada."
        : "El alta falló y no se pudo deshacer por completo. Revisa la lista de Equipo y avisa al administrador técnico.",
    );
  }

  return { success: true, usuario_id: usuarioCreadoId, email, rol, area_operativa: area, debe_cambiar_password: true };
}

/** Restablece la contraseña de un miembro de la misma organización y exige cambiarla al entrar. */
export async function restablecerPasswordMiembro(
  serviceClient: any,
  params: { orgId: string; actorId?: string | null; usuarioId: string; passwordTemporal?: unknown },
) {
  const actorRol = await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.actorId,
    "Solo administradores o propietarios pueden restablecer contraseñas.",
  );
  if (!params.usuarioId) {
    throw new CuentasPermisosError(400, "id_requerido", "ID de usuario requerido.");
  }
  if (params.usuarioId === params.actorId) {
    throw new CuentasPermisosError(
      400,
      "usar_cambiar_password",
      "Para tu propia cuenta usa «Cambiar contraseña» en tu perfil.",
    );
  }
  if (!passwordValida(params.passwordTemporal)) {
    throw new CuentasPermisosError(400, "password_invalida", MSG_PASSWORD_CORTA);
  }
  const password = params.passwordTemporal;

  const perfil = await cargarPerfilMiembro(serviceClient, params.orgId, params.usuarioId);
  exigirPuedeTocar(actorRol, perfil);

  const previa = perfil.debe_cambiar_password === true;
  const { error: errFlag } = await serviceClient
    .from("perfiles_organizacion")
    .update({ debe_cambiar_password: true })
    .eq("organizacion_id", params.orgId)
    .eq("usuario_id", params.usuarioId);
  if (errFlag) {
    logSeguro("restablecer/bandera", errFlag);
    throw new CuentasPermisosError(500, "restablecer_fallido", "No se pudo restablecer la contraseña.");
  }

  let errorAuth: any = null;
  try {
    const { error } = await serviceClient.auth.admin.updateUserById(params.usuarioId, { password });
    errorAuth = error || null;
  } catch (e) {
    errorAuth = e;
  }
  if (errorAuth) {
    logSeguro("restablecer/updateUserById", errorAuth);
    await serviceClient
      .from("perfiles_organizacion")
      .update({ debe_cambiar_password: previa })
      .eq("organizacion_id", params.orgId)
      .eq("usuario_id", params.usuarioId);
    throw new CuentasPermisosError(500, "restablecer_fallido", "No se pudo restablecer la contraseña.");
  }

  return { success: true, usuario_id: params.usuarioId, debe_cambiar_password: true };
}

/** Desactiva o reactiva una cuenta. No borra nada de lo que la persona capturó. */
export async function cambiarEstadoActivoMiembro(
  serviceClient: any,
  params: { orgId: string; actorId?: string | null; usuarioId: string; activo: boolean },
) {
  const actorRol = await exigirAdminOPropietario(
    serviceClient,
    params.orgId,
    params.actorId,
    "Solo administradores o propietarios pueden desactivar o reactivar cuentas.",
  );
  if (!params.usuarioId) {
    throw new CuentasPermisosError(400, "id_requerido", "ID de usuario requerido.");
  }

  const perfil = await cargarPerfilMiembro(serviceClient, params.orgId, params.usuarioId);
  exigirPuedeTocar(actorRol, perfil);

  if (!params.activo) {
    if (params.usuarioId === params.actorId) {
      throw new CuentasPermisosError(400, "no_desactivarse", "No puedes desactivar tu propia cuenta.");
    }
    const rolObjetivo = String(perfil.rol || "").trim().toLowerCase();
    if (ROLES_ADMINISTRADORES.has(rolObjetivo) && perfil.activo !== false) {
      const { data: perfiles, error } = await serviceClient
        .from("perfiles_organizacion")
        .select("*")
        .eq("organizacion_id", params.orgId);
      if (error) throw error;
      const otrosAdminsActivos = (perfiles || []).filter((p: any) =>
        p.usuario_id !== params.usuarioId &&
        p.activo !== false &&
        ROLES_ADMINISTRADORES.has(String(p.rol || "").trim().toLowerCase())
      );
      if (otrosAdminsActivos.length === 0) {
        throw new CuentasPermisosError(
          409,
          "ultimo_admin",
          "No se puede desactivar al último administrador o propietario activo.",
        );
      }
    }

    // Primero la bandera (corta el acceso de inmediato), luego el bloqueo de auth.
    const { error: errFlag } = await serviceClient
      .from("perfiles_organizacion")
      .update({ activo: false })
      .eq("organizacion_id", params.orgId)
      .eq("usuario_id", params.usuarioId);
    if (errFlag) {
      logSeguro("desactivar/bandera", errFlag);
      throw new CuentasPermisosError(500, "desactivar_fallido", "No se pudo desactivar la cuenta.");
    }
    let errorAuth: any = null;
    try {
      const { error } = await serviceClient.auth.admin.updateUserById(params.usuarioId, { ban_duration: BAN_DESACTIVADO });
      errorAuth = error || null;
    } catch (e) {
      errorAuth = e;
    }
    if (errorAuth) {
      logSeguro("desactivar/ban", errorAuth);
      await serviceClient
        .from("perfiles_organizacion")
        .update({ activo: perfil.activo !== false })
        .eq("organizacion_id", params.orgId)
        .eq("usuario_id", params.usuarioId);
      throw new CuentasPermisosError(500, "desactivar_fallido", "No se pudo desactivar la cuenta.");
    }
    return { success: true, usuario_id: params.usuarioId, activo: false };
  }

  // Reactivar: primero se quita el bloqueo de auth; la bandera es lo último que abre el acceso.
  let errorAuth: any = null;
  try {
    const { error } = await serviceClient.auth.admin.updateUserById(params.usuarioId, { ban_duration: "none" });
    errorAuth = error || null;
  } catch (e) {
    errorAuth = e;
  }
  if (errorAuth) {
    logSeguro("reactivar/ban", errorAuth);
    throw new CuentasPermisosError(500, "reactivar_fallido", "No se pudo reactivar la cuenta.");
  }
  const { error: errFlag } = await serviceClient
    .from("perfiles_organizacion")
    .update({ activo: true })
    .eq("organizacion_id", params.orgId)
    .eq("usuario_id", params.usuarioId);
  if (errFlag) {
    logSeguro("reactivar/bandera", errFlag);
    throw new CuentasPermisosError(500, "reactivar_fallido", "No se pudo reactivar la cuenta.");
  }
  return { success: true, usuario_id: params.usuarioId, activo: true };
}

/**
 * Cambio de contraseña propio. `verificarActual` comprueba la contraseña actual con un cliente
 * anónimo aparte (signInWithPassword) y devuelve true si coincide.
 */
export async function cambiarPasswordPropio(
  serviceClient: any,
  params: {
    usuarioId?: string | null;
    email?: string | null;
    actual?: unknown;
    nueva?: unknown;
    verificarActual: (email: string, password: string) => Promise<boolean>;
  },
) {
  if (!params.usuarioId || !params.email) {
    throw new CuentasPermisosError(401, "no_autorizado", "No autorizado.");
  }
  if (typeof params.actual !== "string" || params.actual.length === 0) {
    throw new CuentasPermisosError(400, "password_actual_incorrecta", "La contraseña actual es incorrecta.");
  }

  let coincide = false;
  try {
    coincide = await params.verificarActual(params.email, params.actual);
  } catch (e) {
    logSeguro("cuenta/password/verificar", e);
    coincide = false;
  }
  if (!coincide) {
    throw new CuentasPermisosError(400, "password_actual_incorrecta", "La contraseña actual es incorrecta.");
  }

  if (!passwordValida(params.nueva)) {
    throw new CuentasPermisosError(400, "password_invalida", MSG_PASSWORD_CORTA);
  }
  if (params.nueva === params.actual) {
    throw new CuentasPermisosError(400, "password_igual", "La contraseña nueva debe ser distinta de la actual.");
  }

  let errorAuth: any = null;
  try {
    const { error } = await serviceClient.auth.admin.updateUserById(params.usuarioId, { password: params.nueva });
    errorAuth = error || null;
  } catch (e) {
    errorAuth = e;
  }
  if (errorAuth) {
    logSeguro("cuenta/password/update", errorAuth);
    throw new CuentasPermisosError(500, "cambio_fallido", "No se pudo cambiar la contraseña.");
  }

  const { error: errFlag } = await serviceClient
    .from("perfiles_organizacion")
    .update({ debe_cambiar_password: false })
    .eq("usuario_id", params.usuarioId);
  if (errFlag) {
    logSeguro("cuenta/password/bandera", errFlag);
    throw new CuentasPermisosError(
      500,
      "bandera_no_actualizada",
      "La contraseña cambió, pero no se pudo cerrar el aviso. Vuelve a intentarlo con tu nueva contraseña como actual.",
    );
  }
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// Decisión del middleware de autenticación según el perfil del usuario
// ═══════════════════════════════════════════════════════════════════════════

const PREFIJO_RUTA_FUNCION = "/make-server-feea4382";

/** Rutas permitidas aunque el perfil traiga debe_cambiar_password = true (método + ruta exacta). */
export const RUTAS_PERMITIDAS_CON_CAMBIO_PENDIENTE: ReadonlyArray<{ metodo: string; ruta: string }> = [
  { metodo: "POST", ruta: "/cuenta/password" },
];

/**
 * Devuelve null si la petición puede continuar, o el error 403 que debe responder el middleware.
 * - activo = false → 403 cuenta_desactivada en cualquier ruta (sin excepciones).
 * - debe_cambiar_password = true → 403 debe_cambiar_password salvo las rutas permitidas.
 */
export function decidirAccesoPorPerfil(
  perfil: { activo?: boolean | null; debe_cambiar_password?: boolean | null } | null | undefined,
  metodo: string,
  pathname: string,
): { status: 403; codigo: string; mensaje: string } | null {
  if (perfil?.activo === false) {
    return {
      status: 403,
      codigo: "cuenta_desactivada",
      mensaje: "Tu cuenta está desactivada. Habla con el administrador.",
    };
  }
  if (perfil?.debe_cambiar_password === true) {
    const ruta = pathname.startsWith(`${PREFIJO_RUTA_FUNCION}/`)
      ? pathname.slice(PREFIJO_RUTA_FUNCION.length)
      : pathname;
    const m = String(metodo || "").toUpperCase();
    const permitida = RUTAS_PERMITIDAS_CON_CAMBIO_PENDIENTE.some((r) => r.metodo === m && r.ruta === ruta);
    if (!permitida) {
      return {
        status: 403,
        codigo: "debe_cambiar_password",
        mensaje: "Debes cambiar tu contraseña temporal antes de continuar.",
      };
    }
  }
  return null;
}

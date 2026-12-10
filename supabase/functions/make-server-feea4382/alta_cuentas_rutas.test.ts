import { assert, assertEquals, assertNotEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { createClient } from "npm:@supabase/supabase-js";
import { app } from "./index.ts";
import { cambiarEstadoActivoMiembro } from "./motor/cuentas_permisos.ts";

/**
 * Pruebas de rutas: alta de cuentas con contraseña temporal.
 * El mock imita GoTrue (auth.admin.*, signInWithPassword) y PostgREST con las formas reales de
 * respuesta y de error (p. ej. 422 email_exists, 500 unexpected_failure), más el trigger
 * on_auth_user_created (crea el perfil desde la invitación y la borra).
 */

const ORG = "00000000-0000-0000-0000-000000000001";
const ORG_2 = "00000000-0000-0000-0000-000000000002";
const PASSWORD_VIGENTE = "Clave-vigente-77";
const MARCA = "Secreto-Temp-9f3k2x"; // contraseña de prueba que NUNCA debe aparecer en respuestas ni logs

type Fila = Record<string, any>;

interface Escritura { metodo: string; tabla: string; cuerpo: any }
interface LlamadaAuth { op: string; id?: string; cuerpo?: any }

interface Banderas {
  fallaCreateUser?: boolean;
  fallaActualizarPerfilAlta?: boolean;
  fallaDeleteUser?: boolean;
  fallaBan?: boolean;
  fallaUpdatePassword?: boolean;
}

const TOKENS: Record<string, { id: string; email: string }> = {
  "tok-prop": { id: "00000000-0000-4000-8000-0000000000a0", email: "prop@leolca.internal" },
  "tok-admin": { id: "00000000-0000-4000-8000-0000000000a1", email: "admin@leolca.internal" },
  "tok-admin2": { id: "00000000-0000-4000-8000-0000000000a2", email: "admin2@leolca.internal" },
  "tok-usuario": { id: "00000000-0000-4000-8000-0000000000a3", email: "usuario@leolca.internal" },
  "tok-temporal": { id: "00000000-0000-4000-8000-0000000000a4", email: "temporal@leolca.internal" },
  "tok-off": { id: "00000000-0000-4000-8000-0000000000a5", email: "off@leolca.internal" },
};

function estadoInicial() {
  const perfil = (usuario_id: string, rol: string, extra: Fila = {}, org = ORG): Fila => ({
    id: `p-${usuario_id}`, organizacion_id: org, usuario_id, rol, area_operativa: null,
    activo: true, debe_cambiar_password: false, ...extra,
  });
  const perfiles: Fila[] = [
    perfil("00000000-0000-4000-8000-0000000000a0", "propietario"),
    perfil("00000000-0000-4000-8000-0000000000a1", "admin"),
    perfil("00000000-0000-4000-8000-0000000000a2", "admin"),
    perfil("00000000-0000-4000-8000-0000000000a3", "usuario"),
    perfil("00000000-0000-4000-8000-0000000000a4", "usuario", { debe_cambiar_password: true }),
    perfil("00000000-0000-4000-8000-0000000000a5", "usuario", { activo: false }),
    perfil("00000000-0000-4000-8000-0000000000a6", "usuario", {}, ORG_2),
  ];
  const authUsers: Fila[] = [
    ...Object.values(TOKENS).map((t) => ({ id: t.id, email: t.email, password: PASSWORD_VIGENTE, banned: false })),
    { id: "00000000-0000-4000-8000-0000000000a6", email: "otra@leolca.internal", password: PASSWORD_VIGENTE, banned: false },
  ];
  return { perfiles, invitaciones: [] as Fila[], authUsers };
}

function iniciarMock(banderas: Banderas = {}) {
  const st = estadoInicial();
  const escrituras: Escritura[] = [];
  const llamadasAuth: LlamadaAuth[] = [];
  let seq = 0;
  const json = (cuerpo: unknown, status = 200) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

  const tablas: Record<string, Fila[]> = { perfiles_organizacion: st.perfiles, invitaciones_equipo: st.invitaciones };

  const filtrar = (filas: Fila[], url: URL) => {
    const reservados = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
    let r = filas;
    for (const [k, v] of url.searchParams.entries()) {
      if (reservados.has(k)) continue;
      if (v.startsWith("eq.")) {
        const valor = v.slice(3);
        r = r.filter((f) => String(f[k]) === valor);
      }
    }
    return r;
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const p = url.pathname;
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const texto = !["GET", "HEAD", "DELETE"].includes(req.method) ? await req.text() : "";
    let cuerpo: any = null;
    try { cuerpo = texto ? JSON.parse(texto) : null; } catch { cuerpo = texto; }

    // ---- GoTrue: usuario del token
    if (p === "/auth/v1/user") {
      const u = TOKENS[token];
      if (!u) return json({ code: 401, error_code: "bad_jwt", msg: "invalid JWT" }, 401);
      return json({ id: u.id, email: u.email });
    }

    // ---- GoTrue: signInWithPassword (cliente anónimo aparte)
    if (p === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      llamadasAuth.push({ op: "signIn", cuerpo: { email: cuerpo?.email } });
      const u = st.authUsers.find((x) => x.email === String(cuerpo?.email).toLowerCase());
      if (!u || u.password !== cuerpo?.password) {
        return json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
      }
      if (u.banned) return json({ code: 400, error_code: "user_banned", msg: "User is banned" }, 400);
      return json({
        access_token: "at-" + u.id, token_type: "bearer", expires_in: 3600, refresh_token: "rt",
        user: { id: u.id, email: u.email, aud: "authenticated" },
      });
    }

    // ---- GoTrue admin
    if (p === "/auth/v1/admin/users" && req.method === "GET") {
      return json({ users: st.authUsers.filter((u) => !u.oculto).map((u) => ({ id: u.id, email: u.email })), aud: "authenticated" });
    }
    if (p === "/auth/v1/admin/users" && req.method === "POST") {
      llamadasAuth.push({ op: "createUser", cuerpo: { email: cuerpo?.email, email_confirm: cuerpo?.email_confirm, tienePassword: !!cuerpo?.password } });
      const email = String(cuerpo?.email || "").toLowerCase();
      if (banderas.fallaCreateUser) {
        return json({ code: 500, error_code: "unexpected_failure", msg: "Database error creating new user" }, 500);
      }
      if (st.authUsers.some((u) => u.email === email)) {
        return json({ code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" }, 422);
      }
      // Trigger on_auth_user_created: sin invitación se rechaza el alta
      const inv = st.invitaciones.find((i) => String(i.email).toLowerCase() === email);
      if (!inv) {
        return json({ code: 500, error_code: "unexpected_failure", msg: "Database error creating new user" }, 500);
      }
      const id = `00000000-0000-4000-8000-00000000f${String(++seq).padStart(3, "0")}`;
      st.authUsers.push({ id, email, password: cuerpo.password, banned: false, confirmado: cuerpo.email_confirm === true, meta: cuerpo.user_metadata });
      st.perfiles.push({
        id: `p-${id}`, organizacion_id: inv.organizacion_id, usuario_id: id, rol: inv.rol,
        area_operativa: null, activo: true, debe_cambiar_password: false,
      });
      st.invitaciones.splice(st.invitaciones.indexOf(inv), 1);
      return json({ id, aud: "authenticated", email, email_confirmed_at: new Date().toISOString(), user_metadata: cuerpo.user_metadata || {} });
    }
    const mAdmin = p.match(/^\/auth\/v1\/admin\/users\/([^/]+)$/);
    if (mAdmin && req.method === "DELETE") {
      llamadasAuth.push({ op: "deleteUser", id: mAdmin[1] });
      if (banderas.fallaDeleteUser) return json({ code: 500, error_code: "unexpected_failure", msg: "Database error deleting user" }, 500);
      const i = st.authUsers.findIndex((u) => u.id === mAdmin[1]);
      if (i < 0) return json({ code: 404, error_code: "user_not_found", msg: "User not found" }, 404);
      st.authUsers.splice(i, 1);
      return json({});
    }
    if (mAdmin && req.method === "PUT") {
      const u = st.authUsers.find((x) => x.id === mAdmin[1]);
      llamadasAuth.push({ op: "updateUserById", id: mAdmin[1], cuerpo: { ban_duration: cuerpo?.ban_duration, conPassword: cuerpo?.password !== undefined } });
      if (!u) return json({ code: 404, error_code: "user_not_found", msg: "User not found" }, 404);
      if (cuerpo?.password !== undefined && banderas.fallaUpdatePassword) {
        return json({ code: 500, error_code: "unexpected_failure", msg: "Error updating user" }, 500);
      }
      if (cuerpo?.ban_duration !== undefined && banderas.fallaBan) {
        return json({ code: 500, error_code: "unexpected_failure", msg: "Error updating user" }, 500);
      }
      if (cuerpo?.password !== undefined) u.password = cuerpo.password;
      if (cuerpo?.ban_duration !== undefined) u.banned = cuerpo.ban_duration !== "none";
      return json({ id: u.id, email: u.email });
    }

    // ---- PostgREST
    if (p.startsWith("/rest/v1/")) {
      const tabla = p.slice("/rest/v1/".length);
      const filas = tablas[tabla];
      const prefer = req.headers.get("prefer") || "";
      const accept = req.headers.get("accept") || "";
      const objeto = accept.includes("application/vnd.pgrst.object+json");
      const representacion = prefer.includes("return=representation");
      if (["POST", "PATCH", "DELETE"].includes(req.method)) escrituras.push({ metodo: req.method, tabla, cuerpo });
      if (!filas) return json(objeto ? {} : []);

      const responder = (rows: Fila[], status = 200) => {
        if (objeto) {
          if (rows.length !== 1) return json({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" }, 406);
          return json(rows[0], status);
        }
        return json(rows, status);
      };

      if (req.method === "GET") return responder(filtrar(filas, url));
      if (req.method === "POST") {
        const fila = { id: `inv-${++seq}`, ...cuerpo };
        if (tabla === "invitaciones_equipo" && filas.some((f) => f.organizacion_id === fila.organizacion_id && String(f.email).toLowerCase() === String(fila.email).toLowerCase())) {
          return json({ code: "23505", message: "duplicate key value violates unique constraint" }, 409);
        }
        filas.push(fila);
        return representacion ? responder([fila], 201) : new Response(null, { status: 201 });
      }
      if (req.method === "PATCH") {
        if (tabla === "perfiles_organizacion" && banderas.fallaActualizarPerfilAlta && cuerpo?.debe_cambiar_password === true && "area_operativa" in cuerpo) {
          return json({ code: "XX000", message: "fallo simulado" }, 500);
        }
        const objetivo = filtrar(filas, url);
        for (const f of objetivo) Object.assign(f, cuerpo);
        return representacion ? responder(objetivo) : new Response(null, { status: 204 });
      }
      if (req.method === "DELETE") {
        const objetivo = filtrar(filas, url);
        for (const f of objetivo) filas.splice(filas.indexOf(f), 1);
        return representacion ? responder(objetivo) : new Response(null, { status: 204 });
      }
    }
    return new Response("Not Found", { status: 404 });
  });

  const baseUrl = `http://127.0.0.1:${(server.addr as Deno.NetAddr).port}`;
  return { server, baseUrl, st, escrituras, llamadasAuth };
}

type Ctx = ReturnType<typeof iniciarMock> & { logs: string[] };

async function conMock(banderas: Banderas, fn: (ctx: Ctx) => Promise<void>) {
  const previos = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"].map((k) => [k, Deno.env.get(k)] as const);
  const mock = iniciarMock(banderas);
  Deno.env.set("SUPABASE_URL", mock.baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "anon-prueba");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-prueba");

  const logs: string[] = [];
  const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info, debug: console.debug };
  const capturar = (...a: unknown[]) => {
    logs.push(a.map((x) => (typeof x === "string" ? x : (() => { try { return JSON.stringify(x); } catch { return String(x); } })())).join(" "));
  };
  console.log = console.error = console.warn = console.info = console.debug = capturar as any;
  try {
    await fn({ ...mock, logs });
  } finally {
    Object.assign(console, orig);
    await mock.server.shutdown();
    for (const [k, v] of previos) { if (v === undefined) Deno.env.delete(k); else Deno.env.set(k, v); }
  }
}

async function llamar(token: string, metodo: string, ruta: string, cuerpo?: unknown) {
  const res = await app.request(ruta, {
    method: metodo,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  let datos: any = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  return { status: res.status, datos, texto };
}

const altaValida = (extra: Record<string, unknown> = {}) => ({
  nombre: "Persona Nueva",
  email: "nueva@leolca.internal",
  rol: "usuario",
  area_operativa: "Almacén",
  password_temporal: "Temporal-1234",
  ...extra,
});

const perfilDe = (ctx: Ctx, id: string) => ctx.st.perfiles.find((p) => p.usuario_id === id);

// ─────────────────────────────────────────────────────────────────────────────
// Alta
// ─────────────────────────────────────────────────────────────────────────────

Deno.test("POST /equipo/alta: cuenta confirmada, perfil con rol, área y debe_cambiar_password; la invitación ya no existe", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida());
    assertEquals(r.status, 200, r.texto);
    assertEquals(r.datos.success, true);

    const cuenta = ctx.st.authUsers.find((u) => u.email === "nueva@leolca.internal");
    assert(cuenta, "la cuenta debe existir");
    assertEquals(cuenta.confirmado, true, "email_confirm debe ser true");
    assertEquals(cuenta.meta, { nombre: "Persona Nueva" });
    assertEquals(cuenta.password, "Temporal-1234");

    const perfil = perfilDe(ctx, cuenta.id);
    assert(perfil, "el perfil debe existir");
    assertEquals(perfil.rol, "usuario");
    assertEquals(perfil.organizacion_id, ORG);
    assertEquals(perfil.area_operativa, "Almacén");
    assertEquals(perfil.debe_cambiar_password, true);
    assertEquals(perfil.activo, true);
    assertEquals(ctx.st.invitaciones.length, 0, "la invitación se consume");
  });
});

Deno.test("POST /equipo/alta: propietario da de alta un admin; área puede ser null; correo se normaliza", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-prop", "POST", "/equipo/alta", altaValida({ rol: "admin", area_operativa: null, email: "ADMIN-NUEVO@leolca.internal" }));
    assertEquals(r.status, 200, r.texto);
    const cuenta = ctx.st.authUsers.find((u) => u.email === "admin-nuevo@leolca.internal");
    assert(cuenta);
    const perfil = perfilDe(ctx, cuenta.id);
    assertEquals(perfil?.rol, "admin");
    assertEquals(perfil?.area_operativa, null);
  });
});

Deno.test("POST /equipo/alta: validaciones (correo, rol, área, contraseña, nombre) → 400/403 sin escribir nada", async () => {
  await conMock({}, async (ctx) => {
    const casos: Array<[Record<string, unknown>, number, string]> = [
      [{ email: "sin-arroba" }, 400, "correo_invalido"],
      [{ email: "a@b" }, 400, "correo_invalido"],
      [{ rol: "superman" }, 400, "rol_invalido"],
      [{ rol: "propietario" }, 403, "rol_propietario_prohibido"],
      [{ area_operativa: "Inventada" }, 400, "area_invalida"],
      [{ password_temporal: "corta" }, 400, "password_invalida"],
      [{ password_temporal: 12345678 }, 400, "password_invalida"],
      [{ nombre: "   " }, 400, "nombre_requerido"],
    ];
    for (const [extra, status, codigo] of casos) {
      const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida(extra));
      assertEquals(r.status, status, `${codigo}: ${r.texto}`);
      assertEquals(r.datos.codigo, codigo);
    }
    assertEquals(ctx.st.invitaciones.length, 0);
    assertEquals(ctx.escrituras.length, 0, "ninguna validación fallida escribe");
    assertEquals(ctx.llamadasAuth.filter((l) => l.op === "createUser").length, 0);
  });
});

Deno.test("POST /equipo/alta: correo con cuenta → 409 correo_con_cuenta; dominio inventado se acepta", async () => {
  await conMock({}, async (ctx) => {
    const dup = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ email: "USUARIO@leolca.internal" }));
    assertEquals(dup.status, 409);
    assertEquals(dup.datos.codigo, "correo_con_cuenta");
    assertEquals(ctx.st.invitaciones.length, 0);
    assertEquals(ctx.llamadasAuth.filter((l) => l.op === "createUser").length, 0);

    const ok = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ email: "x@no-existe.invalid" }));
    assertEquals(ok.status, 200, ok.texto);
  });
});

Deno.test("POST /equipo/alta: createUser responde email_exists (carrera, el listado no lo vio) → 409 y sin invitación huérfana", async () => {
  await conMock({}, async (ctx) => {
    ctx.st.authUsers.push({ id: "00000000-0000-4000-8000-0000000000a7", email: "fantasma@leolca.internal", password: "x", banned: false, oculto: true });
    const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ email: "fantasma@leolca.internal" }));
    assertEquals(r.status, 409);
    assertEquals(r.datos.codigo, "correo_con_cuenta");
    assert(ctx.llamadasAuth.some((l) => l.op === "createUser"), "sí llegó a createUser");
    assertEquals(ctx.st.invitaciones.length, 0);
  });
});

Deno.test("POST /equipo/alta: falla en createUser → no queda invitación huérfana ni cuenta", async () => {
  await conMock({ fallaCreateUser: true }, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida());
    assertEquals(r.status, 500);
    assertEquals(r.datos.codigo, "alta_fallida");
    assertEquals(ctx.st.invitaciones.length, 0, "invitación borrada");
    assertEquals(ctx.st.authUsers.some((u) => u.email === "nueva@leolca.internal"), false);
    assert(ctx.escrituras.some((e) => e.metodo === "DELETE" && e.tabla === "invitaciones_equipo"), "debe borrar la invitación");
  });
});

Deno.test("POST /equipo/alta: falla después de crear la cuenta → se borra la cuenta, el perfil y la invitación", async () => {
  await conMock({ fallaActualizarPerfilAlta: true }, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida());
    assertEquals(r.status, 500);
    assertEquals(r.datos.codigo, "alta_fallida");
    assert(ctx.llamadasAuth.some((l) => l.op === "deleteUser"), "debe borrar la cuenta creada");
    assertEquals(ctx.st.authUsers.some((u) => u.email === "nueva@leolca.internal"), false, "la cuenta ya no existe");
    assertEquals(ctx.st.perfiles.some((p) => String(p.usuario_id).startsWith("00000000-0000-4000-8000-00000000f")), false, "sin perfil huérfano");
    assertEquals(ctx.st.invitaciones.length, 0, "sin invitación huérfana");
  });
});

Deno.test("POST /equipo/alta: si tampoco se puede borrar la cuenta, avisa alta_incompleta (no finge éxito)", async () => {
  await conMock({ fallaActualizarPerfilAlta: true, fallaDeleteUser: true }, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/alta", altaValida());
    assertEquals(r.status, 500);
    assertEquals(r.datos.codigo, "alta_incompleta");
    assertEquals(ctx.st.invitaciones.length, 0);
  });
});

Deno.test("Permisos: usuario recibe 403 en alta, restablecer, desactivar y reactivar sin tocar nada", async () => {
  await conMock({}, async (ctx) => {
    const rutas: Array<[string, unknown]> = [
      ["/equipo/alta", altaValida()],
      ["/equipo/00000000-0000-4000-8000-0000000000a2/restablecer-password", { password_temporal: "Temporal-1234" }],
      ["/equipo/00000000-0000-4000-8000-0000000000a2/desactivar", {}],
      ["/equipo/00000000-0000-4000-8000-0000000000a5/reactivar", {}],
    ];
    for (const [ruta, cuerpo] of rutas) {
      const r = await llamar("tok-usuario", "POST", ruta, cuerpo);
      assertEquals(r.status, 403, ruta);
    }
    assertEquals(ctx.escrituras.length, 0);
    assertEquals(ctx.llamadasAuth.length, 0);
  });
});

Deno.test("Permisos: el rol se revisa ANTES de validar o consultar cuentas (un usuario no puede sondear correos ni ver errores de validación)", async () => {
  await conMock({}, async (ctx) => {
    const conCuenta = await llamar("tok-usuario", "POST", "/equipo/alta", altaValida({ email: "admin@leolca.internal" }));
    assertEquals(conCuenta.status, 403, "no debe revelar que el correo ya tiene cuenta (409)");
    const invalido = await llamar("tok-usuario", "POST", "/equipo/alta", altaValida({ email: "mal", password_temporal: "x" }));
    assertEquals(invalido.status, 403, "no debe responder 400 de validación");
    const sinCuerpo = await llamar("tok-usuario", "POST", "/equipo/alta", {});
    assertEquals(sinCuerpo.status, 403);
    assertEquals(ctx.escrituras.length, 0);
    assertEquals(ctx.llamadasAuth.length, 0);
  });
});

Deno.test("Permisos: admin no puede restablecer, desactivar ni reactivar a un propietario → 403", async () => {
  await conMock({}, async (ctx) => {
    const a = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a0/restablecer-password", { password_temporal: "Temporal-1234" });
    assertEquals(a.status, 403);
    assertEquals(a.datos.codigo, "propietario_protegido");
    const b = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a0/desactivar", {});
    assertEquals(b.status, 403);
    const c = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a0/reactivar", {});
    assertEquals(c.status, 403);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a0")?.activo, true);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a0")?.debe_cambiar_password, false);
    assertEquals(ctx.llamadasAuth.length, 0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Restablecer, desactivar, reactivar
// ─────────────────────────────────────────────────────────────────────────────

Deno.test("POST /equipo/:id/restablecer-password: cambia la contraseña y pone la bandera; propietario sí puede con un admin", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-prop", "POST", "/equipo/00000000-0000-4000-8000-0000000000a2/restablecer-password", { password_temporal: "Nueva-Temp-55" });
    assertEquals(r.status, 200, r.texto);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a2")?.debe_cambiar_password, true);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a2")?.password, "Nueva-Temp-55");
  });
});

Deno.test("restablecer: contraseña corta 400, otra organización 404, a sí mismo 400", async () => {
  await conMock({}, async (ctx) => {
    const corta = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/restablecer-password", { password_temporal: "123" });
    assertEquals(corta.status, 400);
    const otra = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a6/restablecer-password", { password_temporal: "Temporal-1234" });
    assertEquals(otra.status, 404);
    const yo = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a1/restablecer-password", { password_temporal: "Temporal-1234" });
    assertEquals(yo.status, 400);
    assertEquals(ctx.llamadasAuth.length, 0);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a6")?.password, PASSWORD_VIGENTE);
  });
});

Deno.test("restablecer: si falla auth, la bandera vuelve a su valor anterior", async () => {
  await conMock({ fallaUpdatePassword: true }, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/restablecer-password", { password_temporal: "Temporal-1234" });
    assertEquals(r.status, 500);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")?.debe_cambiar_password, false);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a3")?.password, PASSWORD_VIGENTE);
  });
});

Deno.test("desactivar / reactivar: activo y ban_duration en auth; no se borra nada", async () => {
  await conMock({}, async (ctx) => {
    const d = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/desactivar", {});
    assertEquals(d.status, 200, d.texto);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")?.activo, false);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a3")?.banned, true);
    const ban = ctx.llamadasAuth.find((l) => l.op === "updateUserById" && l.cuerpo?.ban_duration);
    assertEquals(ban?.cuerpo?.ban_duration, "876000h");
    assertEquals(ctx.escrituras.filter((e) => e.metodo === "DELETE").length, 0, "no se borra nada");
    assertEquals(ctx.llamadasAuth.some((l) => l.op === "deleteUser"), false);

    const r = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/reactivar", {});
    assertEquals(r.status, 200, r.texto);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")?.activo, true);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a3")?.banned, false);
    const unban = ctx.llamadasAuth.filter((l) => l.op === "updateUserById" && l.cuerpo?.ban_duration).pop();
    assertEquals(unban?.cuerpo?.ban_duration, "none");
  });
});

Deno.test("desactivar: nadie se desactiva a sí mismo; otra organización 404", async () => {
  await conMock({}, async (ctx) => {
    const yo = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a1/desactivar", {});
    assertEquals(yo.status, 400);
    assertEquals(yo.datos.codigo, "no_desactivarse");
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a1")?.activo, true);
    const otra = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a6/desactivar", {});
    assertEquals(otra.status, 404);
    assertEquals(ctx.llamadasAuth.length, 0);
  });
});

Deno.test("desactivar: el último admin/propietario activo no se puede desactivar (motor, estado que el middleware no deja pasar)", async () => {
  await conMock({}, async (ctx) => {
    // 00000000-0000-4000-8000-0000000000a1 queda como único admin/propietario activo; la actora (00000000-0000-4000-8000-0000000000a2) figura inactiva en datos.
    perfilDe(ctx, "00000000-0000-4000-8000-0000000000a0")!.activo = false;
    perfilDe(ctx, "00000000-0000-4000-8000-0000000000a2")!.activo = false;
    const cliente = createClient(Deno.env.get("SUPABASE_URL")!, "service-prueba");
    let error: any = null;
    try {
      await cambiarEstadoActivoMiembro(cliente, { orgId: ORG, actorId: "00000000-0000-4000-8000-0000000000a2", usuarioId: "00000000-0000-4000-8000-0000000000a1", activo: false });
    } catch (e) { error = e; }
    assertEquals(error?.status, 409);
    assertEquals(error?.codigo, "ultimo_admin");
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a1")?.activo, true);
    assertEquals(ctx.llamadasAuth.length, 0);
  });
});

Deno.test("desactivar: se puede desactivar a un admin si queda otro admin/propietario activo", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a2/desactivar", {});
    assertEquals(r.status, 200, r.texto);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a2")?.activo, false);
  });
});

Deno.test("desactivar: si falla el ban en auth, se revierte la bandera activo", async () => {
  await conMock({ fallaBan: true }, async (ctx) => {
    const r = await llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/desactivar", {});
    assertEquals(r.status, 500);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")?.activo, true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Cambio de contraseña propio
// ─────────────────────────────────────────────────────────────────────────────

Deno.test("POST /cuenta/password: actual incorrecta → 400 password_actual_incorrecta y no cambia nada", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-usuario", "POST", "/cuenta/password", { actual: "esta-no-es", nueva: "Otra-Clave-88" });
    assertEquals(r.status, 400);
    assertEquals(r.datos.codigo, "password_actual_incorrecta");
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a3")?.password, PASSWORD_VIGENTE);
    assertEquals(ctx.llamadasAuth.some((l) => l.op === "updateUserById"), false);
  });
});

Deno.test("POST /cuenta/password: actual correcta → cambia la contraseña y bandera en false", async () => {
  await conMock({}, async (ctx) => {
    const r = await llamar("tok-temporal", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: "Otra-Clave-88" });
    assertEquals(r.status, 200, r.texto);
    assertEquals(perfilDe(ctx, "00000000-0000-4000-8000-0000000000a4")?.debe_cambiar_password, false);
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a4")?.password, "Otra-Clave-88");
    assert(ctx.llamadasAuth.some((l) => l.op === "signIn" && l.cuerpo?.email === "temporal@leolca.internal"), "verifica la actual con signIn aparte");
  });
});

Deno.test("POST /cuenta/password: nueva corta o igual a la actual → 400", async () => {
  await conMock({}, async (ctx) => {
    const corta = await llamar("tok-usuario", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: "corta" });
    assertEquals(corta.status, 400);
    assertEquals(corta.datos.codigo, "password_invalida");
    const igual = await llamar("tok-usuario", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: PASSWORD_VIGENTE });
    assertEquals(igual.status, 400);
    assertEquals(igual.datos.codigo, "password_igual");
    assertEquals(ctx.llamadasAuth.some((l) => l.op === "updateUserById"), false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Middleware
// ─────────────────────────────────────────────────────────────────────────────

Deno.test("Middleware: con debe_cambiar_password una ruta normal da 403 y POST /cuenta/password pasa", async () => {
  await conMock({}, async (_ctx) => {
    const normal = await llamar("tok-temporal", "GET", "/equipo");
    assertEquals(normal.status, 403);
    assertEquals(normal.datos.codigo, "debe_cambiar_password");
    const otra = await llamar("tok-temporal", "GET", "/invitaciones");
    assertEquals(otra.status, 403);
    assertEquals(otra.datos.codigo, "debe_cambiar_password");
    const post = await llamar("tok-temporal", "POST", "/equipo/alta", altaValida());
    assertEquals(post.datos.codigo, "debe_cambiar_password");

    const pasa = await llamar("tok-temporal", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: "Otra-Clave-88" });
    assertEquals(pasa.status, 200, pasa.texto);

    const despues = await llamar("tok-temporal", "GET", "/equipo");
    assertEquals(despues.status, 200);
  });
});

Deno.test("Middleware: solo POST /cuenta/password es excepción (GET o variantes siguen bloqueados)", async () => {
  await conMock({}, async (_ctx) => {
    const get = await llamar("tok-temporal", "GET", "/cuenta/password");
    assertEquals(get.datos.codigo, "debe_cambiar_password");
    const variante = await llamar("tok-temporal", "POST", "/cuenta/password/extra", {});
    assertEquals(variante.datos.codigo, "debe_cambiar_password");
  });
});

Deno.test("Middleware: cuenta desactivada → 403 cuenta_desactivada en todo, incluida /cuenta/password", async () => {
  await conMock({}, async (ctx) => {
    for (const [m, ruta, cuerpo] of [
      ["GET", "/equipo", undefined],
      ["GET", "/invitaciones", undefined],
      ["POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: "Otra-Clave-88" }],
    ] as Array<[string, string, unknown]>) {
      const r = await llamar("tok-off", m, ruta, cuerpo);
      assertEquals(r.status, 403, ruta);
      assertEquals(r.datos.codigo, "cuenta_desactivada", ruta);
    }
    assertEquals(ctx.st.authUsers.find((u) => u.id === "00000000-0000-4000-8000-0000000000a5")?.password, PASSWORD_VIGENTE);
  });
});

Deno.test("Middleware: un perfil sin las columnas nuevas (antes de la migración) sigue entrando", async () => {
  await conMock({}, async (ctx) => {
    delete perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")!.activo;
    delete perfilDe(ctx, "00000000-0000-4000-8000-0000000000a3")!.debe_cambiar_password;
    const r = await llamar("tok-usuario", "GET", "/equipo");
    assertEquals(r.status, 200);
  });
});

Deno.test("GET /equipo incluye activo y debe_cambiar_password por miembro", async () => {
  await conMock({}, async (_ctx) => {
    const r = await llamar("tok-admin", "GET", "/equipo");
    assertEquals(r.status, 200);
    const porId = new Map<string, any>(r.datos.map((m: any) => [m.usuario_id, m]));
    assertEquals(porId.get("00000000-0000-4000-8000-0000000000a4").debe_cambiar_password, true);
    assertEquals(porId.get("00000000-0000-4000-8000-0000000000a4").activo, true);
    assertEquals(porId.get("00000000-0000-4000-8000-0000000000a5").activo, false);
    assertEquals(porId.get("00000000-0000-4000-8000-0000000000a5").debe_cambiar_password, false);
    assertEquals(porId.get("00000000-0000-4000-8000-0000000000a1").email, "admin@leolca.internal");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Ninguna contraseña en respuestas, logs ni tablas
// ─────────────────────────────────────────────────────────────────────────────

Deno.test("Ninguna respuesta ni log de estas rutas contiene la contraseña enviada, ni se escribe en tablas", async () => {
  const lotes: Banderas[] = [{}, { fallaCreateUser: true }, { fallaActualizarPerfilAlta: true }, { fallaUpdatePassword: true }, { fallaBan: true }];
  for (const banderas of lotes) {
    await conMock(banderas, async (ctx) => {
      const respuestas: string[] = [];
      const reg = async (p: Promise<{ texto: string }>) => { respuestas.push((await p).texto); };

      await reg(llamar("tok-admin", "POST", "/equipo/alta", altaValida({ password_temporal: MARCA })));
      await reg(llamar("tok-admin", "POST", "/equipo/alta", altaValida({ password_temporal: MARCA, email: "otro@leolca.internal", rol: "superman" })));
      await reg(llamar("tok-admin", "POST", "/equipo/alta", altaValida({ password_temporal: MARCA, email: "usuario@leolca.internal" })));
      await reg(llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/restablecer-password", { password_temporal: MARCA }));
      await reg(llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a0/restablecer-password", { password_temporal: MARCA }));
      await reg(llamar("tok-usuario", "POST", "/equipo/alta", altaValida({ password_temporal: MARCA })));
      await reg(llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a6/restablecer-password", { password_temporal: MARCA }));
      await reg(llamar("tok-admin", "POST", "/equipo/00000000-0000-4000-8000-0000000000a3/desactivar", {}));
      await reg(llamar("tok-admin", "POST", "/cuenta/password", { actual: MARCA, nueva: MARCA + "-n" }));
      await reg(llamar("tok-admin", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: MARCA }));
      await reg(llamar("tok-admin", "POST", "/cuenta/password", { actual: PASSWORD_VIGENTE, nueva: "x" + MARCA }));

      for (const t of respuestas) assert(!t.includes(MARCA), `respuesta con contraseña: ${t}`);
      for (const l of ctx.logs) assert(!l.includes(MARCA), `log con contraseña: ${l}`);
      for (const e of ctx.escrituras) assert(!JSON.stringify(e.cuerpo).includes(MARCA), `escritura a ${e.tabla} con contraseña`);
      assert(ctx.llamadasAuth.length > 0, "la prueba debe haber ejercitado auth");
      if (Object.keys(banderas).length > 0) assert(ctx.logs.length > 0, "con fallas simuladas deben quedar logs capturados (si no, la búsqueda no prueba nada)");
    });
  }
});

Deno.test("Los errores de estas rutas no repiten lo que mandó el usuario", async () => {
  await conMock({}, async (_ctx) => {
    const raro = "<script>raro-" + MARCA + "</script>";
    const r1 = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ email: raro }));
    const r2 = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ rol: raro }));
    const r3 = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ area_operativa: raro }));
    const r4 = await llamar("tok-admin", "POST", "/equipo/alta", altaValida({ nombre: raro, password_temporal: raro.slice(0, 5) }));
    for (const r of [r1, r2, r3, r4]) {
      assertEquals(r.status >= 400, true);
      assertNotEquals(r.texto.length, 0);
      assert(!r.texto.includes("raro-"), r.texto);
    }
  });
});

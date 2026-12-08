/**
 * Arnés de pruebas B2: un PostgREST mínimo en memoria sobre Deno.serve.
 *
 * Las pruebas de motor y de rutas apuntan SUPABASE_URL a este servidor, así que pasan por
 * supabase-js real (cabeceras Accept/Prefer, filtros eq/in/is, paginación offset/limit, etc.).
 * Soporta: GET con filtros, order, limit/offset y proyección de columnas simples; POST (insert,
 * con representación), PATCH y DELETE. Sin embebidos (no se usan en proyecto_costos.ts).
 * Emula las restricciones únicas que importan: partida activa en proyecto_gastos y
 * (operario, vigente_desde) en operario_costos_hora (responde 409 con code 23505, como PostgREST).
 *
 * No es un archivo de prueba (no termina en .test.ts).
 */

export type Fila = Record<string, any>;
export type Tablas = Record<string, Fila[]>;

export interface Peticion {
  metodo: string;
  tabla: string;
  query: string;
}

export interface OpcionesMock {
  /** token (sin "Bearer ") → usuario */
  usuarios: Record<string, { id: string; rol: "propietario" | "admin" | "usuario"; org: string }>;
  tablas: Tablas;
  /** Fuerza un error 500 de PostgREST cuando esta función devuelve true. */
  fallar?: (metodo: string, tabla: string) => boolean;
  /** Apaga la emulación de los índices únicos (para probar la validación previa del motor sin el índice). */
  sinUnicos?: boolean;
}

function cumple(fila: Fila, col: string, expr: string): boolean {
  const v = fila[col];
  const texto = v === null || v === undefined ? "null" : String(v);
  if (expr.startsWith("eq.")) return texto === expr.slice(3);
  if (expr.startsWith("neq.")) return texto !== expr.slice(4);
  if (expr.startsWith("is.")) return texto === expr.slice(3);
  if (expr.startsWith("in.(") && expr.endsWith(")")) {
    const vals = expr.slice(4, -1).split(",").map((s) => s.replace(/^"|"$/g, ""));
    return vals.includes(texto);
  }
  if (expr.startsWith("gte.")) return texto >= expr.slice(4);
  if (expr.startsWith("lte.")) return texto <= expr.slice(4);
  throw new Error(`Operador no soportado por el arnés: ${col}=${expr}`);
}

function filtrar(filas: Fila[], params: URLSearchParams): Fila[] {
  const reservados = new Set(["select", "order", "limit", "offset", "columns", "on_conflict"]);
  let out = filas;
  for (const [col, expr] of params.entries()) {
    if (reservados.has(col)) continue;
    out = out.filter((f) => cumple(f, col, expr));
  }
  return out;
}

function ordenar(filas: Fila[], order: string | null): Fila[] {
  if (!order) return filas;
  const claves = order.split(",").map((s) => {
    const [col, dir] = s.split(".");
    return { col, desc: dir === "desc" };
  });
  return [...filas].sort((a, b) => {
    for (const { col, desc } of claves) {
      const av = a[col] ?? "";
      const bv = b[col] ?? "";
      if (av < bv) return desc ? 1 : -1;
      if (av > bv) return desc ? -1 : 1;
    }
    return 0;
  });
}

function proyectar(filas: Fila[], select: string | null): Fila[] {
  if (!select || select === "*" || select.includes("(")) return filas;
  const cols = select.split(",").map((s) => s.trim()).filter(Boolean);
  return filas.map((f) => {
    const o: Fila = {};
    for (const c of cols) if (c in f) o[c] = f[c];
    return o;
  });
}

function violaUnico(tabla: string, nueva: Fila, tablas: Tablas): boolean {
  if (tabla === "proyecto_gastos" && nueva.partida_id && !nueva.anulado) {
    return (tablas.proyecto_gastos || []).some((g) => g.partida_id === nueva.partida_id && !g.anulado);
  }
  if (tabla === "operario_costos_hora") {
    return (tablas.operario_costos_hora || []).some((c) =>
      c.organizacion_id === nueva.organizacion_id && c.operario_id === nueva.operario_id && c.vigente_desde === nueva.vigente_desde
    );
  }
  return false;
}

export async function conMockPostgrest(
  opts: OpcionesMock,
  fn: (ctx: { tablas: Tablas; peticiones: Peticion[]; url: string }) => Promise<void>,
) {
  const tablas = opts.tablas;
  const peticiones: Peticion[] = [];
  let seq = 0;

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const accept = req.headers.get("accept") || "";
    const wantSingle = accept.includes("vnd.pgrst.object+json");
    const prefer = req.headers.get("prefer") || "";
    const quiereRep = prefer.includes("return=representation");

    if (url.pathname === "/auth/v1/user") {
      const token = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
      const u = opts.usuarios[token];
      if (!u) return json({ message: "invalid token" }, 401);
      return json({ id: u.id, email: `${u.id}@test.local`, user_metadata: {} });
    }

    const m = /^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname);
    if (!m) return json({ message: `ruta no soportada por el arnés: ${url.pathname}` }, 404);
    const tabla = m[1];
    peticiones.push({ metodo: req.method, tabla, query: url.search });
    if (opts.fallar?.(req.method, tabla)) {
      return json({ code: "XX000", message: `fallo inyectado en ${req.method} ${tabla}`, details: null, hint: null }, 500);
    }
    if (!tablas[tabla]) tablas[tabla] = [];
    const filas = tablas[tabla];

    if (req.method === "GET") {
      let sel = filtrar(filas, url.searchParams);
      sel = ordenar(sel, url.searchParams.get("order"));
      const offset = Number(url.searchParams.get("offset") || 0);
      const limit = url.searchParams.get("limit");
      sel = sel.slice(offset, limit ? offset + Number(limit) : undefined);
      sel = proyectar(sel, url.searchParams.get("select"));
      if (wantSingle) {
        if (sel.length === 1) return json(sel[0]);
        return json(
          { code: "PGRST116", details: `Results contain ${sel.length} rows, application/vnd.pgrst.object+json requires 1 row`, hint: null, message: "JSON object requested, multiple (or no) rows returned" },
          406,
        );
      }
      return json(sel);
    }

    if (req.method === "POST") {
      const cuerpo = await req.json();
      const nuevas: Fila[] = Array.isArray(cuerpo) ? cuerpo : [cuerpo];
      const creadas: Fila[] = [];
      for (const n of nuevas) {
        const fila: Fila = { id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date().toISOString(), ...n };
        if (tabla === "proyecto_gastos") {
          fila.anulado = fila.anulado ?? false;
          fila.motivo_anulacion = fila.motivo_anulacion ?? null;
          fila.anulado_en = fila.anulado_en ?? null;
        }
        if (!opts.sinUnicos && violaUnico(tabla, fila, tablas)) {
          return json({ code: "23505", message: `duplicate key value violates unique constraint en ${tabla}`, details: null, hint: null }, 409);
        }
        filas.push(fila);
        creadas.push(fila);
      }
      if (!quiereRep) return new Response(null, { status: 201 });
      const proy = creadas.map((f) => proyectar([f], url.searchParams.get("select"))[0]);
      return wantSingle ? json(proy[0], 201) : json(proy, 201);
    }

    if (req.method === "PATCH") {
      const cambios = await req.json();
      const objetivo = filtrar(filas, url.searchParams);
      for (const f of objetivo) Object.assign(f, cambios);
      if (!quiereRep) return new Response(null, { status: 204 });
      const proy = proyectar(objetivo, url.searchParams.get("select"));
      return wantSingle ? json(proy[0]) : json(proy);
    }

    if (req.method === "DELETE") {
      const objetivo = filtrar(filas, url.searchParams);
      tablas[tabla] = filas.filter((f) => !objetivo.includes(f));
      if (!quiereRep) return new Response(null, { status: 204 });
      return json(proyectar(objetivo, url.searchParams.get("select")));
    }

    return json({ message: "método no soportado" }, 405);
  });

  const addr = server.addr as Deno.NetAddr;
  const url = `http://127.0.0.1:${addr.port}`;
  const prev = {
    url: Deno.env.get("SUPABASE_URL"),
    anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  };
  Deno.env.set("SUPABASE_URL", url);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  try {
    await fn({ tablas, peticiones, url });
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import { mapearErrorRpcTarea } from "./motor/proyecto_tareas.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const U_OTRA = "bbbb0001-0000-4000-8000-000000000002";
const PROY_1 = "33330001-0000-4000-8000-000000000001";
const PROY_2 = "33330002-0000-4000-8000-000000000002";
const PROY_FUS = "33330003-0000-4000-8000-000000000003";
const PROY_CERR = "33330004-0000-4000-8000-000000000004";
const EQ_1 = "44440001-0000-4000-8000-000000000001";
const EQ_OTRO = "44440002-0000-4000-8000-000000000002";
const TAREA_OTRA = "55550099-0000-4000-8000-000000000099";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-b1-tareas" };

const jsonRes = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function conMockTareasB1(
  fn: (ctx: { tareas: any[] }) => Promise<void>,
) {
  const tareas: any[] = [
    {
      id: TAREA_OTRA,
      organizacion_id: ORG_B,
      proyecto_id: "99990001-0000-4000-8000-000000000001",
      orden_trabajo_id: null,
      titulo: "Tarea ajena",
      descripcion: null,
      estado: "pendiente",
      responsable_id: null,
      fecha_limite: null,
      posicion: 0,
      creado_por: U_OTRA,
      created_at: "2026-12-09T10:00:00Z",
      updated_at: "2026-12-09T10:00:00Z",
      completada_en: null,
    },
  ];
  let seq = 1;

  const proyectos = [
    { id: PROY_1, organizacion_id: ORG_A, folio: "PRY-0001", nombre: "Proyecto Activo", estado: "activo" },
    { id: PROY_2, organizacion_id: ORG_A, folio: "PRY-0002", nombre: "Otro Proyecto", estado: "activo" },
    { id: PROY_FUS, organizacion_id: ORG_A, folio: "PRY-0003", nombre: "Fusionado", estado: "fusionado" },
    { id: PROY_CERR, organizacion_id: ORG_A, folio: "PRY-0004", nombre: "Cerrado", estado: "cerrado" },
  ];
  const ordenes = [
    { id: EQ_1, organizacion_id: ORG_A, proyecto_id: PROY_1, nomenclatura_id: "01-LEO-1", etiqueta: "Eq 1", modelo: "Plat" },
    { id: EQ_OTRO, organizacion_id: ORG_A, proyecto_id: PROY_2, nomenclatura_id: "01-LEO-2", etiqueta: "Eq 2", modelo: "Plat" },
  ];
  const perfiles = [
    { organizacion_id: ORG_A, usuario_id: U_A, rol: "usuario", area_operativa: "Ventas" },
    { organizacion_id: ORG_B, usuario_id: U_OTRA, rol: "usuario", area_operativa: "Ventas" },
  ];

  const filtrar = (rows: any[], sp: URLSearchParams) => {
    let out = [...rows];
    for (const [k, v] of sp.entries()) {
      if (k === "select" || k === "order" || k === "limit" || k === "offset") continue;
      if (v.startsWith("eq.")) {
        const val = v.slice(3);
        out = out.filter((r) => String(r[k] ?? "") === val);
      }
    }
    return out;
  };

  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return jsonRes({ id: U_A, email: "ventas@leolca.mx" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const out = filtrar(perfiles, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out, wantSingle && out.length === 0 ? 406 : 200);
    }
    if (url.pathname === "/rest/v1/proyectos_pedido") {
      const out = filtrar(proyectos, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out, wantSingle && out.length === 0 ? 406 : 200);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      const out = filtrar(ordenes, url.searchParams);
      return jsonRes(wantSingle ? (out[0] ?? null) : out, wantSingle && out.length === 0 ? 406 : 200);
    }
    if (url.pathname === "/rest/v1/ajustes") {
      return jsonRes(wantSingle ? null : [], wantSingle ? 406 : 200);
    }
    if (url.pathname === "/rest/v1/proyecto_tareas") {
      if (req.method === "POST") {
        const body = await req.json();
        const rows = Array.isArray(body) ? body : [body];
        const inserted = rows.map((r) => {
          const id = `55550000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;
          const item = {
            id,
            organizacion_id: r.organizacion_id,
            proyecto_id: r.proyecto_id,
            orden_trabajo_id: r.orden_trabajo_id ?? null,
            titulo: r.titulo,
            descripcion: r.descripcion ?? null,
            estado: r.estado ?? "pendiente",
            responsable_id: r.responsable_id ?? null,
            fecha_limite: r.fecha_limite ?? null,
            posicion: r.posicion ?? 0,
            creado_por: r.creado_por ?? null,
            created_at: "2026-12-09T12:00:00Z",
            updated_at: "2026-12-09T12:00:00Z",
            completada_en: r.completada_en ?? null,
          };
          tareas.push(item);
          return item;
        });
        return jsonRes(wantSingle ? inserted[0] : inserted, 201);
      }
      if (req.method === "PATCH") {
        const body = await req.json();
        const matches = filtrar(tareas, url.searchParams);
        for (const m of matches) Object.assign(m, body, { updated_at: "2026-12-09T13:00:00Z" });
        return jsonRes(wantSingle ? (matches[0] ?? null) : matches, wantSingle && matches.length === 0 ? 406 : 200);
      }
      if (req.method === "DELETE") {
        const matches = filtrar(tareas, url.searchParams);
        for (const m of matches) {
          const i = tareas.indexOf(m);
          if (i >= 0) tareas.splice(i, 1);
        }
        return jsonRes(matches);
      }
      const out = filtrar(tareas, url.searchParams).sort((a, b) => a.posicion - b.posicion);
      return jsonRes(wantSingle ? (out[0] ?? null) : out, wantSingle && out.length === 0 ? 406 : 200);
    }
    if (url.pathname === "/rest/v1/rpc/mover_proyecto_tarea") {
      const body = await req.json();
      const t = tareas.find((x) => x.id === body.p_tarea_id && x.organizacion_id === body.p_org);
      if (!t) return jsonRes({ message: "tarea_no_encontrada: La tarea no existe." }, 400);
      const p = proyectos.find((x) => x.id === t.proyecto_id && x.organizacion_id === body.p_org);
      if (p && (p.estado === "cancelado" || p.estado === "fusionado")) {
        return jsonRes({ message: `proyecto_no_editable: Proyecto ${p.estado}` }, 400);
      }
      const nuevoEstado = body.p_nuevo_estado;
      const otras = tareas
        .filter((x) => x.organizacion_id === body.p_org && x.proyecto_id === t.proyecto_id && x.estado === nuevoEstado && x.id !== t.id)
        .sort((a, b) => a.posicion - b.posicion);
      const pos = Math.max(0, Math.min(Number(body.p_nueva_posicion || 0), otras.length));
      otras.splice(pos, 0, t);
      t.estado = nuevoEstado;
      t.completada_en = nuevoEstado === "hecha" ? (t.completada_en || "2026-12-09T15:00:00Z") : null;
      otras.forEach((item, idx) => {
        item.posicion = idx;
      });
      return jsonRes(t);
    }
    return jsonRes([]);
  });

  const addr = server.addr as Deno.NetAddr;
  const prev = {
    url: Deno.env.get("SUPABASE_URL"),
    anon: Deno.env.get("SUPABASE_ANON_KEY"),
    service: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  };
  Deno.env.set("SUPABASE_URL", `http://127.0.0.1:${addr.port}`);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service");
  try {
    await fn({ tareas });
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
}

Deno.test("Tareas B1: crear, mover reordenando, hecha llena/vacía completada_en", async () => {
  await conMockTareasB1(async ({ tareas }) => {
    // Crear 2 tareas en pendiente
    const r1 = await app.request(`/proyectos/${PROY_1}/tareas`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "Pedir ejes", orden_trabajo_id: EQ_1, responsable_id: U_A, fecha_limite: "2026-12-20" }),
    });
    assertEquals(r1.status, 201, await r1.clone().text());
    const t1 = await r1.json();
    assertEquals(t1.estado, "pendiente");
    assertEquals(t1.completada_en, null);

    const r2 = await app.request(`/proyectos/${PROY_1}/tareas`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "Enviar planos" }),
    });
    assertEquals(r2.status, 201);
    const t2 = await r2.json();

    // Mover t2 a en_proceso pos 0 y luego t1 a en_proceso pos 0 -> t1 queda en 0, t2 queda en 1
    const rm1 = await app.request(`/proyecto-tareas/${t2.id}/mover`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "en_proceso", posicion: 0 }),
    });
    assertEquals(rm1.status, 200);

    const rm2 = await app.request(`/proyecto-tareas/${t1.id}/mover`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "en_proceso", posicion: 0 }),
    });
    assertEquals(rm2.status, 200);
    const enProc = tareas.filter((x) => x.proyecto_id === PROY_1 && x.estado === "en_proceso").sort((a, b) => a.posicion - b.posicion);
    assertEquals(enProc.map((x) => x.id), [t1.id, t2.id]);
    assertEquals(enProc.map((x) => x.posicion), [0, 1]);

    // Pasar a hecha llena completada_en
    const rHecha = await app.request(`/proyecto-tareas/${t1.id}/mover`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "hecha", posicion: 0 }),
    });
    assertEquals(rHecha.status, 200);
    const jHecha = await rHecha.json();
    assertEquals(jHecha.estado, "hecha");
    assertEquals(Boolean(jHecha.completada_en), true);

    // Salir de hecha vacía completada_en
    const rSalir = await app.request(`/proyecto-tareas/${t1.id}/mover`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "pendiente", posicion: 0 }),
    });
    assertEquals(rSalir.status, 200);
    const jSalir = await rSalir.json();
    assertEquals(jSalir.estado, "pendiente");
    assertEquals(jSalir.completada_en, null);
  });
});

Deno.test("Tareas B1: equipo de otro proyecto -> 400, responsable otra org -> 400, tarea otra org -> 404, proyecto fusionado -> 409", async () => {
  await conMockTareasB1(async () => {
    // Equipo de otro proyecto -> 400 equipo_otro_proyecto
    const rEq = await app.request(`/proyectos/${PROY_1}/tareas`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "Validar", orden_trabajo_id: EQ_OTRO }),
    });
    assertEquals(rEq.status, 400);
    assertEquals((await rEq.json()).codigo, "equipo_otro_proyecto");

    // Responsable de otra organización -> 400 responsable_invalido
    const rResp = await app.request(`/proyectos/${PROY_1}/tareas`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "Validar", responsable_id: U_OTRA }),
    });
    assertEquals(rResp.status, 400);
    assertEquals((await rResp.json()).codigo, "responsable_invalido");

    // Tarea de otra organización -> 404 tarea_no_encontrada (en PUT y mover)
    const rOtraPut = await app.request(`/proyecto-tareas/${TAREA_OTRA}`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "Hack" }),
    });
    assertEquals(rOtraPut.status, 404);
    assertEquals((await rOtraPut.json()).codigo, "tarea_no_encontrada");

    const rOtraMov = await app.request(`/proyecto-tareas/${TAREA_OTRA}/mover`, {
      method: "PUT",
      headers: HEADERS,
      body: JSON.stringify({ estado: "hecha", posicion: 0 }),
    });
    assertEquals(rOtraMov.status, 404);
    assertEquals((await rOtraMov.json()).codigo, "tarea_no_encontrada");

    // Proyecto fusionado -> 409 proyecto_no_editable
    const rFus = await app.request(`/proyectos/${PROY_FUS}/tareas`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({ titulo: "No debe crearse" }),
    });
    assertEquals(rFus.status, 409);
    assertEquals((await rFus.json()).codigo, "proyecto_no_editable");
  });
});

Deno.test("Tareas B1 plantilla: primer clic crea 5 tareas; segundo clic no duplica abiertas", async () => {
  await conMockTareasB1(async () => {
    const r1 = await app.request(`/proyectos/${PROY_1}/tareas/plantilla`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({}),
    });
    assertEquals(r1.status, 201, await r1.clone().text());
    const j1 = await r1.json();
    assertEquals(j1.creadas, 5);
    assertEquals(j1.omitidas, 0);

    const r2 = await app.request(`/proyectos/${PROY_1}/tareas/plantilla`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify({}),
    });
    assertEquals(r2.status, 201);
    const j2 = await r2.json();
    assertEquals(j2.creadas, 0);
    assertEquals(j2.omitidas, 5);
  });
});

// ── Claude (revisión): huecos que dejaban mutantes vivos ──────────────────
function tareaFija(id: string, proyectoId: string, extra: Record<string, unknown> = {}) {
  return {
    id, organizacion_id: ORG_A, proyecto_id: proyectoId, orden_trabajo_id: null, titulo: "Fija", descripcion: null,
    estado: "pendiente", responsable_id: null, fecha_limite: null, posicion: 0, creado_por: U_A,
    created_at: "2026-12-09T10:00:00Z", updated_at: "2026-12-09T10:00:00Z", completada_en: null, ...extra,
  };
}

Deno.test("Tareas B1 (Claude): proyecto cerrado solo admite 'hecha'; plantilla 409; título > 200 → 400", async () => {
  await conMockTareasB1(async ({ tareas }) => {
    const antes = tareas.length;
    const r1 = await app.request(`/proyectos/${PROY_CERR}/tareas`, { method: "POST", headers: HEADERS, body: JSON.stringify({ titulo: "Nueva" }) });
    assertEquals(r1.status, 409);
    assertEquals((await r1.json()).codigo, "proyecto_no_editable");
    const r2 = await app.request(`/proyectos/${PROY_CERR}/tareas`, { method: "POST", headers: HEADERS, body: JSON.stringify({ titulo: "Ya hecha", estado: "hecha" }) });
    assertEquals(r2.status, 201);
    const r3 = await app.request(`/proyectos/${PROY_CERR}/tareas/plantilla`, { method: "POST", headers: HEADERS });
    assertEquals(r3.status, 409);
    assertEquals(tareas.length, antes + 1);
    const r4 = await app.request(`/proyectos/${PROY_1}/tareas`, { method: "POST", headers: HEADERS, body: JSON.stringify({ titulo: "x".repeat(201) }) });
    assertEquals(r4.status, 400);
    assertEquals((await r4.json()).codigo, "titulo_invalido");
  });
});

Deno.test("Tareas B1 (Claude): en proyecto fusionado no se edita ni se borra", async () => {
  await conMockTareasB1(async ({ tareas }) => {
    const id = "55550077-0000-4000-8000-000000000077";
    tareas.push(tareaFija(id, PROY_FUS));
    const r1 = await app.request(`/proyecto-tareas/${id}`, { method: "PUT", headers: HEADERS, body: JSON.stringify({ titulo: "Cambio" }) });
    assertEquals(r1.status, 409);
    const r2 = await app.request(`/proyecto-tareas/${id}`, { method: "DELETE", headers: HEADERS });
    assertEquals(r2.status, 409);
    const t = tareas.find((x) => x.id === id);
    assertEquals(t?.titulo, "Fija");
  });
});

Deno.test("Tareas B1 (Claude): vencida solo si no está hecha", async () => {
  await conMockTareasB1(async ({ tareas }) => {
    tareas.push(tareaFija("55550078-0000-4000-8000-000000000078", PROY_1, { fecha_limite: "2020-01-01", estado: "pendiente" }));
    tareas.push(tareaFija("55550079-0000-4000-8000-000000000079", PROY_1, { fecha_limite: "2020-01-01", estado: "hecha", posicion: 1 }));
    const res = await app.request(`/proyectos/${PROY_1}/tareas`, { headers: HEADERS });
    assertEquals(res.status, 200);
    const body = await res.json();
    const porId = new Map(body.items.map((t: any) => [t.id, t]));
    assertEquals((porId.get("55550078-0000-4000-8000-000000000078") as any).vencida, true);
    assertEquals((porId.get("55550079-0000-4000-8000-000000000079") as any).vencida, false);
    assertEquals(body.resumen.vencidas, 1);
  });
});

Deno.test("Tareas B1 (Claude): error desconocido de la RPC → 500 sin texto interno", () => {
  const e = mapearErrorRpcTarea({ message: "duplicate key value violates unique constraint secreto_idx" });
  assertEquals(e.status, 500);
  assertEquals(String(e.message).includes("secreto_idx"), false);
});

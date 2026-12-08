import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  derivarEstadoProduccionDesdeFilas,
  resumirFranjaProduccion,
} from "../../../../src/app/utils/estadoProduccionAlmacen.ts";
import { obtenerEstadoProduccionOTMotor } from "./checklist_almacen.ts";
import { app } from "../index.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const U_A = "aaaa0001-0000-4000-8000-000000000001";
const OT_1 = "33330001-0000-4000-8000-000000000001";
const HEADERS = { "content-type": "application/json", Authorization: "Bearer tok-fase-n" };

Deno.test("resumirFranjaProduccion: fase actual en proceso", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    ingresadaEl: "2026-12-08T10:00:00Z",
    faseActualId: "f2",
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Corte", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Ensamble de chasis", grupo: "principal" },
      { id: "f3", orden: 3, nombre: "Pintura", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-07T18:00:00Z" },
      { fase_id: "f2", estado: "en_proceso", fecha_fin: null },
      { fase_id: "f3", estado: "pendiente", fecha_fin: null },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.esPorEntrar, false);
  assertEquals(res.avisoPorEntrar, null);
  assertEquals(res.textoPrincipal, "En producción · Fase actual: Ensamble de chasis (en proceso)");
  assertEquals(res.textoCortoModal, "En producción · Ensamble de chasis (en proceso)");
  assertEquals(dto.fases.map((f) => f.estado), ["terminada", "en_proceso", "pendiente"]);
});

Deno.test("resumirFranjaProduccion: siguiente fase pendiente y equipo Por entrar", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "por_entrar",
    ingresadaEl: null,
    faseActualId: null,
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Suspensión", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "pendiente", fecha_fin: null },
      { fase_id: "f2", estado: "pendiente", fecha_fin: null },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.esPorEntrar, true);
  assertEquals(res.avisoPorEntrar, "Este equipo aún no entra a producción");
  assertEquals(dto.fase_actual, null);
  assertEquals(dto.siguiente_fase?.nombre, "Chasis");
  assertEquals(res.textoPrincipal, "Por entrar · Siguiente fase: Chasis");
});

Deno.test("resumirFranjaProduccion: todas las fases terminadas", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    faseActualId: null,
    fasesLinea: [
      { id: "f1", orden: 1, nombre: "Chasis", grupo: "principal" },
      { id: "f2", orden: 2, nombre: "Pintura", grupo: "principal" },
    ],
    ordenFases: [
      { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-06T12:00:00Z" },
      { fase_id: "f2", estado: "terminada", fecha_fin: "2026-12-07T12:00:00Z" },
    ],
  });

  const res = resumirFranjaProduccion(dto);
  assertEquals(res.todasTerminadas, true);
  assertEquals(res.textoPrincipal, "En producción · Todas las fases terminadas");
});

Deno.test("resumirFranjaProduccion: sin fases registradas devuelve lista vacía sin error", () => {
  const dto = derivarEstadoProduccionDesdeFilas({
    ordenId: OT_1,
    etapa: "en_produccion",
    faseActualId: null,
    fasesLinea: [],
    ordenFases: [],
  });
  const res = resumirFranjaProduccion(dto);
  assertEquals(res.sinFases, true);
  assertEquals(dto.fases.length, 0);
  assertEquals(res.textoPrincipal, "En producción · Sin fases de producción registradas");
});

Deno.test("obtenerEstadoProduccionOTMotor devuelve lista vacía si la orden no tiene linea_producto_id", async () => {
  const mockClient: any = {
    from: (table: string) => {
      if (table === "ordenes_trabajo") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () =>
                  Promise.resolve({
                    data: {
                      id: OT_1,
                      organizacion_id: ORG_A,
                      linea_producto_id: null,
                      etapa: "por_entrar",
                      ingresada_el: null,
                      fase_actual_id: null,
                    },
                    error: null,
                  }),
              }),
            }),
          }),
        };
      }
      throw new Error(`No debió consultar ${table}`);
    },
  };

  const res = await obtenerEstadoProduccionOTMotor(mockClient, { otId: OT_1, orgId: ORG_A });
  assertEquals(res.etapa, "por_entrar");
  assertEquals(res.fases.length, 0);
  assertEquals(res.fase_actual, null);
});

Deno.test("Ruta GET /ordenes-trabajo/:id/estado-produccion responde 200 con fase actual y 404 para otra org", async () => {
  let existeEnOrg = true;
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, (req) => {
    const url = new URL(req.url);
    const json = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const wantSingle = (req.headers.get("accept") || "").includes("vnd.pgrst.object+json");

    if (url.pathname === "/auth/v1/user") return json({ id: U_A, email: "alm@leolca.test" });
    if (url.pathname === "/rest/v1/perfiles_organizacion") {
      const row = { organizacion_id: ORG_A, usuario_id: U_A, rol: "usuario", area_operativa: "Almacén" };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/ordenes_trabajo") {
      if (!existeEnOrg) return json(wantSingle ? null : [], wantSingle ? 406 : 200);
      const row = {
        id: OT_1,
        organizacion_id: ORG_A,
        linea_producto_id: "lin-1",
        etapa: "en_produccion",
        ingresada_el: "2026-12-08T10:00:00Z",
        fase_actual_id: "f2",
      };
      return json(wantSingle ? row : [row]);
    }
    if (url.pathname === "/rest/v1/fases_produccion") {
      return json([
        { id: "f1", orden: 1, nombre: "Corte", grupo: "principal" },
        { id: "f2", orden: 2, nombre: "Chasis", grupo: "principal" },
      ]);
    }
    if (url.pathname === "/rest/v1/orden_fases") {
      return json([
        { fase_id: "f1", estado: "terminada", fecha_fin: "2026-12-07T15:00:00Z" },
        { fase_id: "f2", estado: "en_proceso", fecha_fin: null },
      ]);
    }
    return json([]);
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
    const rOk = await app.request(`/ordenes-trabajo/${OT_1}/estado-produccion`, { headers: HEADERS });
    assertEquals(rOk.status, 200, await rOk.clone().text());
    const j = await rOk.json();
    assertEquals(j.etapa, "en_produccion");
    assertEquals(j.fase_actual.nombre, "Chasis");
    assertEquals(j.fases.length, 2);

    existeEnOrg = false;
    const r404 = await app.request(`/ordenes-trabajo/${OT_1}/estado-produccion`, { headers: HEADERS });
    assertEquals(r404.status, 404);
  } finally {
    await server.shutdown();
    for (const [k, v] of [["SUPABASE_URL", prev.url], ["SUPABASE_ANON_KEY", prev.anon], ["SUPABASE_SERVICE_ROLE_KEY", prev.service]] as const) {
      if (v === undefined) Deno.env.delete(k);
      else Deno.env.set(k, v);
    }
  }
});

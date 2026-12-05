import { assertEquals, assertRejects } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  AREAS_OPERATIVAS,
  AREA_DESTINO_TODOS,
  AvisosError,
  mapearErrorAvisos,
  normalizarAreasDestino,
  emitirAvisoAutomaticoSeguro,
  crearAvisoManualMotor,
  actualizarAreaMiembroMotor,
  listarAvisosMotor,
  resolverEquiposVinculadosRecepcion,
} from "./avisos.ts";

const ORG_A = "11111111-1111-4111-8111-111111111111";
const USR_ADMIN = "aaaa0001-0000-4000-8000-000000000001";
const USR_PROD = "aaaa0002-0000-4000-8000-000000000002";
const ORD_1 = "33330001-0000-4000-8000-000000000001";

Deno.test("AREAS_OPERATIVAS contiene exactamente las 10 áreas oficiales", () => {
  assertEquals(AREAS_OPERATIVAS.length, 10);
  assertEquals(AREAS_OPERATIVAS.includes("Dirección"), true);
  assertEquals(AREAS_OPERATIVAS.includes("Producción"), true);
  assertEquals(AREAS_OPERATIVAS.includes("Cuentas por cobrar"), true);
  assertEquals(AREAS_OPERATIVAS.includes("Cuentas por pagar"), true);
});

Deno.test("normalizarAreasDestino deduplica, colapsa Todos y rechaza áreas inválidas", () => {
  assertEquals(normalizarAreasDestino(["Producción", "Almacén", "Producción"]), ["Producción", "Almacén"]);
  assertEquals(normalizarAreasDestino(["Producción", AREA_DESTINO_TODOS]), ["Todos"]);

  let errMsg = "";
  try {
    normalizarAreasDestino([]);
  } catch (e) {
    errMsg = (e as AvisosError).codigo;
  }
  assertEquals(errMsg, "areas_requeridas");

  let errInv = "";
  try {
    normalizarAreasDestino(["AreaInexistente"]);
  } catch (e) {
    errInv = (e as AvisosError).codigo;
  }
  assertEquals(errInv, "area_invalida");
});

Deno.test("emitirAvisoAutomaticoSeguro nunca lanza excepción aunque falle la RPC", async () => {
  const failingClient: any = {
    rpc: () => Promise.reject(new Error("DB timeout simulado")),
  };

  const res = await emitirAvisoAutomaticoSeguro(failingClient, {
    orgId: ORG_A,
    areasDestino: ["Producción", "Almacén"],
    eventoCodigo: "cotizacion_aprobada",
    claveDedupBase: "cotizacion_ordenes:123",
    titulo: "Nuevos equipos",
    mensaje: "Se crearon 2 equipos",
  });

  assertEquals(res.ok, false);
  assertEquals(res.insertados, 0);
  assertEquals(res.error, "DB timeout simulado");
});

Deno.test("emitirAvisoAutomaticoSeguro envía clave_dedup única por área y respeta duplicados", async () => {
  const seen = new Set<string>();
  const mockClient: any = {
    rpc: (_name: string, args: Record<string, unknown>) => {
      const k = String(args.p_clave_dedup);
      if (seen.has(k)) {
        return Promise.resolve({ data: { insertado: false, duplicado: true, aviso: null }, error: null });
      }
      seen.add(k);
      return Promise.resolve({ data: { insertado: true, duplicado: false, aviso: { id: k } }, error: null });
    },
  };

  const r1 = await emitirAvisoAutomaticoSeguro(mockClient, {
    orgId: ORG_A,
    areasDestino: ["Producción", "Almacén"],
    eventoCodigo: "cotizacion_aprobada",
    claveDedupBase: "cot:1",
    titulo: "T",
    mensaje: "M",
  });
  assertEquals(r1.insertados, 2);
  assertEquals(r1.duplicados, 0);

  const r2 = await emitirAvisoAutomaticoSeguro(mockClient, {
    orgId: ORG_A,
    areasDestino: ["Producción", "Almacén"],
    eventoCodigo: "cotizacion_aprobada",
    claveDedupBase: "cot:1",
    titulo: "T",
    mensaje: "M",
  });
  assertEquals(r2.insertados, 0);
  assertEquals(r2.duplicados, 2);
});

Deno.test("crearAvisoManualMotor rechaza mensajes vacíos o >500 caracteres", async () => {
  const dummy: any = {};
  await assertRejects(
    () =>
      crearAvisoManualMotor(dummy, {
        orgId: ORG_A,
        autorId: USR_ADMIN,
        autorNombre: "Admin",
        areasDestino: ["Producción"],
        mensaje: "   ",
      }),
    AvisosError,
    "mensaje",
  );

  await assertRejects(
    () =>
      crearAvisoManualMotor(dummy, {
        orgId: ORG_A,
        autorId: USR_ADMIN,
        autorNombre: "Admin",
        areasDestino: ["Producción"],
        mensaje: "a".repeat(501),
      }),
    AvisosError,
    "500",
  );
});

Deno.test("actualizarAreaMiembroMotor rechaza usuario normal (no admin/propietario)", async () => {
  const mockClient: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: { rol: "usuario" }, error: null }),
          }),
        }),
      }),
    }),
  };

  await assertRejects(
    () =>
      actualizarAreaMiembroMotor(mockClient, {
        orgId: ORG_A,
        actorId: USR_PROD,
        usuarioId: USR_PROD,
        areaOperativa: "Dirección",
      }),
    Error,
    "administrador",
  );
});

Deno.test("listarAvisosMotor aplica filtro de org y área para usuario regular", async () => {
  const appliedFilters: Array<{ op: string; col: string; val: unknown }> = [];
  const mockClient: any = {
    from: (table: string) => {
      if (table === "perfiles_organizacion") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { rol: "usuario", area_operativa: "Producción" }, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "avisos_area") {
        const chain: any = {
          select: () => chain,
          eq: (col: string, val: unknown) => {
            appliedFilters.push({ op: "eq", col, val });
            return chain;
          },
          in: (col: string, val: unknown) => {
            appliedFilters.push({ op: "in", col, val });
            return chain;
          },
          order: () => chain,
          limit: () => chain,
          then: (resolve: any) => resolve({ data: [], error: null }),
        };
        return chain;
      }
      return {};
    },
  };

  const res = await listarAvisosMotor(mockClient, { orgId: ORG_A, usuarioId: USR_PROD });
  assertEquals(res.area_usuario, "Producción");
  assertEquals(
    appliedFilters.some((f) => f.op === "eq" && f.col === "organizacion_id" && f.val === ORG_A),
    true,
  );
  assertEquals(
    appliedFilters.some(
      (f) =>
        f.op === "in" &&
        f.col === "area_destino" &&
        Array.isArray(f.val) &&
        f.val.includes("Producción") &&
        f.val.includes("Todos"),
    ),
    true,
  );
});

Deno.test("resolverEquiposVinculadosRecepcion devuelve vacío si factura no tiene compra ni proyecto", async () => {
  const mockClient: any = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: { id: "fac-1", folio: "F-100", compra_id: null, proyecto_id: null }, error: null }),
          }),
        }),
      }),
    }),
  };

  const res = await resolverEquiposVinculadosRecepcion(mockClient, ORG_A, { facturaId: "fac-1" });
  assertEquals(res.equipos.length, 0);
  assertEquals(res.folioReferencia, "F-100");
  assertEquals(res.proyectoId, null);
});

Deno.test("resolverEquiposVinculadosRecepcion devuelve equipo ligado por orden_trabajo_id", async () => {
  const mockClient: any = {
    from: (table: string) => {
      if (table === "ordenes_trabajo") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                eq: () => ({
                  limit: () =>
                    Promise.resolve({
                      data: [{ id: ORD_1, nomenclatura_id: "01-LEO011226-1", etiqueta: null, proyecto_id: null }],
                      error: null,
                    }),
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
        }),
      };
    },
  };

  const res = await resolverEquiposVinculadosRecepcion(mockClient, ORG_A, { ordenTrabajoId: ORD_1 });
  assertEquals(res.equipos.length, 1);
  assertEquals(res.equipos[0].nomenclatura_id, "01-LEO011226-1");
});

Deno.test("N2: listarAvisosMotor aplica tope máximo de 100 al parámetro limite", async () => {
  let limiteAplicado: number | null = null;
  const mockClient: any = {
    from: (table: string) => {
      if (table === "perfiles_organizacion") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => Promise.resolve({ data: { rol: "admin", area_operativa: "Dirección" }, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === "avisos_area") {
        const chain: any = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: (n: number) => {
            limiteAplicado = n;
            return chain;
          },
          then: (resolve: any) => resolve({ data: [], error: null }),
        };
        return chain;
      }
      return {};
    },
  };

  await listarAvisosMotor(mockClient, { orgId: ORG_A, usuarioId: USR_ADMIN, limite: 500 });
  assertEquals(limiteAplicado, 100);
});

Deno.test("N4: mapearErrorAvisos traduce aviso_otra_area a 403 con mensaje de área", () => {
  const mapped = mapearErrorAvisos({ message: "aviso_otra_area: El aviso no corresponde a tu área." });
  assertEquals(mapped.status, 403);
  assertEquals(mapped.codigo, "aviso_otra_area");
  assertEquals(mapped.message, "El aviso no corresponde a tu área.");
});

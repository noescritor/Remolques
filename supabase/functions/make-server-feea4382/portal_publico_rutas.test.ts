import { assertEquals, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { app } from "./index.ts";
import { desenvolverMetadata } from "./motor/item_metadata.ts";
import { sanitizarItemPortal } from "./motor/portal_publico.ts";
import { nombreItemCotizacion } from "../../../src/app/utils/nombreItemCotizacion.ts";
import { obtenerConfiguracion, normalizarResumenLineas } from "../../../src/app/utils/configuracionEquipo.ts";
import { valorDesdeTextoVolumen } from "../../../src/app/utils/volumenGondola.ts";
import {
  calcularTotalesCotizacionServiciosAware,
  totalItemServicio,
} from "../../../src/app/utils/calculations.ts";
import { normalizarAjustes } from "../../../src/app/utils/ajustes.ts";
import { decidirLogoEncabezado } from "../../../src/app/utils/logo.ts";

const ORG_ID = "00000000-0000-0000-0000-000000000099";
const TOKEN_VALIDO = "tok-portal-test-seguro-001";

// Números centinela distintos para cada campo interno/sensible
const CENTINELAS = {
  itemCostoUnitario: 771101,
  ajusteCostoUnitario: 771102,
  productoGondolaCosto: 771103,
  productoGondolaUltimoCosto: 771104,
  productoGondolaStock: 771105,
  servicioSetupCosto: 771106,
  servicioRecurCosto: 771107,
  clienteLimiteCredito: 771108,
  clienteDiasCredito: 771109,
  cotizacionCostoIndirecto: 771110,
  cotizacionComisionFijo: 771111,
  ajustesCostoInterno: 771112,
  productoNoUsadoId: "prod-secreto-no-usado-771113",
  productoNoUsadoNombre: "PRODUCTO_SECRETO_NO_COTIZADO_771114",
  productoNoUsadoCosto: 771115,
  grupoCostoColado: 771116,
};

function crearDatasetCotizacionPortal() {
  const prodGondola = {
    id: "prod-gondola-1",
    organizacion_id: ORG_ID,
    nombre: "Góndola Hardox",
    descripcion: "Caja de volteo de alta resistencia",
    tipo: "gondola",
    costo: CENTINELAS.productoGondolaCosto,
    ultimo_costo_compra: CENTINELAS.productoGondolaUltimoCosto,
    ultimo_costo_compra_fecha: "2026-11-20",
    stock: CENTINELAS.productoGondolaStock,
    precio: 650000,
    sku: "GND-45",
  };

  const prodServicio = {
    id: "prod-servicio-1",
    organizacion_id: ORG_ID,
    nombre: "Telemetría GPS Flotilla",
    descripcion: "Monitoreo satelital y alertas",
    tipo: "servicio",
    costo: 999999,
    stock: 0,
    servicio: {
      modo: "hibrido",
      periodo: "mensual",
      min_meses: 12,
      setup_precio: 8500,
      setup_costo: CENTINELAS.servicioSetupCosto,
      recur_precio: 1200,
      recur_costo: CENTINELAS.servicioRecurCosto,
      por_asiento: true,
      precio_por_asiento: 250,
      asientos_incluidos: 2,
    },
  };

  const prodNoUsado = {
    id: CENTINELAS.productoNoUsadoId,
    organizacion_id: ORG_ID,
    nombre: CENTINELAS.productoNoUsadoNombre,
    tipo: "bien",
    costo: CENTINELAS.productoNoUsadoCosto,
    stock: 42,
  };

  const cotizacion = {
    id: "cot-portal-1",
    organizacion_id: ORG_ID,
    cliente_id: "cli-portal-1",
    folio: "COT-2026-0099",
    fecha: "2026-11-29",
    estado: "Enviada",
    validez_dias: 15,
    descripcion: "Suministro de góndola y telemetría",
    nota: "Entrega en planta Puebla.",
    con_factura: true,
    subtotal: 676900,
    iva: 108304,
    total: 785204,
    token_publico: TOKEN_VALIDO,
    token_expira_en: "2099-12-31T23:59:59.000Z",
    costos_indirectos: { mano_obra: CENTINELAS.cotizacionCostoIndirecto },
    comisiones_pago: { fijo: CENTINELAS.cotizacionComisionFijo },
    notas_internas: "Margen negociado confidencial",
    cliente: {
      id: "cli-portal-1",
      organizacion_id: ORG_ID,
      nombre_razon_social: "Transportes del Centro SA de CV",
      nombre_contacto: "Ing. Carlos Ruiz",
      correo: "carlos@transportes.example.com",
      telefono: "222-123-4567",
      ciudad: "Puebla",
      estado: "Puebla",
      rfc: "TCE010101AAA",
      limite_credito: CENTINELAS.clienteLimiteCredito,
      dias_credito: CENTINELAS.clienteDiasCredito,
      notas: "Cliente moroso en 2024",
    },
    items: [
      {
        id: "item-1",
        cotizacion_id: "cot-portal-1",
        organizacion_id: ORG_ID,
        producto_id: "prod-gondola-1",
        posicion: 1,
        cantidad: 1,
        unidad: "pza",
        descripcion: "Góndola Hardox",
        precio_unitario: 650000,
        costo_unitario: CENTINELAS.itemCostoUnitario,
        total_item: 650000,
        iva_item: 104000,
        metadata: {
          numero_proyecto: "PRJ-G-45",
          incluir_setup: null,
          meses_cobrados: null,
          asientos_extra: null,
          configuracion: {
            modelo_id: "mod-gondola",
            grupos: {
              volumen: {
                ...valorDesdeTextoVolumen("38"),
                costo_unitario: 771117,
              },
              tina_material: {
                opcion: "hardox_450",
                texto: "Hardox 450",
                costo: 771118,
              },
              rines: "aluminio",
              costo_oculto: CENTINELAS.grupoCostoColado,
            },
            resumen_lineas: [
              { etiqueta: "Volumen", valor: "38 M3", costo_interno: 771199 },
              { etiqueta: "Tina", valor: "Hardox 450" },
            ],
            ajustes: [
              {
                concepto: "Refuerzo chasis",
                costo_unitario: CENTINELAS.ajusteCostoUnitario,
                precio_unitario: 15000,
              },
            ],
          },
        },
      },
      {
        id: "item-2",
        cotizacion_id: "cot-portal-1",
        organizacion_id: ORG_ID,
        producto_id: "prod-servicio-1",
        posicion: 2,
        cantidad: 1,
        unidad: "srv",
        descripcion: "Telemetría GPS Flotilla",
        precio_unitario: 26900,
        costo_unitario: 5400,
        total_item: 26900,
        iva_item: 4304,
        metadata: {
          numero_proyecto: "PRJ-SRV-1",
          incluir_setup: true,
          meses_cobrados: 12,
          asientos_extra: 2,
        },
      },
    ],
  };

  const ajustesData = {
    nombre_empresa: "IDEALLY Remolques",
    tagline: "Arte · Diseño · Ingeniería",
    direccion: "Parque Industrial Puebla",
    telefono: "222-999-0000",
    email: "ventas@ideally.example.com",
    sitio_web: "https://ideally.example.com",
    logo_url: "https://cdn.example.com/logo.png",
    logo: "data:image/png;base64,AAA",
    logo_claro: "data:image/png;base64,BBB",
    logo_mostrar_nombre: true,
    cuenta_bancaria: "012345678901234567",
    iva_por_defecto: 0.16,
    costo_hora_taller: CENTINELAS.ajustesCostoInterno,
    webhook_secreto: "whsec_secreto_no_exponer",
  };

  return {
    cotizacion,
    ajustesData,
    productos: [prodGondola, prodServicio, prodNoUsado],
  };
}

function iniciarMockSupabasePortal(dataset = crearDatasetCotizacionPortal()) {
  const server = Deno.serve({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const pathname = url.pathname;

    if (pathname === "/auth/v1/user") {
      return new Response(JSON.stringify({ error: "invalid_token" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname.startsWith("/rest/v1/")) {
      const table = pathname.slice("/rest/v1/".length);
      const accept = req.headers.get("accept") || "";
      const isSingle = accept.includes("application/vnd.pgrst.object+json");

      if (table === "cotizaciones" && req.method === "GET") {
        const tok = (url.searchParams.get("token_publico") || "").replace(/^eq\./, "");
        if (tok === TOKEN_VALIDO) {
          const selectParam = url.searchParams.get("select") || "";
          let cotSalida: any = dataset.cotizacion;
          const matchItems = selectParam.match(/items:items_cotizacion\(([^)]+)\)/);
          if (matchItems && !matchItems[1].includes("*")) {
            const cols = matchItems[1].split(",").map((s) => s.trim()).filter(Boolean);
            cotSalida = {
              ...dataset.cotizacion,
              items: (dataset.cotizacion.items || []).map((it: any) => {
                const proy: Record<string, any> = {};
                for (const col of cols) {
                  if (col in it) proy[col] = it[col];
                }
                return proy;
              }),
            };
          }
          return new Response(JSON.stringify(isSingle ? cotSalida : [cotSalida]), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ code: "PGRST116", message: "0 rows" }), {
          status: 406,
          headers: { "content-type": "application/json" },
        });
      }

      if (table === "ajustes" && req.method === "GET") {
        const row = { id: ORG_ID, data: dataset.ajustesData };
        return new Response(JSON.stringify(isSingle ? row : [row]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      if (table === "productos" && req.method === "GET") {
        let lista = dataset.productos;
        const idIn = url.searchParams.get("id") || "";
        if (idIn.startsWith("in.(") && idIn.endsWith(")")) {
          const ids = idIn
            .slice(4, -1)
            .split(",")
            .map((s) => s.replace(/^"|"$/g, "").trim());
          lista = lista.filter((p) => ids.includes(p.id));
        }
        return new Response(JSON.stringify(lista), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
  });

  const addr = server.addr as Deno.NetAddr;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    cerrar: async () => {
      await server.shutdown();
    },
  };
}

function resumirPortalYPdf(payload: any) {
  const ajustes = normalizarAjustes(payload.ajustes);
  const productos: any[] = payload.productos || [];
  const idx = productos.reduce<Record<string, any>>((acc, p) => {
    if (p?.id) acc[p.id] = p;
    return acc;
  }, {});
  const items: any[] = payload.items || [];

  const nombres = items.map((item) => {
    const prod = item.producto_id ? idx[item.producto_id] : undefined;
    return nombreItemCotizacion(prod, item);
  });

  const lineas = items.map((item) => {
    const cfg = obtenerConfiguracion(item);
    return normalizarResumenLineas(cfg?.resumen_lineas);
  });

  const importes = items.map((item) => {
    const prod = item.producto_id ? idx[item.producto_id] : undefined;
    if (prod?.tipo === "servicio" && prod.servicio) {
      return totalItemServicio(item, prod, payload.con_factura !== false ? ajustes.iva_por_defecto : 0).total;
    }
    const base = (item.cantidad ?? 0) * (item.precio_unitario ?? 0);
    return payload.con_factura !== false ? base * (1 + ajustes.iva_por_defecto) : base;
  });

  const totalesPdf = calcularTotalesCotizacionServiciosAware(
    items,
    idx,
    ajustes.iva_por_defecto,
    payload.con_factura !== false,
  );

  const logo = decidirLogoEncabezado(ajustes, "oscuro");

  return {
    folio: payload.folio,
    cliente: payload.cliente?.nombre_razon_social,
    nombres,
    lineas,
    importes,
    totalesCotizacion: {
      subtotal: payload.subtotal,
      iva: payload.iva,
      total: payload.total,
    },
    totalesPdf: {
      subtotal: totalesPdf.subtotal,
      iva: totalesPdf.iva,
      total: totalesPdf.total,
    },
    logo,
  };
}

Deno.test("A. GET /portal/:token no filtra costos, stock, crédito ni productos ajenos y conserva portal + PDF idénticos", async () => {
  const dataset = crearDatasetCotizacionPortal();
  const mock = iniciarMockSupabasePortal(dataset);

  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  Deno.env.set("SUPABASE_URL", mock.baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    // Referencia "antes" con el dataset completo (items desenvueltos como en el PDF interno)
    const resumenAntes = resumirPortalYPdf({
      ...dataset.cotizacion,
      items: dataset.cotizacion.items.map(desenvolverMetadata),
      ajustes: dataset.ajustesData,
      productos: dataset.productos,
    });

    const res = await app.fetch(new Request(`http://localhost/portal/${TOKEN_VALIDO}`, { method: "GET" }));
    assertEquals(res.status, 200);
    const body = await res.json();
    const jsonTexto = JSON.stringify(body);

    // Ningún centinela puede aparecer en el JSON público
    for (const [nombre, valor] of Object.entries(CENTINELAS)) {
      assert(
        !jsonTexto.includes(String(valor)),
        `Se filtró el centinela '${nombre}' (${valor}) en GET /portal/:token`,
      );
    }

    // Ningún campo de metadata, costo o dato interno debe existir en la respuesta
    assertEquals("organizacion_id" in body, false);
    assertEquals("costos_indirectos" in body, false);
    assertEquals("comisiones_pago" in body, false);
    assertEquals("notas_internas" in body, false);
    assertEquals("limite_credito" in body.cliente, false);
    assertEquals("dias_credito" in body.cliente, false);
    assertEquals("rfc" in body.cliente, false);
    assertEquals("costo_hora_taller" in body.ajustes, false);
    assertEquals("webhook_secreto" in body.ajustes, false);

    // Solo los 2 productos usados en las partidas (nunca prodNoUsado)
    assertEquals(body.productos.length, 2);
    for (const prod of body.productos) {
      assertEquals("costo" in prod, false);
      assertEquals("ultimo_costo_compra" in prod, false);
      assertEquals("stock" in prod, false);
      if (prod.servicio) {
        assertEquals("setup_costo" in prod.servicio, false);
        assertEquals("recur_costo" in prod.servicio, false);
      }
    }

    // Items sin metadata ni costo_unitario, y configuracion solo con grupos + resumen_lineas
    assertEquals(body.items.length, 2);
    for (const item of body.items) {
      assertEquals("metadata" in item, false);
      assertEquals("costo_unitario" in item, false);
      assertEquals("organizacion_id" in item, false);
    }
    const itemGondola = body.items[0];
    assertEquals(itemGondola.numero_proyecto, "PRJ-G-45");
    assertEquals(Object.keys(itemGondola.configuracion).sort(), ["grupos", "resumen_lineas"]);
    assertEquals(Object.keys(itemGondola.configuracion.grupos).sort(), ["tina_material", "volumen"]);
    assertEquals("rines" in itemGondola.configuracion.grupos, false);
    assertEquals("costo_oculto" in itemGondola.configuracion.grupos, false);
    assertEquals(itemGondola.configuracion.grupos.volumen, { opcion: "personalizado", m3: 38, raw: "38" });
    assertEquals(itemGondola.configuracion.grupos.tina_material, { opcion: "hardox_450", texto: "Hardox 450" });
    assert(!jsonTexto.includes("771117"), "Se filtró costo_unitario dentro de grupos.volumen");
    assert(!jsonTexto.includes("771118"), "Se filtró costo dentro de grupos.tina_material");
    assertEquals(itemGondola.configuracion.resumen_lineas, [
      { etiqueta: "Volumen", valor: "38 M3" },
      { etiqueta: "Tina", valor: "Hardox 450" },
    ]);

    const itemServicio = body.items[1];
    assertEquals(itemServicio.incluir_setup, true);
    assertEquals(itemServicio.meses_cobrados, 12);
    assertEquals(itemServicio.asientos_extra, 2);

    // Equivalencia exacta de portal y PDF (góndola con volumen + servicio):
    // mismos nombres, líneas, importes, totales y logo
    const resumenDespues = resumirPortalYPdf(body);
    assertEquals(resumenDespues, resumenAntes);
    assertEquals(resumenDespues.nombres, ["Góndola Hardox 38 M3", "Telemetría GPS Flotilla"]);
  } finally {
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevService === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevService);
    await mock.cerrar();
  }
});

Deno.test("B. authMiddleware solo exime health y las 4 rutas exactas del portal; otras rutas con 'portal' dan 401", async () => {
  const dataset = crearDatasetCotizacionPortal();
  const mock = iniciarMockSupabasePortal(dataset);

  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  Deno.env.set("SUPABASE_URL", mock.baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    // 1. Health responde sin sesión
    const resHealth = await app.fetch(new Request("http://localhost/health", { method: "GET" }));
    assertEquals(resHealth.status, 200);

    // 2. Las 4 rutas públicas del portal responden sin sesión (no 401)
    const rGet = await app.fetch(new Request(`http://localhost/portal/${TOKEN_VALIDO}`, { method: "GET" }));
    assertEquals(rGet.status, 200);

    const rAprobar = await app.fetch(
      new Request(`http://localhost/portal/${TOKEN_VALIDO}/aprobar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    assert(rAprobar.status !== 401, `POST /portal/:token/aprobar no debe exigir sesión (dio ${rAprobar.status})`);

    const rRechazar = await app.fetch(
      new Request(`http://localhost/portal/${TOKEN_VALIDO}/rechazar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ comentario: "" }),
      }),
    );
    assert(rRechazar.status !== 401, `POST /portal/:token/rechazar no debe exigir sesión (dio ${rRechazar.status})`);

    const rCambios = await app.fetch(
      new Request(`http://localhost/portal/${TOKEN_VALIDO}/solicitar-cambios`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ comentario: "" }),
      }),
    );
    assert(
      rCambios.status !== 401,
      `POST /portal/:token/solicitar-cambios no debe exigir sesión (dio ${rCambios.status})`,
    );

    // 3. Otras rutas con 'portal' como parámetro o segmento DEBEN dar 401 sin sesión
    const rutasPrivadas = [
      { method: "GET", path: "/ordenes-trabajo/portal/despiece" },
      { method: "GET", path: "/ordenes-trabajo/portal/ficha" },
      { method: "GET", path: "/clientes/portal/info" },
      { method: "GET", path: "/portal/tok-1/extra" },
      { method: "DELETE", path: `/portal/${TOKEN_VALIDO}` },
      { method: "GET", path: "/clientes/health" },
    ];
    for (const ruta of rutasPrivadas) {
      const r = await app.fetch(new Request(`http://localhost${ruta.path}`, { method: ruta.method }));
      assertEquals(
        r.status,
        401,
        `${ruta.method} ${ruta.path} debe exigir sesión (401), pero respondió ${r.status}`,
      );
    }

    // 4. generar-token-portal sigue exigiendo sesión (401)
    const rGen = await app.fetch(
      new Request("http://localhost/cotizaciones/cot-123/generar-token-portal", {
        method: "POST",
      }),
    );
    assertEquals(rGen.status, 401);
  } finally {
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevService === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevService);
    await mock.cerrar();
  }
});

Deno.test("R2-D1. Portal conserva volumen real (valorDesdeTextoVolumen), forma antigua y tina_material con/sin acento y sin centinelas", () => {
  const productos = [
    { nombre: "Semirremolque Gondola", tipo: "producto" },
    { nombre: "Góndola Hardox", tipo: "producto" },
  ];

  const casos: Array<{ nombre: string; grupos: Record<string, unknown>; centinelas: number[] }> = [
    {
      nombre: "volumen 30 (valorDesdeTextoVolumen)",
      grupos: {
        volumen: { ...valorDesdeTextoVolumen("30"), costo_unitario: 881001, margen: 881002 },
        rines: [{ opcion: "aluminio", costo: 881003 }],
      },
      centinelas: [881001, 881002, 881003],
    },
    {
      nombre: "volumen 38 (valorDesdeTextoVolumen)",
      grupos: {
        volumen: { ...valorDesdeTextoVolumen("38"), costo: 881004 },
      },
      centinelas: [881004],
    },
    {
      nombre: "volumen 50 (valorDesdeTextoVolumen)",
      grupos: {
        volumen: { ...valorDesdeTextoVolumen("50"), costo: 881005 },
      },
      centinelas: [881005],
    },
    {
      nombre: "volumen decimal 37.5 (valorDesdeTextoVolumen)",
      grupos: {
        volumen: { ...valorDesdeTextoVolumen("37.5"), costo: 881006 },
      },
      centinelas: [881006],
    },
    {
      nombre: "forma antigua { opcion: 'm3_30' }",
      grupos: {
        volumen: { opcion: "m3_30", costo_unitario: 881007 },
      },
      centinelas: [881007],
    },
    {
      nombre: "solo tina_material (objeto + arreglo con subcampos permitidos y centinela)",
      grupos: {
        tina_material: [
          {
            opcion: "hardox_450",
            clave: "tina_h450",
            valor: "450",
            texto: "Hardox 450",
            cantidad: 1,
            marca: "SSAB",
            medida: "3/16",
            costo_unitario: 881008,
          },
        ],
      },
      centinelas: [881008],
    },
  ];

  for (const prod of productos) {
    for (const caso of casos) {
      const itemAntes = {
        id: "it-r2",
        descripcion: "",
        metadata: {
          configuracion: {
            grupos: caso.grupos,
            resumen_lineas: [{ etiqueta: "Spec", valor: caso.nombre }],
          },
        },
      };

      const itemDespues = sanitizarItemPortal(itemAntes);
      const nombreSistema = nombreItemCotizacion(prod, itemAntes);
      const nombrePortal = nombreItemCotizacion(prod, itemDespues);

      assertEquals(
        nombrePortal,
        nombreSistema,
        `Desfase en '${prod.nombre}' / '${caso.nombre}': sistema='${nombreSistema}' vs portal='${nombrePortal}'`,
      );

      // Solo volumen y/o tina_material permitidos en grupos
      for (const k of Object.keys(itemDespues.configuracion?.grupos || {})) {
        assert(k === "volumen" || k === "tina_material", `Clave no permitida en grupos: ${k}`);
      }

      // Ningún centinela de costo dentro de objetos o arreglos puede salir en el JSON
      const json = JSON.stringify(itemDespues);
      for (const c of caso.centinelas) {
        assert(!json.includes(String(c)), `Se filtró centinela ${c} en '${caso.nombre}'`);
      }
    }
  }
});

Deno.test("R2-D2. GET /portal/:token devuelve numero_proyecto, incluir_setup, meses_cobrados y asientos_extra desde columnas cuando metadata está vacío", async () => {
  const dataset = crearDatasetCotizacionPortal();
  // Colocar los 4 campos en las columnas de items_cotizacion y dejar metadata vacío
  dataset.cotizacion.items = [
    {
      id: "item-cols-1",
      cotizacion_id: "cot-portal-1",
      organizacion_id: ORG_ID,
      producto_id: "prod-servicio-1",
      posicion: 1,
      cantidad: 1,
      unidad: "srv",
      descripcion: "Telemetría GPS Flotilla",
      precio_unitario: 1200,
      costo_unitario: 999111,
      total_item: 6600,
      iva_item: 1056,
      numero_proyecto: "PRJ-COL-77",
      incluir_setup: false,
      meses_cobrados: 3,
      asientos_extra: 4,
      metadata: {},
    } as any,
  ];

  const mock = iniciarMockSupabasePortal(dataset);
  const prevUrl = Deno.env.get("SUPABASE_URL");
  const prevAnon = Deno.env.get("SUPABASE_ANON_KEY");
  const prevService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  Deno.env.set("SUPABASE_URL", mock.baseUrl);
  Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");

  try {
    const res = await app.fetch(new Request(`http://localhost/portal/${TOKEN_VALIDO}`, { method: "GET" }));
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.items.length, 1);
    const item = body.items[0];
    assertEquals(item.numero_proyecto, "PRJ-COL-77");
    assertEquals(item.incluir_setup, false);
    assertEquals(item.meses_cobrados, 3);
    assertEquals(item.asientos_extra, 4);
    assertEquals("metadata" in item, false);
    assertEquals("costo_unitario" in item, false);
  } finally {
    if (prevUrl === undefined) Deno.env.delete("SUPABASE_URL");
    else Deno.env.set("SUPABASE_URL", prevUrl);
    if (prevAnon === undefined) Deno.env.delete("SUPABASE_ANON_KEY");
    else Deno.env.set("SUPABASE_ANON_KEY", prevAnon);
    if (prevService === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", prevService);
    await mock.cerrar();
  }
});

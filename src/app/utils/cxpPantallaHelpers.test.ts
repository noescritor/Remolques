import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  interpretarResultadoImportacionCfdi,
  construirPayloadConfirmarDuplicado,
  calcularFiltrosTrasCrearFactura,
} from "./cxpPantallaHelpers.ts";

declare const Deno: any;

Deno.test("D1 XML: interpreta la forma real del motor (ok/error/ya_importado) y mapea nombre de archivo por posición", async () => {
  const motor = await import("../../../supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts");
  // Obtener un detalle REAL de error directamente de importarCFDIsMotor
  const fakeClient = { from: () => ({ select: () => ({ eq: () => ({ then: (ok: any) => ok({ data: [], error: null }) }) }) }) };
  const resErr = await motor.importarCFDIsMotor(fakeClient, "org-1", [{ xml_contenido: "" }]);

  const dataReal = {
    importadas: 1,
    proveedores_creados: 0,
    detalles: [
      { uuid_fiscal: "UUID-OK-1", folio: "A-100", factura_id: "fac-1", ok: true },
      ...resErr.detalles,
      { uuid_fiscal: "UUID-DUP-3", folio: "A-300", ok: false, ya_importado: true, error: "UUID ya registrado" },
    ],
  };

  const candidatos = [
    { nombre_archivo: "factura_buena.xml", cfdi: { folio: "A-100", uuid: "UUID-OK-1" } },
    { nombre_archivo: "factura_rota.xml" },
    { nombre_archivo: "factura_repetida.xml", cfdi: { folio: "A-300", uuid: "UUID-DUP-3" } },
  ];

  const resumen = interpretarResultadoImportacionCfdi(dataReal, candidatos);
  assertEquals(resumen.importadas, 1);
  assertEquals(resumen.errores, 1);
  assertEquals(resumen.repetidas, 1);
  assertEquals(resumen.debeCerrarModal, false);
  assertEquals(resumen.filas[0].archivo, "factura_buena.xml");
  assertEquals(resumen.filas[0].tipo, "importada");
  assertEquals(resumen.filas[1].archivo, "factura_rota.xml");
  assertEquals(resumen.filas[1].tipo, "error");
  assertEquals(resumen.filas[1].motivo, "Contenido XML inválido o vacío");
  assertEquals(resumen.filas[2].archivo, "factura_repetida.xml");
  assertEquals(resumen.filas[2].tipo, "repetida");

  // Solo cierra el modal cuando importadas > 0, errores === 0 y repetidas === 0
  const todoOk = interpretarResultadoImportacionCfdi(
    { importadas: 1, detalles: [{ ok: true, folio: "A-100", uuid_fiscal: "U1", factura_id: "f1" }] },
    [{ nombre_archivo: "ok.xml" }]
  );
  assertEquals(todoOk.debeCerrarModal, true);

  // Nunca cierra si importadas === 0
  const cero = interpretarResultadoImportacionCfdi(
    { importadas: 0, detalles: resErr.detalles },
    [{ nombre_archivo: "mala.xml" }]
  );
  assertEquals(cero.debeCerrarModal, false);
});

Deno.test("D2 Confirmar repetida: reenvía exactamente payloadEnvio con subtotal, impuestos y descuento", () => {
  const payloadOriginal = {
    proveedor_id: "prov-1",
    folio: "F-200",
    fecha_emision: "2026-11-28",
    moneda: "MXN",
    importe: 1160,
    subtotal: 1000,
    impuestos_trasladados: 160,
    impuestos_retenidos: 0,
    descuento: 50,
    partidas: [{ tipo: "concepto", descripcion: "Placa", cantidad: 1, precio_unitario: 1000, importe: 1000 }],
  };

  const confirmado = construirPayloadConfirmarDuplicado(payloadOriginal);
  assertEquals(confirmado.confirmo_duplicado, true);
  assertEquals(confirmado.subtotal, 1000);
  assertEquals(confirmado.impuestos_trasladados, 160);
  assertEquals(confirmado.impuestos_retenidos, 0);
  assertEquals(confirmado.descuento, 50);
  assertEquals(confirmado.partidas.length, 1);
});

Deno.test("D5 Factura recién creada: limpia filtros que la excluirían y fuerza recientes + página 1", () => {
  const nuevos = calcularFiltrosTrasCrearFactura(
    {
      proveedorFiltro: "prov-viejo",
      estadoFiltro: "pagada",
      monedaFiltro: "USD",
      soloVencidas: true,
      busqueda: "OTRO-FOLIO",
      orden: "vencimiento",
      page: 4,
    },
    { proveedor_id: "prov-nuevo", moneda: "MXN" }
  );

  assertEquals(nuevos.proveedorFiltro, "todos");
  assertEquals(nuevos.estadoFiltro, "todas");
  assertEquals(nuevos.monedaFiltro, "todas");
  assertEquals(nuevos.soloVencidas, false);
  assertEquals(nuevos.busqueda, "");
  assertEquals(nuevos.orden, "recientes");
  assertEquals(nuevos.page, 1);

  // Si el proveedor/moneda ya coinciden con la factura nueva, se conservan
  const compatibles = calcularFiltrosTrasCrearFactura(
    {
      proveedorFiltro: "prov-nuevo",
      estadoFiltro: "abierta",
      monedaFiltro: "MXN",
      soloVencidas: false,
      busqueda: "",
      orden: "vencimiento",
      page: 3,
    },
    { proveedor_id: "prov-nuevo", moneda: "MXN" }
  );
  assertEquals(compatibles.proveedorFiltro, "prov-nuevo");
  assertEquals(compatibles.estadoFiltro, "abierta");
  assertEquals(compatibles.monedaFiltro, "MXN");
  assertEquals(compatibles.orden, "recientes");
  assertEquals(compatibles.page, 1);
});

Deno.test("D3 Búsqueda: CxpFacturasTab no vuelve a filtrar localmente las facturas devueltas por el servidor", () => {
  const src = Deno.readTextFileSync("src/app/components/Finanzas/CxpFacturasTab.tsx");
  assertEquals(src.includes("const facturasFiltradas = facturas;"), true);
});

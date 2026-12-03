import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { guardarFacturaConPartidasMotor } from "./cuentas_por_pagar.ts";
import {
  UNIDADES_SAT,
  esClaveUnidadSatValida,
  esUnidadSatConocida,
  nombreUnidadSat,
  etiquetaUnidadSat,
  normalizarClaveUnidadSat,
  tipoPartidaLlevaUnidad,
} from "../../../../src/app/utils/unidadesSat.ts";

const ORG = "org-unidades-test";

function crearMockRpcGuardar() {
  const rpcCalls: Array<{ fn: string; params: any }> = [];
  const client = {
    from() {
      const q: any = {
        select() { return q; },
        eq() { return q; },
        neq() { return q; },
        gte() { return q; },
        lte() { return q; },
        limit() { return q; },
        then(res: any) { return Promise.resolve({ data: [], count: 0, error: null }).then(res); },
      };
      return q;
    },
    async rpc(fn: string, params: any) {
      rpcCalls.push({ fn, params });
      return {
        data: {
          ok: true,
          factura_id: params.p_factura_id || "fac-nueva-1",
          importe: params.p_importe,
          partidas_guardadas: (params.p_partidas || []).length,
        },
        error: null,
      };
    },
  };
  return { client, rpcCalls };
}

Deno.test("unidadesSat: el catalogo devuelve el nombre de cada clave y 'Otra: XXX' para claves desconocidas", () => {
  const esperados: Record<string, string> = {
    H87: "Pieza",
    KGM: "Kilogramo",
    TNE: "Tonelada",
    MTR: "Metro",
    MTK: "Metro cuadrado",
    MTQ: "Metro cúbico",
    LTR: "Litro",
    SET: "Juego / Conjunto",
    PR: "Par",
    KT: "Kit",
    XBX: "Caja",
    E48: "Unidad de servicio",
    ACT: "Actividad",
  };

  assertEquals(UNIDADES_SAT.length >= 13, true);
  for (const [clave, nombre] of Object.entries(esperados)) {
    assertEquals(esUnidadSatConocida(clave), true);
    assertEquals(nombreUnidadSat(clave), nombre);
    assertEquals(etiquetaUnidadSat(clave), nombre);
    assertEquals(esClaveUnidadSatValida(clave), true);
  }

  // Clave desconocida (ej. desde un XML) -> "Otra: XXX"
  assertEquals(esUnidadSatConocida("XXX"), false);
  assertEquals(nombreUnidadSat("xxx"), "Otra: XXX");
  assertEquals(etiquetaUnidadSat("LBR"), "Otra: LBR");

  // Vacío / null -> null en nombreUnidadSat y "—" en etiquetaUnidadSat
  assertEquals(nombreUnidadSat(null), null);
  assertEquals(nombreUnidadSat(""), null);
  assertEquals(etiquetaUnidadSat(null), "—");
  assertEquals(normalizarClaveUnidadSat("  kgm "), "KGM");

  // Validaciones de formato (1 a 3 alfanuméricos)
  assertEquals(esClaveUnidadSatValida("kilos"), false);
  assertEquals(esClaveUnidadSatValida("KG-1"), false);
  assertEquals(esClaveUnidadSatValida("PR"), true);
  assertEquals(esClaveUnidadSatValida("H87"), true);

  // Tipos que llevan o no llevan unidad
  assertEquals(tipoPartidaLlevaUnidad("concepto"), true);
  assertEquals(tipoPartidaLlevaUnidad("otro_cargo"), true);
  assertEquals(tipoPartidaLlevaUnidad("impuesto_trasladado"), false);
  assertEquals(tipoPartidaLlevaUnidad("retencion"), false);
  assertEquals(tipoPartidaLlevaUnidad("descuento"), false);
});

Deno.test("guardarFacturaConPartidasMotor: guarda partidas manuales con KGM, MTR y LTR en mayusculas", async () => {
  const { client, rpcCalls } = crearMockRpcGuardar();
  await guardarFacturaConPartidasMotor(client, ORG, null, {
    proveedor_id: "prov-1",
    folio: "F-UNI-1",
    fecha_emision: "2026-12-03",
    moneda: "MXN",
    importe: 3000,
    partidas: [
      { tipo: "concepto", descripcion: "Placa A36", cantidad: 40, precio_unitario: 25, importe: 1000, clave_unidad: "kgm" },
      { tipo: "concepto", descripcion: "Perfil PTR", cantidad: 10, precio_unitario: 100, importe: 1000, clave_unidad: "MTR" },
      { tipo: "concepto", descripcion: "Pintura epóxica", cantidad: 20, precio_unitario: 50, importe: 1000, clave_unidad: "ltr" },
    ],
  });

  assertEquals(rpcCalls.length, 1);
  const pOut = rpcCalls[0].params.p_partidas;
  assertEquals(pOut[0].clave_unidad, "KGM");
  assertEquals(pOut[1].clave_unidad, "MTR");
  assertEquals(pOut[2].clave_unidad, "LTR");
});

Deno.test("guardarFacturaConPartidasMotor: partida sin unidad o de impuesto/descuento guarda clave_unidad = null", async () => {
  const { client, rpcCalls } = crearMockRpcGuardar();
  await guardarFacturaConPartidasMotor(client, ORG, null, {
    proveedor_id: "prov-1",
    folio: "F-UNI-2",
    fecha_emision: "2026-12-03",
    moneda: "MXN",
    importe: 1160,
    partidas: [
      { tipo: "concepto", descripcion: "Insumo sin unidad", cantidad: 1, precio_unitario: 1000, importe: 1000 },
      { tipo: "impuesto_trasladado", descripcion: "IVA 16%", cantidad: 1, precio_unitario: 160, importe: 160, clave_unidad: "H87" },
    ],
  });

  const pOut = rpcCalls[0].params.p_partidas;
  assertEquals(pOut[0].clave_unidad, null);
  assertEquals(pOut[1].clave_unidad, null);
});

Deno.test("guardarFacturaConPartidasMotor: clave_unidad invalida ('kilos') devuelve 400", async () => {
  const { client } = crearMockRpcGuardar();
  const err: any = await assertRejects(() =>
    guardarFacturaConPartidasMotor(client, ORG, null, {
      proveedor_id: "prov-1",
      folio: "F-UNI-3",
      fecha_emision: "2026-12-03",
      moneda: "MXN",
      importe: 500,
      partidas: [
        { tipo: "concepto", descripcion: "Acero", cantidad: 10, precio_unitario: 50, importe: 500, clave_unidad: "kilos" },
      ],
    })
  );
  assertEquals(err.status, 400);
  assertEquals(err.message, "La unidad debe ser una clave SAT válida (ej. H87, KGM, MTR)");
});

Deno.test("guardarFacturaConPartidasMotor: editar solo descripcion conserva clave_unidad = LTR y clave_sat = 31211604", async () => {
  const { client, rpcCalls } = crearMockRpcGuardar();
  await guardarFacturaConPartidasMotor(client, ORG, "fac-xml-1", {
    proveedor_id: "prov-1",
    folio: "F-XML-1",
    fecha_emision: "2026-12-01",
    moneda: "MXN",
    importe: 1600,
    partidas: [
      {
        tipo: "concepto",
        descripcion: "Pintura poliuretano (descripción editada)",
        cantidad: 160,
        precio_unitario: 10,
        importe: 1600,
        clave_unidad: "LTR",
        clave_sat: "31211604",
      },
    ],
  });

  assertEquals(rpcCalls.length, 1);
  const pOut = rpcCalls[0].params.p_partidas;
  assertEquals(pOut[0].descripcion, "Pintura poliuretano (descripción editada)");
  assertEquals(pOut[0].clave_unidad, "LTR");
  assertEquals(pOut[0].clave_sat, "31211604");
});

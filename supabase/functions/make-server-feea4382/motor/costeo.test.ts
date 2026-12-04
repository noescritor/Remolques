import { assertEquals, assert } from "https://deno.land/std@0.192.0/testing/asserts.ts";
import { costear, validarAjustes } from "./costeo.ts";
import { resolverReceta } from "./resolver_receta.ts";
import { generarEspecificacion } from "./texto_especificacion.ts";
import * as fixtureData from "./fixtures/datos_costeo_plataforma_40x2.json" with { type: "json" };
import * as fixtureDolly from "./fixtures/datos_costeo_dolly.json" with { type: "json" };
import * as fixtureGondola from "./fixtures/datos_costeo_gondola.json" with { type: "json" };
import type { DatosCosteo, Configuracion, AjusteManual } from "./tipos.ts";

const datosBase = fixtureData.default as DatosCosteo;
const datosDolly = fixtureDolly.default as DatosCosteo;
const datosGondolaA36 = fixtureGondola.default.gondola_a36 as unknown as DatosCosteo;
const datosGondolaHardox = fixtureGondola.default.gondola_hardox450 as unknown as DatosCosteo;

Deno.test("Prueba dorada: Plataforma 40 ft 2 ejes - costeo exacto contra Excel Leolca", () => {
  const config: Configuracion = {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master",
      patin: "hj",
      piso: "laminado_plastico",
      abs: "2e_sin_retractil"
    }
  };

  const ajustes: AjusteManual[] = [
    {
      concepto: "Líneas sin concepto en el Excel (pendiente de aclarar con el dueño)",
      cantidad: 2,
      costo_unitario: 15000
    },
    {
      concepto: "Líneas sin concepto en el Excel (pendiente de aclarar con el dueño)",
      cantidad: 1,
      costo_unitario: 1485
    }
  ];

  const res = costear(datosBase, config, ajustes);

  // Valores exactos al centavo
  assertEquals(res.secciones.acero.total, 128211.69);
  assertEquals(res.secciones.kits_fijos.total, 45685.98);
  assertEquals(res.secciones.opciones.total, 169400.96);
  assertEquals(res.secciones.mano_obra.total, 22930.00);
  assertEquals(res.secciones.ajustes.total, 31485.00);
  assertEquals(res.costo, 397713.63);
  assertEquals(res.indirectos_pct, 0.025);
  assertEquals(res.indirectos, 9942.84);
  assertEquals(res.costo_con_indirectos, 407656.47);
  assertEquals(res.utilidad_pct, 0.22);
  assertEquals(res.ganancia, 89684.42);
  assertEquals(res.precio_sugerido, 497340.89);

  // Margen sobre precio = utilidad / precio_sugerido
  assert(res.margen_sobre_precio !== null);
  const diffMargen = Math.abs(res.margen_sobre_precio - (89684.42 / 497340.89));
  assert(diffMargen < 0.0001);
  assert(res.margen_sobre_costo !== null);
  const diffMargenCosto = Math.abs(res.margen_sobre_costo - (89684.42 / 407656.47));
  assert(diffMargenCosto < 0.0001);

  // Confianza y pendientes
  assertEquals(res.confianza, "estimada");
  assertEquals(res.pendientes.length, 1);
  assertEquals(res.pendientes[0].tipo, "sin_precio");
  assert(res.pendientes[0].detalle.toLowerCase().includes("puentes de suspensión"));
  assert(!res.pendientes.some(p => p.tipo === "variante_supuesta"));
});

Deno.test("Adicional 1: por_eje con 3 ejes escala proporcionalmente suspensión y ejes", () => {
  const datos3Ejes: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  datos3Ejes.modelo.num_ejes = 3;

  const config: Configuracion = {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master"
    }
  };

  const res2 = costear(datosBase, config);
  const res3 = costear(datos3Ejes, config);

  const lineaSusp2 = res2.secciones.opciones.lineas.find(l => l.concepto.includes("suspension"));
  const lineaSusp3 = res3.secciones.opciones.lineas.find(l => l.concepto.includes("suspension"));
  assert(lineaSusp2 && lineaSusp3);
  assertEquals(lineaSusp2.cantidad, 2);
  assertEquals(lineaSusp3.cantidad, 3);
  assertEquals(lineaSusp3.importe, Math.round((lineaSusp2.importe * 1.5) * 100) / 100);

  const lineaEje2 = res2.secciones.opciones.lineas.find(l => l.concepto.includes("eje"));
  const lineaEje3 = res3.secciones.opciones.lineas.find(l => l.concepto.includes("eje"));
  assert(lineaEje2 && lineaEje3);
  assertEquals(lineaEje2.cantidad, 2);
  assertEquals(lineaEje3.cantidad, 3);
  assertEquals(lineaEje3.importe, Math.round((lineaEje2.importe * 1.5) * 100) / 100);
});

Deno.test("Adicional 2: opción elegida sin renglón en opcion_costos → pendiente opcion_sin_costo y confianza no completa", () => {
  const config: Configuracion = {
    grupos: {
      suspension: "marca_rara_no_catalogada"
    }
  };

  const res = costear(datosBase, config);
  const pendiente = res.pendientes.find(p => p.tipo === "opcion_sin_costo");
  assert(pendiente !== undefined);
  assert(pendiente.detalle.includes("marca_rara_no_catalogada"));
  assert(res.confianza !== "completa");
});

Deno.test("Adicional 3: modelo sin acero o procesos → confianza incompleta y precio_sugerido null", () => {
  const datosSinAcero: DatosCosteo = {
    ...datosBase,
    receta_acero: []
  };

  const resSinAcero = costear(datosSinAcero, { grupos: {} });
  assertEquals(resSinAcero.confianza, "incompleta");
  assertEquals(resSinAcero.precio_sugerido, null);
  assert(resSinAcero.pendientes.some(p => p.tipo === "modelo_sin_costos"));

  const datosSinProcesos: DatosCosteo = {
    ...datosBase,
    procesos: []
  };

  const resSinProcesos = costear(datosSinProcesos, { grupos: {} });
  assertEquals(resSinProcesos.confianza, "incompleta");
  assertEquals(resSinProcesos.precio_sugerido, null);
  assert(resSinProcesos.pendientes.some(p => p.tipo === "modelo_sin_costos"));
});

Deno.test("Adicional 4: utilidad_pct o indirectos_pct nulo → precio_sugerido null y pendiente", () => {
  const datosSinUtilidad: DatosCosteo = {
    ...datosBase,
    utilidad_pct: null
  };

  const resSinUtil = costear(datosSinUtilidad, { grupos: {} });
  assertEquals(resSinUtil.precio_sugerido, null);
  assertEquals(resSinUtil.margen_sobre_precio, null);
  assert(resSinUtil.pendientes.some(p => p.tipo === "ganancia_no_definida"));

  const datosSinIndirectos: DatosCosteo = {
    ...datosBase,
    indirectos_pct: null
  };

  const resSinInd = costear(datosSinIndirectos, { grupos: {} });
  assertEquals(resSinInd.precio_sugerido, null);
  assertEquals(resSinInd.indirectos, null);
  assertEquals(resSinInd.costo_con_indirectos, null);
  assertEquals(resSinInd.margen_sobre_precio, null);
  assert(resSinInd.pendientes.some(p => p.tipo === "indirectos_no_definidos"));
});

Deno.test("Adicional 5: ajustes con descuento negativo resta del costo", () => {
  const config: Configuracion = {
    grupos: {
      suspension: "fleet_master"
    }
  };

  const resSinAjustes = costear(datosBase, config, []);
  const ajusteDescuento: AjusteManual[] = [
    { concepto: "Descuento por volumen", cantidad: 1, costo_unitario: -15000 }
  ];

  const resConDescuento = costear(datosBase, config, ajusteDescuento);
  assertEquals(resConDescuento.secciones.ajustes.total, -15000);
  assertEquals(resConDescuento.costo, Math.round((resSinAjustes.costo - 15000) * 100) / 100);
});

Deno.test("Adicional 6: validación de ajustes rechaza entradas no numéricas o inválidas", () => {
  // Ajustes no arreglo
  assertEquals(validarAjustes("no es un arreglo").valido, false);
  assertEquals(validarAjustes(12345).valido, false);

  // Ajuste con concepto inválido
  assertEquals(validarAjustes([{ concepto: 123, cantidad: 1, costo_unitario: 100 }]).valido, false);

  // Ajuste con cantidad <= 0 o no finita
  assertEquals(validarAjustes([{ concepto: "test", cantidad: 0, costo_unitario: 100 }]).valido, false);
  assertEquals(validarAjustes([{ concepto: "test", cantidad: -2, costo_unitario: 100 }]).valido, false);
  assertEquals(validarAjustes([{ concepto: "test", cantidad: NaN, costo_unitario: 100 }]).valido, false);
  assertEquals(validarAjustes([{ concepto: "test", cantidad: Infinity, costo_unitario: 100 }]).valido, false);

  // Ajuste con costo_unitario no numérico o no finito
  assertEquals(validarAjustes([{ concepto: "test", cantidad: 1, costo_unitario: "100" }]).valido, false);
  assertEquals(validarAjustes([{ concepto: "test", cantidad: 1, costo_unitario: NaN }]).valido, false);

  // Ajustes válidos (incluso con costo negativo para descuento)
  assertEquals(validarAjustes(undefined).valido, true);
  assertEquals(validarAjustes(null).valido, true);
  assertEquals(validarAjustes([]).valido, true);
  assertEquals(validarAjustes([{ concepto: "Descuento", cantidad: 1, costo_unitario: -500 }]).valido, true);
});

Deno.test("Adicional 7: cuando todos los materiales de acero tienen precio asignado → confianza completa", () => {
  const datosCompletos: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  // Asignar precio al puente de suspensión
  const puente = datosCompletos.receta_acero.find(r => r.nombre.includes("PUENTES DE SUSPENSIÓN"));
  assert(puente !== undefined);
  puente.costo = 700;
  puente.descripcion = 'PTR a 2 x 6"';

  const config: Configuracion = {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master",
      patin: "hj",
      piso: "laminado_plastico",
      abs: "2e_sin_retractil"
    }
  };

  const res = costear(datosCompletos, config);
  assertEquals(res.pendientes.length, 0);
  assertEquals(res.confianza, "completa");
  assert(res.precio_sugerido !== null);
});

Deno.test("Adicional 8: las 12 líneas de kits fijos traen el campo seccion poblado", () => {
  const res = costear(datosBase, { grupos: {} });
  assertEquals(res.secciones.kits_fijos.lineas.length, 12);
  for (const l of res.secciones.kits_fijos.lineas) {
    assert(typeof l.seccion === "string" && l.seccion.length > 0);
  }
  // Verificar secciones esperadas en la fixture
  const secciones = res.secciones.kits_fijos.lineas.map(l => l.seccion);
  assert(secciones.includes("tornilleria"));
  assert(secciones.includes("luz"));
  assert(secciones.includes("pintura"));
  assert(secciones.includes("consumibles"));
  assert(secciones.includes("otros"));
});

Deno.test("Adicional 9: modelo con costos_derivados_de sale estimada con variante_supuesta y con precio_sugerido", () => {
  const datosDerivados: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  datosDerivados.costos_derivados_de = {
    id: "00000000-0000-0000-0000-000000000040",
    nombre: "PLATAFORMA 2 40 FT"
  };

  const config: Configuracion = {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master",
      patin: "hj",
      piso: "laminado_plastico",
      abs: "2e_sin_retractil"
    }
  };

  const res = costear(datosDerivados, config);
  assertEquals(res.confianza, "estimada");
  assert(res.precio_sugerido !== null);

  const pendiente = res.pendientes.find(p => p.tipo === "variante_supuesta");
  assert(pendiente !== undefined);
  assert(pendiente.detalle.includes("PLATAFORMA 2 40 FT"));
  assert(pendiente.detalle.includes("no hay desglose propio de esta variante"));
});

Deno.test("Adicional 10: con escala por_largo el piso de 45 ft cuesta 45/40 del de 40 ft", () => {
  const datos40: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  const optPiso40 = datos40.opcion_costos.find(oc => oc.grupo_clave === "piso" && oc.opcion_clave === "laminado_plastico");
  assert(optPiso40);
  optPiso40.escala = "por_largo";

  const datos45: DatosCosteo = JSON.parse(JSON.stringify(datos40));
  datos45.modelo.largo_ft = 45;

  const config: Configuracion = {
    grupos: {
      piso: "laminado_plastico"
    }
  };

  const res40 = costear(datos40, config);
  const res45 = costear(datos45, config);

  const linea40 = res40.secciones.opciones.lineas.find(l => l.concepto.includes("piso"));
  const linea45 = res45.secciones.opciones.lineas.find(l => l.concepto.includes("piso"));

  assert(linea40 && linea45);
  assertEquals(linea40.cantidad, 1);
  assertEquals(linea40.importe, 52060.00);

  assertEquals(linea45.cantidad, 45 / 40.0);
  assertEquals(linea45.importe, 52060.00 * (45 / 40.0)); // 58,567.50
});

Deno.test("Prueba dorada: Dolly 2 ejes - costeo exacto contra Excel Leolca", () => {
  const config: Configuracion = {
    grupos: {
      quinta: "holland",
      abs: "2e_sin_retractil"
    }
  };

  const ajustes: AjusteManual[] = [
    {
      concepto: "Dona 6 barrenos (sin mapear)",
      cantidad: 1,
      costo_unitario: 5176
    }
  ];

  const res = costear(datosDolly, config, ajustes);

  // Verificaciones exactas
  assertEquals(res.secciones.acero.total, 27018.80);
  assertEquals(res.secciones.kits_fijos.total, 20089.14);
  assertEquals(res.secciones.opciones.total, 47375.00);
  assertEquals(res.secciones.ajustes.total, 5176.00);
  assertEquals(res.secciones.mano_obra.total, 11249.90);
  assertEquals(res.costo, 110908.84);
  assertEquals(res.indirectos, 2772.72);
  assertEquals(res.costo_con_indirectos, 113681.56);
  assertEquals(res.ganancia, 25009.94);
  assertEquals(res.precio_sugerido, 138691.50);

  // Margen sobre precio = utilidad / precio_sugerido
  assert(res.margen_sobre_precio !== null);
  const diffMargen = Math.abs(res.margen_sobre_precio - (25009.94 / 138691.50));
  assert(diffMargen < 0.0001);

  // Confianza: completa si no hay pendientes
  assertEquals(res.confianza, "completa");
  assertEquals(res.pendientes.length, 0);
});

Deno.test("Prueba dorada: Góndola A-36, 2 ejes - costeo exacto contra Excel Leolca", () => {
  const config: Configuracion = {
    grupos: {
      eje: "fleet_master",
      patin: "hj",
      gancho: "holland_8_10",
      abs: "2e_1_retractil",
      retractil: "paleta",
      rines: "acero",
      llantas: "chinas",
      tina_material: "a36"
    }
  };

  const ajustes: AjusteManual[] = [
    {
      concepto: "Suspensión HJ (sin mapear)",
      cantidad: 2,
      costo_unitario: 25000
    },
    {
      concepto: "Pintura color metálico (sin mapear)",
      cantidad: 1,
      costo_unitario: 15000
    }
  ];

  const res = costear(datosGondolaA36, config, ajustes);

  // Verificaciones exactas al centavo
  assertEquals(res.secciones.acero.total, 103936.96);
  assertEquals(res.secciones.kits_fijos.total, 89045.98);
  assertEquals(res.secciones.opciones.total, 303554.72);
  assertEquals(res.secciones.mano_obra.total, 0.00);
  assertEquals(res.secciones.ajustes.total, 65000.00);
  assertEquals(res.costo, 561537.66);
  assertEquals(res.indirectos, 14038.44);
  assertEquals(res.costo_con_indirectos, 575576.10);
  assertEquals(res.ganancia, 126626.74);
  assertEquals(res.precio_sugerido, 702202.84);

  // Margen sobre precio = utilidad / precio_sugerido
  assert(res.margen_sobre_precio !== null);
  const diffMargen = Math.abs(res.margen_sobre_precio - (126626.74 / 702202.84));
  assert(diffMargen < 0.0001);

  // Sin pendiente iva_gondola: la góndola paga IVA igual que los demás
  assertEquals(res.confianza, "completa");
  assertEquals(res.pendientes.length, 0);
  assert(!res.pendientes.some(p => (p.tipo as string) === "iva_gondola"));
});

Deno.test("Prueba dorada: Góndola Hardox 450, 3 ejes - costeo exacto contra Excel Leolca", () => {
  const config: Configuracion = {
    grupos: {
      suspension: "hendrickson",
      eje: "ampro",
      patin: "holland",
      abs: "3e_2_retractil",
      retractil: { opcion: "paleta", cantidad: 2 },
      rines: "acero",
      tina_material: "hardox_450"
    }
  };

  const ajustes: AjusteManual[] = [
    {
      concepto: "Pintura color metálico (sin mapear)",
      cantidad: 1,
      costo_unitario: 15000
    }
  ];

  const res = costear(datosGondolaHardox, config, ajustes);

  // Verificaciones exactas al centavo
  assertEquals(res.secciones.acero.total, 103936.96);
  assertEquals(res.secciones.kits_fijos.total, 88996.98);
  assertEquals(res.secciones.opciones.total, 574416.42);
  assertEquals(res.secciones.mano_obra.total, 0.00);
  assertEquals(res.secciones.ajustes.total, 15000.00);
  assertEquals(res.costo, 782350.36);
  assertEquals(res.indirectos, 19558.76);
  assertEquals(res.costo_con_indirectos, 801909.12);
  assertEquals(res.ganancia, 176420.01);
  assertEquals(res.precio_sugerido, 978329.13);

  // Margen sobre precio = utilidad / precio_sugerido
  assert(res.margen_sobre_precio !== null);
  const diffMargen = Math.abs(res.margen_sobre_precio - (176420.01 / 978329.13));
  assert(diffMargen < 0.0001);

  // Sin pendiente iva_gondola
  assertEquals(res.confianza, "completa");
  assertEquals(res.pendientes.length, 0);
  assert(!res.pendientes.some(p => (p.tipo as string) === "iva_gondola"));
});

// ==========================================
// Pruebas Sub-bloque 2R-1g: Costos de respaldo
// ==========================================

const opcionCostosRespaldo = [
  { grupo_clave: "llantas", opcion_clave: "cerex", cantidad_base: 4, escala: "por_eje", costo_unitario: 3586, fuente: "Tarifario" },
  { grupo_clave: "color", opcion_clave: "rojo_claro", cantidad_base: 1, escala: "fija", costo_unitario: 0, fuente: "Supuesto: sin costo adicional" },
  { grupo_clave: "pintura", opcion_clave: "sherwin_williams", cantidad_base: 1, escala: "fija", costo_unitario: 0, fuente: "Supuesto: sin costo adicional" },
  { grupo_clave: "plafones", opcion_clave: "ambar_laterales", cantidad_base: 1, escala: "fija", costo_unitario: 168.20, fuente: "Tarifario" },
  { grupo_clave: "redilas", opcion_clave: "70", cantidad_base: 1, escala: "fija", costo_unitario: 35000, fuente: "Tarifario" },
  { grupo_clave: "matracas", opcion_clave: "corrediza", cantidad_base: 12, escala: "fija", costo_unitario: 307.40, fuente: "Factura Leolca" }
];

const datosPlataformaConRespaldo: DatosCosteo = {
  ...datosBase,
  opcion_costos: [
    ...datosBase.opcion_costos,
    ...opcionCostosRespaldo
  ]
};

Deno.test("Sub-bloque 2R-1g: (1) Golden tests no generan pendiente costo_no_factura", () => {
  const resPlat = costear(datosBase, {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master",
      patin: "hj",
      piso: "laminado_plastico",
      abs: "2e_sin_retractil"
    }
  });
  assert(!resPlat.pendientes.some(p => p.tipo === "costo_no_factura"));

  const resDolly = costear(datosDolly, {
    grupos: {
      suspension: "ampro",
      eje: "ampro",
      quinta: "holland_fija",
      rines: "acero",
      llantas: "chinas",
      abs: "2e_sin_retractil"
    }
  });
  assert(!resDolly.pendientes.some(p => p.tipo === "costo_no_factura"));
});

Deno.test("Sub-bloque 2R-1g: (2) Plataforma 2 ejes con llantas cerex, color y pintura", () => {
  const config: Configuracion = {
    grupos: {
      llantas: "cerex",
      color: "rojo_claro",
      pintura: "sherwin_williams"
    }
  };

  const res = costear(datosPlataformaConRespaldo, config);

  // llantas: 4 * 2 * 3,586 = 28,688; color: 0; pintura: 0
  const lineaLlantas = res.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  const lineaColor = res.secciones.opciones.lineas.find(l => l.concepto === "color: rojo_claro");
  const lineaPintura = res.secciones.opciones.lineas.find(l => l.concepto === "pintura: sherwin_williams");

  assert(lineaLlantas !== undefined);
  assertEquals(lineaLlantas.cantidad, 8);
  assertEquals(lineaLlantas.costo_unitario, 3586);
  assertEquals(lineaLlantas.importe, 28688);

  assert(lineaColor !== undefined);
  assertEquals(lineaColor.importe, 0);

  assert(lineaPintura !== undefined);
  assertEquals(lineaPintura.importe, 0);

  assertEquals(res.secciones.opciones.total, 28688);

  // Un pendiente por fuente con sus opciones listadas
  const pendTarifario = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("Tarifario"));
  const pendSupuesto = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("Supuesto: sin costo adicional"));

  assert(pendTarifario !== undefined);
  assertEquals(pendTarifario.detalle, "Costos que no vienen de la Factura (por confirmar): Tarifario → llantas/cerex");

  assert(pendSupuesto !== undefined);
  assertEquals(pendSupuesto.detalle, "Costos que no vienen de la Factura (por confirmar): Supuesto: sin costo adicional → color/rojo_claro, pintura/sherwin_williams");
});

Deno.test("Sub-bloque 2R-1g: (3) Misma configuración con 3 ejes escala llantas correctamente", () => {
  const datos3e: DatosCosteo = {
    ...datosPlataformaConRespaldo,
    modelo: {
      ...datosPlataformaConRespaldo.modelo,
      num_ejes: 3
    }
  };

  const config: Configuracion = {
    grupos: {
      llantas: "cerex",
      color: "rojo_claro",
      pintura: "sherwin_williams"
    }
  };

  const res = costear(datos3e, config);

  // llantas: 4 * 3 * 3,586 = 43,032
  const lineaLlantas = res.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  assert(lineaLlantas !== undefined);
  assertEquals(lineaLlantas.cantidad, 12);
  assertEquals(lineaLlantas.costo_unitario, 3586);
  assertEquals(lineaLlantas.importe, 43032);
});

Deno.test("Sub-bloque 2R-1g: (4) Plafones con cantidad personalizada multiplica importe", () => {
  const config: Configuracion = {
    grupos: {
      plafones: { opcion: "ambar_laterales", cantidad: 10 }
    }
  };

  const res = costear(datosPlataformaConRespaldo, config);
  const lineaPlafones = res.secciones.opciones.lineas.find(l => l.concepto === "plafones: ambar_laterales");
  assert(lineaPlafones !== undefined);
  assertEquals(lineaPlafones.cantidad, 10);
  assertEquals(lineaPlafones.costo_unitario, 168.20);
  assertEquals(lineaPlafones.importe, 1682.00);
});

Deno.test("Sub-bloque 2R-1g: (5) Redilas 70 suma 35,000", () => {
  const config: Configuracion = {
    grupos: {
      redilas: "70"
    }
  };

  const res = costear(datosPlataformaConRespaldo, config);
  const lineaRedilas = res.secciones.opciones.lineas.find(l => l.concepto === "redilas: 70");
  assert(lineaRedilas !== undefined);
  assertEquals(lineaRedilas.cantidad, 1);
  assertEquals(lineaRedilas.costo_unitario, 35000);
  assertEquals(lineaRedilas.importe, 35000);
});

Deno.test("Sub-bloque 2R-1g: (6) Matracas corrediza suma 12 × 307.40 = 3,688.80 y no genera costo_no_factura", () => {
  const config: Configuracion = {
    grupos: {
      matracas: "corrediza"
    }
  };

  const res = costear(datosPlataformaConRespaldo, config);
  const lineaMatracas = res.secciones.opciones.lineas.find(l => l.concepto === "matracas: corrediza");
  assert(lineaMatracas !== undefined);
  assertEquals(lineaMatracas.cantidad, 12);
  assertEquals(lineaMatracas.costo_unitario, 307.40);
  assertEquals(lineaMatracas.importe, 3688.80);

  // Fuente es Factura Leolca -> NO debe haber pendiente costo_no_factura para matracas
  const pendNoFactura = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("matracas"));
  assertEquals(pendNoFactura, undefined);
});

Deno.test("Sub-bloque 2R-7: opción con costo_desde_producto=true toma costo del producto y reacciona a cambios", () => {
  const datosTest: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  // Añadimos una opción ligada a producto
  datosTest.opcion_costos.push({
    grupo_clave: "llantas",
    opcion_clave: "cerex",
    cantidad_base: 8,
    escala: "fija",
    costo_unitario: 3586,
    fuente: "Producto",
    producto_id: "prod-cerex-123",
    costo_desde_producto: true,
    producto_costo: 3800
  });

  const config: Configuracion = {
    grupos: {
      llantas: "cerex"
    }
  };

  const res1 = costear(datosTest, config);
  const linea1 = res1.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  assert(linea1 !== undefined);
  assertEquals(linea1.costo_unitario, 3800);
  assertEquals(linea1.importe, 8 * 3800);

  // Si cambia el costo del producto, cambia el resultado
  const opt = datosTest.opcion_costos.find(o => o.opcion_clave === "cerex")!;
  opt.producto_costo = 4200;
  const res2 = costear(datosTest, config);
  const linea2 = res2.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  assert(linea2 !== undefined);
  assertEquals(linea2.costo_unitario, 4200);
  assertEquals(linea2.importe, 8 * 4200);

  // Con costo_desde_producto=false, usa costo_unitario original
  opt.costo_desde_producto = false;
  const res3 = costear(datosTest, config);
  const linea3 = res3.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  assert(linea3 !== undefined);
  assertEquals(linea3.costo_unitario, 3586);
  assertEquals(linea3.importe, 8 * 3586);
});

Deno.test("Sub-bloque 2R-7: opción con costo_desde_producto=true y producto en 0 o nulo genera sin_precio y suma 0", () => {
  const datosTest: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
  datosTest.opcion_costos.push({
    grupo_clave: "llantas",
    opcion_clave: "cerex",
    cantidad_base: 8,
    escala: "fija",
    costo_unitario: 3586,
    fuente: "Producto",
    producto_id: "prod-cerex-123",
    costo_desde_producto: true,
    producto_costo: 0
  });

  const config: Configuracion = {
    grupos: {
      llantas: "cerex"
    }
  };

  const res = costear(datosTest, config);
  const linea = res.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");
  assert(linea !== undefined);
  assertEquals(linea.costo_unitario, 0);
  assertEquals(linea.importe, 0);

  const pendSinPrecio = res.pendientes.find(p => p.tipo === "sin_precio" && p.detalle.includes("llantas/cerex"));
  assert(pendSinPrecio !== undefined);
});

Deno.test("Sub-bloque 2R-7: fuentes 'Manual (usuario)' y 'Producto' NO generan costo_no_factura, mientras 'Tarifario' SÍ", () => {
  const datosTest: DatosCosteo = {
    ...datosBase,
    opcion_costos: [
      {
        grupo_clave: "llantas",
        opcion_clave: "opcion_manual_test",
        cantidad_base: 8,
        escala: "fija",
        costo_unitario: 3586,
        fuente: "Manual (usuario)"
      },
      {
        grupo_clave: "rines",
        opcion_clave: "opcion_producto_test",
        cantidad_base: 8,
        escala: "fija",
        costo_unitario: 1200,
        fuente: "Producto"
      },
      {
        grupo_clave: "gancho",
        opcion_clave: "opcion_tarifario_test",
        cantidad_base: 1,
        escala: "fija",
        costo_unitario: 8000,
        fuente: "Tarifario"
      }
    ]
  };

  const config: Configuracion = {
    grupos: {
      llantas: "opcion_manual_test",
      rines: "opcion_producto_test",
      gancho: "opcion_tarifario_test"
    }
  };

  const res = costear(datosTest, config);

  // Manual no genera
  const pendManual = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("Manual"));
  assertEquals(pendManual, undefined);

  // Producto no genera
  const pendProd = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("Producto"));
  assertEquals(pendProd, undefined);

  // Tarifario sí genera
  const pendTarifario = res.pendientes.find(p => p.tipo === "costo_no_factura" && p.detalle.includes("Tarifario"));
  assert(pendTarifario !== undefined);
  assert(pendTarifario.detalle.includes("gancho/opcion_tarifario_test"));
});

Deno.test("Sub-bloque 2R-8: rines mixtos (8 acero + 4 aluminio) en 3 ejes cuesta exactamente 8 × 1,550 + 4 × 5,500 = 34,400", () => {
  const datos3Ejes = JSON.parse(JSON.stringify(datosBase)) as DatosCosteo;
  datos3Ejes.modelo.num_ejes = 3;

  const config: Configuracion = {
    grupos: {
      rines: [
        { opcion: "acero", marca: "Ampro", cantidad: 8 },
        { opcion: "aluminio", marca: "Ampro", cantidad: 4 }
      ]
    }
  };

  const res = costear(datos3Ejes, config);
  const lineaAcero = res.secciones.opciones.lineas.find(l => l.concepto === "rines: acero");
  const lineaAluminio = res.secciones.opciones.lineas.find(l => l.concepto === "rines: aluminio");

  assert(lineaAcero);
  assertEquals(lineaAcero.cantidad, 8);
  assertEquals(lineaAcero.costo_unitario, 1550);
  assertEquals(lineaAcero.importe, 12400);

  assert(lineaAluminio);
  assertEquals(lineaAluminio.cantidad, 4);
  assertEquals(lineaAluminio.costo_unitario, 5500);
  assertEquals(lineaAluminio.importe, 22000);

  assertEquals(lineaAcero.importe + lineaAluminio.importe, 34400);
});

Deno.test("Sub-bloque 2R-8: llantas mixtas (6 firestone + 6 cerex) suman cada fila con su costo propio", () => {
  const datos3Ejes = JSON.parse(JSON.stringify(datosBase)) as DatosCosteo;
  datos3Ejes.modelo.num_ejes = 3;

  // Agregar costo de cerex a opcion_costos si no está en fixture
  const yaTieneCerex = (datos3Ejes.opcion_costos || []).some(oc => oc.grupo_clave === "llantas" && oc.opcion_clave === "cerex");
  if (!yaTieneCerex) {
    datos3Ejes.opcion_costos.push({
      grupo_clave: "llantas",
      opcion_clave: "cerex",
      costo_unitario: 3586,
      cantidad_base: 4,
      escala: "por_eje"
    });
  }

  const config: Configuracion = {
    grupos: {
      llantas: [
        { opcion: "firestone", cantidad: 6 },
        { opcion: "cerex", cantidad: 6 }
      ]
    }
  };

  const res = costear(datos3Ejes, config);
  const lineaFirestone = res.secciones.opciones.lineas.find(l => l.concepto === "llantas: firestone");
  const lineaCerex = res.secciones.opciones.lineas.find(l => l.concepto === "llantas: cerex");

  assert(lineaFirestone);
  assertEquals(lineaFirestone.cantidad, 6);
  assertEquals(lineaFirestone.costo_unitario, 8700);
  assertEquals(lineaFirestone.importe, 52200);

  assert(lineaCerex);
  assertEquals(lineaCerex.cantidad, 6);
  assertEquals(lineaCerex.costo_unitario, 3586);
  assertEquals(lineaCerex.importe, 21516);

  assertEquals(lineaFirestone.importe + lineaCerex.importe, 73716);
});

Deno.test("Sub-bloque 2R-8: matracas con cantidad explícita (corrediza × 10) vs sin cantidad (usa default 12)", () => {
  const datosTest = JSON.parse(JSON.stringify(datosBase)) as DatosCosteo;
  const yaTieneMatracas = (datosTest.opcion_costos || []).some(oc => oc.grupo_clave === "matracas" && oc.opcion_clave === "corrediza");
  if (!yaTieneMatracas) {
    datosTest.opcion_costos.push({
      grupo_clave: "matracas",
      opcion_clave: "corrediza",
      costo_unitario: 307.4,
      cantidad_base: 12,
      escala: "fija"
    });
  }

  // 1. Con cantidad explícita (10 piezas)
  const config10: Configuracion = {
    grupos: {
      matracas: { opcion: "corrediza", cantidad: 10 }
    }
  };
  const res10 = costear(datosTest, config10);
  const linea10 = res10.secciones.opciones.lineas.find(l => l.concepto === "matracas: corrediza");
  assert(linea10);
  assertEquals(linea10.cantidad, 10);
  assertEquals(linea10.costo_unitario, 307.4);
  assertEquals(linea10.importe, 3074);

  // 2. Sin cantidad explícita (debe usar default 12 y no dejar en 0)
  const configDefault: Configuracion = {
    grupos: {
      matracas: "corrediza"
    }
  };
  const resDef = costear(datosTest, configDefault);
  const lineaDef = resDef.secciones.opciones.lineas.find(l => l.concepto === "matracas: corrediza");
  assert(lineaDef);
  assertEquals(lineaDef.cantidad, 12);
  assertEquals(lineaDef.costo_unitario, 307.4);
  assertEquals(lineaDef.importe, 3688.8);
});

Deno.test("Sub-bloque 2R-12: Costeo - normalización de paleta a grande, color personalizado exento y piso plastico_negro preservado", () => {
  // 1. Dolly con paleta normaliza a grande y cuesta exactamente 8,200 (idéntico a grande)
  const resDollyPaleta = costear(datosDolly, { grupos: { retractil: "paleta" } });
  const resDollyGrande = costear(datosDolly, { grupos: { retractil: "grande" } });
  assertEquals(resDollyPaleta.costo, resDollyGrande.costo);
  const lineaRetrDolly = resDollyPaleta.secciones.opciones.lineas.find(l => l.concepto.includes("retractil"));
  assert(lineaRetrDolly);
  assertEquals(lineaRetrDolly.costo_unitario, 8200);

  // 2. Góndola con paleta normaliza a grande y cuesta exactamente 15,000 (idéntico a grande)
  const resGondolaPaleta = costear(datosGondolaA36, { grupos: { retractil: "paleta" } });
  const resGondolaGrande = costear(datosGondolaA36, { grupos: { retractil: "grande" } });
  assertEquals(resGondolaPaleta.costo, resGondolaGrande.costo);
  const lineaRetrGondola = resGondolaPaleta.secciones.opciones.lineas.find(l => l.concepto.includes("retractil"));
  assert(lineaRetrGondola);
  assertEquals(lineaRetrGondola.costo_unitario, 15000);

  // 3. Color personalizado (con texto) cuesta 0, está exento y no genera pendientes sin_precio
  const resColorPers = costear(datosBase, {
    grupos: {
      color: { opcion: "personalizado", texto: "Verde militar con franja blanca" }
    }
  });
  const pendientesColor = resColorPers.pendientes.filter(p => p.detalle.toLowerCase().includes("color"));
  assertEquals(pendientesColor.length, 0);

  // 4. Piso plastico_negro (configuración vieja) sigue costeando con su valor histórico (36,182.72)
  const datosConPiso: DatosCosteo = {
    ...datosBase,
    opcion_costos: [
      ...datosBase.opcion_costos,
      { grupo_clave: "piso", opcion_clave: "plastico_negro", cantidad_base: 1, escala: "fija", costo_unitario: 36182.72 }
    ]
  };
  const resPisoNegro = costear(datosConPiso, { grupos: { piso: "plastico_negro" } });
  const lineaPiso = resPisoNegro.secciones.opciones.lineas.find(l => l.concepto === "piso: plastico_negro");
  assert(lineaPiso);
  assertEquals(lineaPiso.costo_unitario, 36182.72);

  // 5. Pintura vieja en configuración (sherwin_williams) no genera costo ni altera totales
  const resConPintura = costear(datosBase, { grupos: { color: "blanco", pintura: "sherwin_williams" } });
  const resSinPintura = costear(datosBase, { grupos: { color: "blanco" } });
  assertEquals(resConPintura.costo, resSinPintura.costo);
});

Deno.test("Plataforma 3 ejes 43 ft: costos derivados con 41 cargadores, escala por_largo y comparación de sanidad", () => {
  const config3Ejes: Configuracion = {
    grupos: {
      suspension: "fleet_master",
      eje: "fleet_master",
      patin: "hj",
      piso: "laminado_plastico",
      abs: "3e_2_retractil"
    }
  };

  const ajustesDorados: AjusteManual[] = [
    {
      concepto: "Líneas sin concepto en el Excel (pendiente de aclarar con el dueño)",
      cantidad: 2,
      costo_unitario: 15000
    },
    {
      concepto: "Líneas sin concepto en el Excel (pendiente de aclarar con el dueño)",
      cantidad: 1,
      costo_unitario: 1485
    }
  ];

  // Helper para construir datos derivados para un largo dado con sus cargadores
  function prepararDatosPlataforma(largoFt: number, numEjes: number, cargadores: number): DatosCosteo {
    const d: DatosCosteo = JSON.parse(JSON.stringify(datosBase));
    d.modelo.largo_ft = largoFt;
    d.modelo.num_ejes = numEjes;
    d.costos_derivados_de = {
      id: "99c1b5a1-0161-43e1-8329-5e94e35a0012",
      nombre: "PLATAFORMA 2 40 FT"
    };

    // Ajustar cargadores en receta_acero
    const renglonCargador = d.receta_acero.find(r => (r.nombre || "").includes("CARGADOR (IPR DE 4"));
    if (renglonCargador) {
      renglonCargador.cantidad = cargadores;
    }

    // Configurar piso plástico con escala por_largo (como está en BD desde 2R-1d)
    const optPiso = d.opcion_costos.find(oc => oc.grupo_clave === "piso" && oc.opcion_clave === "laminado_plastico");
    if (optPiso) {
      optPiso.escala = "por_largo";
    }

    return d;
  }

  const datos42x3 = prepararDatosPlataforma(42, 3, 40);
  const datos43x3 = prepararDatosPlataforma(43, 3, 41);
  const datos45x3 = prepararDatosPlataforma(45, 3, 43);

  const res42 = costear(datos42x3, config3Ejes, ajustesDorados);
  const res43 = costear(datos43x3, config3Ejes, ajustesDorados);
  const res45 = costear(datos45x3, config3Ejes, ajustesDorados);

  // 1. Acero esperado de la 43 ft con 41 cargadores:
  // Base 40 ft (38 cargadores): 128,211.69. Delta = 3 cargadores x $576.82 = 1,730.46
  // O bien: Acero 42 ft (40 cargadores) $129,365.33 + 1 cargador $576.82 = $129,942.15
  assertEquals(res42.secciones.acero.total, 129365.33);
  assertEquals(res43.secciones.acero.total, 129942.15);
  assertEquals(res45.secciones.acero.total, 131095.79);

  // 2. Piso laminado plástico escala por largo (43/40 de $52,060 = $55,964.50)
  const lineaPiso42 = res42.secciones.opciones.lineas.find(l => l.concepto.includes("piso: laminado_plastico"));
  const lineaPiso43 = res43.secciones.opciones.lineas.find(l => l.concepto.includes("piso: laminado_plastico"));
  const lineaPiso45 = res45.secciones.opciones.lineas.find(l => l.concepto.includes("piso: laminado_plastico"));
  assert(lineaPiso42 && lineaPiso43 && lineaPiso45);
  assertEquals(lineaPiso42.importe, 54663.00); // 42/40 * 52060
  assertEquals(lineaPiso43.importe, 55964.50); // 43/40 * 52060
  assertEquals(lineaPiso45.importe, 58567.50); // 45/40 * 52060

  // 3. Totales de costos y precios sugeridos monotónicamente crecientes entre 42/3 y 45/3
  assertEquals(res42.costo, 452993.87);
  assertEquals(res43.costo, 454872.19);
  assertEquals(res45.costo, 458628.83);
  assertEquals(res43.indirectos, 11371.80);
  assertEquals(res43.costo_con_indirectos, 466243.99);
  assertEquals(res43.ganancia, 102573.68);
  assertEquals(res43.precio_sugerido, 568817.67);

  assert(res43.precio_sugerido !== null);
  assert(res43.precio_sugerido > res42.precio_sugerido!, "Precio de 43/3 debe ser mayor que el de 42/3");
  assert(res43.precio_sugerido < res45.precio_sugerido!, "Precio de 43/3 debe ser menor que el de 45/3");

  // 4. Nivel de confianza 'estimada' y pendientes requeridos
  assertEquals(res43.confianza, "estimada");
  const pendVariante = res43.pendientes.find(p => p.tipo === "variante_supuesta");
  assert(pendVariante !== undefined, "Debe incluir pendiente variante_supuesta");
  assert(pendVariante.detalle.includes("PLATAFORMA 2 40 FT"));
  assert(pendVariante.detalle.includes("no hay desglose propio de esta variante"));

  // Pendiente sin_precio presente (puentes de suspensión) como en las otras variantes
  const pendSinPrecio = res43.pendientes.find(p => p.tipo === "sin_precio");
  assert(pendSinPrecio !== undefined, "Debe mantener sin_precio para materiales sin costo como en otras variantes");
});

// ==========================================
// Decisiones de costeo Leolca (2026-12-01)
// ==========================================

Deno.test("Decisiones costeo 1: cálculo exacto 500,000 -> indirectos 12,500 -> 512,500 -> utilidad 112,750 -> precio 625,250", () => {
  const datosExactos: DatosCosteo = {
    modelo: { id: "m-exact", tipo: "plataforma", largo_ft: 40, num_ejes: 2, nombre: "Plataforma Test" },
    receta_acero: [{ material_id: "a1", nombre: "Acero base", cantidad: 1, escala: "fija", costo: 300000, descripcion: null }],
    costos_modelo: [{ seccion: "otros", concepto: "Kit base", cantidad: 1, costo_unitario: 150000, escala: "fija" }],
    procesos: [{ orden: 1, proceso: "Armado", subproceso: null, minutos: 600, tarifa_hora: 5000 }], // 10h * 5000 = 50,000
    opcion_costos: [],
    grupos: [],
    indirectos_pct: 0.025,
    utilidad_pct: 0.22
  };

  const res = costear(datosExactos, { grupos: {} });
  assertEquals(res.costo, 500000);
  assertEquals(res.indirectos_pct, 0.025);
  assertEquals(res.indirectos, 12500);
  assertEquals(res.costo_con_indirectos, 512500);
  assertEquals(res.utilidad_pct, 0.22);
  assertEquals(res.ganancia, 112750);
  assertEquals(res.precio_sugerido, 625250);
  assertEquals(res.margen_sobre_precio, 112750 / 625250);
  assertEquals(res.margen_sobre_costo, 112750 / 512500);
  assertEquals(res.confianza, "completa");
  assertEquals(res.pendientes.length, 0);
});

Deno.test("Decisiones costeo 2: caso con decimales prueba redondeo a 2 decimales en cada paso", () => {
  // costo = 333,333.33
  // indirectos = round2(333333.33 * 0.025) = round2(8333.33325) = 8333.33
  // costo_con_indirectos = round2(333333.33 + 8333.33) = 341666.66
  // utilidad = round2(341666.66 * 0.22) = round2(75166.6652) = 75166.67
  // precio_sugerido = round2(341666.66 + 75166.67) = 416833.33
  const datosDec: DatosCosteo = {
    modelo: { id: "m-dec", tipo: "plataforma", largo_ft: 40, num_ejes: 2, nombre: "Plataforma Dec" },
    receta_acero: [{ material_id: "a1", nombre: "Acero", cantidad: 1, escala: "fija", costo: 300000.11, descripcion: null }],
    costos_modelo: [{ seccion: "otros", concepto: "Kit", cantidad: 1, costo_unitario: 33333.22, escala: "fija" }],
    procesos: [{ orden: 1, proceso: "Armado", subproceso: null, minutos: 0, tarifa_hora: 100 }],
    opcion_costos: [],
    grupos: [],
    indirectos_pct: 0.025,
    utilidad_pct: 0.22
  };

  const res = costear(datosDec, { grupos: {} });
  assertEquals(res.costo, 333333.33);
  assertEquals(res.indirectos, 8333.33);
  assertEquals(res.costo_con_indirectos, 341666.66);
  assertEquals(res.ganancia, 75166.67);
  assertEquals(res.precio_sugerido, 416833.33);
});

Deno.test("Decisiones costeo 3: frentes por medida (concha 1.50/1.5/1.50 m, medida inexistente, concha_madera y precedencia de opcion_costos)", () => {
  const datosConFrentes: DatosCosteo = {
    ...datosBase,
    grupos: [
      ...(datosBase.grupos || []),
      { id: "g-frente", clave: "frente", nombre: "Frente", seleccion: "unica_con_medida", regla: null }
    ],
    opciones_medidas: [
      { grupo_clave: "frente", opcion_clave: "concha", medidas: { "1.20": 6800, "1.50": 7680, "1.80": 8900 } },
      { grupo_clave: "frente", opcion_clave: "concha_madera", medidas: null }
    ]
  };

  // 1) concha 1.50 -> 7,680 + pendiente costo_no_factura (Tarifario)
  const r150 = costear(datosConFrentes, { grupos: { frente: { opcion: "concha", medida: "1.50" } } });
  const l150 = r150.secciones.opciones.lineas.find(l => l.origen === "opcion:frente/concha");
  assert(l150 !== undefined);
  assertEquals(l150.costo_unitario, 7680);
  assertEquals(l150.importe, 7680);
  assert(r150.pendientes.some(p => p.tipo === "costo_no_factura" && p.detalle.includes("Tarifario") && p.detalle.includes("frente/concha")));
  assert(!r150.pendientes.some(p => p.tipo === "opcion_sin_costo"));

  // 2) concha 1.5 y "1.50 m" dan exactamente lo mismo
  const r15 = costear(datosConFrentes, { grupos: { frente: { opcion: "concha", medida: "1.5" } } });
  const r150m = costear(datosConFrentes, { grupos: { frente: { opcion: "concha", medida: "1.50 m" } } });
  assertEquals(r15.secciones.opciones.total, 7680);
  assertEquals(r150m.secciones.opciones.total, 7680);

  // 3) medida inexistente -> pendiente opcion_sin_costo mencionando la medida
  const rInex = costear(datosConFrentes, { grupos: { frente: { opcion: "concha", medida: "2.10" } } });
  assertEquals(rInex.secciones.opciones.total, 0);
  const pInex = rInex.pendientes.find(p => p.tipo === "opcion_sin_costo");
  assert(pInex !== undefined);
  assert(pInex.detalle.includes("2.10"), `El pendiente debe mencionar la medida: ${pInex.detalle}`);

  // 4) concha_madera (sin medidas) -> pendiente opcion_sin_costo mencionando la medida
  const rMadera = costear(datosConFrentes, { grupos: { frente: { opcion: "concha_madera", medida: "1.50" } } });
  assertEquals(rMadera.secciones.opciones.total, 0);
  const pMadera = rMadera.pendientes.find(p => p.tipo === "opcion_sin_costo");
  assert(pMadera !== undefined);
  assert(pMadera.detalle.includes("concha_madera") && pMadera.detalle.includes("1.50"));

  // 5) Si existe fila en opcion_costos, gana sobre medidas
  const datosConOverride: DatosCosteo = {
    ...datosConFrentes,
    opcion_costos: [
      ...datosConFrentes.opcion_costos,
      { grupo_clave: "frente", opcion_clave: "concha", cantidad_base: 1, escala: "fija", costo_unitario: 9500, fuente: "Factura Leolca" }
    ]
  };
  const rOverride = costear(datosConOverride, { grupos: { frente: { opcion: "concha", medida: "1.50" } } });
  assertEquals(rOverride.secciones.opciones.total, 9500);
  assert(!rOverride.pendientes.some(p => p.tipo === "costo_no_factura"));
});

Deno.test("Decisiones costeo 4: portal y PDF del cliente nunca exponen indirectos ni utilidad del costeo", () => {
  const portalSrc = Deno.readTextFileSync("src/app/components/Portal/PortalCliente.tsx");
  const pdfSrc = Deno.readTextFileSync("src/app/components/Cotizaciones/PDFTemplateMoodboard.tsx");
  const portalPdfSrc = Deno.readTextFileSync("src/app/components/Portal/PortalPDF.tsx");

  for (const [nombre, src] of [
    ["PortalCliente.tsx", portalSrc],
    ["PDFTemplateMoodboard.tsx", pdfSrc],
    ["PortalPDF.tsx", portalPdfSrc]
  ]) {
    assert(!src.includes("costo_con_indirectos"), `${nombre} no debe referenciar costo_con_indirectos`);
    assert(!src.includes("indirectos_pct"), `${nombre} no debe referenciar indirectos_pct`);
    assert(!src.includes("utilidad_pct"), `${nombre} no debe referenciar utilidad_pct`);
    assert(!src.includes("costeo.indirectos"), `${nombre} no debe mostrar costeo.indirectos`);
  }
});

Deno.test("Decisiones costeo 5: eje/cliente y suspension/usado ($0, costo_manual, sin pedir en surtido, ajuste $15,000 y texto PDF)", () => {
  const datosLimpios: DatosCosteo = {
    modelo: { id: "m-cli", tipo: "plataforma", largo_ft: 40, num_ejes: 2, nombre: "Plataforma 40 ft" },
    receta_acero: [{ material_id: "a1", nombre: "Acero base", cantidad: 1, escala: "fija", costo: 100000, descripcion: null }],
    costos_modelo: [{ seccion: "otros", concepto: "Kit base", cantidad: 1, costo_unitario: 50000, escala: "fija" }],
    procesos: [{ orden: 1, proceso: "Armado", subproceso: null, minutos: 600, tarifa_hora: 5000 }], // 50,000 -> costo base 200,000
    opcion_costos: [],
    grupos: [],
    indirectos_pct: 0.025,
    utilidad_pct: 0.22
  };

  // Datos de modelo para resolverReceta (despiece/surtido) y generarEspecificacion (PDF/cotización)
  const grupos = [
    { id: "g-eje", clave: "eje", nombre: "Ejes", seleccion: "unica", regla: null, aplica_a: ["plataforma"] },
    { id: "g-susp", clave: "suspension", nombre: "Suspensión", seleccion: "unica", regla: null, aplica_a: ["plataforma"] }
  ];
  const opciones = [
    { id: "o-eje-fm", grupo_id: "g-eje", clave: "fleet_master", nombre: "Fleet Master", precio_venta: 0, clase: "eje", activo: true },
    { id: "o-eje-cli", grupo_id: "g-eje", clave: "cliente", nombre: "Los proporciona el cliente", precio_venta: 0, clase: "eje", activo: true },
    { id: "o-eje-usa", grupo_id: "g-eje", clave: "usado", nombre: "Usado", precio_venta: 0, clase: "eje", activo: true },
    { id: "o-susp-fm", grupo_id: "g-susp", clave: "fleet_master", nombre: "Fleet Master", precio_venta: 0, clase: "suspension", activo: true },
    { id: "o-susp-cli", grupo_id: "g-susp", clave: "cliente", nombre: "Los proporciona el cliente", precio_venta: 0, clase: "suspension", activo: true },
    { id: "o-susp-usa", grupo_id: "g-susp", clave: "usado", nombre: "Usado", precio_venta: 0, clase: "suspension", activo: true }
  ];
  const opcion_componentes = [
    { opcion_id: "o-eje-fm", grupo_clave: "eje", opcion_clave: "fleet_master", material_id: "mat-eje", nombre: "EJE FLEET MASTER", unidad: "PZA", costo: 19905, descripcion: null, cantidad: 1, escala: "por_eje", paso: "P1", rol: "componente", uso: "EJES" },
    { opcion_id: "o-susp-fm", grupo_clave: "suspension", opcion_clave: "fleet_master", material_id: "mat-susp", nombre: "SUSPENSION FLEET MASTER", unidad: "JGO", costo: 23118, descripcion: null, cantidad: 1, escala: "por_eje", paso: "P1", rol: "componente", uso: "SUSPENSION" }
  ];
  const datosModelo = {
    modelo: datosLimpios.modelo,
    receta_base: [{ material_id: "a1", nombre: "Acero base", unidad: "PZA", costo: 100000, descripcion: null, cantidad: 1, escala: "fija", paso: "P1", uso: "CHASIS", seccion: "acero" }],
    grupos,
    opciones,
    opcion_componentes
  };

  // 1) eje/cliente -> $0, sin pendiente, y NO se piden ejes en el surtido
  const rCli = costear(datosLimpios, { grupos: { eje: "cliente" } });
  assertEquals(rCli.secciones.opciones.total, 0);
  assertEquals(rCli.pendientes.length, 0);
  assertEquals(rCli.confianza, "completa");

  const bomCli = resolverReceta(datosModelo, { grupos: { eje: "cliente", suspension: "cliente" } });
  assertEquals(bomCli.errores.length, 0);
  assertEquals(bomCli.advertencias.length, 0);
  assert(!bomCli.lineas.some(l => l.material_id === "mat-eje" || l.material_id === "mat-susp"));

  // 2) suspension/usado -> $0, pendiente costo_manual (sin opcion_sin_costo), y NO se piden suspensiones en el surtido
  const rUsa = costear(datosLimpios, { grupos: { suspension: "usado" } });
  assertEquals(rUsa.secciones.opciones.total, 0);
  assert(!rUsa.pendientes.some(p => p.tipo === "opcion_sin_costo"));
  assert(rUsa.pendientes.some(p => p.tipo === "costo_manual" && p.detalle.toLowerCase().includes("ajustes manuales")));

  const bomUsa = resolverReceta(datosModelo, { grupos: { eje: "usado", suspension: "usado" } });
  assertEquals(bomUsa.errores.length, 0);
  assertEquals(bomUsa.advertencias.length, 0);
  assert(!bomUsa.lineas.some(l => l.material_id === "mat-eje" || l.material_id === "mat-susp"));

  // 3) usado con ajuste manual de $15,000 -> costo sube $15,000 e indirectos + utilidad se calculan sobre él
  // Base 200,000 + 15,000 = 215,000
  // Indirectos = 215,000 * 0.025 = 5,375
  // Costo con indirectos = 220,375
  // Utilidad = 220,375 * 0.22 = 48,482.50
  // Precio = 268,857.50
  const rUsaAj = costear(datosLimpios, { grupos: { eje: "usado" } }, [
    { concepto: "Ejes usados", cantidad: 1, costo_unitario: 15000 }
  ]);
  assertEquals(rUsaAj.costo, 215000);
  assertEquals(rUsaAj.indirectos, 5375);
  assertEquals(rUsaAj.costo_con_indirectos, 220375);
  assertEquals(rUsaAj.ganancia, 48482.5);
  assertEquals(rUsaAj.precio_sugerido, 268857.5);

  // 4) Texto en cotización y PDF del cliente (resumen_lineas): "Proporcionados por el cliente" y "Usados", nunca vacío
  const espCli = generarEspecificacion(datosLimpios.modelo, { grupos: { eje: "cliente", suspension: "cliente" } }, grupos, opciones);
  const linEjeCli = espCli.resumen_lineas.find(l => l.etiqueta === "Ejes");
  const linSuspCli = espCli.resumen_lineas.find(l => l.etiqueta === "Suspensión");
  assertEquals(linEjeCli?.valor, "Proporcionados por el cliente");
  assertEquals(linSuspCli?.valor, "Proporcionados por el cliente");

  const espUsa = generarEspecificacion(datosLimpios.modelo, { grupos: { eje: "usado", suspension: "usado" } }, grupos, opciones);
  const linEjeUsa = espUsa.resumen_lineas.find(l => l.etiqueta === "Ejes");
  const linSuspUsa = espUsa.resumen_lineas.find(l => l.etiqueta === "Suspensión");
  assertEquals(linEjeUsa?.valor, "Usados");
  assertEquals(linSuspUsa?.valor, "Usados");
});





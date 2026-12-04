import type {
  Modelo,
  Configuracion,
  DatosCosteo,
  AjusteManual,
  ResultadoCosteo,
  LineaCosteo,
  PendienteCosteo
} from "./tipos.ts";
import { fusionarFilasConfig, normalizarClaveOpcion } from "./reglas_compatibilidad.ts";
import {
  calcularCantidadEscalada,
  esGrupoConductor,
  formatearVolumenM3,
  resolverVolumenGondola,
  resolverVolumenGondolaDetallado,
  VOLUMEN_BASE_GONDOLA_M3
} from "./escalas.ts";

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Normaliza una medida de frente ("1.5", "1.50", "1.50 m", "1,50m", 1.5)
 * a texto numérico con 2 decimales ("1.50"). Devuelve null si no es una medida válida.
 */
export function normalizarMedidaFrente(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw.toFixed(2) : null;
  }
  const s = String(raw).trim().toLowerCase();
  if (!s) return null;
  const match = s.match(/^(\d+(?:[.,]\d+)?)\s*(?:m|mts?|metros?)?$/i);
  if (!match) return null;
  const num = Number(match[1].replace(",", "."));
  return Number.isFinite(num) && num > 0 ? num.toFixed(2) : null;
}

function buscarPrecioEnMapaMedidas(
  medidas: Record<string, number> | null | undefined,
  medidaNorm: string
): number | null {
  if (!medidas || typeof medidas !== "object" || Array.isArray(medidas)) return null;
  for (const [k, v] of Object.entries(medidas)) {
    if (normalizarMedidaFrente(k) === medidaNorm) {
      const num = typeof v === "number" ? v : Number(v);
      if (Number.isFinite(num)) return num;
    }
  }
  return null;
}

export function validarAjustes(ajustes: any): { valido: boolean; error?: string } {
  if (ajustes === undefined || ajustes === null) {
    return { valido: true };
  }
  if (!Array.isArray(ajustes)) {
    return { valido: false, error: "Ajustes debe ser un arreglo" };
  }
  for (const a of ajustes) {
    if (
      !a ||
      typeof a !== "object" ||
      typeof a.concepto !== "string" ||
      typeof a.cantidad !== "number" ||
      !Number.isFinite(a.cantidad) ||
      a.cantidad <= 0 ||
      typeof a.costo_unitario !== "number" ||
      !Number.isFinite(a.costo_unitario)
    ) {
      return {
        valido: false,
        error: "Ajustes inválidos: cada ajuste requiere concepto (string), cantidad (número > 0) y costo_unitario (número finito)"
      };
    }
  }
  return { valido: true };
}

export function costear(
  datos: DatosCosteo,
  configuracion: Configuracion,
  ajustes: AjusteManual[] = []
): ResultadoCosteo {
  const pendientes: PendienteCosteo[] = [];
  const modelo = datos.modelo;
  const resVol = modelo.tipo === "gondola"
    ? resolverVolumenGondolaDetallado(configuracion)
    : { volumen: VOLUMEN_BASE_GONDOLA_M3, esReconocido: true, advertencia: undefined };
  const volumenM3 = resVol.volumen;

  // 1. Validar si el modelo tiene costos cargados
  const tieneAcero = (datos.receta_acero || []).length > 0;
  const tieneKits = (datos.costos_modelo || []).length > 0;
  const tieneProcesos = modelo.tipo === "gondola" ? true : (datos.procesos || []).length > 0;

  const secciones_faltantes: ('acero' | 'kits' | 'mano_obra')[] = [];

  if (!tieneAcero) {
    secciones_faltantes.push('acero');
    pendientes.push({
      tipo: "modelo_sin_costos",
      detalle: "Falta despiece de acero para este modelo"
    });
  }
  if (!tieneKits) {
    secciones_faltantes.push('kits');
    pendientes.push({
      tipo: "modelo_sin_costos",
      detalle: "Faltan costos fijos de modelo para este modelo"
    });
  }
  if (!tieneProcesos) {
    secciones_faltantes.push('mano_obra');
    pendientes.push({
      tipo: "modelo_sin_costos",
      detalle: "Faltan procesos de manufactura para este modelo"
    });
  }

  if (datos.costos_derivados_de) {
    const nombreOrigen = datos.costos_derivados_de.nombre || "modelo base";
    pendientes.push({
      tipo: "variante_supuesta",
      detalle: `Costos estimados a partir de ${nombreOrigen}: no hay desglose propio de esta variante`
    });
  }

  if (modelo.tipo === "gondola") {
    if (!resVol.esReconocido && resVol.advertencia) {
      pendientes.push({
        tipo: "variante_supuesta",
        detalle: resVol.advertencia
      });
    }

    if (volumenM3 !== VOLUMEN_BASE_GONDOLA_M3) {
      pendientes.push({
        tipo: "variante_supuesta",
        detalle: `Costo de ${formatearVolumenM3(volumenM3)} m³ estimado por proporción sobre 45 m³; pendiente despiece real`
      });
    }
  }

  // 2. Acero
  const lineasAcero: LineaCosteo[] = [];
  let sumAcero = 0;

  for (const item of datos.receta_acero || []) {
    const qty = calcularCantidadEscalada(item.cantidad, item.escala, {
      num_ejes: modelo.num_ejes,
      largo_ft: modelo.largo_ft,
      volumen_m3: volumenM3
    });
    const sinPrecio =
      item.costo === null ||
      item.costo === undefined ||
      item.costo === 0 ||
      item.descripcion === "SIN PRECIO";

    let cu = 0;
    let imp = 0;

    if (sinPrecio) {
      pendientes.push({
        tipo: "sin_precio",
        detalle: `Material de acero sin precio: ${item.nombre}`
      });
    } else {
      cu = item.costo!;
      imp = qty * cu;
      sumAcero += imp;
    }

    lineasAcero.push({
      concepto: item.nombre,
      cantidad: qty,
      costo_unitario: cu,
      importe: Math.round(imp * 100) / 100,
      origen: "acero"
    });
  }

  // 3. Kits fijos
  const lineasKits: LineaCosteo[] = [];
  let sumKits = 0;

  for (const kit of datos.costos_modelo || []) {
    const qty = calcularCantidadEscalada(kit.cantidad, kit.escala, {
      num_ejes: modelo.num_ejes,
      largo_ft: modelo.largo_ft,
      volumen_m3: volumenM3
    });
    const cu = kit.costo_unitario;
    const imp = qty * cu;
    sumKits += imp;

    lineasKits.push({
      concepto: kit.concepto,
      cantidad: qty,
      costo_unitario: cu,
      importe: Math.round(imp * 100) / 100,
      origen: "kit",
      seccion: kit.seccion
    });
  }

  // 4. Opciones
  const lineasOpciones: LineaCosteo[] = [];
  let sumOpciones = 0;
  const noFacturaPorFuente = new Map<string, string[]>();

  const gruposEntries = Object.entries(configuracion.grupos || {});
  if (configuracion.adicionales && !configuracion.grupos?.adicionales) {
    gruposEntries.push(["adicionales", configuracion.adicionales]);
  }

  for (const [grupoClave, valConfigRaw] of gruposEntries) {
    if (!valConfigRaw) continue;
    if (esGrupoConductor(grupoClave)) continue;
    const rawVals = Array.isArray(valConfigRaw) ? valConfigRaw : [valConfigRaw];
    const configVals = fusionarFilasConfig(rawVals);

    for (const valConfig of configVals) {
      const oClave = typeof valConfig === "string" ? valConfig : valConfig.opcion;
      if (!oClave) continue;
      const oClaveNorm = normalizarClaveOpcion(grupoClave, oClave);

      const optCosto = (datos.opcion_costos || []).find(
        (oc) => oc.grupo_clave === grupoClave && (oc.opcion_clave === oClaveNorm || oc.opcion_clave === oClave)
      );

      if (optCosto) {
        const esFuentePendiente =
          Boolean(optCosto.fuente) &&
          (optCosto.fuente!.startsWith("Tarifario") || optCosto.fuente!.startsWith("Supuesto"));

        if (esFuentePendiente) {
          const lista = noFacturaPorFuente.get(optCosto.fuente!) || [];
          const optStr = `${grupoClave}/${oClave}`;
          if (!lista.includes(optStr)) {
            lista.push(optStr);
          }
          noFacturaPorFuente.set(optCosto.fuente!, lista);
        }

        let qty: number;
        const confCant = typeof valConfig === "object" ? valConfig.cantidad : undefined;

        if (confCant !== undefined && confCant !== null && !isNaN(confCant)) {
          qty = confCant;
        } else {
          const cantBase = (optCosto.cantidad_base !== undefined && optCosto.cantidad_base !== null)
            ? optCosto.cantidad_base
            : 1;
          qty = calcularCantidadEscalada(cantBase, optCosto.escala, {
            num_ejes: modelo.num_ejes,
            largo_ft: modelo.largo_ft,
            volumen_m3: volumenM3
          });
        }

        let cu = optCosto.costo_unitario;
        let sinPrecioProducto = false;

        if (optCosto.costo_desde_producto && optCosto.producto_id) {
          if (
            optCosto.producto_costo === null ||
            optCosto.producto_costo === undefined ||
            optCosto.producto_costo === 0
          ) {
            sinPrecioProducto = true;
            cu = 0;
            pendientes.push({
              tipo: "sin_precio",
              detalle: `Opción con producto sin precio: ${grupoClave}/${oClave}`
            });
          } else {
            cu = optCosto.producto_costo;
          }
        }

        const imp = sinPrecioProducto ? 0 : qty * cu;
        sumOpciones += imp;

        lineasOpciones.push({
          concepto: `${grupoClave}: ${oClave}`,
          cantidad: qty,
          costo_unitario: cu,
          importe: Math.round(imp * 100) / 100,
          origen: `opcion:${grupoClave}/${oClave}`
        });
      } else {
        const esExenta =
          oClaveNorm.startsWith("sin_") ||
          oClaveNorm === "grande" ||
          oClaveNorm === "paleta" ||
          oClaveNorm === "cliente" ||
          oClaveNorm === "personalizado";

        const grupoDef = (datos.grupos || []).find((g) => g.clave === grupoClave);
        const esGrupoConMedida =
          grupoClave === "frente" || grupoDef?.seleccion === "unica_con_medida";
        const medidaRaw = typeof valConfig === "object" ? (valConfig as any).medida : undefined;

        if (!esExenta && esGrupoConMedida) {
          const medidaNorm = normalizarMedidaFrente(medidaRaw);
          const optMed = (datos.opciones_medidas || []).find(
            (om) => om.grupo_clave === grupoClave && (om.opcion_clave === oClaveNorm || om.opcion_clave === oClave)
          );
          const precioMedida = medidaNorm ? buscarPrecioEnMapaMedidas(optMed?.medidas, medidaNorm) : null;

          if (precioMedida !== null) {
            const confCant = typeof valConfig === "object" ? (valConfig as any).cantidad : undefined;
            const qty = confCant !== undefined && confCant !== null && !isNaN(confCant) ? confCant : 1;
            const imp = qty * precioMedida;
            sumOpciones += imp;

            const lista = noFacturaPorFuente.get("Tarifario") || [];
            const optStr = `${grupoClave}/${oClave}`;
            if (!lista.includes(optStr)) {
              lista.push(optStr);
            }
            noFacturaPorFuente.set("Tarifario", lista);

            lineasOpciones.push({
              concepto: `${grupoClave}: ${oClave} (${medidaNorm} m)`,
              cantidad: qty,
              costo_unitario: precioMedida,
              importe: round2(imp),
              origen: `opcion:${grupoClave}/${oClave}`
            });
            continue;
          }

          const sufijoMedida = medidaNorm
            ? ` (medida ${medidaNorm} m)`
            : medidaRaw !== undefined && String(medidaRaw).trim() !== ""
              ? ` (medida ${String(medidaRaw).trim()})`
              : " (sin medida)";

          pendientes.push({
            tipo: "opcion_sin_costo",
            detalle: `Opción sin costo configurado: ${grupoClave}/${oClave}${sufijoMedida}`
          });

          lineasOpciones.push({
            concepto: `${grupoClave}: ${oClave}${sufijoMedida}`,
            cantidad: 1,
            costo_unitario: 0,
            importe: 0,
            origen: `opcion:${grupoClave}/${oClave}`
          });
          continue;
        }

        if (oClaveNorm === "usado") {
          const detalleUsado =
            grupoClave === "eje"
              ? "Ejes usados: captura su costo en ajustes manuales"
              : grupoClave === "suspension"
                ? "Suspensiones usadas: captura su costo en ajustes manuales"
                : `${grupoClave} usado: captura su costo en ajustes manuales`;
          pendientes.push({
            tipo: "costo_manual",
            detalle: detalleUsado
          });
        } else if (!esExenta) {
          pendientes.push({
            tipo: "opcion_sin_costo",
            detalle: `Opción sin costo configurado: ${grupoClave}/${oClave}`
          });
        }

        lineasOpciones.push({
          concepto: `${grupoClave}: ${oClave}`,
          cantidad: 1,
          costo_unitario: 0,
          importe: 0,
          origen: `opcion:${grupoClave}/${oClave}`
        });
      }
    }
  }

  for (const [fuente, items] of noFacturaPorFuente.entries()) {
    pendientes.push({
      tipo: "costo_no_factura",
      detalle: `Costos que no vienen de la Factura (por confirmar): ${fuente} → ${items.join(", ")}`
    });
  }

  // 5. Mano de obra
  const lineasManoObra: LineaCosteo[] = [];
  let sumManoObra = 0;

  for (const proc of datos.procesos || []) {
    const horas = proc.minutos / 60;
    const imp = (proc.minutos * proc.tarifa_hora) / 60;
    sumManoObra += imp;

    const concepto = proc.subproceso
      ? `${proc.proceso} - ${proc.subproceso}`
      : proc.proceso;

    lineasManoObra.push({
      concepto,
      cantidad: horas,
      costo_unitario: proc.tarifa_hora,
      importe: Math.round(imp * 100) / 100,
      origen: "mano_obra"
    });
  }

  // 6. Ajustes manuales
  const lineasAjustes: LineaCosteo[] = [];
  let sumAjustes = 0;

  for (const aj of ajustes || []) {
    const imp = aj.cantidad * aj.costo_unitario;
    sumAjustes += imp;

    lineasAjustes.push({
      concepto: aj.concepto,
      cantidad: aj.cantidad,
      costo_unitario: aj.costo_unitario,
      importe: Math.round(imp * 100) / 100,
      origen: "ajuste"
    });
  }

  // 7. Redondeo sección por sección a 2 decimales
  const totalAcero = round2(sumAcero);
  const totalKits = round2(sumKits);
  const totalOpciones = round2(sumOpciones);
  const totalManoObra = round2(sumManoObra);
  const totalAjustes = round2(sumAjustes);

  const costo = round2(totalAcero + totalKits + totalOpciones + totalManoObra + totalAjustes);

  // 8. Indirectos, utilidad y precio sugerido (redondeando cada paso a 2 decimales)
  const indirectos_pct =
    typeof datos.indirectos_pct === "number" && Number.isFinite(datos.indirectos_pct)
      ? datos.indirectos_pct
      : null;

  const utilidad_pct =
    typeof datos.utilidad_pct === "number" && Number.isFinite(datos.utilidad_pct)
      ? datos.utilidad_pct
      : null;

  if (indirectos_pct === null) {
    pendientes.push({
      tipo: "indirectos_no_definidos",
      detalle: `Porcentaje de indirectos no definido para el tipo de modelo: ${modelo.tipo}`
    });
  }

  if (utilidad_pct === null) {
    pendientes.push({
      tipo: "ganancia_no_definida",
      detalle: `Porcentaje de utilidad no definido para el tipo de modelo: ${modelo.tipo}`
    });
  }

  const indirectos = indirectos_pct !== null ? round2(costo * indirectos_pct) : null;
  const costo_con_indirectos = indirectos !== null ? round2(costo + indirectos) : null;
  const utilidad =
    costo_con_indirectos !== null && utilidad_pct !== null
      ? round2(costo_con_indirectos * utilidad_pct)
      : null;
  const ganancia = utilidad;

  // Confianza
  let confianza: "completa" | "estimada" | "incompleta";
  let precio_sugerido: number | null = null;

  if (!tieneAcero || !tieneKits || !tieneProcesos) {
    confianza = "incompleta";
    precio_sugerido = null;
  } else {
    confianza = pendientes.length === 0 ? "completa" : "estimada";
    precio_sugerido =
      costo_con_indirectos !== null && utilidad !== null
        ? round2(costo_con_indirectos + utilidad)
        : null;
  }

  const margen_sobre_precio =
    precio_sugerido !== null && precio_sugerido > 0 && utilidad !== null
      ? utilidad / precio_sugerido
      : null;

  const margen_sobre_costo =
    costo_con_indirectos !== null && costo_con_indirectos > 0 && utilidad !== null
      ? utilidad / costo_con_indirectos
      : null;

  return {
    moneda: "MXN",
    secciones: {
      acero: { total: totalAcero, lineas: lineasAcero },
      kits_fijos: { total: totalKits, lineas: lineasKits },
      opciones: { total: totalOpciones, lineas: lineasOpciones },
      mano_obra: { total: totalManoObra, lineas: lineasManoObra },
      ajustes: { total: totalAjustes, lineas: lineasAjustes }
    },
    costo,
    indirectos_pct,
    indirectos,
    costo_con_indirectos,
    utilidad_pct,
    ganancia,
    precio_sugerido,
    margen_sobre_precio,
    margen_sobre_costo,
    confianza,
    pendientes,
    ...(secciones_faltantes.length > 0 ? { secciones_faltantes } : {})
  };
}

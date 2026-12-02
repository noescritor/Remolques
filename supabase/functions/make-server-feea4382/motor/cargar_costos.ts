import type { DatosCosteo, Modelo } from "./tipos.ts";

export async function cargarDatosCosteo(supabase: any, modeloId: string): Promise<DatosCosteo> {
  const { data: modelo, error: errMod } = await supabase
    .from("modelos")
    .select("id, tipo, largo_ft, num_ejes, costos_derivados_de, productos(nombre)")
    .eq("id", modeloId)
    .single();

  if (errMod || !modelo) throw new Error("Modelo no encontrado");

  const modeloMapeado: Modelo = {
    id: modelo.id,
    tipo: modelo.tipo,
    largo_ft: modelo.largo_ft != null && !isNaN(Number(modelo.largo_ft)) ? Number(modelo.largo_ft) : 0,
    num_ejes: Number(modelo.num_ejes),
    nombre: modelo.productos?.nombre || ""
  };

  let costosDerivadosDe: { id: string; nombre: string } | null = null;
  if (modelo.costos_derivados_de) {
    const { data: modOrigen } = await supabase
      .from("modelos")
      .select("id, productos(nombre)")
      .eq("id", modelo.costos_derivados_de)
      .maybeSingle();

    if (modOrigen) {
      costosDerivadosDe = {
        id: modOrigen.id,
        nombre: modOrigen.productos?.nombre || ""
      };
    }
  }

  const { data: receta_base } = await supabase
    .from("receta_base")
    .select(`
      material_id,
      cantidad,
      escala,
      paso,
      uso,
      seccion,
      productos (nombre, unidad, costo, descripcion)
    `)
    .eq("modelo_id", modeloId)
    .eq("seccion", "acero");

  const { data: costos_modelo } = await supabase
    .from("costos_modelo")
    .select("seccion, concepto, cantidad, costo_unitario, escala")
    .eq("modelo_id", modeloId);

  const { data: procesos } = await supabase
    .from("procesos_manufactura")
    .select("orden, proceso, subproceso, minutos, tarifa_hora")
    .eq("modelo_id", modeloId)
    .order("orden", { ascending: true });

  const { data: grupos } = await supabase
    .from("grupos_configuracion")
    .select("id, clave, nombre, seleccion, regla, aplica_a, depende_de, cantidad, unidad_precio, medidas");

  const { data: opcionesRaw } = await supabase
    .from("opciones_configuracion")
    .select("id, grupo_id, clave, medidas");

  const { data: opcion_costos_raw } = await supabase
    .from("opcion_costos")
    .select(`
      cantidad_base,
      escala,
      costo_unitario,
      tipo_modelo,
      fuente,
      producto_id,
      costo_desde_producto,
      opciones_configuracion (clave, grupo_id),
      productos (costo)
    `)
    .eq("tipo_modelo", modeloMapeado.tipo);

  const { data: paramsCosteo } = await supabase
    .from("parametros_costeo")
    .select("clave, valor")
    .in("clave", ["indirectos_pct", "utilidad_pct"]);

  let indirectos_pct: number | null = null;
  let utilidad_pct: number | null = null;
  for (const row of paramsCosteo || []) {
    const valObj = row?.valor;
    if (!valObj || typeof valObj !== "object") continue;
    const raw = valObj[modeloMapeado.tipo];
    const num = typeof raw === "number" ? raw : (raw !== null && raw !== undefined && raw !== "" ? Number(raw) : NaN);
    if (!Number.isFinite(num)) continue;
    if (row.clave === "indirectos_pct") indirectos_pct = num;
    if (row.clave === "utilidad_pct") utilidad_pct = num;
  }

  const gruposList = grupos || [];
  const opciones_medidas = (opcionesRaw || [])
    .map((op: any) => {
      const grupo = gruposList.find((g: any) => g.id === op.grupo_id);
      if (!grupo) return null;
      return {
        grupo_clave: grupo.clave,
        opcion_clave: op.clave,
        medidas: op.medidas && typeof op.medidas === "object" && !Array.isArray(op.medidas) ? op.medidas : null
      };
    })
    .filter((x: any) => x !== null);

  return {
    modelo: modeloMapeado,
    costos_derivados_de: costosDerivadosDe,
    receta_acero: (receta_base || []).map((r: any) => ({
      material_id: r.material_id,
      nombre: r.productos?.nombre || "",
      cantidad: Number(r.cantidad),
      escala: r.escala || "fija",
      costo: r.productos?.costo !== null && r.productos?.costo !== undefined ? Number(r.productos.costo) : null,
      descripcion: r.productos?.descripcion || null
    })),
    costos_modelo: (costos_modelo || []).map((cm: any) => ({
      seccion: cm.seccion,
      concepto: cm.concepto,
      cantidad: Number(cm.cantidad),
      costo_unitario: Number(cm.costo_unitario),
      escala: cm.escala || "fija"
    })),
    procesos: (procesos || []).map((p: any) => ({
      orden: p.orden,
      proceso: p.proceso,
      subproceso: p.subproceso || null,
      minutos: Number(p.minutos),
      tarifa_hora: Number(p.tarifa_hora)
    })),
    opcion_costos: (opcion_costos_raw || []).map((oc: any) => {
      const grupo = gruposList.find((g: any) => g.id === oc.opciones_configuracion?.grupo_id);
      const prodCosto =
        oc.productos?.costo !== null && oc.productos?.costo !== undefined
          ? Number(oc.productos.costo)
          : null;
      return {
        grupo_clave: grupo ? grupo.clave : "",
        opcion_clave: oc.opciones_configuracion?.clave || "",
        cantidad_base: Number(oc.cantidad_base),
        escala: oc.escala || "fija",
        costo_unitario: Number(oc.costo_unitario),
        fuente: oc.fuente || undefined,
        producto_id: oc.producto_id || null,
        costo_desde_producto: Boolean(oc.costo_desde_producto),
        producto_costo: prodCosto
      };
    }),
    opciones_medidas,
    grupos: gruposList,
    indirectos_pct,
    utilidad_pct
  };
}

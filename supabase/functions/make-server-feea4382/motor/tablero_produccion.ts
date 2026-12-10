import {
  MAPA_TIPO_EQUIPO_LINEA,
  obtenerLineaPorTipoEquipo,
  calcularSemaforo,
  calcularEtiquetaVisible,
  obtenerHoyMexico,
  CeldaSemaforoInput,
  EstadoFase,
  SemaforoProduccion,
} from "../../../../src/app/utils/tableroProduccion.ts";

export {
  MAPA_TIPO_EQUIPO_LINEA,
  obtenerLineaPorTipoEquipo,
  calcularSemaforo,
  calcularEtiquetaVisible,
  obtenerHoyMexico,
};
export type { CeldaSemaforoInput, EstadoFase, SemaforoProduccion };

const CAMPOS_PLANEACION_PERMITIDOS = new Set([
  "fecha_compromiso",
  "fecha_pedido",
  "etiqueta",
  "material_faltante",
]);

const ETAPAS_VALIDAS = new Set(["por_entrar", "en_produccion"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE_POR_ENTRAR = 1000;

export type EtapaOrden = "por_entrar" | "en_produccion";

export class TableroEtapaError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.status = status;
    this.codigo = codigo;
  }
}

export function mapearErrorEtapa(err: unknown): TableroEtapaError {
  if (err instanceof TableroEtapaError) return err;
  const anyErr = err as { status?: number; codigo?: string; code?: string; message?: string };
  const msg = String(anyErr?.message || err || "");
  const pgCode = String(anyErr?.code || "");

  if (msg.includes("etapa_invalida")) {
    return new TableroEtapaError(400, "etapa_invalida", "La etapa indicada no es válida. Usa 'por_entrar' o 'en_produccion'.");
  }
  if (msg.includes("orden_con_avance")) {
    return new TableroEtapaError(
      409,
      "orden_con_avance",
      "No se puede regresar a Por entrar porque el equipo ya tiene fases iniciadas o terminadas."
    );
  }
  if (msg.includes("orden_cancelada")) {
    return new TableroEtapaError(409, "orden_cancelada", "No se puede cambiar la etapa de un equipo cancelado.");
  }
  if (msg.includes("orden_liberada")) {
    return new TableroEtapaError(409, "orden_liberada", "No se puede cambiar la etapa de un equipo ya liberado.");
  }
  if (msg.includes("orden_no_encontrada") || pgCode === "P0002") {
    return new TableroEtapaError(404, "orden_no_encontrada", "El equipo no existe o no pertenece a esta organización.");
  }
  if (msg.includes("parametro_invalido") || pgCode === "22P02" || pgCode === "22023") {
    return new TableroEtapaError(400, "parametro_invalido", "Los datos enviados no son válidos.");
  }
  if (typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 500) {
    return new TableroEtapaError(anyErr.status, anyErr.codigo || "solicitud_invalida", msg || "Solicitud inválida.");
  }
  return new TableroEtapaError(500, "error_interno", "No se pudo cambiar la etapa del equipo. Intenta de nuevo.");
}

export function mapearErrorSalida(err: unknown): TableroEtapaError {
  if (err instanceof TableroEtapaError) return err;
  const anyErr = err as { status?: number; codigo?: string; code?: string; message?: string };
  const msg = String(anyErr?.message || err || "");
  const pgCode = String(anyErr?.code || "");

  if (msg.includes("ya_salio")) {
    return new TableroEtapaError(409, "ya_salio", "Este equipo ya fue marcado como entregado.");
  }
  if (msg.includes("fases_pendientes")) {
    const matchNum = msg.match(/Faltan\s+(\d+)/i);
    const n = matchNum ? Number(matchNum[1]) : null;
    const texto =
      n === 1
        ? "Falta 1 fase por terminar antes de marcar la salida."
        : n && n > 1
        ? `Faltan ${n} fases por terminar antes de marcar la salida.`
        : "El equipo todavía tiene fases pendientes por terminar.";
    return new TableroEtapaError(409, "fases_pendientes", texto);
  }
  if (msg.includes("salida_no_permitida")) {
    return new TableroEtapaError(
      409,
      "salida_no_permitida",
      "Solo se puede marcar la salida de equipos activos en producción."
    );
  }
  if (msg.includes("deshacer_no_permitido")) {
    return new TableroEtapaError(
      409,
      "deshacer_no_permitido",
      "Solo se puede deshacer la salida de equipos entregados desde el tablero."
    );
  }
  if (msg.includes("orden_no_encontrada") || pgCode === "P0002") {
    return new TableroEtapaError(404, "orden_no_encontrada", "El equipo no existe o no pertenece a esta organización.");
  }
  if (msg.includes("parametro_invalido") || pgCode === "22P02" || pgCode === "22023") {
    return new TableroEtapaError(400, "parametro_invalido", "Los datos enviados no son válidos.");
  }
  if (typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 500) {
    return new TableroEtapaError(anyErr.status, anyErr.codigo || "solicitud_invalida", msg || "Solicitud inválida.");
  }
  return new TableroEtapaError(500, "error_interno", "No se pudo actualizar la salida del equipo. Intenta de nuevo.");
}

/**
 * Obtiene la matriz completa del Tablero de Producción para una línea de producto.
 */
export async function obtenerMatrizProduccion(
  supabase: any,
  orgId: string,
  lineaClaveParam?: string,
  serviceClient?: any,
  opciones?: { verSalidos?: boolean }
) {
  const lineaClave = (lineaClaveParam || "plataforma").trim().toLowerCase();
  const verSalidos = opciones?.verSalidos === true;

  // 1. Obtener la línea de la organización
  let { data: linea, error: errLin } = await supabase
    .from("lineas_producto")
    .select("id, clave, nombre")
    .eq("organizacion_id", orgId)
    .eq("clave", lineaClave)
    .maybeSingle();

  if (!linea) {
    // Si la organización no tiene líneas sembradas, sembramos y reintentamos
    const { count } = await supabase
      .from("lineas_producto")
      .select("id", { count: "exact", head: true })
      .eq("organizacion_id", orgId);

    if (!count || count === 0) {
      const clientForRpc = serviceClient || supabase;
      const { error: errSembrar } = await clientForRpc.rpc("sembrar_tablero_produccion", { p_org: orgId });
      if (errSembrar) throw errSembrar;
      const { data: lineaReintento } = await supabase
        .from("lineas_producto")
        .select("id, clave, nombre")
        .eq("organizacion_id", orgId)
        .eq("clave", lineaClave)
        .maybeSingle();
      linea = lineaReintento;
    }
  }

  if (!linea) {
    const err = new Error(`Línea de producción '${lineaClave}' no encontrada`);
    (err as any).status = 404;
    throw err;
  }

  // 2. Fases activas de la línea
  const { data: fasesRaw, error: errFases } = await supabase
    .from("fases_produccion")
    .select("id, orden, nombre, grupo, requiere_grupo, duracion_dias")
    .eq("linea_producto_id", linea.id)
    .eq("activo", true);

  if (errFases) throw errFases;

  // Ordenar fases: 'principal' primero, luego 'tina', y por orden numérico ASC
  const fases = (fasesRaw || []).sort((a: any, b: any) => {
    if (a.grupo !== b.grupo) {
      if (a.grupo === "principal") return -1;
      if (b.grupo === "principal") return 1;
      return (a.grupo || "").localeCompare(b.grupo || "");
    }
    return (a.orden || 0) - (b.orden || 0);
  });

  const fasesPrincipales = fases.filter((f: any) => f.grupo === "principal");
  const fasesTina = fases.filter((f: any) => f.grupo === "tina");
  const totalPrincipal = fasesPrincipales.length;
  const totalTina = fasesTina.length;
  const tieneTina = totalTina > 0;

  // 3. Órdenes de trabajo de esta línea:
  //    - Normal (verSalidos = false): en_produccion, no canceladas, excluyendo Liberado.
  //    - Salidos (verSalidos = true): solo Liberado con salio_el IS NOT NULL (salidos por el botón), ordenados por salio_el DESC.
  const selectOrdenes = `
      id, nomenclatura_id, etiqueta, cliente_id, cotizacion_id, modelo, tipo_equipo,
      origen, fecha_compromiso, fecha_pedido, fecha_inicio, material_faltante, estado, estado_kanban,
      etapa, ingresada_el, salio_el, salio_por, created_at,
      cliente:clientes(id, nombre_razon_social, nombre_contacto),
      cotizacion:cotizaciones(id, folio)
    `;

  const { data: ordenes, error: errOrd } = verSalidos
    ? await supabase
        .from("ordenes_trabajo")
        .select(selectOrdenes)
        .eq("organizacion_id", orgId)
        .eq("linea_producto_id", linea.id)
        .eq("estado", "Liberado")
        .is("cancelada_el", null)
        .not("salio_el", "is", null)
        .order("salio_el", { ascending: false })
    : await supabase
        .from("ordenes_trabajo")
        .select(selectOrdenes)
        .eq("organizacion_id", orgId)
        .eq("linea_producto_id", linea.id)
        .eq("etapa", "en_produccion")
        .is("cancelada_el", null)
        .neq("estado", "Liberado")
        .order("created_at", { ascending: true });

  if (errOrd) throw errOrd;

  // 3b. Obtener todas las órdenes activas de la línea (incluidas 'Liberado') para la numeración consecutiva por cliente (#1, #2, ...)
  const { data: todasOrdenesLinea, error: errTodas } = await supabase
    .from("ordenes_trabajo")
    .select("id, cliente_id, created_at")
    .eq("organizacion_id", orgId)
    .eq("linea_producto_id", linea.id)
    .is("cancelada_el", null)
    .order("created_at", { ascending: true });

  if (errTodas) throw errTodas;

  const ordenList = ordenes || [];
  const ordenIds = ordenList.map((o: any) => o.id);

  // 4. Cargar orden_fases para estas órdenes
  let ordenFases: any[] = [];
  if (ordenIds.length > 0) {
    const { data: ofData, error: errOF } = await supabase
      .from("orden_fases")
      .select("orden_trabajo_id, fase_id, estado, no_aplica, fecha_propuesta, fecha_fin, nota")
      .in("orden_trabajo_id", ordenIds);

    if (errOF) throw errOF;
    ordenFases = ofData || [];
  }

  // Agrupar orden_fases por orden_trabajo_id
  const ofPorOrden = new Map<string, Map<string, any>>();
  for (const of of ordenFases) {
    if (!ofPorOrden.has(of.orden_trabajo_id)) {
      ofPorOrden.set(of.orden_trabajo_id, new Map());
    }
    ofPorOrden.get(of.orden_trabajo_id)!.set(of.fase_id, of);
  }

  const hoy = obtenerHoyMexico();

  // 5. Construir filas
  const filasNoOrdenadas: any[] = [];

  for (const ord of ordenList) {
    const celdasMap = ofPorOrden.get(ord.id) || new Map();
    const celdasObj: Record<string, any> = {};

    let terminadasPrincipal = 0;
    let terminadasTina = 0;
    const celdasParaSemaforo: CeldaSemaforoInput[] = [];

    for (const f of fases) {
      const c = celdasMap.get(f.id);
      const celdaData = {
        estado: c?.estado || "pendiente",
        no_aplica: Boolean(c?.no_aplica),
        fecha_propuesta: c?.fecha_propuesta || null,
        fecha_fin: c?.fecha_fin || null,
        nota: c?.nota || null,
      };
      celdasObj[f.id] = celdaData;
      celdasParaSemaforo.push(celdaData);

      if (celdaData.estado === "terminada") {
        if (f.grupo === "principal") terminadasPrincipal++;
        else if (f.grupo === "tina") terminadasTina++;
      }
    }

    // Nombre del cliente para visualización
    const cli = ord.cliente;
    const clienteNombre = cli
      ? cli.nombre_razon_social || cli.nombre_contacto || "Cliente"
      : ord.etiqueta
      ? ord.etiqueta
      : "Inventario";

    // Órdenes del mismo cliente y línea (incluidas las liberadas) para numeración estable "#1, #2..."
    let ordenesMismoCliente: any[] = [];
    if (ord.cliente_id) {
      ordenesMismoCliente = (todasOrdenesLinea || []).filter(
        (o: any) => o.cliente_id === ord.cliente_id
      );
    }

    const etiquetaVisible = calcularEtiquetaVisible(
      {
        id: ord.id,
        etiqueta: ord.etiqueta,
        cliente_nombre: clienteNombre,
        created_at: ord.created_at,
      },
      ordenesMismoCliente
    );

    const semaforo = calcularSemaforo(celdasParaSemaforo, hoy);

    const avance = {
      terminadas: terminadasPrincipal,
      total: totalPrincipal,
    };

    const tina = tieneTina
      ? {
          terminadas: terminadasTina,
          total: totalTina,
        }
      : null;

    const cotizacionFolio =
      ord.cotizacion?.folio || (ord.origen === "manual" ? "Manual" : "Sin cotización");

    // Ratio de avance global para ordenamiento (menos avanzado primero)
    const totalFasesGlobal = totalPrincipal + totalTina;
    const terminadasGlobal = terminadasPrincipal + terminadasTina;
    const ratioAvance = totalFasesGlobal > 0 ? terminadasGlobal / totalFasesGlobal : 0;

    filasNoOrdenadas.push({
      orden_id: ord.id,
      etiqueta: etiquetaVisible,
      cliente_nombre: clienteNombre,
      cotizacion_folio: cotizacionFolio,
      modelo: ord.modelo || null,
      tipo_equipo: ord.tipo_equipo,
      origen: ord.origen || "cotizacion",
      fecha_compromiso: ord.fecha_compromiso || null,
      fecha_pedido: ord.fecha_pedido || null,
      fecha_inicio: ord.fecha_inicio || null,
      material_faltante: ord.material_faltante || null,
      estado: ord.estado,
      estado_kanban: ord.estado_kanban,
      etapa: ord.etapa || "en_produccion",
      ingresada_el: ord.ingresada_el || null,
      salio_el: ord.salio_el || null,
      salio_por: ord.salio_por || null,
      semaforo,
      avance,
      tina,
      celdas: celdasObj,
      _created_at: ord.created_at,
      _ratioAvance: ratioAvance,
    });
  }

  // Ordenar filas:
  // - En verSalidos: por salio_el DESC (más recientes primero)
  // - Normal: menos avanzado primero (menor ratioAvance), desempate created_at ASC
  const filas = filasNoOrdenadas
    .sort((a, b) => {
      if (verSalidos) {
        const sA = a.salio_el ? new Date(a.salio_el).getTime() : 0;
        const sB = b.salio_el ? new Date(b.salio_el).getTime() : 0;
        if (sA !== sB) return sB - sA;
        const tA = a._created_at ? new Date(a._created_at).getTime() : 0;
        const tB = b._created_at ? new Date(b._created_at).getTime() : 0;
        return tB - tA;
      }
      if (a._ratioAvance !== b._ratioAvance) {
        return a._ratioAvance - b._ratioAvance;
      }
      const tA = a._created_at ? new Date(a._created_at).getTime() : 0;
      const tB = b._created_at ? new Date(b._created_at).getTime() : 0;
      return tA - tB;
    })
    .map(({ _created_at, _ratioAvance, ...resto }) => resto);

  // 6. Calcular resumen
  let atrasadosCount = 0;
  let conMaterialCount = 0;
  let conPausaCount = 0;
  const wipPorFase: Record<string, number> = {};

  for (const f of fases) {
    wipPorFase[f.id] = 0;
  }

  for (const fila of filas) {
    if (fila.semaforo === "atrasado") atrasadosCount++;
    if (fila.material_faltante && fila.material_faltante.trim() !== "") conMaterialCount++;
    if (
      fila.estado_kanban === "pausada" ||
      Object.values(fila.celdas).some((c: any) => c.estado === "pausada")
    ) {
      conPausaCount++;
    }

    for (const [faseId, celda] of Object.entries(fila.celdas) as any[]) {
      if (celda.estado === "en_proceso") {
        wipPorFase[faseId] = (wipPorFase[faseId] || 0) + 1;
      }
    }
  }

  const resumen = {
    en_planta: filas.length,
    atrasados: atrasadosCount,
    con_material: conMaterialCount,
    con_pausa: conPausaCount,
    wip_por_fase: wipPorFase,
  };

  return {
    linea,
    fases,
    filas,
    resumen,
  };
}

function validarFechaIsoCalendario(valor: unknown, nombreCampo = "fecha_fin"): string {
  if (typeof valor !== "string") {
    const err = new Error(`${nombreCampo} debe ser una fecha en formato YYYY-MM-DD`);
    (err as any).status = 400;
    (err as any).codigo = "fecha_invalida";
    throw err;
  }
  const str = valor.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!m) {
    const err = new Error(`${nombreCampo} debe tener formato YYYY-MM-DD`);
    (err as any).status = 400;
    (err as any).codigo = "fecha_invalida";
    throw err;
  }
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (
    dt.getUTCFullYear() !== Number(m[1]) ||
    dt.getUTCMonth() !== Number(m[2]) - 1 ||
    dt.getUTCDate() !== Number(m[3])
  ) {
    const err = new Error(`La fecha '${str}' no es válida`);
    (err as any).status = 400;
    (err as any).codigo = "fecha_invalida";
    throw err;
  }
  return str;
}

/**
 * Actualiza el estado de una fase de una orden mediante la RPC `actualizar_fase_orden`.
 */
export async function actualizarFaseMotor(
  supabase: any,
  orgId: string,
  ordenId: string,
  faseId: string,
  payload: {
    estado?: string;
    fecha_propuesta?: string | null;
    fecha_fin?: string | null;
    no_aplica?: boolean;
    nota?: string | null;
  },
  usuarioId?: string | null,
  serviceClient?: any
) {
  const noAplica = payload?.no_aplica === true;
  const estadoFinal = noAplica ? "terminada" : payload?.estado;

  if (!payload || !estadoFinal) {
    const err = new Error("El estado de la fase es requerido");
    (err as any).status = 400;
    (err as any).codigo = "estado_invalido";
    throw err;
  }

  let fechaFinValida: string | null = null;
  if (payload.fecha_fin !== undefined && payload.fecha_fin !== null && payload.fecha_fin !== "") {
    fechaFinValida = validarFechaIsoCalendario(payload.fecha_fin, "fecha_fin");
  }

  if (noAplica && fechaFinValida !== null) {
    const err = new Error("No se puede indicar fecha de término cuando la fase no aplica");
    (err as any).status = 400;
    (err as any).codigo = "fecha_fin_no_aplica";
    throw err;
  }

  if (!noAplica && fechaFinValida !== null && estadoFinal !== "terminada") {
    const err = new Error("Solo se puede indicar fecha de término cuando el estado es terminada");
    (err as any).status = 400;
    (err as any).codigo = "fecha_fin_sin_terminar";
    throw err;
  }

  if (!noAplica && fechaFinValida !== null && fechaFinValida > obtenerHoyMexico()) {
    const err = new Error("La fecha de término no puede ser posterior a hoy");
    (err as any).status = 400;
    (err as any).codigo = "fecha_fin_futura";
    throw err;
  }

  const clientForRpc = serviceClient || supabase;
  const { data, error } = await clientForRpc.rpc("actualizar_fase_orden", {
    p_org: orgId,
    p_orden: ordenId,
    p_fase: faseId,
    p_estado: estadoFinal,
    p_fecha_propuesta: payload.fecha_propuesta || null,
    p_nota: payload.nota || null,
    p_usuario: usuarioId || null,
    p_fecha_fin: fechaFinValida,
    p_no_aplica: noAplica,
  });

  if (error) {
    const msg = String(error.message || "");
    const m = /^([a-z0-9_]+):\s*(.+)$/i.exec(msg);
    const codigoRpc = m ? m[1].toLowerCase() : null;
    const mensajeLimpio = m ? m[2].trim() : msg;
    const err = new Error(mensajeLimpio || "No se pudo actualizar la fase");

    if (codigoRpc === "orden_cancelada" || msg.includes("orden_cancelada")) {
      (err as any).status = 409;
      (err as any).codigo = "orden_cancelada";
    } else if (
      codigoRpc === "orden_no_encontrada" ||
      msg.includes("no encontrada") ||
      msg.includes("no pertenece a la organización")
    ) {
      (err as any).status = 404;
      (err as any).codigo = "orden_no_encontrada";
    } else if (codigoRpc === "fase_no_pertenece_a_linea" || msg.includes("no pertenece a la línea")) {
      (err as any).status = 409;
      (err as any).codigo = "fase_no_pertenece_a_linea";
    } else if (
      codigoRpc === "fecha_fin_futura" ||
      codigoRpc === "fecha_fin_sin_terminar" ||
      codigoRpc === "fecha_fin_no_aplica" ||
      codigoRpc === "estado_invalido"
    ) {
      (err as any).status = 400;
      (err as any).codigo = codigoRpc;
    } else {
      (err as any).status = 400;
      (err as any).codigo = codigoRpc || "error_fase";
    }
    throw err;
  }

  return data;
}

/**
 * Actualiza los campos de planeación de una orden (lista blanca estricta).
 */
export async function actualizarPlaneacionMotor(
  supabase: any,
  orgId: string,
  ordenId: string,
  rawPayload: Record<string, any>
) {
  if (!rawPayload || typeof rawPayload !== "object") {
    const err = new Error("Payload inválido");
    (err as any).status = 400;
    throw err;
  }

  // Validar lista blanca estricta
  for (const k of Object.keys(rawPayload)) {
    if (!CAMPOS_PLANEACION_PERMITIDOS.has(k)) {
      const err = new Error(
        `Campo '${k}' no permitido en planeación. Campos permitidos: fecha_compromiso, fecha_pedido, etiqueta, material_faltante.`
      );
      (err as any).status = 400;
      throw err;
    }
  }

  const updateData: Record<string, any> = {};
  if ("fecha_compromiso" in rawPayload) {
    updateData.fecha_compromiso = rawPayload.fecha_compromiso || null;
  }
  if ("fecha_pedido" in rawPayload) {
    const rawFp = rawPayload.fecha_pedido;
    if (rawFp === null || rawFp === "" || rawFp === undefined) {
      updateData.fecha_pedido = null;
    } else {
      const strFp = String(rawFp).trim();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(strFp);
      if (!m) {
        const err = new Error("fecha_pedido debe tener formato YYYY-MM-DD");
        (err as any).status = 400;
        throw err;
      }
      const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      if (
        dt.getUTCFullYear() !== Number(m[1]) ||
        dt.getUTCMonth() !== Number(m[2]) - 1 ||
        dt.getUTCDate() !== Number(m[3])
      ) {
        const err = new Error(`La fecha_pedido '${strFp}' no es una fecha válida`);
        (err as any).status = 400;
        throw err;
      }
      updateData.fecha_pedido = strFp;
    }
  }
  if ("etiqueta" in rawPayload) {
    updateData.etiqueta = rawPayload.etiqueta
      ? String(rawPayload.etiqueta).trim()
      : null;
  }
  if ("material_faltante" in rawPayload) {
    updateData.material_faltante =
      rawPayload.material_faltante !== undefined
        ? rawPayload.material_faltante
        : null;
  }

  const { data: orden, error } = await supabase
    .from("ordenes_trabajo")
    .update(updateData)
    .eq("id", ordenId)
    .eq("organizacion_id", orgId)
    .is("cancelada_el", null)
    .select("*, cliente:clientes(*), linea:lineas_producto(*)")
    .maybeSingle();

  if (error || !orden) {
    // Verificar si existe pero está cancelada para devolver 409 claro
    const { data: checkCanc } = await supabase
      .from("ordenes_trabajo")
      .select("id, cancelada_el")
      .eq("id", ordenId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (checkCanc?.cancelada_el) {
      const err = new Error("No se puede editar la planeación de un equipo cancelado.");
      (err as any).status = 409;
      (err as any).codigo = "orden_cancelada";
      throw err;
    }
    const err = new Error("Orden de trabajo no encontrada");
    (err as any).status = 404;
    throw err;
  }

  return { ok: true, orden };
}

/**
 * Consulta el historial de cambios de fase para una orden.
 */
export async function obtenerHistorialOrdenMotor(
  supabase: any,
  orgId: string,
  ordenId: string
) {
  // 1. Validar que la orden existe y es de la org
  const { data: orden, error: errOrd } = await supabase
    .from("ordenes_trabajo")
    .select("id")
    .eq("id", ordenId)
    .eq("organizacion_id", orgId)
    .maybeSingle();

  if (errOrd || !orden) {
    const err = new Error("Orden de trabajo no encontrada");
    (err as any).status = 404;
    throw err;
  }

  // 2. Obtener historial
  const { data: historialRaw, error: errHist } = await supabase
    .from("historial_fases")
    .select(`
      id,
      fase_id,
      estado,
      estado_anterior,
      no_aplica,
      fecha_propuesta,
      nota,
      usuario_id,
      fecha_cambio,
      fase:fases_produccion(nombre, grupo, orden)
    `)
    .eq("orden_trabajo_id", ordenId)
    .order("fecha_cambio", { ascending: false });

  if (errHist) throw errHist;

  const historial = historialRaw || [];

  const items = historial.map((h: any) => ({
    id: h.id,
    fase_id: h.fase_id,
    fase_nombre: h.fase?.nombre || null,
    fase_grupo: h.fase?.grupo || null,
    fase_orden: h.fase?.orden || null,
    estado_anterior: h.estado_anterior || null,
    estado_nuevo: h.estado,
    no_aplica: Boolean(h.no_aplica),
    fecha_propuesta: h.fecha_propuesta || null,
    nota: h.nota || null,
    usuario: h.usuario_id || "Sistema",
    usuario_id: h.usuario_id || null,
    fecha_cambio: h.fecha_cambio,
    created_at: h.fecha_cambio,
  }));

  return { ok: true, historial: items };
}

/**
 * Mueve una orden a una fase (compatibilidad con Kanban actual).
 */
export async function moverOrdenMotor(
  supabase: any,
  orgId: string,
  ordenId: string,
  faseActualId: string,
  usuarioId?: string | null,
  serviceClient?: any
) {
  if (
    !faseActualId ||
    faseActualId === "pendientes" ||
    faseActualId === "pendiente"
  ) {
    const err = new Error(
      "No se puede mover la orden a pendientes directamente. Inicie una fase para comenzar la producción."
    );
    (err as any).status = 400;
    throw err;
  }

  // Llama a actualizar_fase_orden poniendo la fase en_proceso
  const res = await actualizarFaseMotor(
    supabase,
    orgId,
    ordenId,
    faseActualId,
    { estado: "en_proceso" },
    usuarioId,
    serviceClient
  );

  return res;
}

/**
 * Crea una orden manual ("Nuevo equipo en planta").
 */
export async function crearOrdenManualMotor(
  supabase: any,
  orgId: string,
  payload: {
    linea?: string;
    tipo_equipo?: string;
    modelo?: string;
    cliente_id?: string | null;
    proyecto_id?: string | null;
    etiqueta?: string | null;
    fecha_compromiso?: string | null;
    fecha_pedido?: string | null;
    etapa?: EtapaOrden;
    caracteristicas?: Record<string, any>;
  },
  serviceClient?: any,
  usuarioId?: string | null
) {
  if (!payload || typeof payload !== "object") {
    const err = new Error("Payload inválido");
    (err as any).status = 400;
    throw err;
  }

  const clientForRpc = serviceClient || supabase;
  const etiquetaTrimmed = payload.etiqueta
    ? String(payload.etiqueta).trim()
    : null;
  const clienteId = payload.cliente_id || null;

  // Regla: Exige cliente_id o etiqueta
  if (!clienteId && (!etiquetaTrimmed || etiquetaTrimmed === "")) {
    const err = new Error(
      "Se requiere cliente_id o etiqueta para crear una orden manual"
    );
    (err as any).status = 400;
    throw err;
  }

  // Resolver clave de línea y tipo de equipo
  let lineaClave = payload.linea ? payload.linea.trim().toLowerCase() : "";
  if (!lineaClave) {
    lineaClave = obtenerLineaPorTipoEquipo(payload.tipo_equipo);
  }

  let tipoEquipo = payload.tipo_equipo
    ? String(payload.tipo_equipo).trim()
    : "";
  if (!tipoEquipo) {
    if (lineaClave === "dolly") tipoEquipo = "02";
    else if (lineaClave === "gondola") tipoEquipo = "03";
    else if (lineaClave === "traila") tipoEquipo = "09";
    else tipoEquipo = "01";
  }

  // Buscar línea de la organización
  let { data: linea } = await supabase
    .from("lineas_producto")
    .select("id, clave, nombre")
    .eq("organizacion_id", orgId)
    .eq("clave", lineaClave)
    .maybeSingle();

  if (!linea) {
    // Si no existe, sembramos con serviceClient y reintentamos
    const { error: errSembrar } = await clientForRpc.rpc("sembrar_tablero_produccion", { p_org: orgId });
    if (errSembrar) throw errSembrar;

    const { data: lineaReintento } = await supabase
      .from("lineas_producto")
      .select("id, clave, nombre")
      .eq("organizacion_id", orgId)
      .eq("clave", lineaClave)
      .maybeSingle();
    linea = lineaReintento;
  }

  if (!linea) {
    const err = new Error(`Línea de producción '${lineaClave}' no encontrada`);
    (err as any).status = 400;
    throw err;
  }

  // Iniciales del cliente para la nomenclatura
  let iniciales = "INV";
  if (clienteId) {
    const { data: cli } = await supabase
      .from("clientes")
      .select("id, nombre_razon_social, nombre_contacto")
      .eq("id", clienteId)
      .eq("organizacion_id", orgId)
      .maybeSingle();

    if (cli) {
      const nom = cli.nombre_razon_social || cli.nombre_contacto || "";
      const palabras = nom.split(" ").filter(Boolean);
      if (palabras.length >= 2) {
        iniciales = palabras
          .slice(0, 3)
          .map((p: string) => p[0])
          .join("")
          .toUpperCase() || "CLI";
      } else {
        iniciales = nom.substring(0, 3).toUpperCase() || "CLI";
      }
    }
  }

  // Obtener número consecutivo
  const { data: seqNum, error: seqErr } = await clientForRpc.rpc(
    "obtener_siguiente_produccion"
  );
  if (seqErr) {
    throw new Error(
      "Fallo al obtener secuencia de producción: " + seqErr.message
    );
  }

  const mesStr = (new Date().getMonth() + 1).toString().padStart(2, "0");
  const anio = new Date().getFullYear().toString().slice(-2);
  const nomenclatura = `${seqNum}-${iniciales}${tipoEquipo}${mesStr}${anio}-1`;

  let fechaPedidoNormalizada: string | null = null;
  if (payload.fecha_pedido !== undefined && payload.fecha_pedido !== null && String(payload.fecha_pedido).trim() !== "") {
    const strFp = String(payload.fecha_pedido).trim();
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(strFp);
    if (!m) {
      const err = new Error("fecha_pedido debe tener formato YYYY-MM-DD");
      (err as any).status = 400;
      throw err;
    }
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (
      dt.getUTCFullYear() !== Number(m[1]) ||
      dt.getUTCMonth() !== Number(m[2]) - 1 ||
      dt.getUTCDate() !== Number(m[3])
    ) {
      const err = new Error(`La fecha_pedido '${strFp}' no es una fecha válida`);
      (err as any).status = 400;
      throw err;
    }
    fechaPedidoNormalizada = strFp;
  }

  // Validar proyecto_id opcional si el usuario eligió agregarlo a un proyecto existente
  const clientForInsert = (serviceClient && typeof serviceClient.from === "function") ? serviceClient : supabase;
  let proyectoIdNormalizado: string | null = null;
  if (payload.proyecto_id !== undefined && payload.proyecto_id !== null && String(payload.proyecto_id).trim() !== "") {
    const pid = String(payload.proyecto_id).trim();
    const { data: proy, error: errProy } = await clientForInsert
      .from("proyectos_pedido")
      .select("id, estado, cliente_id")
      .eq("id", pid)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (errProy) throw errProy;
    if (!proy) {
      const err = new Error("El proyecto seleccionado no existe o pertenece a otra organización");
      (err as any).status = 404;
      throw err;
    }
    if (proy.estado !== "activo") {
      const err = new Error(`El proyecto está '${proy.estado}' y no admite nuevos equipos`);
      (err as any).status = 409;
      throw err;
    }
    if (proy.cliente_id && clienteId && proy.cliente_id !== clienteId) {
      const err = new Error("El cliente del equipo no coincide con el cliente del proyecto seleccionado");
      (err as any).status = 409;
      throw err;
    }
    proyectoIdNormalizado = pid;
  }

  const etapaSolicitada = payload.etapa === undefined || payload.etapa === null
    ? "por_entrar"
    : String(payload.etapa).trim();
  if (!ETAPAS_VALIDAS.has(etapaSolicitada)) {
    throw new TableroEtapaError(400, "etapa_invalida", "La etapa indicada no es válida. Usa 'por_entrar' o 'en_produccion'.");
  }

  // Insertar orden de trabajo
  const ahoraIso = new Date().toISOString();
  const rowInsertOrden: Record<string, any> = {
    organizacion_id: orgId,
    cotizacion_id: null,
    cliente_id: clienteId,
    etiqueta: etiquetaTrimmed,
    origen: "manual",
    linea_producto_id: linea.id,
    tipo_equipo: tipoEquipo,
    modelo: payload.modelo || null,
    nomenclatura_id: nomenclatura,
    fecha_compromiso: payload.fecha_compromiso || null,
    fecha_pedido: fechaPedidoNormalizada,
    caracteristicas: payload.caracteristicas || {},
    estado: "Pendiente",
    estado_kanban: "pendiente",
    fase_actual_id: null,
    etapa: etapaSolicitada,
    ingresada_el: etapaSolicitada === "en_produccion" ? ahoraIso : null,
    ingresada_por: etapaSolicitada === "en_produccion" ? (usuarioId || null) : null,
  };
  if (proyectoIdNormalizado) {
    rowInsertOrden.proyecto_id = proyectoIdNormalizado;
  }

  const { data: orden, error: insErr } = await clientForInsert
    .from("ordenes_trabajo")
    .insert([rowInsertOrden])
    .select("*, cliente:clientes(*), linea:lineas_producto(*)")
    .single();

  if (insErr) throw insErr;

  // Crear sus fases vinculadas con serviceClient
  const { error: errFases } = await clientForRpc.rpc("crear_fases_orden", {
    p_org: orgId,
    p_orden: orden.id,
  });
  if (errFases) throw errFases;

  return { ok: true, orden };
}

/**
 * Siembra las 4 líneas y 55 fases de producción para una organización.
 */
export async function sembrarTableroMotor(
  supabase: any,
  orgId: string,
  serviceClient?: any
) {
  const clientForRpc = serviceClient || supabase;
  const { data, error } = await clientForRpc.rpc("sembrar_tablero_produccion", {
    p_org: orgId,
  });
  if (error) throw error;
  return { ok: true, resultado: data };
}

/**
 * Lista las órdenes en etapa 'por_entrar' de una línea de producto (paginado si supera 1,000 filas).
 */
export async function obtenerPorEntrarMotor(
  supabase: any,
  orgId: string,
  lineaClaveParam?: string,
  serviceClient?: any
) {
  const lineaClave = (lineaClaveParam || "plataforma").trim().toLowerCase();

  let { data: linea } = await supabase
    .from("lineas_producto")
    .select("id, clave, nombre")
    .eq("organizacion_id", orgId)
    .eq("clave", lineaClave)
    .maybeSingle();

  if (!linea) {
    const { count } = await supabase
      .from("lineas_producto")
      .select("id", { count: "exact", head: true })
      .eq("organizacion_id", orgId);

    if (!count || count === 0) {
      const clientForRpc = serviceClient || supabase;
      const { error: errSembrar } = await clientForRpc.rpc("sembrar_tablero_produccion", { p_org: orgId });
      if (errSembrar) throw errSembrar;
      const { data: lineaReintento } = await supabase
        .from("lineas_producto")
        .select("id, clave, nombre")
        .eq("organizacion_id", orgId)
        .eq("clave", lineaClave)
        .maybeSingle();
      linea = lineaReintento;
    }
  }

  if (!linea) {
    throw new TableroEtapaError(404, "linea_no_encontrada", `Línea de producción '${lineaClave}' no encontrada.`);
  }

  const acumuladas: any[] = [];
  let offset = 0;
  while (true) {
    const { data: chunk, error } = await supabase
      .from("ordenes_trabajo")
      .select(`
        id, nomenclatura_id, etiqueta, cliente_id, cotizacion_id, proyecto_id, modelo, tipo_equipo,
        origen, fecha_compromiso, fecha_pedido, material_faltante, estado, etapa, created_at,
        cliente:clientes(id, nombre_razon_social, nombre_contacto),
        proyecto:proyectos_pedido(id, folio, nombre),
        cotizacion:cotizaciones(id, folio)
      `)
      .eq("organizacion_id", orgId)
      .eq("linea_producto_id", linea.id)
      .eq("etapa", "por_entrar")
      .is("cancelada_el", null)
      .neq("estado", "Liberado")
      .order("fecha_pedido", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE_POR_ENTRAR - 1);

    if (error) throw mapearErrorEtapa(error);
    const rows = chunk || [];
    acumuladas.push(...rows);
    if (rows.length < PAGE_SIZE_POR_ENTRAR) break;
    offset += PAGE_SIZE_POR_ENTRAR;
  }

  const ordenes = acumuladas.map((ord: any) => {
    const cli = ord.cliente;
    const clienteNombre = cli
      ? cli.nombre_razon_social || cli.nombre_contacto || "Cliente"
      : ord.etiqueta
      ? ord.etiqueta
      : "Inventario";

    return {
      orden_id: ord.id,
      nomenclatura_id: ord.nomenclatura_id || null,
      etiqueta: ord.etiqueta || clienteNombre,
      cliente_nombre: clienteNombre,
      proyecto_id: ord.proyecto_id || null,
      proyecto_folio: ord.proyecto?.folio || null,
      proyecto_nombre: ord.proyecto?.nombre || null,
      cotizacion_folio: ord.cotizacion?.folio || (ord.origen === "manual" ? "Manual" : "Sin cotización"),
      modelo: ord.modelo || null,
      tipo_equipo: ord.tipo_equipo || null,
      fecha_pedido: ord.fecha_pedido || null,
      fecha_compromiso: ord.fecha_compromiso || null,
      material_faltante: ord.material_faltante || null,
      estado: ord.estado,
      etapa: ord.etapa || "por_entrar",
      created_at: ord.created_at,
    };
  });

  return {
    linea,
    total: ordenes.length,
    ordenes,
  };
}

/**
 * Cambia la etapa de una orden ('por_entrar' <-> 'en_produccion') vía RPC atómica.
 */
export async function cambiarEtapaOrdenMotor(
  serviceClient: any,
  orgId: string,
  ordenId: string,
  etapa: unknown,
  usuarioId?: string | null
) {
  if (!UUID_RE.test(String(ordenId || ""))) {
    throw new TableroEtapaError(400, "parametro_invalido", "El identificador del equipo no es válido.");
  }
  const etapaLimpia = String(etapa ?? "").trim();
  if (!ETAPAS_VALIDAS.has(etapaLimpia)) {
    throw new TableroEtapaError(400, "etapa_invalida", "La etapa indicada no es válida. Usa 'por_entrar' o 'en_produccion'.");
  }

  const { data, error } = await serviceClient.rpc("cambiar_etapa_orden", {
    p_org: orgId,
    p_orden: ordenId,
    p_etapa: etapaLimpia,
    p_usuario: usuarioId || null,
  });

  if (error) throw mapearErrorEtapa(error);
  return data;
}

/**
 * Marca la salida de un equipo desde el tablero ("Ya salió") vía RPC atómica.
 */
export async function marcarSalidaOrdenMotor(
  serviceClient: any,
  orgId: string,
  ordenId: string,
  usuarioId?: string | null
) {
  if (!UUID_RE.test(String(ordenId || ""))) {
    throw new TableroEtapaError(400, "parametro_invalido", "El identificador del equipo no es válido.");
  }

  const { data, error } = await serviceClient.rpc("marcar_salida_orden", {
    p_org: orgId,
    p_orden: ordenId,
    p_usuario: usuarioId || null,
  });

  if (error) throw mapearErrorSalida(error);
  return data;
}

/**
 * Deshace la salida de un equipo marcado desde el tablero vía RPC atómica.
 */
export async function deshacerSalidaOrdenMotor(
  serviceClient: any,
  orgId: string,
  ordenId: string,
  usuarioId?: string | null
) {
  if (!UUID_RE.test(String(ordenId || ""))) {
    throw new TableroEtapaError(400, "parametro_invalido", "El identificador del equipo no es válido.");
  }

  const { data, error } = await serviceClient.rpc("deshacer_salida_orden", {
    p_org: orgId,
    p_orden: ordenId,
    p_usuario: usuarioId || null,
  });

  if (error) throw mapearErrorSalida(error);
  return data;
}

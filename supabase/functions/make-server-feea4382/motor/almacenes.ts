/**
 * Bloque K1 — Almacenes, existencias por almacén y movimientos vía mover_inventario().
 *
 * Reglas:
 * - Ninguna ruta modifica productos.stock_actual ni movimientos_inventario directo:
 *   todo pasa por la RPC atómica `mover_inventario`.
 * - Lecturas paginadas (>1,000 filas seguro) con orden estable.
 * - Todo error de base se traduce a { error, codigo } con su status HTTP; el 500 nunca expone texto interno.
 */

export class AlmacenesError extends Error {
  status: number;
  codigo: string;

  constructor(status: number, codigo: string, message: string) {
    super(message);
    this.name = "AlmacenesError";
    this.status = status;
    this.codigo = codigo;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAM_PAGINA = 1000;
const TAM_LOTE_IN = 150;

const MAPA_CODIGOS_RPC: Record<string, number> = {
  existencia_insuficiente: 409,
  almacen_inactivo: 409,
  stock_actual_protegido: 409,
  almacen_no_encontrado: 404,
  producto_no_encontrado: 404,
  orden_no_encontrada: 404,
  tipo_movimiento_invalido: 400,
  sentido_invalido: 400,
  cantidad_invalida: 400,
  almacen_invalido: 400,
  orden_invalida: 400,
  costo_unitario_invalido: 400,
  producto_requerido: 400,
  movimientos_requeridos: 400,
  org_requerida: 400,
};

export function mapearErrorAlmacen(err: unknown): { status: number; codigo: string; message: string } {
  if (err instanceof AlmacenesError) {
    return { status: err.status, codigo: err.codigo, message: err.message };
  }
  const msg = String((err as any)?.message || "");
  const m = /^([a-z0-9_]+):\s*(.+)$/i.exec(msg.trim());
  if (m) {
    const codigo = m[1].toLowerCase();
    const status = MAPA_CODIGOS_RPC[codigo];
    if (status) {
      return { status, codigo, message: m[2].trim() };
    }
  }
  console.error("[almacenes] Error inesperado:", err);
  return {
    status: 500,
    codigo: "error_interno",
    message: "Error interno en almacén e inventario. Intenta de nuevo o avisa a soporte.",
  };
}

async function traerTodo<T>(
  armar: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: any }>,
): Promise<T[]> {
  const todo: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await armar(desde, desde + TAM_PAGINA - 1);
    if (error) throw error;
    const filas = data || [];
    todo.push(...filas);
    if (filas.length < TAM_PAGINA) break;
  }
  return todo;
}

function lotes<T>(items: T[], tam = TAM_LOTE_IN): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += tam) out.push(items.slice(i, i + tam));
  return out;
}

function r4(v: unknown): number {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export interface AlmacenRow {
  id: string;
  organizacion_id: string;
  nombre: string;
  tipo: "principal" | "produccion" | "corte";
  activo: boolean;
  es_principal: boolean;
  created_at: string;
}

export async function listarAlmacenesMotor(
  serviceClient: any,
  orgId: string,
): Promise<{ almacenes: AlmacenRow[] }> {
  const almacenes = await traerTodo<AlmacenRow>((d, h) =>
    serviceClient
      .from("almacenes")
      .select("id, organizacion_id, nombre, tipo, activo, es_principal, created_at")
      .eq("organizacion_id", orgId)
      .order("es_principal", { ascending: false })
      .order("nombre", { ascending: true })
      .order("id", { ascending: true })
      .range(d, h)
  );
  return { almacenes };
}

export interface ExistenciaDetalle {
  id: string;
  almacen_id: string;
  almacen_nombre: string;
  almacen_tipo: string;
  producto_id: string;
  orden_trabajo_id: string | null;
  equipo_etiqueta: string | null;
  tipo_disponibilidad: "libre" | "apartado";
  cantidad: number;
  updated_at: string | null;
}

export interface ExistenciaPorAlmacenProducto {
  almacen_id: string;
  almacen_nombre: string;
  almacen_tipo: string;
  libre: number;
  apartado: number;
  total: number;
  apartados: Array<{
    orden_trabajo_id: string;
    equipo_etiqueta: string;
    cantidad: number;
  }>;
}

export interface ResumenExistenciasProducto {
  producto_id: string;
  libre: number;
  apartado: number;
  total: number;
  por_almacen: ExistenciaPorAlmacenProducto[];
}

export async function listarExistenciasMotor(
  serviceClient: any,
  orgId: string,
  filtros: { productoId?: string | null; almacenId?: string | null } = {},
): Promise<{
  almacenes: AlmacenRow[];
  existencias: ExistenciaDetalle[];
  por_producto: Record<string, ResumenExistenciasProducto>;
}> {
  const productoId = filtros.productoId ? String(filtros.productoId).trim() : "";
  const almacenId = filtros.almacenId ? String(filtros.almacenId).trim() : "";

  if (almacenId && !UUID_RE.test(almacenId)) {
    throw new AlmacenesError(400, "almacen_invalido", "El identificador del almacén no es válido.");
  }

  const { almacenes } = await listarAlmacenesMotor(serviceClient, orgId);
  const almacenMap = new Map<string, AlmacenRow>();
  for (const a of almacenes) almacenMap.set(a.id, a);

  // Si pidieron un almacén que no pertenece a esta organización, no regresar nada de otra org
  if (almacenId && !almacenMap.has(almacenId)) {
    return { almacenes, existencias: [], por_producto: {} };
  }

  const filasRaw = await traerTodo<any>((d, h) => {
    let q = serviceClient
      .from("existencias")
      .select("id, organizacion_id, almacen_id, producto_id, orden_trabajo_id, cantidad, updated_at")
      .eq("organizacion_id", orgId)
      .order("producto_id", { ascending: true })
      .order("almacen_id", { ascending: true })
      .order("id", { ascending: true })
      .range(d, h);
    if (productoId) q = q.eq("producto_id", productoId);
    if (almacenId) q = q.eq("almacen_id", almacenId);
    return q;
  });

  // Filtrar en memoria por almacenes de esta organización (defensa en profundidad)
  const filas = filasRaw.filter((f) => almacenMap.has(String(f.almacen_id)));

  const ordenIds = Array.from(
    new Set(
      filas
        .map((f) => (f.orden_trabajo_id ? String(f.orden_trabajo_id) : ""))
        .filter(Boolean),
    ),
  );

  const ordenMap = new Map<string, string>();
  for (const lote of lotes(ordenIds)) {
    const { data: ords, error: errOrds } = await serviceClient
      .from("ordenes_trabajo")
      .select("id, etiqueta, nomenclatura_id, modelo")
      .eq("organizacion_id", orgId)
      .in("id", lote);
    if (errOrds) throw errOrds;
    for (const o of ords || []) {
      ordenMap.set(String(o.id), o.etiqueta || o.nomenclatura_id || o.modelo || String(o.id));
    }
  }

  const existencias: ExistenciaDetalle[] = [];
  const porProducto: Record<string, ResumenExistenciasProducto> = {};

  for (const f of filas) {
    const alm = almacenMap.get(String(f.almacen_id))!;
    const cant = r4(f.cantidad);
    const ordenId = f.orden_trabajo_id ? String(f.orden_trabajo_id) : null;
    const eqEtiqueta = ordenId ? (ordenMap.get(ordenId) || ordenId) : null;
    const tipoDisp: "libre" | "apartado" = ordenId ? "apartado" : "libre";

    existencias.push({
      id: String(f.id),
      almacen_id: alm.id,
      almacen_nombre: alm.nombre,
      almacen_tipo: alm.tipo,
      producto_id: String(f.producto_id),
      orden_trabajo_id: ordenId,
      equipo_etiqueta: eqEtiqueta,
      tipo_disponibilidad: tipoDisp,
      cantidad: cant,
      updated_at: f.updated_at ?? null,
    });

    const pid = String(f.producto_id);
    if (!porProducto[pid]) {
      porProducto[pid] = {
        producto_id: pid,
        libre: 0,
        apartado: 0,
        total: 0,
        por_almacen: [],
      };
    }
    const prodRes = porProducto[pid];
    let almRes = prodRes.por_almacen.find((x) => x.almacen_id === alm.id);
    if (!almRes) {
      almRes = {
        almacen_id: alm.id,
        almacen_nombre: alm.nombre,
        almacen_tipo: alm.tipo,
        libre: 0,
        apartado: 0,
        total: 0,
        apartados: [],
      };
      prodRes.por_almacen.push(almRes);
    }

    if (ordenId) {
      almRes.apartado = r4(almRes.apartado + cant);
      prodRes.apartado = r4(prodRes.apartado + cant);
      if (cant > 0) {
        almRes.apartados.push({
          orden_trabajo_id: ordenId,
          equipo_etiqueta: eqEtiqueta!,
          cantidad: cant,
        });
      }
    } else {
      almRes.libre = r4(almRes.libre + cant);
      prodRes.libre = r4(prodRes.libre + cant);
    }
    almRes.total = r4(almRes.libre + almRes.apartado);
    prodRes.total = r4(prodRes.libre + prodRes.apartado);
  }

  return {
    almacenes,
    existencias,
    por_producto: porProducto,
  };
}

export async function registrarMovimientoManualMotor(
  serviceClient: any,
  params: {
    orgId: string;
    usuarioId?: string | null;
    payload: Record<string, any>;
  },
) {
  const { orgId, usuarioId, payload } = params;
  const tipo = String(payload?.tipo_movimiento ?? payload?.tipo ?? "").trim();
  if (!["Entrada", "Salida", "Ajuste"].includes(tipo)) {
    throw new AlmacenesError(
      400,
      "tipo_movimiento_invalido",
      "Solo se permiten movimientos manuales de tipo Entrada, Salida o Ajuste.",
    );
  }

  const productoId = String(payload?.producto_id ?? "").trim();
  if (!productoId) {
    throw new AlmacenesError(400, "producto_requerido", "producto_id es obligatorio.");
  }

  const cantidad = Number(payload?.cantidad);
  if (!Number.isFinite(cantidad) || cantidad <= 0) {
    throw new AlmacenesError(400, "cantidad_invalida", "La cantidad debe ser un número mayor a 0.");
  }

  const sentido = tipo === "Ajuste" ? String(payload?.sentido ?? "+").trim() : "+";
  if (tipo === "Ajuste" && sentido !== "+" && sentido !== "-") {
    throw new AlmacenesError(400, "sentido_invalido", "El sentido del ajuste debe ser '+' o '-'.");
  }

  const almacenId = payload?.almacen_id ? String(payload.almacen_id).trim() : null;
  if (almacenId && !UUID_RE.test(almacenId)) {
    throw new AlmacenesError(400, "almacen_invalido", "El identificador del almacén no es válido.");
  }

  const ordenTrabajoId = payload?.orden_trabajo_id ? String(payload.orden_trabajo_id).trim() : null;
  if (ordenTrabajoId && !UUID_RE.test(ordenTrabajoId)) {
    throw new AlmacenesError(400, "orden_invalida", "El identificador del equipo no es válido.");
  }

  const movimientoPayload: Record<string, unknown> = {
    producto_id: productoId,
    tipo,
    sentido,
    cantidad: r4(cantidad),
    referencia: payload?.referencia ? String(payload.referencia).trim() : null,
  };
  if (almacenId) movimientoPayload.almacen_id = almacenId;
  if (ordenTrabajoId) movimientoPayload.orden_trabajo_id = ordenTrabajoId;
  if (payload?.costo_unitario !== undefined && payload?.costo_unitario !== null && payload?.costo_unitario !== "") {
    const cu = Number(payload.costo_unitario);
    if (!Number.isFinite(cu) || cu < 0) {
      throw new AlmacenesError(400, "costo_unitario_invalido", "El costo unitario debe ser mayor o igual a 0.");
    }
    movimientoPayload.costo_unitario = r4(cu);
  }

  const { data: rpcRes, error: rpcErr } = await serviceClient.rpc("mover_inventario", {
    p_org: orgId,
    p_usuario: usuarioId ?? null,
    p_movimientos: [movimientoPayload],
  });

  if (rpcErr) {
    throw rpcErr;
  }

  const movId = rpcRes?.movimiento_ids?.[0] ?? null;
  if (movId) {
    const { data: mov, error: errMov } = await serviceClient
      .from("movimientos_inventario")
      .select("*, producto:productos(nombre), almacen:almacenes(id, nombre, tipo)")
      .eq("id", movId)
      .eq("organizacion_id", orgId)
      .maybeSingle();
    if (!errMov && mov) return mov;
  }

  return {
    ok: true,
    id: movId,
    movimiento_ids: rpcRes?.movimiento_ids || [],
  };
}

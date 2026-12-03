import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { parsearCFDI } from "./cfdi_parser.ts";
import {
  ProyectosError,
  LLAVES_COSTO_RESTRINGIDAS,
  listarProyectosMotor,
  obtenerDetalleProyectoMotor,
  obtenerBitacoraProyectoMotor,
  crearProyectoMotor,
  actualizarProyectoMotor,
  cambiarEstadoProyectoMotor,
  moverEquipoProyectoMotor,
  fusionarProyectosMotor,
  asociarCotizacionProyectoMotor,
  asociarCompraProyectoMotor,
  asociarFacturaProveedorProyectoMotor,
  registrarFacturaClienteMotor,
  cancelarFacturaClienteMotor,
} from "./proyectos.ts";

// ============================================================================
// Mock in-memory de Supabase para pruebas deterministas del motor Proyectos
// ============================================================================

interface DbState {
  perfiles_organizacion: any[];
  ajustes: any[];
  clientes: any[];
  proyectos_pedido: any[];
  proyecto_eventos: any[];
  proyecto_facturas_cliente: any[];
  ordenes_trabajo: any[];
  cotizaciones: any[];
  cotizacion_eventos: any[];
  presupuestos: any[];
  compras_proveedor: any[];
  facturas_proveedor: any[];
  orden_fases: any[];
  orden_despiece_lineas: any[];
  orden_despiece_entregas: any[];
  calidad_folios: any[];
  orden_calidad_inspecciones: any[];
  orden_cambios: any[];
  historial_fases: any[];
  forzarFalloFusion?: boolean;
  seqFolio: number;
}

const ORG_A = "11111111-1111-1111-1111-111111111111";
const ORG_B = "22222222-2222-2222-2222-222222222222";
const USER_ADMIN = "aaaa0000-0000-0000-0000-000000000001";
const USER_NORMAL = "aaaa0000-0000-0000-0000-000000000002";

const PROY_1 = "10000000-0000-0000-0000-000000000001";
const PROY_2 = "10000000-0000-0000-0000-000000000002";
const PROY_3 = "10000000-0000-0000-0000-000000000003";
const PROY_ORG_B = "20000000-0000-0000-0000-000000000001";

const OT_1 = "30000000-0000-0000-0000-000000000001";
const OT_2 = "30000000-0000-0000-0000-000000000002";
const OT_COT = "30000000-0000-0000-0000-000000000003";
const COMP_1 = "40000000-0000-0000-0000-000000000001";
const FP_1 = "50000000-0000-0000-0000-000000000001";
const FC_1 = "60000000-0000-0000-0000-000000000001";

function crearDbBase(): DbState {
  return {
    seqFolio: 10,
    perfiles_organizacion: [
      { organizacion_id: ORG_A, usuario_id: USER_ADMIN, rol: "admin" },
      { organizacion_id: ORG_A, usuario_id: USER_NORMAL, rol: "usuario" },
    ],
    ajustes: [
      { id: ORG_A, data: { rfc: "LEO990101AAA", nombre: "Leolca SA de CV" } },
    ],
    clientes: [
      { id: "cli-1", organizacion_id: ORG_A, nombre_razon_social: "Transportes Norte", rfc: "TNO900101BBB" },
      { id: "cli-2", organizacion_id: ORG_A, nombre_razon_social: "Logistica Sur", rfc: "LSU910202CCC" },
    ],
    proyectos_pedido: [
      {
        id: PROY_1,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0001",
        nombre: "Transportes Norte — Plataforma",
        cliente_id: "cli-1",
        fecha_pedido: "2026-01-15",
        estado: "activo",
        origen: "manual",
        fusionado_en_proyecto_id: null,
        notas: null,
        created_at: "2026-01-15T10:00:00Z",
      },
      {
        id: PROY_2,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0002",
        nombre: "Transportes Norte — Dolly",
        cliente_id: "cli-1",
        fecha_pedido: "2026-01-16",
        estado: "activo",
        origen: "manual",
        fusionado_en_proyecto_id: null,
        notas: null,
        created_at: "2026-01-16T10:00:00Z",
      },
      {
        id: PROY_3,
        organizacion_id: ORG_A,
        folio: "PROY-2026-0003",
        nombre: "Logistica Sur — Gondola",
        cliente_id: "cli-2",
        fecha_pedido: "2026-01-17",
        estado: "activo",
        origen: "manual",
        fusionado_en_proyecto_id: null,
        notas: null,
        created_at: "2026-01-17T10:00:00Z",
      },
      {
        id: PROY_ORG_B,
        organizacion_id: ORG_B,
        folio: "PROY-2026-0001",
        nombre: "Proyecto Ajeno",
        cliente_id: null,
        fecha_pedido: "2026-01-18",
        estado: "activo",
        origen: "manual",
        fusionado_en_proyecto_id: null,
        notas: null,
        created_at: "2026-01-18T10:00:00Z",
      },
    ],
    proyecto_eventos: [],
    proyecto_facturas_cliente: [
      {
        id: FC_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        orden_trabajo_id: OT_1,
        uuid_fiscal: "11111111-2222-3333-4444-555555555555",
        serie: "A",
        folio: "100",
        fecha_emision: "2026-02-01",
        tipo_comprobante: "I",
        moneda: "MXN",
        subtotal: 500000,
        iva: 80000,
        total: 580000,
        rfc_emisor: "LEO990101AAA",
        rfc_receptor: "TNO900101BBB",
        nombre_receptor: "Transportes Norte",
        origen: "xml",
        estado: "vigente",
        created_at: "2026-02-01T12:00:00Z",
      },
    ],
    ordenes_trabajo: [
      {
        id: OT_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        cotizacion_id: null,
        cliente_id: "cli-1",
        nomenclatura_id: "101-TN010126-1",
        etiqueta: "Plataforma 40ft",
        modelo: "Plataforma 40 ft",
        tipo_equipo: "01",
        origen: "manual",
        estado: "En Proceso",
        created_at: "2026-01-15T10:00:00Z",
      },
      {
        id: OT_2,
        organizacion_id: ORG_A,
        proyecto_id: PROY_2,
        cotizacion_id: null,
        cliente_id: "cli-1",
        nomenclatura_id: "102-TN020126-1",
        etiqueta: "Dolly 2 ejes",
        modelo: "Dolly 2 ejes",
        tipo_equipo: "02",
        origen: "manual",
        estado: "Pendiente",
        created_at: "2026-01-16T10:00:00Z",
      },
      {
        id: OT_COT,
        organizacion_id: ORG_A,
        proyecto_id: PROY_3,
        cotizacion_id: "cot-1",
        cliente_id: "cli-2",
        nomenclatura_id: "103-LS030126-1",
        etiqueta: "Gondola",
        modelo: "Gondola 30m3",
        tipo_equipo: "03",
        origen: "cotizacion",
        estado: "Pendiente",
        created_at: "2026-01-17T10:00:00Z",
      },
    ],
    cotizaciones: [
      {
        id: "cot-1",
        organizacion_id: ORG_A,
        proyecto_id: PROY_3,
        folio: "COT-001",
        version: 1,
        cotizacion_padre_id: null,
        cliente_id: "cli-2",
        fecha: "2026-01-10",
        estado: "aprobada",
        total_costo: 450000,
        created_at: "2026-01-10T10:00:00Z",
      },
      {
        id: "cot-libre-v1",
        organizacion_id: ORG_A,
        proyecto_id: null,
        folio: "COT-002",
        version: 1,
        cotizacion_padre_id: null,
        cliente_id: "cli-1",
        fecha: "2026-01-12",
        estado: "borrador",
        created_at: "2026-01-12T10:00:00Z",
      },
      {
        id: "cot-libre-v2",
        organizacion_id: ORG_A,
        proyecto_id: null,
        folio: "COT-002-V2",
        version: 2,
        cotizacion_padre_id: "cot-libre-v1",
        cliente_id: "cli-1",
        fecha: "2026-01-13",
        estado: "aprobada",
        created_at: "2026-01-13T10:00:00Z",
      },
    ],
    cotizacion_eventos: [],
    presupuestos: [
      {
        id: "pre-1",
        organizacion_id: ORG_A,
        folio: "PRE-COT-001",
        cotizacion_id: "cot-1",
        estado: "aprobado",
        total_costo: 420000,
        precio_venta: 560000,
        created_at: "2026-01-11T10:00:00Z",
      },
    ],
    compras_proveedor: [
      {
        id: COMP_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        orden_trabajo_id: OT_1,
        folio: "OC-00001",
        estado: "Pendiente",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        items: [
          { id: "it-1", material_id: "mat-1", cantidad: 10, costo_unitario: 1500 },
        ],
        created_at: "2026-01-20T10:00:00Z",
      },
    ],
    facturas_proveedor: [
      {
        id: FP_1,
        organizacion_id: ORG_A,
        proyecto_id: PROY_1,
        compra_id: COMP_1,
        numero_factura: "F-900",
        uuid_fiscal: "99999999-8888-7777-6666-555555555555",
        fecha_emision: "2026-01-22",
        moneda: "MXN",
        tipo_cambio: 1,
        subtotal: 15000,
        descuento: 0,
        impuestos_trasladados: 2400,
        impuestos_retenidos: 0,
        total: 17400,
        estado: "activa",
        proveedor: { id: "prov-1", nombre: "Aceros MX", rfc: "AMX800101AAA" },
        created_at: "2026-01-22T10:00:00Z",
      },
    ],
    orden_fases: [],
    orden_despiece_lineas: [
      {
        id: "dl-1",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_clave: "armado",
        descripcion: "Viga IPR 12",
        unidad: "pza",
        cantidad_requerida: 2,
        cantidad_entregada: 2,
        estado_entrega: "completo",
        anulada: false,
      },
      {
        id: "dl-2",
        organizacion_id: ORG_A,
        orden_trabajo_id: OT_1,
        fase_clave: "armado",
        descripcion: "Eje 30k",
        unidad: "pza",
        cantidad_requerida: 2,
        cantidad_entregada: 0,
        estado_entrega: "pendiente",
        anulada: false,
      },
    ],
    orden_despiece_entregas: [],
    calidad_folios: [],
    orden_calidad_inspecciones: [],
    orden_cambios: [],
    historial_fases: [],
  };
}

function crearMockClient(db: DbState) {
  function getTable(name: string): any[] {
    return (db as any)[name] || [];
  }

  function makeQuery(tableName: string) {
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let rangeFrom: number | null = null;
    let rangeTo: number | null = null;
    let headOnly = false;
    let wantsCount = false;
    let action: "select" | "insert" | "update" = "select";
    let payload: any = null;

    const execute = async () => {
      const rows = getTable(tableName);

      if (action === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: any[] = [];
        for (const it of items) {
          const row = {
            id: it.id || crypto.randomUUID(),
            created_at: it.created_at || new Date().toISOString(),
            ...it,
          };
          rows.push(row);
          inserted.push(row);
        }
        return { data: inserted, error: null };
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r)));

      if (action === "update") {
        for (const r of matched) {
          Object.assign(r, payload);
        }
        return { data: matched.map((r) => ({ ...r })), error: null };
      }

      if (orderCol) {
        const col = orderCol;
        matched = [...matched].sort((a, b) => {
          const va = a[col] ?? "";
          const vb = b[col] ?? "";
          if (va < vb) return orderAsc ? -1 : 1;
          if (va > vb) return orderAsc ? 1 : -1;
          return 0;
        });
      }

      const totalCount = matched.length;
      if (rangeFrom !== null && rangeTo !== null) {
        matched = matched.slice(rangeFrom, rangeTo + 1);
      }

      if (headOnly) {
        return { data: null, count: totalCount, error: null };
      }

      return {
        data: matched.map((r) => ({ ...r })),
        count: wantsCount ? totalCount : undefined,
        error: null,
      };
    };

    const q: any = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (opts?.count === "exact") wantsCount = true;
        if (opts?.head) headOnly = true;
        return q;
      },
      insert(data: any) {
        action = "insert";
        payload = data;
        return q;
      },
      update(data: any) {
        action = "update";
        payload = data;
        return q;
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return q;
      },
      neq(col: string, val: any) {
        filters.push((r) => r[col] !== val);
        return q;
      },
      in(col: string, vals: any[]) {
        const set = new Set(vals);
        filters.push((r) => set.has(r[col]));
        return q;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return q;
      },
      range(from: number, to: number) {
        rangeFrom = from;
        rangeTo = to;
        return q;
      },
      async maybeSingle() {
        const res = await execute();
        if (res.error) return res;
        const arr = res.data || [];
        return { data: arr[0] ?? null, error: null };
      },
      async single() {
        const res = await execute();
        if (res.error) return res;
        const arr = res.data || [];
        if (arr.length === 0) return { data: null, error: { message: "No rows" } };
        return { data: arr[0], error: null };
      },
      then(resolve: any, reject: any) {
        return execute().then(resolve, reject);
      },
    };

    return q;
  }

  return {
    from(table: string) {
      return makeQuery(table);
    },
    async rpc(fn: string, params: Record<string, any>) {
      if (fn === "siguiente_folio_proyecto") {
        db.seqFolio += 1;
        return { data: `PROY-2026-${String(db.seqFolio).padStart(4, "0")}`, error: null };
      }
      if (fn === "fusionar_proyectos_pedido") {
        const { p_org, p_destino_id, p_origen_id } = params;
        const destino = db.proyectos_pedido.find((p) => p.id === p_destino_id && p.organizacion_id === p_org);
        const origen = db.proyectos_pedido.find((p) => p.id === p_origen_id && p.organizacion_id === p_org);
        if (!destino || !origen) {
          return { data: { exito: false, error: "no_encontrado", mensaje: "Proyecto no encontrado" }, error: null };
        }
        if (destino.cliente_id && origen.cliente_id && destino.cliente_id !== origen.cliente_id) {
          return { data: { exito: false, error: "clientes_distintos", mensaje: "No se pueden fusionar proyectos de clientes distintos" }, error: null };
        }
        if (db.forzarFalloFusion) {
          // Simular rollback atómico de transacción SQL: ningún registro cambia
          return { data: { exito: false, error: "error_interno", mensaje: "Fallo inyectado en transacción" }, error: null };
        }
        for (const ot of db.ordenes_trabajo) if (ot.proyecto_id === p_origen_id) ot.proyecto_id = p_destino_id;
        for (const c of db.cotizaciones) if (c.proyecto_id === p_origen_id) c.proyecto_id = p_destino_id;
        for (const cp of db.compras_proveedor) if (cp.proyecto_id === p_origen_id) cp.proyecto_id = p_destino_id;
        for (const fp of db.facturas_proveedor) if (fp.proyecto_id === p_origen_id) fp.proyecto_id = p_destino_id;
        for (const fc of db.proyecto_facturas_cliente) if (fc.proyecto_id === p_origen_id) fc.proyecto_id = p_destino_id;
        origen.estado = "fusionado";
        origen.fusionado_en_proyecto_id = p_destino_id;
        db.proyecto_eventos.push({
          id: crypto.randomUUID(),
          organizacion_id: p_org,
          proyecto_id: p_destino_id,
          evento: "proyecto_fusionado",
          detalle: { proyecto_origen_id: p_origen_id },
          created_at: new Date().toISOString(),
        });
        return { data: { exito: true, destino_id: p_destino_id, origen_id: p_origen_id }, error: null };
      }
      return { data: null, error: { message: `RPC ${fn} no soportada en mock` } };
    },
  };
}

function construirXmlCfdi(opts: {
  tipo?: string;
  rfcEmisor?: string;
  rfcReceptor?: string;
  uuid?: string;
  total?: string;
}) {
  const tipo = opts.tipo ?? "I";
  const rfcEmisor = opts.rfcEmisor ?? "LEO990101AAA";
  const rfcReceptor = opts.rfcReceptor ?? "TNO900101BBB";
  const uuid = opts.uuid ?? "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE";
  const total = opts.total ?? "116000.00";
  return `<?xml version="1.0" encoding="utf-8"?>
<cfdi:Comprobante Version="4.0" Serie="A" Folio="501" Fecha="2026-03-01T12:00:00" TipoDeComprobante="${tipo}" Moneda="MXN" SubTotal="100000.00" Total="${total}">
  <cfdi:Emisor Rfc="${rfcEmisor}" Nombre="LEOLCA SA DE CV" RegimenFiscal="601" />
  <cfdi:Receptor Rfc="${rfcReceptor}" Nombre="TRANSPORTES NORTE" UsoCFDI="G03" />
  <cfdi:Conceptos>
    <cfdi:Concepto ClaveProdServ="25101500" Cantidad="1" ClaveUnidad="H87" Descripcion="Plataforma 40 ft" ValorUnitario="100000.00" Importe="100000.00" />
  </cfdi:Conceptos>
  <cfdi:Impuestos TotalImpuestosTrasladados="16000.00">
    <cfdi:Traslados>
      <cfdi:Traslado Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="16000.00" />
    </cfdi:Traslados>
  </cfdi:Impuestos>
  <cfdi:Complemento>
    <tfd:TimbreFiscalDigital Version="1.1" UUID="${uuid}" FechaTimbrado="2026-03-01T12:05:00" />
  </cfdi:Complemento>
</cfdi:Comprobante>`;
}

function recolectarLlaves(obj: any, path = "", acc: string[] = []): string[] {
  if (!obj || typeof obj !== "object") return acc;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => recolectarLlaves(v, `${path}[${i}]`, acc));
    return acc;
  }
  for (const [k, v] of Object.entries(obj)) {
    acc.push(path ? `${path}.${k}` : k);
    recolectarLlaves(v, path ? `${path}.${k}` : k, acc);
  }
  return acc;
}

// ============================================================================
// PRUEBAS
// ============================================================================

Deno.test("Permisos de costo: usuario NO recibe llaves de costo en compras, facturas_proveedor ni presupuestos; admin SÍ", async () => {
  const db = crearDbBase();
  // Agregar presupuesto ligado a PROY_1 para verificar también presupuestos
  db.cotizaciones.push({
    id: "cot-p1",
    organizacion_id: ORG_A,
    proyecto_id: PROY_1,
    folio: "COT-P1",
    version: 1,
    cotizacion_padre_id: null,
    cliente_id: "cli-1",
    total_costo: 300000,
  });
  db.presupuestos.push({
    id: "pre-p1",
    organizacion_id: ORG_A,
    folio: "PRE-COT-P1",
    cotizacion_id: "cot-p1",
    estado: "aprobado",
    total_costo: 300000,
    precio_venta: 420000,
  });
  const sb = crearMockClient(db);

  const detUsuario = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL);
  assertEquals(detUsuario.permisos.puede_ver_costos, false);

  // Verificar que NINGUNA llave de costo exista en compras, facturas_proveedor ni presupuestos
  const llavesRestringidas = new Set<string>(LLAVES_COSTO_RESTRINGIDAS);
  for (const seccion of [detUsuario.compras, detUsuario.facturas_proveedor, detUsuario.presupuestos]) {
    const llaves = recolectarLlaves(seccion);
    for (const fullKey of llaves) {
      const ultima = fullKey.split(".").pop() || "";
      if (llavesRestringidas.has(ultima)) {
        throw new Error(`Fuga de llave de costo '${fullKey}' para rol usuario`);
      }
    }
  }

  // Facturas al cliente SÍ deben incluir total para rol usuario
  assertEquals(detUsuario.facturas_cliente.length, 1);
  assertEquals(detUsuario.facturas_cliente[0].total, 580000);

  // Admin SÍ ve costos
  const detAdmin = await obtenerDetalleProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN);
  assertEquals(detAdmin.permisos.puede_ver_costos, true);
  assertEquals(detAdmin.compras[0].total, 15000);
  assertEquals(detAdmin.compras[0].items[0].costo_unitario, 1500);
  assertEquals(detAdmin.facturas_proveedor[0].total, 17400);
  assertEquals(detAdmin.presupuestos[0].total_costo, 300000);
});

Deno.test("Permisos de escritura: usuario normal recibe 403 en mover, fusionar, cambiar estado y cancelar factura cliente", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  const e1 = await assertRejects(() =>
    moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { orden_trabajo_id: OT_2 })
  , ProyectosError);
  assertEquals(e1.status, 403);

  const e2 = await assertRejects(() =>
    fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_NORMAL, { proyecto_origen_id: PROY_2 })
  , ProyectosError);
  assertEquals(e2.status, 403);

  const e3 = await assertRejects(() =>
    cambiarEstadoProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { estado: "cerrado", motivo: "Fin" })
  , ProyectosError);
  assertEquals(e3.status, 403);

  const e4 = await assertRejects(() =>
    cancelarFacturaClienteMotor(sb, ORG_A, FC_1, USER_NORMAL, { motivo: "Error" })
  , ProyectosError);
  assertEquals(e4.status, 403);
});

Deno.test("Mover equipo: rechaza cliente distinto (409), rechaza equipo con cotización (409), permite válido y registra evento", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  // Equipo con cotización -> 409
  const errCot = await assertRejects(() =>
    moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN, { orden_trabajo_id: OT_COT })
  , ProyectosError);
  assertEquals(errCot.status, 409);
  assertEquals(errCot.codigo, "equipo_con_cotizacion");

  // Cliente distinto -> 409
  const errCli = await assertRejects(() =>
    moverEquipoProyectoMotor(sb, ORG_A, PROY_3, USER_ADMIN, { orden_trabajo_id: OT_2 })
  , ProyectosError);
  assertEquals(errCli.status, 409);
  assertEquals(errCli.codigo, "clientes_distintos");

  // Movimiento válido (OT_2 de cli-1 -> PROY_1 de cli-1)
  const res = await moverEquipoProyectoMotor(sb, ORG_A, PROY_1, USER_ADMIN, {
    orden_trabajo_id: OT_2,
    motivo: "Mismo pedido",
  });
  assertEquals(res.ok, true);
  assertEquals(db.ordenes_trabajo.find((o) => o.id === OT_2)?.proyecto_id, PROY_1);
  assertEquals(db.proyecto_eventos.some((e) => e.proyecto_id === PROY_1 && e.evento === "equipo_movido_entrada"), true);
  assertEquals(db.proyecto_eventos.some((e) => e.proyecto_id === PROY_2 && e.evento === "equipo_movido_salida"), true);
});

Deno.test("Fusionar proyectos: mueve todo y marca origen fusionado; rechaza clientes distintos (409); rollback limpio si falla", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  // Clientes distintos -> 409
  const errCli = await assertRejects(() =>
    fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_ADMIN, { proyecto_origen_id: PROY_3 })
  , ProyectosError);
  assertEquals(errCli.status, 409);
  assertEquals(errCli.codigo, "clientes_distintos");

  // Fallo inyectado -> error 500 y ningún registro cambia
  db.forzarFalloFusion = true;
  const errFallo = await assertRejects(() =>
    fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_ADMIN, { proyecto_origen_id: PROY_2 })
  , ProyectosError);
  assertEquals(errFallo.status, 500);
  assertEquals(db.ordenes_trabajo.find((o) => o.id === OT_2)?.proyecto_id, PROY_2);
  assertEquals(db.proyectos_pedido.find((p) => p.id === PROY_2)?.estado, "activo");

  // Fusión válida
  db.forzarFalloFusion = false;
  const ok = await fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_ADMIN, { proyecto_origen_id: PROY_2 });
  assertEquals(ok.exito, true);
  assertEquals(db.ordenes_trabajo.find((o) => o.id === OT_2)?.proyecto_id, PROY_1);
  assertEquals(db.proyectos_pedido.find((p) => p.id === PROY_2)?.estado, "fusionado");
  assertEquals(db.proyectos_pedido.find((p) => p.id === PROY_2)?.fusionado_en_proyecto_id, PROY_1);
});

Deno.test("Facturas al cliente: XML válido, otro emisor (400), tipo P (400), UUID repetido (409), sin RFC en Ajustes (400), receptor distinto (OK con aviso), manual UUID mal formado (400)", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  // 1. Otro emisor -> 400
  const xmlOtroEmisor = construirXmlCfdi({ rfcEmisor: "OTR990101ZZZ" });
  const eEmisor = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { xml_contenido: xmlOtroEmisor })
  , ProyectosError);
  assertEquals(eEmisor.status, 400);

  // 2. Tipo P -> 400
  const xmlTipoP = construirXmlCfdi({ tipo: "P" });
  const eTipoP = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { xml_contenido: xmlTipoP })
  , ProyectosError);
  assertEquals(eTipoP.status, 400);

  // 3. UUID repetido -> 409 con folio del proyecto
  const xmlDup = construirXmlCfdi({ uuid: "11111111-2222-3333-4444-555555555555" });
  const eDup = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_2, USER_NORMAL, { xml_contenido: xmlDup })
  , ProyectosError);
  assertEquals(eDup.status, 409);
  assertEquals(eDup.codigo, "uuid_duplicado");
  assertEquals(eDup.message.includes("PROY-2026-0001"), true);

  // 4. XML válido con receptor distinto al RFC del cliente -> OK con aviso
  const xmlOtroReceptor = construirXmlCfdi({
    rfcReceptor: "OTR880101XXX",
    uuid: "BBBBBBBB-1111-2222-3333-444444444444",
  });
  const resAviso = await registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, {
    xml_contenido: xmlOtroReceptor,
  });
  assertEquals(resAviso.factura.uuid_fiscal, "BBBBBBBB-1111-2222-3333-444444444444");
  assertEquals(resAviso.advertencias.length > 0, true);

  // 5. Sin RFC en Ajustes -> 400
  db.ajustes = [];
  const xmlValido = construirXmlCfdi({ uuid: "CCCCCCCC-1111-2222-3333-444444444444" });
  const eSinRfc = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, { xml_contenido: xmlValido })
  , ProyectosError);
  assertEquals(eSinRfc.status, 400);
  assertEquals(eSinRfc.codigo, "rfc_empresa_faltante");

  // 6. Manual con UUID mal formado -> 400
  const eManualUuid = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, {
      uuid_fiscal: "NO-ES-UN-UUID",
      fecha_emision: "2026-03-01",
      total: 10000,
    })
  , ProyectosError);
  assertEquals(eManualUuid.status, 400);
  assertEquals(eManualUuid.codigo, "uuid_invalido");

  // 7. Manual válido -> OK
  const resMan = await registrarFacturaClienteMotor(sb, ORG_A, PROY_1, USER_NORMAL, {
    uuid_fiscal: "dddddddd-1111-2222-3333-444444444444",
    fecha_emision: "2026-03-05",
    total: 25000,
    tipo_comprobante: "E",
  });
  assertEquals(resMan.factura.origen, "manual");
  assertEquals(resMan.factura.uuid_fiscal, "DDDDDDDD-1111-2222-3333-444444444444");
});

Deno.test("Lista de proyectos > 1,000 filas pagina completo sin truncar", async () => {
  const db = crearDbBase();
  db.proyectos_pedido = [];
  for (let i = 1; i <= 1050; i++) {
    db.proyectos_pedido.push({
      id: `90000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
      organizacion_id: ORG_A,
      folio: `PROY-2026-${String(i).padStart(4, "0")}`,
      nombre: `Pedido #${i}`,
      cliente_id: null,
      fecha_pedido: "2026-03-01",
      estado: "activo",
      origen: "manual",
      fusionado_en_proyecto_id: null,
      created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
    });
  }
  const sb = crearMockClient(db);

  const pag1 = await listarProyectosMotor(sb, ORG_A, { pagina: 1, limite: 50 });
  assertEquals(pag1.total, 1050);
  assertEquals(pag1.items.length, 50);
  assertEquals(pag1.total_paginas, 21);

  const pag21 = await listarProyectosMotor(sb, ORG_A, { pagina: 21, limite: 50 });
  assertEquals(pag21.items.length, 50);
});

Deno.test("Aislamiento cross-org: cualquier recurso de otra organización devuelve 404", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  const eDet = await assertRejects(() => obtenerDetalleProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN), ProyectosError);
  assertEquals(eDet.status, 404);

  const eUpd = await assertRejects(() => actualizarProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN, { nombre: "X" }), ProyectosError);
  assertEquals(eUpd.status, 404);

  const eEst = await assertRejects(() => cambiarEstadoProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN, { estado: "cerrado", motivo: "X" }), ProyectosError);
  assertEquals(eEst.status, 404);

  const eBit = await assertRejects(() => obtenerBitacoraProyectoMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN), ProyectosError);
  assertEquals(eBit.status, 404);

  const eFus = await assertRejects(() => fusionarProyectosMotor(sb, ORG_A, PROY_1, USER_ADMIN, { proyecto_origen_id: PROY_ORG_B }), ProyectosError);
  assertEquals(eFus.status, 404);

  const eFc = await assertRejects(() =>
    registrarFacturaClienteMotor(sb, ORG_A, PROY_ORG_B, USER_ADMIN, {
      uuid_fiscal: "eeeeeeee-1111-2222-3333-444444444444",
      fecha_emision: "2026-03-01",
      total: 100,
    })
  , ProyectosError);
  assertEquals(eFc.status, 404);
});

Deno.test("Asociar cotización asigna toda la familia de versiones; crear proyecto y bitácora funcionan", async () => {
  const db = crearDbBase();
  const sb = crearMockClient(db);

  const nuevo = await crearProyectoMotor(sb, ORG_A, USER_NORMAL, {
    nombre: "Pedido Especial",
    cliente_id: "cli-1",
    fecha_pedido: "2026-03-10",
  });
  assertEquals(nuevo.folio.startsWith("PROY-2026-"), true);

  const asoc = await asociarCotizacionProyectoMotor(sb, ORG_A, nuevo.id, USER_NORMAL, {
    cotizacion_id: "cot-libre-v2",
  });
  assertEquals(asoc.cotizaciones_actualizadas.length, 2);
  assertEquals(db.cotizaciones.find((c) => c.id === "cot-libre-v1")?.proyecto_id, nuevo.id);
  assertEquals(db.cotizaciones.find((c) => c.id === "cot-libre-v2")?.proyecto_id, nuevo.id);

  // Asociar/desasociar compra y factura proveedor
  await asociarCompraProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { compra_id: COMP_1, desasociar: true });
  assertEquals(db.compras_proveedor.find((c) => c.id === COMP_1)?.proyecto_id, null);
  await asociarCompraProyectoMotor(sb, ORG_A, nuevo.id, USER_NORMAL, { compra_id: COMP_1 });
  assertEquals(db.compras_proveedor.find((c) => c.id === COMP_1)?.proyecto_id, nuevo.id);

  await asociarFacturaProveedorProyectoMotor(sb, ORG_A, PROY_1, USER_NORMAL, { factura_id: FP_1, desasociar: true });
  assertEquals(db.facturas_proveedor.find((f) => f.id === FP_1)?.proyecto_id, null);
  await asociarFacturaProveedorProyectoMotor(sb, ORG_A, nuevo.id, USER_NORMAL, { factura_id: FP_1 });
  assertEquals(db.facturas_proveedor.find((f) => f.id === FP_1)?.proyecto_id, nuevo.id);

  const bit = await obtenerBitacoraProyectoMotor(sb, ORG_A, nuevo.id, USER_NORMAL);
  assertEquals(bit.items.length >= 2, true);
});

Deno.test("Regresión parsearCFDI: modo emisor valida emisor y admite tipo E sin alterar modo receptor de CxP", () => {
  const xmlE = construirXmlCfdi({ tipo: "E", rfcEmisor: "LEO990101AAA", rfcReceptor: "TNO900101BBB" });
  // Modo receptor (default CxP): rechaza tipo E
  const resCxp = parsearCFDI(xmlE, "TNO900101BBB");
  assertEquals(resCxp.ok, false);

  // Modo emisor (Proyectos facturas cliente): acepta tipo E cuando emisor coincide
  const resCli = parsearCFDI(xmlE, "LEO990101AAA", { validarComo: "emisor", tiposPermitidos: ["I", "E"] });
  assertEquals(resCli.ok, true);
  assertEquals(resCli.tipo_comprobante, "E");
});

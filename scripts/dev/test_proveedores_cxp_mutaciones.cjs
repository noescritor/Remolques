/**
 * Pruebas de mutación sobre los controles del bloque "Proveedores y Cuentas por Pagar":
 *  - motor/cuentas_por_pagar.ts (orden recientes, búsqueda en BD, duplicado manual 409, reporte por lotes >1000)
 *  - motor/proveedores_pagos.ts (filtro org en PUT/DELETE, 409 con conteo al borrar, filtro org en GET pagos-proveedor, inyección org/monto en POST pagos-proveedor)
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.resolve(__dirname, '../..');
const CXP_MOTOR = path.join(REPO, 'supabase/functions/make-server-feea4382/motor/cuentas_por_pagar.ts');
const PROV_MOTOR = path.join(REPO, 'supabase/functions/make-server-feea4382/motor/proveedores_pagos.ts');
const RUTAS_TEST = path.join(REPO, 'supabase/functions/make-server-feea4382/proveedores_cxp_rutas.test.ts');

const MUTACIONES_CXP = [
  {
    id: 'C1_orden_vencimiento_por_defecto',
    desc: 'Ordenar listarFacturas por fecha_vencimiento ASC por defecto (oculta recién capturada)',
    buscar: 'query = query.order("created_at", { ascending: false });',
    reemplazar: 'query = query.order("fecha_vencimiento", { ascending: true });',
  },
  {
    id: 'C2_sin_busqueda_en_bd',
    desc: 'Desactivar filtro .or(...) de búsqueda en BD en listarFacturas',
    buscar: 'if (busquedaLimpia && typeof query.or === "function") {',
    reemplazar: 'if (false && busquedaLimpia && typeof query.or === "function") {',
  },
  {
    id: 'C3_sin_check_posible_duplicado',
    desc: 'Desactivar verificarPosibleFacturaDuplicada en crearFactura',
    buscar: 'if (!payload.uuid_fiscal && !payload.confirmo_duplicado) {',
    reemplazar: 'if (false) {',
  },
  {
    id: 'C4_cortar_reporte_en_primer_lote',
    desc: 'Cortar obtenerReporteFacturacion en el primer lote de 1000 (totales incompletos)',
    buscar: 'if (rows.length < BATCH || typeof q.range !== "function") {\n      break;\n    }',
    reemplazar: 'break;',
  },
  {
    id: 'C5_exportar_reporte_paginado',
    desc: 'Ignorar exportarTodo en obtenerReporteFacturacion (CSV truncado)',
    buscar: 'const itemsPagina = exportarTodo\n    ? itemsTodos\n    : itemsTodos.slice((page - 1) * pageSize, page * pageSize);',
    reemplazar: 'const itemsPagina = itemsTodos.slice((page - 1) * pageSize, page * pageSize);',
  },
  {
    id: 'C6_duplicado_sin_filtrar_importe_sql',
    desc: 'Quitar filtro gte/lte de importe en consulta SQL de verificarPosibleFacturaDuplicada (falla con >20 facturas)',
    buscar: '  if (typeof q.gte === "function") {\n    q = q.gte("fecha_emision", desde);\n    q = q.gte("importe", impMin);\n  }',
    reemplazar: '  if (typeof q.gte === "function") {\n    q = q.gte("fecha_emision", desde);\n  }',
  },
];

const MUTACIONES_PROV = [
  {
    id: 'P1_put_proveedor_sin_org',
    desc: 'Quitar .eq("organizacion_id", orgId) en actualizarProveedorMotor',
    buscar: '    .update(limpio)\n    .eq("id", id)\n    .eq("organizacion_id", orgId)',
    reemplazar: '    .update(limpio)\n    .eq("id", id)',
  },
  {
    id: 'P2_delete_proveedor_sin_check_historial',
    desc: 'Permitir borrar proveedor con facturas o estados de cuenta (sin 409)',
    buscar: 'if (numFacturas > 0 || numEstados > 0) {',
    reemplazar: 'if (false) {',
  },
  {
    id: 'P3_get_pagos_proveedor_sin_filtro_org',
    desc: 'Quitar .eq("organizacion_id", orgId) en listarPagosProveedorMotor',
    buscar: '      .from("pagos_proveedor")\n      .select("*, compra:compras_proveedor(*)")\n      .eq("organizacion_id", orgId)',
    reemplazar: '      .from("pagos_proveedor")\n      .select("*, compra:compras_proveedor(*)")',
  },
  {
    id: 'P4_post_pago_sin_inyectar_org',
    desc: 'No inyectar organizacion_id desde el servidor en crearPagoProveedorMotor',
    buscar: '    organizacion_id: orgId,',
    reemplazar: '    organizacion_id: payload.organizacion_id || null,',
  },
  {
    id: 'P5_post_pago_sin_validar_monto',
    desc: 'Permitir monto <= 0 en crearPagoProveedorMotor',
    buscar: 'if (!Number.isFinite(montoNum) || Number.isNaN(montoNum) || montoNum <= 0) {',
    reemplazar: 'if (false) {',
  },
  {
    id: 'P6_post_pago_sin_validar_org_compra',
    desc: 'Permitir pagar compra de otra organización en crearPagoProveedorMotor',
    buscar: '  if (!compra || compra.organizacion_id !== orgId) {',
    reemplazar: '  if (false) {',
  },
];

function correrRutas() {
  const res = spawnSync(
    'deno',
    ['test', '--allow-read', '--allow-env', '--allow-net', '--no-check', RUTAS_TEST],
    { encoding: 'utf8' }
  );
  return res.status === 0;
}

function ejecutarBloque(nombre, targetFile, mutaciones) {
  console.log(`\n=== ${nombre} ===`);
  const original = fs.readFileSync(targetFile, 'utf8');
  let muertas = 0;
  const vivas = [];

  try {
    if (!correrRutas()) {
      console.error(`La suite base falló antes de mutar ${path.basename(targetFile)}.`);
      process.exit(1);
    }

    for (const m of mutaciones) {
      const norm = original.replace(/\r\n/g, '\n');
      if (!norm.includes(m.buscar)) {
        console.error(`[ERROR] Patrón no encontrado para ${m.id}`);
        process.exit(1);
      }
      fs.writeFileSync(targetFile, norm.replace(m.buscar, m.reemplazar), 'utf8');
      const paso = correrRutas();
      if (!paso) {
        muertas++;
        console.log(`[MUERTA] ${m.id} — ${m.desc}`);
      } else {
        vivas.push(m.id);
        console.log(`[VIVA]   ${m.id} — ${m.desc}`);
      }
    }
  } finally {
    fs.writeFileSync(targetFile, original, 'utf8');
  }

  console.log(`Subtotal ${nombre}: ${muertas}/${mutaciones.length} muertas, ${vivas.length} vivas.`);
  return { muertas, total: mutaciones.length, vivas };
}

const r1 = ejecutarBloque('CxP Motor (cuentas_por_pagar.ts)', CXP_MOTOR, MUTACIONES_CXP);
const r2 = ejecutarBloque('Proveedores/Pagos Motor (proveedores_pagos.ts)', PROV_MOTOR, MUTACIONES_PROV);

const totalMuertas = r1.muertas + r2.muertas;
const total = r1.total + r2.total;
const totalVivas = r1.vivas.length + r2.vivas.length;
console.log(`\nResumen global mutaciones: ${totalMuertas}/${total} muertas, ${totalVivas} vivas.`);
if (totalVivas > 0) process.exit(1);

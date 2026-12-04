-- Prueba de contrato contra esquema real para Bloque D1 (motor/reparaciones.ts)
\set ON_ERROR_STOP on
BEGIN;

SELECT id, organizacion_id, cliente_id, tipo, placas, niv, marca, modelo, color, notas, activo, created_at, updated_at
FROM equipos_cliente ORDER BY id ASC LIMIT 0;

SELECT id, organizacion_id, nombre, descripcion, activo, orden, created_at, updated_at
FROM reparacion_tipos ORDER BY orden ASC, nombre ASC, id ASC LIMIT 0;

SELECT id, organizacion_id, folio, cliente_id, fecha_entrada, fecha_salida, estatus,
       es_garantia, sin_cobro, motivo_sin_cobro, reparacion_origen_id, observacion,
       contacto, telefono, creado_por, cancelada_at, motivo_cancelacion, created_at, updated_at
FROM reparaciones ORDER BY fecha_entrada DESC, id DESC LIMIT 0;

SELECT id, organizacion_id, reparacion_id, equipo_cliente_id, tipo_id, trabajo, estatus, orden, created_at, updated_at
FROM reparacion_equipos ORDER BY orden ASC, id ASC LIMIT 0;

SELECT id, organizacion_id, reparacion_id, numero, estado, utilidad_pct, iva_pct,
       subtotal_mano_obra, subtotal_materiales, subtotal_servicios, utilidad, subtotal, iva, total,
       notas, valida_hasta, created_at, updated_at
FROM reparacion_cotizaciones ORDER BY numero DESC, id DESC LIMIT 0;

SELECT id, organizacion_id, cotizacion_id, trabajador, operario_id, descripcion, horas, tarifa_hora, importe, orden
FROM reparacion_cotizacion_mano_obra ORDER BY orden ASC, id ASC LIMIT 0;

SELECT id, organizacion_id, cotizacion_id, tipo, descripcion, cantidad, unidad, precio_unitario, importe, orden
FROM reparacion_cotizacion_conceptos ORDER BY orden ASC, id ASC LIMIT 0;

SELECT id, nombre_razon_social, nombre_contacto, telefono, correo
FROM clientes ORDER BY id ASC LIMIT 0;

SELECT proname
FROM pg_proc
WHERE proname IN ('crear_reparacion', 'cancelar_reparacion', 'guardar_cotizacion_reparacion', 'sembrar_reparacion_tipos')
ORDER BY proname ASC;

SELECT 'CONTRATO_ESQUEMA_REAL_D1_OK' AS resultado;
ROLLBACK;

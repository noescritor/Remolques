-- Prueba de contrato contra esquema real para Bloque E2 (motor/cartera.ts)
\set ON_ERROR_STOP on
BEGIN;

-- 1. Consultas exactas de columnas y ordenamiento usadas por motor/cartera.ts
SELECT
  cotizacion_id, organizacion_id, cliente_id, folio, estado, total, cobrado, saldo,
  vencido, por_vencer, sin_fecha,
  bucket_1_30, bucket_31_60, bucket_61_90, bucket_91_mas,
  parcialidad_mas_vieja, fecha_aprobacion_ref, dias_desde_aprobacion,
  anomalia_plan_excede_saldo, origen
FROM v_cartera_cotizacion
ORDER BY cotizacion_id ASC
LIMIT 0;

SELECT
  parcialidad_id, organizacion_id, cliente_id, cotizacion_id, orden_trabajo_id,
  plan_id, numero, fecha_vencimiento, monto, monto_cubierto, monto_pendiente,
  estatus, dias_vencido, bucket
FROM v_cartera_parcialidades
ORDER BY fecha_vencimiento ASC, numero ASC, parcialidad_id ASC
LIMIT 0;

SELECT
  id, organizacion_id, cliente_id, cotizacion_id, orden_trabajo_id,
  fecha_contacto, medio, contacto, resultado, nota,
  promesa_fecha, promesa_monto, proxima_accion, proxima_accion_fecha,
  creado_por, created_at, estado, anulado_at, anulado_por, motivo_anulacion
FROM cobranza_seguimientos
ORDER BY fecha_contacto DESC, id DESC
LIMIT 0;

SELECT id, nombre_razon_social, nombre_contacto, telefono, correo
FROM clientes
ORDER BY id ASC
LIMIT 0;

SELECT id, cotizacion_id, monto, fecha, estado, created_at
FROM pagos
ORDER BY fecha DESC, created_at DESC, id DESC
LIMIT 0;

SELECT 'CONTRATO_ESQUEMA_REAL_E2_OK' AS resultado;
ROLLBACK;

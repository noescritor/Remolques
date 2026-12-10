-- ============================================================================
-- CxP: Guardar y editar tipo_documento en guardar_factura_con_partidas
--
-- Transaccional, aditiva e idempotente (puede correrse 2+ veces sin error).
-- No convierte ni modifica datos existentes de producción.
-- ============================================================================

BEGIN;

-- Eliminar la firma previa de 19 argumentos para evitar sobrecargas ambiguas
DROP FUNCTION IF EXISTS public.guardar_factura_con_partidas(
    UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC,
    NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB
);

CREATE OR REPLACE FUNCTION public.guardar_factura_con_partidas(
    p_organizacion_id UUID,
    p_factura_id UUID,
    p_proveedor_id UUID,
    p_folio TEXT,
    p_sucursal TEXT,
    p_fecha_emision DATE,
    p_dias_credito INTEGER,
    p_fecha_vencimiento DATE,
    p_moneda TEXT,
    p_importe NUMERIC,
    p_tipo_cambio_emision NUMERIC,
    p_concepto TEXT,
    p_uuid_fiscal TEXT,
    p_subtotal NUMERIC,
    p_descuento NUMERIC,
    p_impuestos_trasladados NUMERIC,
    p_impuestos_retenidos NUMERIC,
    p_partidas JSONB,
    p_cfdi JSONB DEFAULT NULL,
    p_tipo_documento TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_factura_id UUID := p_factura_id;
    v_factura RECORD;
    v_nota_padre RECORD;
    v_otros_respaldos NUMERIC(14,2) := 0;
    v_facturado_respaldos NUMERIC(14,2) := 0;
    v_respaldos_vigentes INTEGER := 0;
    v_tipo_documento_final TEXT;
    v_total_pagado NUMERIC(14,2) := 0;
    v_total_notas NUMERIC(14,2) := 0;
    v_total_aplicado NUMERIC(14,2) := 0;
    v_pagos_asignados_activos INTEGER := 0;
    v_notas_asignadas_activas INTEGER := 0;
    v_importe_redondeado NUMERIC(14,2);
    v_uuid_norm TEXT := NULL;
    v_suma_partidas NUMERIC(14,2) := 0;
    v_partida RECORD;
    v_orden INTEGER := 0;
    v_hay_partidas BOOLEAN := false;
    v_partidas_identicas BOOLEAN := false;
BEGIN
    -- Validar p_tipo_documento si fue proporcionado (solo 'factura' o 'nota_remision')
    IF p_tipo_documento IS NOT NULL AND p_tipo_documento NOT IN ('factura', 'nota_remision') THEN
        RAISE EXCEPTION 'tipo_documento_invalido: El tipo de documento debe ser factura o nota_remision'
            USING ERRCODE = '22023';
    END IF;

    v_importe_redondeado := round(p_importe, 2);

    IF v_importe_redondeado <= 0 THEN
        RAISE EXCEPTION 'importe_invalido: El importe de la factura debe ser mayor a 0'
            USING ERRCODE = '22003';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM proveedores
        WHERE id = p_proveedor_id AND organizacion_id = p_organizacion_id
    ) THEN
        RAISE EXCEPTION 'proveedor_no_encontrado: El proveedor no existe o no pertenece a la organización'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_uuid_fiscal IS NOT NULL AND TRIM(p_uuid_fiscal) <> '' THEN
        v_uuid_norm := UPPER(TRIM(p_uuid_fiscal));
        IF EXISTS (
            SELECT 1 FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND uuid_fiscal = v_uuid_norm
              AND (v_factura_id IS NULL OR id <> v_factura_id)
        ) THEN
            RAISE EXCEPTION 'uuid_fiscal_duplicado: Ya existe una factura registrada con el UUID % en esta organización', v_uuid_norm
                USING ERRCODE = '23505';
        END IF;
    END IF;

    IF v_factura_id IS NOT NULL THEN
        SELECT * INTO v_factura
        FROM facturas_proveedor
        WHERE id = v_factura_id AND organizacion_id = p_organizacion_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'factura_no_encontrada: La factura con ID % no existe o no pertenece a la organización', v_factura_id
                USING ERRCODE = 'P0002';
        END IF;

        IF v_factura.estado = 'cancelada' THEN
            RAISE EXCEPTION 'factura_cancelada: No se puede modificar una factura que ya ha sido cancelada'
                USING ERRCODE = '23514';
        END IF;

        -- En edición: NULL = conservar tipo_documento actual
        v_tipo_documento_final := COALESCE(p_tipo_documento, v_factura.tipo_documento);

        -- Candados al cambiar el tipo_documento
        IF v_tipo_documento_final IS DISTINCT FROM v_factura.tipo_documento THEN
            IF v_factura.tipo_documento = 'respaldo_nota' THEN
                RAISE EXCEPTION 'tipo_documento_respaldo: Una factura de respaldo no puede cambiar de tipo'
                    USING ERRCODE = '23514';
            END IF;

            IF v_factura.tipo_documento = 'nota_remision' AND v_tipo_documento_final = 'factura' THEN
                SELECT COUNT(*) INTO v_respaldos_vigentes
                FROM facturas_proveedor
                WHERE organizacion_id = p_organizacion_id
                  AND nota_remision_id = v_factura_id
                  AND tipo_documento = 'respaldo_nota'
                  AND estado <> 'cancelada';

                IF v_respaldos_vigentes > 0 THEN
                    RAISE EXCEPTION 'nota_con_respaldos_tipo: Desvincula las facturas de respaldo antes de cambiar el tipo'
                        USING ERRCODE = '23514';
                END IF;
            END IF;

            IF v_tipo_documento_final = 'nota_remision'
               AND (v_uuid_norm IS NOT NULL OR v_factura.uuid_fiscal IS NOT NULL) THEN
                RAISE EXCEPTION 'factura_con_xml_tipo: Una factura con XML (UUID fiscal) no puede cambiarse a nota de remisión'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        -- R1: Candados al editar una factura de respaldo (respaldo_nota)
        IF v_factura.tipo_documento = 'respaldo_nota' THEN
            SELECT * INTO v_nota_padre
            FROM facturas_proveedor
            WHERE id = v_factura.nota_remision_id AND organizacion_id = p_organizacion_id
            FOR UPDATE;

            IF v_nota_padre.id IS NULL THEN
                RAISE EXCEPTION 'nota_padre_no_encontrada: La nota de remisión asociada no existe'
                    USING ERRCODE = 'P0002';
            END IF;
            IF p_proveedor_id <> v_nota_padre.proveedor_id THEN
                RAISE EXCEPTION 'respaldo_proveedor_distinto: El respaldo debe pertenecer al mismo proveedor de la nota de remisión'
                    USING ERRCODE = '23514';
            END IF;
            IF UPPER(COALESCE(p_moneda, 'MXN')) <> UPPER(COALESCE(v_nota_padre.moneda, 'MXN')) THEN
                RAISE EXCEPTION 'respaldo_moneda_distinta: El respaldo debe tener la misma moneda de la nota de remisión'
                    USING ERRCODE = '23514';
            END IF;

            SELECT COALESCE(SUM(round(importe, 2)), 0)::NUMERIC(14,2) INTO v_otros_respaldos
            FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND nota_remision_id = v_nota_padre.id
              AND tipo_documento = 'respaldo_nota'
              AND estado <> 'cancelada'
              AND id <> v_factura_id;

            IF v_importe_redondeado > round(v_nota_padre.importe - v_otros_respaldos, 2) + 0.001 THEN
                RAISE EXCEPTION 'respaldo_excede_por_facturar: El respaldo excede lo pendiente por facturar de la nota'
                    USING ERRCODE = '23514';
            END IF;
        END IF;

        -- R2: Candados al editar una nota de remisión que ya tiene respaldos vigentes
        IF v_factura.tipo_documento = 'nota_remision' THEN
            SELECT COALESCE(SUM(round(importe, 2)), 0)::NUMERIC(14,2) INTO v_facturado_respaldos
            FROM facturas_proveedor
            WHERE organizacion_id = p_organizacion_id
              AND nota_remision_id = v_factura_id
              AND tipo_documento = 'respaldo_nota'
              AND estado <> 'cancelada';

            IF v_facturado_respaldos > 0 THEN
                IF p_proveedor_id <> v_factura.proveedor_id THEN
                    RAISE EXCEPTION 'nota_con_respaldos_proveedor: Desvincula las facturas de respaldo antes de cambiar el proveedor de la nota'
                        USING ERRCODE = '23514';
                END IF;
                IF UPPER(COALESCE(p_moneda, 'MXN')) <> UPPER(COALESCE(v_factura.moneda, 'MXN')) THEN
                    RAISE EXCEPTION 'nota_con_respaldos_moneda: Desvincula las facturas de respaldo antes de cambiar la moneda de la nota'
                        USING ERRCODE = '23514';
                END IF;
                IF v_importe_redondeado < v_facturado_respaldos - 0.001 THEN
                    RAISE EXCEPTION 'nota_menor_que_respaldos: El importe de la nota no puede ser menor a lo ya facturado en respaldos'
                        USING ERRCODE = '23514';
                END IF;
            END IF;
        END IF;

        SELECT COALESCE(SUM(round(monto, 2)), 0) INTO v_total_pagado
        FROM pagos_factura
        WHERE factura_id = v_factura_id
          AND organizacion_id = p_organizacion_id
          AND anulado = false;

        SELECT COALESCE(SUM(round(nca.monto, 2)), 0) INTO v_total_notas
        FROM cxp_notas_credito_aplicaciones nca
        JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
        WHERE nca.factura_id = v_factura_id
          AND nca.organizacion_id = p_organizacion_id
          AND nca.anulada = false
          AND n.anulada = false;

        v_total_aplicado := round(v_total_pagado + v_total_notas, 2);

        IF v_total_aplicado > 0 THEN
            IF p_moneda <> v_factura.moneda THEN
                RAISE EXCEPTION 'no_se_puede_cambiar_moneda_con_pagos: No se puede cambiar la moneda de una factura que ya cuenta con pagos o notas de crédito aplicados'
                    USING ERRCODE = '23514';
            END IF;
            IF p_proveedor_id <> v_factura.proveedor_id THEN
                RAISE EXCEPTION 'no_se_puede_cambiar_proveedor_con_pagos: No se puede cambiar el proveedor de una factura que ya cuenta con pagos o notas de crédito aplicados'
                    USING ERRCODE = '23514';
            END IF;
            IF v_importe_redondeado < v_total_aplicado THEN
                RAISE EXCEPTION 'nuevo_total_menor_que_pagado: El nuevo importe (%) no puede ser menor al monto ya pagado y acreditado (%)',
                    v_importe_redondeado, v_total_aplicado
                    USING ERRCODE = '23514';
            END IF;

            SELECT COUNT(*) INTO v_pagos_asignados_activos
            FROM pagos_factura_partidas pfp
            JOIN pagos_factura pf ON pf.id = pfp.pago_id
            WHERE pf.factura_id = v_factura_id
              AND pf.organizacion_id = p_organizacion_id
              AND pf.anulado = false;

            SELECT COUNT(*) INTO v_notas_asignadas_activas
            FROM cxp_notas_credito_partidas ncp
            JOIN cxp_notas_credito_aplicaciones nca ON nca.id = ncp.aplicacion_id
            JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
            WHERE nca.factura_id = v_factura_id
              AND nca.organizacion_id = p_organizacion_id
              AND nca.anulada = false
              AND n.anulada = false;

            IF (v_pagos_asignados_activos > 0 OR v_notas_asignadas_activas > 0) AND p_partidas IS NOT NULL THEN
                IF jsonb_typeof(p_partidas) <> 'array' THEN
                    IF v_notas_asignadas_activas > 0 THEN
                        RAISE EXCEPTION 'notas_asignadas_activas: Cancela las notas de crédito aplicadas antes de modificar las partidas'
                            USING ERRCODE = '23514';
                    END IF;
                    RAISE EXCEPTION 'pagos_asignados_activos: Anula los pagos asignados antes de modificar las partidas'
                        USING ERRCODE = '23514';
                END IF;

                WITH entrantes AS (
                    SELECT
                        row_number() OVER () AS pos,
                        COALESCE(x.tipo, 'concepto') AS tipo,
                        COALESCE(x.cantidad, 1)::NUMERIC AS cantidad,
                        COALESCE(x.precio_unitario, 0)::NUMERIC AS precio_unitario,
                        round(COALESCE(x.importe, 0), 2) AS importe
                    FROM jsonb_to_recordset(p_partidas) AS x(
                        tipo TEXT,
                        cantidad NUMERIC,
                        precio_unitario NUMERIC,
                        importe NUMERIC
                    )
                ),
                existentes AS (
                    SELECT
                        row_number() OVER (ORDER BY orden ASC, id ASC) AS pos,
                        tipo,
                        cantidad,
                        precio_unitario,
                        round(importe, 2) AS importe
                    FROM factura_proveedor_partidas
                    WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id
                )
                SELECT
                    ((SELECT COUNT(*) FROM entrantes) = (SELECT COUNT(*) FROM existentes))
                    AND NOT EXISTS (
                        SELECT 1
                        FROM entrantes en
                        FULL OUTER JOIN existentes ex ON ex.pos = en.pos
                        WHERE en.pos IS NULL
                           OR ex.pos IS NULL
                           OR en.tipo IS DISTINCT FROM ex.tipo
                           OR en.cantidad IS DISTINCT FROM ex.cantidad
                           OR en.precio_unitario IS DISTINCT FROM ex.precio_unitario
                           OR en.importe IS DISTINCT FROM ex.importe
                    )
                INTO v_partidas_identicas;

                IF NOT v_partidas_identicas THEN
                    IF v_notas_asignadas_activas > 0 THEN
                        RAISE EXCEPTION 'notas_asignadas_activas: Cancela las notas de crédito aplicadas antes de modificar las partidas'
                            USING ERRCODE = '23514';
                    END IF;
                    RAISE EXCEPTION 'pagos_asignados_activos: Anula los pagos asignados antes de modificar las partidas'
                        USING ERRCODE = '23514';
                END IF;
            END IF;
        END IF;
    ELSE
        -- Alta nueva: por defecto 'factura'
        v_tipo_documento_final := COALESCE(p_tipo_documento, 'factura');
        IF v_tipo_documento_final = 'nota_remision' AND v_uuid_norm IS NOT NULL THEN
            RAISE EXCEPTION 'factura_con_xml_tipo: Una factura con XML (UUID fiscal) no puede guardarse como nota de remisión'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF p_partidas IS NOT NULL AND jsonb_typeof(p_partidas) = 'array' AND jsonb_array_length(p_partidas) > 0 THEN
        v_hay_partidas := true;
        FOR v_partida IN
            SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                tipo TEXT,
                descripcion TEXT,
                cantidad NUMERIC,
                precio_unitario NUMERIC,
                importe NUMERIC,
                tasa_o_cuota NUMERIC,
                clave_sat TEXT,
                clave_unidad TEXT
            )
        LOOP
            IF v_partida.tipo IN ('concepto', 'impuesto_trasladado', 'otro_cargo') THEN
                v_suma_partidas := v_suma_partidas + round(COALESCE(v_partida.importe, 0), 2);
            ELSIF v_partida.tipo IN ('descuento', 'retencion') THEN
                v_suma_partidas := v_suma_partidas - round(COALESCE(v_partida.importe, 0), 2);
            END IF;
        END LOOP;

        IF abs(v_importe_redondeado - v_suma_partidas) > 0.01 THEN
            RAISE EXCEPTION 'importe_no_cuadra: El importe de la factura (%) no coincide con la suma neta de las partidas (%)',
                v_importe_redondeado, v_suma_partidas
                USING ERRCODE = '22000',
                      DETAIL = format('Importe factura: %s, Suma calculada de partidas: %s', v_importe_redondeado, v_suma_partidas);
        END IF;
    END IF;

    IF v_factura_id IS NOT NULL THEN
        UPDATE facturas_proveedor
        SET proveedor_id = p_proveedor_id,
            folio = p_folio,
            sucursal = p_sucursal,
            tipo_documento = v_tipo_documento_final,
            fecha_emision = p_fecha_emision,
            dias_credito = COALESCE(p_dias_credito, 30),
            fecha_vencimiento = p_fecha_vencimiento,
            moneda = p_moneda,
            importe = v_importe_redondeado,
            tipo_cambio_emision = p_tipo_cambio_emision,
            concepto = p_concepto,
            uuid_fiscal = v_uuid_norm,
            subtotal = p_subtotal,
            descuento = COALESCE(p_descuento, 0),
            impuestos_trasladados = COALESCE(p_impuestos_trasladados, 0),
            impuestos_retenidos = COALESCE(p_impuestos_retenidos, 0),
            updated_at = timezone('utc', now())
        WHERE id = v_factura_id
          AND organizacion_id = p_organizacion_id;

        IF v_partidas_identicas THEN
            UPDATE factura_proveedor_partidas fpp
            SET descripcion = COALESCE(en.descripcion, fpp.descripcion),
                tasa_o_cuota = en.tasa_o_cuota,
                clave_sat = en.clave_sat,
                clave_unidad = en.clave_unidad
            FROM (
                SELECT
                    row_number() OVER () AS pos,
                    descripcion,
                    tasa_o_cuota,
                    clave_sat,
                    clave_unidad
                FROM jsonb_to_recordset(p_partidas) AS x(
                    descripcion TEXT,
                    tasa_o_cuota NUMERIC,
                    clave_sat TEXT,
                    clave_unidad TEXT
                )
            ) en
            JOIN (
                SELECT
                    id,
                    row_number() OVER (ORDER BY orden ASC, id ASC) AS pos
                FROM factura_proveedor_partidas
                WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id
            ) ex ON ex.pos = en.pos
            WHERE fpp.id = ex.id;

            SELECT COUNT(*) INTO v_orden
            FROM factura_proveedor_partidas
            WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id;
        ELSIF p_partidas IS NOT NULL THEN
            DELETE FROM pagos_factura_partidas
            WHERE organizacion_id = p_organizacion_id
              AND pago_id IN (
                  SELECT id FROM pagos_factura
                  WHERE factura_id = v_factura_id
                    AND organizacion_id = p_organizacion_id
                    AND anulado = true
              );

            DELETE FROM cxp_notas_credito_partidas
            WHERE organizacion_id = p_organizacion_id
              AND aplicacion_id IN (
                  SELECT nca.id
                  FROM cxp_notas_credito_aplicaciones nca
                  JOIN cxp_notas_credito n ON n.id = nca.nota_credito_id
                  WHERE nca.factura_id = v_factura_id
                    AND nca.organizacion_id = p_organizacion_id
                    AND (nca.anulada = true OR n.anulada = true)
              );

            DELETE FROM factura_proveedor_partidas
            WHERE factura_id = v_factura_id AND organizacion_id = p_organizacion_id;
        END IF;
    ELSE
        INSERT INTO facturas_proveedor (
            organizacion_id, proveedor_id, folio, sucursal, tipo_documento, fecha_emision,
            dias_credito, fecha_vencimiento, moneda, importe, tipo_cambio_emision,
            concepto, uuid_fiscal, subtotal, descuento, impuestos_trasladados, impuestos_retenidos
        ) VALUES (
            p_organizacion_id, p_proveedor_id, p_folio, p_sucursal, v_tipo_documento_final, p_fecha_emision,
            COALESCE(p_dias_credito, 30), p_fecha_vencimiento, p_moneda, v_importe_redondeado, p_tipo_cambio_emision,
            p_concepto, v_uuid_norm, p_subtotal, COALESCE(p_descuento, 0),
            COALESCE(p_impuestos_trasladados, 0), COALESCE(p_impuestos_retenidos, 0)
        )
        RETURNING id INTO v_factura_id;
    END IF;

    IF v_hay_partidas AND NOT v_partidas_identicas THEN
        FOR v_partida IN
            SELECT * FROM jsonb_to_recordset(p_partidas) AS x(
                tipo TEXT,
                descripcion TEXT,
                cantidad NUMERIC,
                precio_unitario NUMERIC,
                importe NUMERIC,
                tasa_o_cuota NUMERIC,
                clave_sat TEXT,
                clave_unidad TEXT
            )
        LOOP
            v_orden := v_orden + 1;
            INSERT INTO factura_proveedor_partidas (
                organizacion_id, factura_id, tipo, descripcion, cantidad,
                precio_unitario, importe, tasa_o_cuota, clave_sat, clave_unidad, orden
            ) VALUES (
                p_organizacion_id, v_factura_id, COALESCE(v_partida.tipo, 'concepto'),
                COALESCE(v_partida.descripcion, 'Partida sin descripción'),
                COALESCE(v_partida.cantidad, 1), COALESCE(v_partida.precio_unitario, 0),
                round(COALESCE(v_partida.importe, 0), 2), v_partida.tasa_o_cuota,
                v_partida.clave_sat, v_partida.clave_unidad, v_orden
            );
        END LOOP;
    END IF;

    IF p_cfdi IS NOT NULL AND v_uuid_norm IS NOT NULL THEN
        INSERT INTO facturas_proveedor_cfdi (
            organizacion_id, factura_id, uuid_fiscal, version, rfc_emisor, nombre_emisor,
            rfc_receptor, serie, folio, fecha_emision, moneda, tipo_cambio, subtotal,
            descuento, impuestos_trasladados, impuestos_retenidos, total, metodo_pago,
            forma_pago, xml_contenido
        ) VALUES (
            p_organizacion_id, v_factura_id, v_uuid_norm, COALESCE(p_cfdi->>'version', '4.0'),
            UPPER(COALESCE(p_cfdi->>'rfc_emisor', '')), COALESCE(p_cfdi->>'nombre_emisor', 'PROVEEDOR'),
            UPPER(COALESCE(p_cfdi->>'rfc_receptor', '')), p_cfdi->>'serie', p_cfdi->>'folio',
            COALESCE((p_cfdi->>'fecha_emision')::timestamptz, timezone('utc', now())),
            COALESCE(p_cfdi->>'moneda', p_moneda), COALESCE((p_cfdi->>'tipo_cambio')::numeric, p_tipo_cambio_emision, 1.0),
            COALESCE((p_cfdi->>'subtotal')::numeric, p_subtotal, v_importe_redondeado),
            COALESCE((p_cfdi->>'descuento')::numeric, p_descuento, 0),
            COALESCE((p_cfdi->>'impuestos_trasladados')::numeric, p_impuestos_trasladados, 0),
            COALESCE((p_cfdi->>'impuestos_retenidos')::numeric, p_impuestos_retenidos, 0),
            v_importe_redondeado, p_cfdi->>'metodo_pago', p_cfdi->>'forma_pago',
            COALESCE(p_cfdi->>'xml_contenido', '')
        )
        ON CONFLICT (organizacion_id, uuid_fiscal) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'factura_id', v_factura_id,
        'tipo_documento', v_tipo_documento_final,
        'importe', v_importe_redondeado,
        'total_pagado', v_total_pagado,
        'total_notas', v_total_notas,
        'partidas_guardadas', v_orden
    );
END;
$$;

REVOKE ALL ON FUNCTION public.guardar_factura_con_partidas(
    UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC,
    NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB, TEXT
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.guardar_factura_con_partidas(
    UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC,
    NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB, TEXT
) TO service_role;

ALTER FUNCTION public.guardar_factura_con_partidas(
    UUID, UUID, UUID, TEXT, TEXT, DATE, INTEGER, DATE, TEXT, NUMERIC,
    NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB, JSONB, TEXT
) SET search_path = public;

COMMIT;

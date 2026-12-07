ALTER TABLE public.servicios
    ADD COLUMN personalizable boolean NOT NULL DEFAULT false,
    ADD COLUMN precio_personalizacion numeric(12,2) NOT NULL DEFAULT 0
        CHECK (precio_personalizacion >= 0 AND precio_personalizacion < 'Infinity'::numeric);

ALTER TABLE public.reserva_servicios
    ADD COLUMN cantidad_personalizada integer NOT NULL DEFAULT 0
        CHECK (cantidad_personalizada BETWEEN 0 AND cantidad),
    ADD COLUMN precio_personalizacion numeric(12,2) NOT NULL DEFAULT 0
        CHECK (precio_personalizacion >= 0 AND precio_personalizacion < 'Infinity'::numeric);

CREATE OR REPLACE FUNCTION public.cotizar_combos(p_servicios jsonb, p_duracion numeric, p_reserva_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
    v_normal numeric;
    v_distintos integer;
    v_firma jsonb;
    v_guardada jsonb;
    v_ahorro numeric := 0;
    v_personalizacion numeric := 0;
    v_personalizaciones jsonb := '{}'::jsonb;
    v_linea record;
    v_cantidad_personalizada integer;
    v_tarifa numeric;
BEGIN
    IF jsonb_typeof(p_servicios) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Servicios inválidos';
    END IF;
    IF p_duracion IS NULL OR p_duracion <= 0 OR p_duracion >= 'Infinity'::numeric THEN
        RAISE EXCEPTION 'La duración debe ser mayor que cero';
    END IF;
    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_servicios) AS item(servicio_id uuid, cantidad integer, precio_unitario numeric)
        WHERE item.servicio_id IS NULL OR item.cantidad IS NULL OR item.cantidad <= 0
            OR item.precio_unitario IS NULL OR item.precio_unitario < 0 OR item.precio_unitario >= 'Infinity'::numeric
    ) THEN
        RAISE EXCEPTION 'Las cantidades y los precios de los servicios deben ser válidos';
    END IF;

    SELECT coalesce(sum(item.cantidad * round(item.precio_unitario, 2)), 0),
           count(DISTINCT item.servicio_id)
    INTO v_normal, v_distintos
    FROM jsonb_to_recordset(p_servicios) AS item(servicio_id uuid, cantidad integer, precio_unitario numeric);

    v_firma := '[]'::jsonb;
    FOR v_linea IN
        SELECT item.servicio_id, item.cantidad, item.cantidad_personalizada,
               s.id AS encontrado, s.personalizable, s.precio_personalizacion,
               coalesce(anterior.cantidad_personalizada, 0) AS cantidad_anterior,
               anterior.precio_personalizacion AS precio_anterior
        FROM jsonb_to_recordset(p_servicios) AS item(servicio_id uuid, cantidad integer, cantidad_personalizada integer)
        LEFT JOIN public.servicios s ON s.id = item.servicio_id
        LEFT JOIN public.reserva_servicios anterior
          ON anterior.reserva_id = p_reserva_id AND anterior.servicio_id = item.servicio_id
        ORDER BY item.servicio_id
    LOOP
        IF v_linea.encontrado IS NULL THEN
            RAISE EXCEPTION 'No se encontró uno de los servicios seleccionados';
        END IF;

        -- Si una versión anterior no envía el campo, mantiene la personalización ya acordada.
        v_cantidad_personalizada := coalesce(
            v_linea.cantidad_personalizada, least(v_linea.cantidad, v_linea.cantidad_anterior)
        );
        IF v_cantidad_personalizada < 0 OR v_cantidad_personalizada > v_linea.cantidad THEN
            RAISE EXCEPTION 'La cantidad personalizada debe estar entre cero y las unidades elegidas';
        END IF;
        IF v_cantidad_personalizada > v_linea.cantidad_anterior AND NOT v_linea.personalizable THEN
            RAISE EXCEPTION 'Uno de los servicios seleccionados no admite personalización';
        END IF;

        v_firma := v_firma || jsonb_build_array(jsonb_build_array(
            v_linea.servicio_id, v_linea.cantidad, v_cantidad_personalizada
        ));
        IF v_cantidad_personalizada > 0 THEN
            v_tarifa := CASE WHEN v_linea.cantidad_anterior > 0
                THEN v_linea.precio_anterior ELSE v_linea.precio_personalizacion END;
            v_personalizacion := v_personalizacion + v_cantidad_personalizada * v_tarifa;
            v_personalizaciones := v_personalizaciones || jsonb_build_object(
                v_linea.servicio_id::text,
                jsonb_build_object('cantidad', v_cantidad_personalizada, 'precio', v_tarifa)
            );
        END IF;
    END LOOP;

    -- Los cambios de fecha, traslado o notas conservan la cotización guardada.
    SELECT jsonb_build_object(
        'subtotal', r.subtotal, 'descuento_combo', r.descuento_combo,
        'personalizacion', v_personalizacion, 'servicios_personalizados', v_personalizaciones
    )
    INTO v_guardada
    FROM public.reservas r
    WHERE r.id = p_reserva_id
      AND r.duracion = p_duracion
      AND v_firma = (
          SELECT jsonb_agg(jsonb_build_array(rs.servicio_id, rs.cantidad, rs.cantidad_personalizada) ORDER BY rs.servicio_id)
          FROM public.reserva_servicios rs
          WHERE rs.reserva_id = r.id
      );
    IF FOUND THEN
        RETURN v_guardada;
    END IF;

    IF v_distintos >= 2 THEN
        SELECT coalesce(sum(item.cantidad * greatest(0,
            round(item.precio_unitario, 2) - round(s.precio_combo
                + greatest(0, p_duracion - s.horas_incluidas) * s.precio_hora_extra, 2))), 0)
        INTO v_ahorro
        FROM jsonb_to_recordset(p_servicios) AS item(servicio_id uuid, cantidad integer, precio_unitario numeric)
        JOIN public.servicios s ON s.id = item.servicio_id
        WHERE s.precio_combo IS NOT NULL;
    END IF;

    RETURN jsonb_build_object(
        'subtotal', v_normal - v_ahorro + v_personalizacion,
        'descuento_combo', v_ahorro,
        'personalizacion', v_personalizacion,
        'servicios_personalizados', v_personalizaciones
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.guardar_reserva(p_datos jsonb, p_servicios jsonb, p_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_id UUID;
    v_item JSONB;
    v_subtotal NUMERIC := 0;
    v_cotizacion jsonb;
BEGIN
    PERFORM pg_advisory_xact_lock(847201);

    IF NOT EXISTS (
        SELECT 1 FROM public.usuarios
        WHERE id = auth.uid()
        AND activo = TRUE
    ) THEN
        RAISE EXCEPTION 'Usuario no autorizado';
    END IF;

    IF jsonb_typeof(p_servicios)
        IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Servicios invalidos';
    END IF;

    IF jsonb_array_length(p_servicios) = 0 THEN
        RAISE EXCEPTION 'Seleccionar servicios';
    END IF;

    FOR v_item IN
        SELECT * FROM jsonb_array_elements(p_servicios)
    LOOP
        v_subtotal := v_subtotal +
            (v_item->>'cantidad')::INTEGER *
            (v_item->>'precio_unitario')::NUMERIC;
    END LOOP;

    IF p_datos->>'aplicar_combos' = 'true' OR EXISTS (
        SELECT 1 FROM public.reservas WHERE id = p_id AND descuento_combo > 0
    ) OR EXISTS (
        SELECT 1 FROM public.reserva_servicios WHERE reserva_id = p_id AND cantidad_personalizada > 0
    ) THEN
        v_cotizacion := public.cotizar_combos(
            p_servicios, (p_datos->>'duracion')::numeric, p_id
        );
        v_subtotal := (v_cotizacion->>'subtotal')::numeric;
        IF p_datos ? 'subtotal_cotizado'
           AND (p_datos->>'subtotal_cotizado')::numeric IS DISTINCT FROM v_subtotal THEN
            RAISE EXCEPTION 'Cambió el precio de la reserva. Revisá el total antes de guardar.';
        END IF;
    END IF;

    IF p_id IS NOT NULL THEN

        UPDATE public.reservas
        SET estado = 'Consulta'
        WHERE id = p_id
        RETURNING id INTO v_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Reserva inexistente';
        END IF;

        DELETE FROM public.reserva_servicios
        WHERE reserva_id = v_id;

    ELSE

        INSERT INTO public.reservas (
            cliente, fecha, estado
        )
        VALUES (
            p_datos->>'cliente',
            (p_datos->>'fecha')::DATE,
            'Consulta'
        )
        RETURNING id INTO v_id;

    END IF;

    UPDATE public.reservas
    SET
        cliente = p_datos->>'cliente',
        telefono = p_datos->>'telefono',
        cumpleanero = p_datos->>'cumpleanero',
        edad = NULLIF(p_datos->>'edad','')::INTEGER,
        fecha = (p_datos->>'fecha')::DATE,
        hora_inicio =
            NULLIF(p_datos->>'hora_inicio','')::TIME,
        duracion = (p_datos->>'duracion')::NUMERIC,
        localidad = p_datos->>'localidad',
        direccion = p_datos->>'direccion',
        subtotal = v_subtotal,
        descuento_combo = coalesce((v_cotizacion->>'descuento_combo')::numeric, 0),
        traslado = COALESCE(
            (p_datos->>'traslado')::NUMERIC, 0
        ),
        descuento = COALESCE(
            (p_datos->>'descuento')::NUMERIC, 0
        ),
        observaciones = p_datos->>'observaciones'
    WHERE id = v_id;

    FOR v_item IN
        SELECT * FROM jsonb_array_elements(p_servicios)
    LOOP
        INSERT INTO public.reserva_servicios (
            reserva_id,
            servicio_id,
            cantidad,
            precio_unitario,
            cantidad_personalizada,
            precio_personalizacion
        )
        VALUES (
            v_id,
            (v_item->>'servicio_id')::UUID,
            (v_item->>'cantidad')::INTEGER,
            (v_item->>'precio_unitario')::NUMERIC,
            coalesce((v_cotizacion->'servicios_personalizados'->(v_item->>'servicio_id')->>'cantidad')::integer, 0),
            coalesce((v_cotizacion->'servicios_personalizados'->(v_item->>'servicio_id')->>'precio')::numeric, 0)
        );
    END LOOP;

    UPDATE public.reservas
    SET estado = p_datos->>'estado'
    WHERE id = v_id;

    RETURN v_id;
END;
$function$;

INSERT INTO public.configuracion (clave, valor, descripcion)
VALUES ('bloquear_superposiciones', 'false'::jsonb, 'Bloquea reservas que superan el stock al solaparse con otros eventos.')
ON CONFLICT (clave) DO NOTHING;

CREATE OR REPLACE FUNCTION public.validar_reserva()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_reserva_id UUID;
    v_reserva RECORD;
    v_item RECORD;
    v_disponibles INTEGER;
    v_bloquear_superposiciones BOOLEAN;
BEGIN

    IF TG_TABLE_NAME = 'reservas' THEN
        v_reserva_id := NEW.id;
    ELSE
        v_reserva_id := NEW.reserva_id;
    END IF;

    SELECT *
    INTO v_reserva
    FROM public.reservas
    WHERE id = v_reserva_id;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    IF v_reserva.estado <> 'Reserva' THEN
        RETURN NEW;
    END IF;

    IF v_reserva.hora_inicio IS NULL THEN
        RAISE EXCEPTION
        'Una reserva confirmada necesita horario';
    END IF;

    SELECT coalesce((
        SELECT valor <> 'false'::jsonb
        FROM public.configuracion
        WHERE clave = 'bloquear_superposiciones'
    ), true) INTO v_bloquear_superposiciones;

    FOR v_item IN
        SELECT
            rs.servicio_id,
            rs.cantidad,
            s.nombre,
            s.activo,
            s.cantidad_disponible
        FROM public.reserva_servicios rs
        JOIN public.servicios s
            ON s.id = rs.servicio_id
        WHERE rs.reserva_id = v_reserva_id
    LOOP

        IF v_bloquear_superposiciones THEN
            v_disponibles := public.disponibilidad(
                v_item.servicio_id,
                v_reserva.fecha,
                v_reserva.hora_inicio,
                v_reserva.duracion,
                v_reserva_id
            );
        ELSE
            v_disponibles := CASE WHEN v_item.activo THEN v_item.cantidad_disponible ELSE 0 END;
        END IF;

        IF v_item.cantidad > v_disponibles THEN
            RAISE EXCEPTION
            'Servicio sin disponibilidad: %',
            v_item.nombre;
        END IF;

    END LOOP;

    RETURN NEW;

END;
$function$;

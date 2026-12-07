-- Ejecutar después de 202612070001_disponibilidad_simultanea.sql.
-- Los triggers de bloqueo existentes toman el mismo bloqueo antes de cada escritura.
CREATE OR REPLACE FUNCTION public.validar_capacidad_confirmada()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
    v_servicio uuid;
    v_valor jsonb;
    v_minutos integer := 60;
    v_margen interval;
    v_ahora timestamp := statement_timestamp() AT TIME ZONE 'America/Argentina/Cordoba';
    v_conflicto text;
BEGIN
    IF TG_TABLE_NAME = 'servicios' THEN
        IF NEW.cantidad_disponible >= OLD.cantidad_disponible THEN
            RETURN NEW;
        END IF;
        v_servicio := NEW.id;
    ELSE
        IF TG_OP = 'INSERT' THEN
            IF NEW.clave <> 'minutos_entre_eventos' THEN RETURN NEW; END IF;
        ELSIF TG_OP = 'DELETE' THEN
            IF OLD.clave <> 'minutos_entre_eventos' THEN RETURN OLD; END IF;
        ELSIF (OLD.clave <> 'minutos_entre_eventos' AND NEW.clave <> 'minutos_entre_eventos')
           OR (OLD.clave = NEW.clave AND OLD.valor IS NOT DISTINCT FROM NEW.valor) THEN
            RETURN NEW;
        END IF;
    END IF;

    SELECT valor INTO v_valor FROM public.configuracion
    WHERE clave = 'minutos_entre_eventos';
    IF v_valor IS NOT NULL AND v_valor <> 'null'::jsonb THEN
        IF (v_valor #>> '{}') !~ '^[0-9]+$' THEN
            RAISE EXCEPTION 'El margen operativo debe ser un número entero de minutos mayor o igual a cero';
        END IF;
        v_minutos := (v_valor #>> '{}')::integer;
    END IF;
    v_margen := make_interval(mins => v_minutos);

    WITH intervalos AS (
        SELECT rs.servicio_id, rs.cantidad,
               r.fecha + coalesce(r.hora_inicio, time '00:00') AS inicio,
               CASE WHEN r.hora_inicio IS NULL THEN (r.fecha + 1)::timestamp
                    ELSE r.fecha + r.hora_inicio + r.duracion * interval '1 hour' + v_margen
               END AS fin
        FROM public.reservas r
        JOIN public.reserva_servicios rs ON rs.reserva_id = r.id
        WHERE r.estado = 'Reserva'
          AND (v_servicio IS NULL OR rs.servicio_id = v_servicio)
    ), movimientos AS (
        SELECT servicio_id, greatest(inicio, v_ahora) AS instante, cantidad AS cambio
        FROM intervalos WHERE fin > greatest(inicio, v_ahora)
        UNION ALL
        SELECT servicio_id, fin, -cantidad
        FROM intervalos WHERE fin > greatest(inicio, v_ahora)
    ), ocupacion AS (
        SELECT servicio_id, sum(sum(cambio)) OVER (
            PARTITION BY servicio_id ORDER BY instante
        ) AS cantidad
        FROM movimientos
        GROUP BY servicio_id, instante
    )
    SELECT s.nombre INTO v_conflicto
    FROM ocupacion o JOIN public.servicios s ON s.id = o.servicio_id
    WHERE o.cantidad > s.cantidad_disponible
    ORDER BY s.id LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'El cambio supera el stock disponible para reservas confirmadas: %', v_conflicto;
    END IF;
    RETURN NULL;
END;
$function$;

CREATE TRIGGER validar_reduccion_stock
AFTER UPDATE OF cantidad_disponible ON public.servicios
FOR EACH ROW EXECUTE FUNCTION public.validar_capacidad_confirmada();

CREATE TRIGGER validar_cambio_margen
AFTER INSERT OR UPDATE OR DELETE ON public.configuracion
FOR EACH ROW EXECUTE FUNCTION public.validar_capacidad_confirmada();

REVOKE EXECUTE ON FUNCTION public.validar_capacidad_confirmada() FROM PUBLIC;

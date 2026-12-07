-- v0.5. Revisar y probar en un proyecto aislado antes de aplicar en producción.
CREATE OR REPLACE FUNCTION public.disponibilidad(
    p_servicio_id uuid,
    p_fecha date,
    p_hora time without time zone,
    p_duracion numeric,
    p_reserva_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
    v_stock integer;
    v_margen interval;
    v_inicio timestamp;
    v_fin timestamp;
    v_ocupados numeric;
BEGIN
    IF p_fecha IS NULL OR p_hora IS NULL
       OR p_duracion IS NULL OR p_duracion <= 0
       OR p_duracion >= 'Infinity'::numeric THEN
        RETURN 0;
    END IF;

    SELECT cantidad_disponible INTO v_stock
    FROM public.servicios
    WHERE id = p_servicio_id AND activo;

    IF NOT FOUND THEN
        RETURN 0;
    END IF;

    SELECT make_interval(mins => (valor #>> '{}')::integer)
    INTO v_margen
    FROM public.configuracion
    WHERE clave = 'minutos_entre_eventos';

    v_margen := COALESCE(v_margen, interval '60 minutes');
    v_inicio := p_fecha + p_hora;
    v_fin := v_inicio + p_duracion * interval '1 hour' + v_margen;

    -- Cada evento ocupa sus unidades hasta que termina su margen operativo.
    -- Recortar a la ventana solicitada permite contar la ocupación al inicio.
    WITH intervalos AS (
        SELECT
            CASE WHEN r.hora_inicio IS NULL THEN v_inicio
                 ELSE greatest(v_inicio, r.fecha + r.hora_inicio)
            END AS inicio,
            CASE WHEN r.hora_inicio IS NULL THEN v_fin
                 ELSE least(v_fin, r.fecha + r.hora_inicio
                      + r.duracion * interval '1 hour' + v_margen)
            END AS fin,
            rs.cantidad
        FROM public.reserva_servicios rs
        JOIN public.reservas r ON r.id = rs.reserva_id
        WHERE rs.servicio_id = p_servicio_id
          AND r.estado = 'Reserva'
          AND r.id IS DISTINCT FROM p_reserva_id
          AND (
              (r.hora_inicio IS NULL AND r.fecha = p_fecha)
              OR (r.hora_inicio IS NOT NULL AND r.duracion > 0
                  AND r.fecha + r.hora_inicio < v_fin
                  AND r.fecha + r.hora_inicio
                      + r.duracion * interval '1 hour' + v_margen > v_inicio)
          )
    ), movimientos AS (
        SELECT inicio AS instante, cantidad AS cambio FROM intervalos WHERE inicio < fin
        UNION ALL
        SELECT fin AS instante, -cantidad AS cambio FROM intervalos WHERE inicio < fin
    ), ocupacion AS (
        -- Agrupar puntos simultáneos permite reutilizar una unidad justo al vencer el margen.
        SELECT sum(sum(cambio)) OVER (ORDER BY instante) AS cantidad
        FROM movimientos
        GROUP BY instante
    )
    SELECT coalesce(max(cantidad), 0) INTO v_ocupados
    FROM ocupacion;

    RETURN greatest(0, v_stock - v_ocupados)::integer;
END;
$function$;

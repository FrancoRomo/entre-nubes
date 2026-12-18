CREATE FUNCTION public.guardar_reserva_con_sena(
    p_datos jsonb,
    p_servicios jsonb,
    p_pago_id uuid,
    p_monto numeric,
    p_fecha_pago date,
    p_metodo text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    v_usuario uuid := auth.uid();
    v_reserva uuid;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.usuarios WHERE id = v_usuario AND activo
    ) THEN
        RAISE EXCEPTION 'Usuario no autorizado';
    END IF;

    IF p_pago_id IS NULL OR p_monto IS NULL
       OR p_monto NOT BETWEEN 0.01 AND 9999999999.99 OR p_monto <> round(p_monto, 2)
       OR p_fecha_pago IS NULL OR NOT isfinite(p_fecha_pago)
       OR p_metodo IS NULL OR p_metodo NOT IN ('Transferencia', 'Efectivo', 'Otro') THEN
        RAISE EXCEPTION 'Revisá el importe, la fecha y el medio de pago de la seña.';
    END IF;

    -- Usar el mismo bloqueo que el resto de las operaciones de la agenda.
    PERFORM pg_advisory_xact_lock(847201);

    SELECT reserva_id INTO v_reserva
    FROM public.pagos
    WHERE id = p_pago_id AND creado_por = v_usuario;
    IF FOUND THEN
        RETURN v_reserva;
    END IF;

    v_reserva := public.guardar_reserva(
        p_datos || '{"estado":"Consulta"}'::jsonb, p_servicios, NULL
    );
    -- El trigger existente confirma la consulta y comprueba la disponibilidad.
    INSERT INTO public.pagos (id, reserva_id, monto, fecha_pago, metodo)
    VALUES (p_pago_id, v_reserva, p_monto, p_fecha_pago, p_metodo);

    IF NOT EXISTS (
        SELECT 1 FROM public.reservas WHERE id = v_reserva AND estado = 'Reserva'
    ) THEN
        RAISE EXCEPTION 'No se pudo confirmar la reserva con la seña.';
    END IF;

    RETURN v_reserva;
END;
$function$;

REVOKE ALL ON FUNCTION public.guardar_reserva_con_sena(jsonb, jsonb, uuid, numeric, date, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.guardar_reserva_con_sena(jsonb, jsonb, uuid, numeric, date, text)
    TO authenticated;

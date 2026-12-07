-- Tomar el bloqueo del calendario antes de que el cobro tome el bloqueo de su FK.
CREATE TRIGGER bloqueo_al_registrar_cobro
BEFORE INSERT ON public.pagos
FOR EACH STATEMENT EXECUTE FUNCTION public.bloquear_operacion_reserva();

CREATE FUNCTION public.confirmar_consulta_al_registrar_cobro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
BEGIN
    UPDATE public.reservas
    SET estado = 'Reserva'
    WHERE id = NEW.reserva_id AND estado = 'Consulta';

    -- La validación de la reserva y el cobro quedan en la misma transacción.
    RETURN NULL;
END;
$function$;

CREATE TRIGGER confirmar_consulta_al_registrar_cobro
AFTER INSERT ON public.pagos
FOR EACH ROW EXECUTE FUNCTION public.confirmar_consulta_al_registrar_cobro();

REVOKE ALL ON FUNCTION public.confirmar_consulta_al_registrar_cobro()
FROM PUBLIC, anon, authenticated;

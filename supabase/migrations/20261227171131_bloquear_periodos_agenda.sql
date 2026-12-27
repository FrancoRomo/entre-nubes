CREATE TABLE public.periodos_bloqueados (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    inicio timestamp without time zone NOT NULL,
    fin timestamp without time zone NOT NULL,
    descripcion text NOT NULL DEFAULT '',
    CONSTRAINT periodo_bloqueado_valido CHECK (isfinite(inicio) AND isfinite(fin) AND fin > inicio),
    CONSTRAINT descripcion_bloqueo_valida CHECK (char_length(descripcion) <= 300)
);

CREATE INDEX periodos_bloqueados_intervalo_idx
    ON public.periodos_bloqueados USING gist (tsrange(inicio, fin, '[)'));

ALTER TABLE public.periodos_bloqueados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.periodos_bloqueados FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.periodos_bloqueados TO authenticated;

CREATE POLICY gestionar_periodos_bloqueados ON public.periodos_bloqueados
    FOR ALL TO authenticated
    USING (EXISTS (SELECT 1 FROM public.usuarios WHERE id = (SELECT auth.uid()) AND activo))
    WITH CHECK (EXISTS (SELECT 1 FROM public.usuarios WHERE id = (SELECT auth.uid()) AND activo));

-- Usar el mismo bloqueo que las altas, cambios de reserva y cobros.
CREATE TRIGGER bloqueo_periodos_agenda
    BEFORE INSERT OR UPDATE OR DELETE ON public.periodos_bloqueados
    FOR EACH STATEMENT EXECUTE FUNCTION public.bloquear_operacion_reserva();

CREATE FUNCTION public.validar_periodo_bloqueado()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.reservas AS reserva
        WHERE reserva.estado = 'Reserva'
          AND reserva.fecha + reserva.hora_inicio < NEW.fin
          AND reserva.fecha + reserva.hora_inicio + reserva.duracion * interval '1 hour' > NEW.inicio
    ) THEN
        RAISE EXCEPTION 'Ya hay una reserva confirmada en ese período. Revisá las reservas antes de bloquearlo.';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER validar_periodo_bloqueado
    AFTER INSERT OR UPDATE OF inicio, fin ON public.periodos_bloqueados
    FOR EACH ROW EXECUTE FUNCTION public.validar_periodo_bloqueado();

CREATE FUNCTION public.impedir_reserva_en_periodo_bloqueado()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $function$
DECLARE
    v_inicio timestamp without time zone := NEW.fecha + NEW.hora_inicio;
BEGIN
    IF v_inicio IS NOT NULL AND NEW.duracion > 0 AND EXISTS (
        SELECT 1 FROM public.periodos_bloqueados AS periodo
        WHERE tsrange(periodo.inicio, periodo.fin, '[)')
            && tsrange(v_inicio, v_inicio + NEW.duracion * interval '1 hour', '[)')
    ) THEN
        RAISE EXCEPTION 'El horario coincide con un período bloqueado. Elegí otra fecha u otro horario.';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER impedir_reserva_en_periodo_bloqueado
    AFTER INSERT OR UPDATE OF fecha, hora_inicio, duracion, estado ON public.reservas
    FOR EACH ROW WHEN (NEW.estado = 'Reserva')
    EXECUTE FUNCTION public.impedir_reserva_en_periodo_bloqueado();

REVOKE ALL ON FUNCTION public.validar_periodo_bloqueado() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.impedir_reserva_en_periodo_bloqueado() FROM PUBLIC, anon, authenticated;

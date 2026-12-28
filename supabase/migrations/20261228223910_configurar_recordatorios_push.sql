CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE public.dispositivos_recordatorios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.usuarios(id) ON DELETE CASCADE,
    endpoint text NOT NULL CHECK (char_length(endpoint) BETWEEN 1 AND 2048),
    suscripcion jsonb NOT NULL CHECK (jsonb_typeof(suscripcion) = 'object'
        AND suscripcion ? 'endpoint' AND suscripcion->>'endpoint' = endpoint),
    modo text NOT NULL CHECK (modo IN ('24h', 'dia_anterior')),
    hora time without time zone NOT NULL,
    UNIQUE (usuario_id, endpoint)
);

CREATE TABLE public.clave_publica_recordatorios (
    unica boolean PRIMARY KEY DEFAULT true CHECK (unica),
    clave text NOT NULL
);

CREATE TABLE public.envios_recordatorios (
    dispositivo_id uuid NOT NULL REFERENCES public.dispositivos_recordatorios(id) ON DELETE CASCADE,
    reserva_id uuid NOT NULL REFERENCES public.reservas(id) ON DELETE CASCADE,
    evento timestamp without time zone NOT NULL,
    tomado_en timestamptz NOT NULL DEFAULT now(),
    finalizado boolean NOT NULL DEFAULT false,
    PRIMARY KEY (dispositivo_id, reserva_id, evento)
);

CREATE INDEX envios_recordatorios_reserva_idx ON public.envios_recordatorios(reserva_id);

ALTER TABLE public.dispositivos_recordatorios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clave_publica_recordatorios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.envios_recordatorios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dispositivos_recordatorios, public.clave_publica_recordatorios,
    public.envios_recordatorios FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.dispositivos_recordatorios TO authenticated;
GRANT SELECT ON public.clave_publica_recordatorios TO authenticated;
GRANT SELECT, DELETE ON public.dispositivos_recordatorios TO service_role;
GRANT SELECT, INSERT ON public.clave_publica_recordatorios TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.envios_recordatorios TO service_role;
GRANT SELECT (id, activo) ON public.usuarios TO service_role;
GRANT SELECT (id, fecha, hora_inicio, estado) ON public.reservas TO service_role;

CREATE POLICY dispositivo_propio ON public.dispositivos_recordatorios FOR ALL TO authenticated
    USING (usuario_id = (SELECT auth.uid()) AND EXISTS (
        SELECT 1 FROM public.usuarios WHERE id = (SELECT auth.uid()) AND activo))
    WITH CHECK (usuario_id = (SELECT auth.uid()) AND EXISTS (
        SELECT 1 FROM public.usuarios WHERE id = (SELECT auth.uid()) AND activo));
CREATE POLICY clave_para_perfiles_activos ON public.clave_publica_recordatorios FOR SELECT TO authenticated
    USING (EXISTS (SELECT 1 FROM public.usuarios WHERE id = (SELECT auth.uid()) AND activo));

-- El trabajador usa el rol de servicio. El token de Cron y la clave privada quedan en Vault.
CREATE FUNCTION public.configuracion_interna_recordatorios(p_token text, p_claves jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO ''
AS $$
DECLARE
    claves jsonb;
BEGIN
    IF p_token IS NULL OR NOT EXISTS (
        SELECT 1 FROM vault.decrypted_secrets
        WHERE name = 'entre_nubes_cron_push' AND decrypted_secret = p_token
    ) THEN RETURN NULL; END IF;

    PERFORM pg_advisory_xact_lock(847202);
    SELECT decrypted_secret::jsonb INTO claves
    FROM vault.decrypted_secrets WHERE name = 'entre_nubes_vapid';
    IF claves IS NULL AND p_claves IS NOT NULL THEN
        PERFORM vault.create_secret(p_claves::text, 'entre_nubes_vapid');
        INSERT INTO public.clave_publica_recordatorios(clave) VALUES (p_claves->>'publicKey');
        claves := p_claves;
    END IF;
    RETURN coalesce(claves, '{}'::jsonb);
END;
$$;

CREATE FUNCTION public.tomar_recordatorios_alquiler()
RETURNS TABLE (dispositivo_id uuid, reserva_id uuid, evento timestamp without time zone, suscripcion jsonb, modo text)
LANGUAGE sql SECURITY INVOKER SET search_path TO ''
AS $$
    WITH reloj AS (
        SELECT now() AT TIME ZONE 'America/Argentina/Cordoba' AS ahora
    ), candidatos AS MATERIALIZED (
        SELECT d.id AS dispositivo, r.id AS reserva, r.fecha + r.hora_inicio AS inicio,
               d.suscripcion, d.modo
        FROM reloj t
        JOIN public.reservas r ON r.fecha BETWEEN t.ahora::date AND t.ahora::date + 2
            AND r.estado = 'Reserva' AND r.fecha + r.hora_inicio > t.ahora
        CROSS JOIN public.dispositivos_recordatorios d
        JOIN public.usuarios u ON u.id = d.usuario_id AND u.activo
        LEFT JOIN public.envios_recordatorios e ON e.dispositivo_id = d.id AND e.reserva_id = r.id
            AND e.evento = r.fecha + r.hora_inicio
        WHERE (e.dispositivo_id IS NULL OR (NOT e.finalizado AND e.tomado_en < now() - interval '10 minutes'))
          AND CASE WHEN d.modo = '24h' THEN r.fecha + r.hora_inicio - interval '1 day'
                   ELSE (r.fecha - 1) + d.hora END
              BETWEEN t.ahora - interval '30 minutes' AND t.ahora
        ORDER BY r.fecha, r.hora_inicio, r.id, d.id
        LIMIT 40
    ), tomados AS (
        INSERT INTO public.envios_recordatorios AS e (dispositivo_id, reserva_id, evento)
        SELECT dispositivo, reserva, inicio FROM candidatos
        ON CONFLICT (dispositivo_id, reserva_id, evento) DO UPDATE SET tomado_en = now()
        WHERE NOT e.finalizado AND e.tomado_en < now() - interval '10 minutes'
        RETURNING e.dispositivo_id, e.reserva_id, e.evento
    )
    SELECT t.dispositivo_id, t.reserva_id, t.evento, c.suscripcion, c.modo
    FROM tomados t JOIN candidatos c
        ON (t.dispositivo_id, t.reserva_id, t.evento) = (c.dispositivo, c.reserva, c.inicio);
$$;

REVOKE ALL ON FUNCTION public.configuracion_interna_recordatorios(text, jsonb),
    public.tomar_recordatorios_alquiler() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.configuracion_interna_recordatorios(text, jsonb),
    public.tomar_recordatorios_alquiler() TO service_role;

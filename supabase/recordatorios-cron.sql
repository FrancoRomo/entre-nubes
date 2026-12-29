-- Ejecutar como administrador, tras desplegar recordatorios-alquiler.
-- En la misma transacción, fijar app.entre_nubes.recordatorios_url a la URL de la Edge Function.
DO $$
DECLARE
    url text := current_setting('app.entre_nubes.recordatorios_url');
    comando text;
BEGIN
    IF url !~ '^https://[a-z0-9]+\.supabase\.co/functions/v1/recordatorios-alquiler$' THEN
        RAISE EXCEPTION 'Revisá la URL de la función de recordatorios.';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'entre_nubes_cron_push') THEN
        PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'entre_nubes_cron_push');
    END IF;

    comando := format($cron$
        SELECT net.http_post(
            url := %L,
            headers := jsonb_build_object('Content-Type', 'application/json', 'x-recordatorios-token', s.decrypted_secret),
            body := '{}'::jsonb,
            timeout_milliseconds := 60000
        ) FROM vault.decrypted_secrets s
        WHERE s.name = 'entre_nubes_cron_push'
          AND (EXISTS (SELECT 1 FROM public.dispositivos_recordatorios)
               OR NOT EXISTS (SELECT 1 FROM public.clave_publica_recordatorios));
    $cron$, url);
    PERFORM cron.schedule('entre-nubes-recordatorios', '*/5 * * * *', comando);
    EXECUTE comando;
END;
$$;

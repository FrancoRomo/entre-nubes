// @ts-types="npm:@types/web-push@3.6.4"
import webpush from "npm:web-push@3.6.7";

type VapidKeys = { publicKey: string; privateKey: string };
type Job = {
  dispositivo_id: string;
  reserva_id: string;
  evento: string;
  suscripcion: { endpoint: string; keys: { p256dh: string; auth: string } };
  modo: "24h" | "dia_anterior";
};

const database = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const appUrl = "https://francoromo.github.io/entre-nubes/";

async function rest(path: string, method: string, body?: unknown) {
  if (!database || !serviceKey) throw new Error("Falta la configuración del trabajador");
  const response = await fetch(`${database}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`La API respondió ${response.status}`);
  return response.status === 204 ? null : await response.json();
}

function pushEndpointAllowed(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password
      && (url.hostname === "fcm.googleapis.com"
        || url.hostname === "updates.push.services.mozilla.com"
        || url.hostname.endsWith(".push.apple.com")
        || url.hostname.endsWith(".notify.windows.com"));
  } catch {
    return false;
  }
}

async function send(job: Job, keys: VapidKeys) {
  const filter = new URLSearchParams({
    dispositivo_id: `eq.${job.dispositivo_id}`,
    reserva_id: `eq.${job.reserva_id}`,
    evento: `eq.${job.evento}`,
  });
  try {
    if (!pushEndpointAllowed(job.suscripcion.endpoint)) {
      await rest(`dispositivos_recordatorios?id=eq.${job.dispositivo_id}`, "DELETE");
      return;
    }
    // Mostrar sólo la fecha y la hora en la pantalla de bloqueo del dispositivo.
    const [day, time] = job.evento.split("T");
    const date = day.split("-").reverse().join("/");
    await webpush.sendNotification(job.suscripcion, JSON.stringify({
      title: job.modo === "24h" ? "Recordatorio de alquiler" : "Alquiler de mañana",
      body: `Tenés un alquiler el ${date} a las ${time.slice(0, 5)}.`,
      tag: `alquiler-${job.reserva_id}-${job.evento}`,
    }), {
      TTL: 3600,
      timeout: 8000,
      vapidDetails: { subject: appUrl, ...keys },
    });
    await rest(`envios_recordatorios?${filter}`, "PATCH", { finalizado: true });
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await rest(`dispositivos_recordatorios?id=eq.${job.dispositivo_id}`, "DELETE");
      return;
    }
    throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const token = request.headers.get("x-recordatorios-token");
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 401 });
  try {
    let keys = await rest("rpc/configuracion_interna_recordatorios", "POST", { p_token: token });
    if (!keys) return new Response(null, { status: 401 });
    if (!keys.publicKey) {
      keys = await rest("rpc/configuracion_interna_recordatorios", "POST", {
        p_token: token,
        p_claves: webpush.generateVAPIDKeys(),
      });
    }
    if (!keys?.privateKey) return new Response(null, { status: 503 });
    const jobs: Job[] = await rest("rpc/tomar_recordatorios_alquiler", "POST", {});
    let completed = 0;
    for (let index = 0; index < jobs.length; index += 8) {
      const results = await Promise.allSettled(jobs.slice(index, index + 8).map(job => send(job, keys)));
      completed += results.filter(result => result.status === "fulfilled").length;
    }
    return Response.json({ verificados: jobs.length, procesados: completed });
  } catch {
    console.error("Falló el trabajador de recordatorios de alquiler");
    return new Response(null, { status: 500 });
  }
});

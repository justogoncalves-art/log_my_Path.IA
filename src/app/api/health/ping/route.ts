import { after } from "next/server";
import { requestIp, runHealthCheck, securityEvent } from "@/lib/health";
import { serviceClient } from "@/lib/supabase/admin";
import { runWelcomeCampaigns } from "@/lib/welcome";

// La base llama acá cada 5 minutos (pg_cron + pg_net) con su token interno:
// el servidor suma CPU, RAM, disco y tiempos de respuesta, y manda las alertas pendientes.
// Aprovecha el mismo pulso para mandar los mails de bienvenida que ya llegaron a su fecha y hora
// (así salen a la hora elegida, con un margen de 5 minutos, sin depender del cron diario de Vercel).
export const maxDuration = 60;

export async function POST(request: Request) {
  const token = request.headers.get("x-health-token") ?? "";
  const db = serviceClient();
  const valid = /^[0-9a-f]{64}$/.test(token) && db ? (await db.rpc("health_ping_valid", { p_token: token })).data === true : false;
  if (!valid) {
    await securityEvent("ping_no_autorizado", requestIp(request.headers));
    return new Response("No autorizado", { status: 401 });
  }
  after(async () => {
    const run = await runWelcomeCampaigns({ maxPeople: 300 });
    if (!run.ok) console.error("welcome (ping):", run.error);
  });
  return Response.json(await runHealthCheck());
}

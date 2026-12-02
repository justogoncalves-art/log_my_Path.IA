import { storeInbound, verifyWebhook } from "@/lib/webmail";

export const maxDuration = 60;

const nowSec = () => Math.floor(Date.now() / 1000);

// Webhook de Resend (evento email.received). Sin sesión: lo valida la firma con RESEND_WEBHOOK_SECRET.
// Si algo falla responde 500 y Resend reintenta; guardar es idempotente.
export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return new Response("No configurado", { status: 503 });
  const body = await request.text();
  if (body.length > 1_000_000 || !verifyWebhook(body, request.headers, secret, nowSec())) {
    return new Response("Firma inválida", { status: 401 });
  }
  let event: { type?: string; data?: { email_id?: string } };
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Cuerpo inválido", { status: 400 });
  }
  if (event.type !== "email.received" || typeof event.data?.email_id !== "string") return new Response("ok");
  try {
    const result = await storeInbound(event.data.email_id);
    return Response.json({ result });
  } catch (e) {
    // Sin datos del mail en el log
    console.error("mail inbound:", e instanceof Error ? e.message : "error");
    return new Response("Error", { status: 500 });
  }
}

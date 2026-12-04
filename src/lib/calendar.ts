import "server-only";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { type CalEvent, tzLabel } from "@/lib/calendar-format";
import { escapeHtml, textToHtml } from "@/lib/webmail-format";

// Calendario de My Path (admin → Correo → Calendario). Videollamadas con Daily (DAILY_API_KEY):
// salas públicas con nombre al azar que vencen 3 h después del final; el invitado entra con el link poniendo su nombre.

export async function listEvents(mailboxId: string, fromIso: string, toIso: string): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("calendar_events")
    .select("id, uid, title, description, starts_at, ends_at, tz, color, guests, video_provider, video_url, status, sequence")
    .eq("mailbox_id", mailboxId)
    .eq("status", "confirmed")
    .lt("starts_at", toIso)
    .gt("ends_at", fromIso)
    .order("starts_at")
    .limit(1000);
  return (data ?? []) as CalEvent[];
}

// ─────────────────────────────────────────────────────────────
// Daily (videollamadas)
// ─────────────────────────────────────────────────────────────
const dailyKey = () => process.env.DAILY_API_KEY ?? "";
export const hasVideo = () => !!dailyKey();

async function daily<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`https://api.daily.co/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${dailyKey()}`, "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { info?: string; error?: string };
    throw new Error(body.info ?? body.error ?? `Daily ${res.status}`);
  }
  return (await res.json()) as T;
}

const roomExp = (endsAt: string) => Math.floor(new Date(endsAt).getTime() / 1000) + 3 * 3600;

export async function createRoom(endsAt: string): Promise<{ name: string; url: string }> {
  if (!dailyKey()) throw new Error("Falta DAILY_API_KEY");
  const name = `mypath-${randomBytes(8).toString("hex")}`;
  const r = await daily<{ name: string; url: string }>("/rooms", {
    method: "POST",
    body: JSON.stringify({
      name,
      privacy: "public",
      properties: { exp: roomExp(endsAt), eject_at_room_exp: true, enable_prejoin_ui: true, enable_screenshare: true, enable_chat: true },
    }),
  });
  return { name: r.name, url: r.url };
}

export async function extendRoom(name: string, endsAt: string) {
  if (!dailyKey()) return;
  await daily(`/rooms/${encodeURIComponent(name)}`, { method: "POST", body: JSON.stringify({ properties: { exp: roomExp(endsAt) } }) }).catch(() => {});
}

export async function deleteRoom(name: string) {
  if (!dailyKey()) return;
  await daily(`/rooms/${encodeURIComponent(name)}`, { method: "DELETE" }).catch(() => {});
}

// ─────────────────────────────────────────────────────────────
// Invitación (.ics + mail)
// ─────────────────────────────────────────────────────────────
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsDate = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 73) {
    out.push(rest.slice(0, 73));
    rest = ` ${rest.slice(73)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

export type Organizer = { name: string; address: string };

export function buildIcs(e: CalEvent, method: "REQUEST" | "CANCEL", org: Organizer) {
  const desc = [e.description, e.video_url ? `Videollamada: ${e.video_url}` : ""].filter(Boolean).join("\n\n");
  const lines = [
    "BEGIN:VCALENDAR",
    "PRODID:-//MY PATH.IA//Calendario//ES",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `SEQUENCE:${e.sequence}`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(e.starts_at)}`,
    `DTEND:${icsDate(e.ends_at)}`,
    `SUMMARY:${icsText(e.title)}`,
    desc ? `DESCRIPTION:${icsText(desc)}` : "",
    e.video_url ? `LOCATION:${icsText(e.video_url)}` : "",
    e.video_url ? `URL:${e.video_url}` : "",
    `ORGANIZER;CN=${icsText(org.name)}:mailto:${org.address}`,
    ...e.guests.map((g) => `ATTENDEE;CN=${icsText(g.name || g.address)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${g.address}`),
    `STATUS:${method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function whenText(e: Pick<CalEvent, "starts_at" | "ends_at" | "tz">) {
  const tz = e.tz || "UTC";
  const day = new Intl.DateTimeFormat("es", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(e.starts_at));
  const t = (iso: string) => new Intl.DateTimeFormat("es", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${t(e.starts_at)} a ${t(e.ends_at)} (hora de ${tzLabel(tz)})`;
}

export function inviteMail(e: CalEvent, kind: "nuevo" | "cambio" | "cancelado", org: Organizer, signature: string) {
  const head = kind === "cancelado" ? "Reunión cancelada" : kind === "cambio" ? "Reunión actualizada" : "Invitación a una reunión";
  const subject = `${kind === "cancelado" ? "Cancelada: " : kind === "cambio" ? "Actualizada: " : "Invitación: "}${e.title}`;
  const when = whenText(e);
  const join =
    e.video_url && kind !== "cancelado"
      ? `<p style="margin:22px 0 6px"><a href="${escapeHtml(e.video_url)}" style="display:inline-block;background:#133039;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">Unirme a la videollamada</a></p>
<p style="margin:0;color:#5c6f75;font-size:13px">Se abre en el navegador, sin instalar nada ni crear cuenta: solo escribís tu nombre. Funciona en computadora y celular.<br>${escapeHtml(e.video_url)}</p>`
      : "";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#2b211c;font-size:15px;line-height:1.5">
<p style="margin:0 0 4px;color:#399ab8;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">${head}</p>
<h2 style="margin:0 0 8px;font-size:22px;color:#133039${kind === "cancelado" ? ";text-decoration:line-through" : ""}">${escapeHtml(e.title)}</h2>
<p style="margin:0 0 4px"><strong>${escapeHtml(when)}</strong></p>
<p style="margin:0;color:#5c6f75;font-size:13px">Organiza: ${escapeHtml(org.name)} · ${escapeHtml(org.address)}</p>
${e.description && kind !== "cancelado" ? `<div style="margin-top:14px">${textToHtml(e.description)}</div>` : ""}
${join}
${kind !== "cancelado" ? `<p style="margin:18px 0 0;color:#5c6f75;font-size:12px">El archivo adjunto agrega la reunión a tu calendario (Google, Outlook, Apple).</p>` : ""}
${signature ? `<div style="margin-top:24px">${signature}</div>` : ""}
</div>`;
  const text = [head, e.title, when, e.description, e.video_url && kind !== "cancelado" ? `Unirme a la videollamada: ${e.video_url}` : ""].filter(Boolean).join("\n\n");
  return { subject, html, text };
}

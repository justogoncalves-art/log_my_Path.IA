"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { buildIcs, createRoom, deleteRoom, extendRoom, inviteMail, type Organizer } from "@/lib/calendar";
import { type CalEvent, CAL_COLORS, type Guest } from "@/lib/calendar-format";
import { getMe } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { type Mailbox, getMailbox, parseAddrList, sendViaResend, signatureHtml, snippetOf } from "@/lib/webmail";

export type CalResult = { ok: true; id?: string; message?: string } | { ok: false; error: string };

const eventSchema = z.object({
  id: z.uuid().nullable(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  tz: z.string().max(64).regex(/^[A-Za-z0-9_+\-/]+$/),
  color: z.enum(Object.keys(CAL_COLORS) as [keyof typeof CAL_COLORS, ...(keyof typeof CAL_COLORS)[]]),
  guests: z.string().max(5000),
  video: z.boolean(),
  notify: z.boolean(),
});

type Stored = CalEvent & { video_room: string | null };

// Manda la invitación (o la cancelación) con el .ics y deja copia en Enviados
async function sendInvite(box: Mailbox, ev: CalEvent, kind: "nuevo" | "cambio" | "cancelado", to: Guest[]) {
  if (!to.length) return;
  const org: Organizer = { name: box.display_name, address: box.address };
  const method = kind === "cancelado" ? "CANCEL" : "REQUEST";
  const mail = inviteMail(ev, kind, org, signatureHtml(box.signature));
  const ics = buildIcs({ ...ev, guests: to }, method, org);
  const providerId = await sendViaResend({
    from: `${box.display_name} <${box.address}>`,
    to: to.map((g) => (g.name ? `${g.name} <${g.address}>` : g.address)),
    cc: [],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    attachments: [{ filename: kind === "cancelado" ? "cancelacion.ics" : "invitacion.ics", content: Buffer.from(ics).toString("base64"), content_type: `text/calendar; method=${method}; charset=UTF-8` }],
  });
  const supabase = await createClient();
  await supabase.rpc("admin_mail_record_sent", {
    p: {
      mailbox_id: box.id, provider_id: providerId, from_addr: box.address, from_name: box.display_name,
      to: to, cc: [], subject: mail.subject, html: mail.html, text: mail.text, snippet: snippetOf(mail.text), attachments: [],
    },
  });
}

export async function saveEvent(input: z.input<typeof eventSchema>): Promise<CalResult> {
  if (!(await getMe()).isAdmin) return { ok: false, error: "Sin acceso" };
  const parsed = eventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Revisá el título, la fecha y los horarios" };
  const p = parsed.data;
  if (new Date(p.endsAt) <= new Date(p.startsAt)) return { ok: false, error: "La hora de fin tiene que ser posterior a la de inicio" };
  if (new Date(p.endsAt).getTime() - new Date(p.startsAt).getTime() > 14 * 86400_000) return { ok: false, error: "Un evento puede durar como máximo 14 días" };
  const raw = p.guests.trim();
  const guests: Guest[] = [];
  for (const g of parseAddrList(raw)) if (!guests.some((x) => x.address.toLowerCase() === g.address.toLowerCase())) guests.push({ name: g.name, address: g.address.toLowerCase() });
  if (raw && !guests.length) return { ok: false, error: "No se reconoce ningún mail en Invitados" };
  if (guests.length > 50) return { ok: false, error: "Máximo 50 invitados" };

  const box = await getMailbox();
  if (!box) return { ok: false, error: "Primero configurá la casilla de correo" };
  const supabase = await createClient();

  let prev: Stored | null = null;
  if (p.id) {
    const { data } = await supabase.from("calendar_events").select("*").eq("id", p.id).eq("status", "confirmed").maybeSingle();
    prev = data as Stored | null;
    if (!prev) return { ok: false, error: "El evento ya no existe" };
  }

  // Videollamada: crear la sala, alargarla si cambió el horario o quitarla
  let video: { video_provider?: string; video_room?: string; video_url?: string; video_clear?: boolean } = {};
  if (p.video && !prev?.video_room) {
    try {
      const room = await createRoom(p.endsAt);
      video = { video_provider: "daily", video_room: room.name, video_url: room.url };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      console.error("calendar room:", msg);
      return { ok: false, error: msg.includes("DAILY_API_KEY") ? "Falta configurar la clave de videollamadas (DAILY_API_KEY en Vercel)." : `No se pudo crear la videollamada: ${msg || "error desconocido"}` };
    }
  } else if (!p.video && prev?.video_room) video = { video_clear: true };

  const { data, error } = await supabase.rpc("admin_cal_save", {
    p: {
      id: p.id, mailbox_id: box.id, title: p.title, description: p.description, starts_at: p.startsAt, ends_at: p.endsAt,
      tz: p.tz, color: p.color, guests, ...video,
    },
  });
  if (error || !data) {
    if (video.video_room) await deleteRoom(video.video_room);
    return { ok: false, error: "No se pudo guardar el evento" };
  }
  const ev = data as Stored;
  if (prev?.video_room) {
    if (video.video_clear) await deleteRoom(prev.video_room);
    else if (prev.ends_at !== ev.ends_at) await extendRoom(prev.video_room, ev.ends_at);
  }

  let message = p.id ? "Evento actualizado" : "Evento creado";
  if (p.notify) {
    try {
      const changed = !prev || prev.starts_at !== ev.starts_at || prev.ends_at !== ev.ends_at || prev.title !== ev.title || prev.description !== ev.description || prev.video_url !== ev.video_url;
      const added = prev ? guests.filter((g) => !prev.guests.some((x) => x.address === g.address)) : guests;
      const kept = prev ? guests.filter((g) => prev.guests.some((x) => x.address === g.address)) : [];
      const removed = prev ? prev.guests.filter((x) => !guests.some((g) => g.address === x.address)) : [];
      await sendInvite(box, ev, "nuevo", added);
      if (changed) await sendInvite(box, ev, "cambio", kept);
      await sendInvite(box, ev, "cancelado", removed);
      if (added.length || (changed && kept.length) || removed.length) message += " y se avisó a los invitados";
    } catch (e) {
      console.error("calendar invite:", e instanceof Error ? e.message : "");
      message += ", pero no se pudo enviar la invitación por mail";
    }
  }
  revalidatePath("/admin/correo", "layout");
  return { ok: true, id: ev.id, message };
}

export async function cancelEvent(id: string, notify: boolean): Promise<CalResult> {
  if (!(await getMe()).isAdmin || !z.uuid().safeParse(id).success) return { ok: false, error: "Sin acceso" };
  const box = await getMailbox();
  if (!box) return { ok: false, error: "Sin casilla" };
  const supabase = await createClient();
  const { data: before } = await supabase.from("calendar_events").select("video_room").eq("id", id).maybeSingle();
  const { data, error } = await supabase.rpc("admin_cal_cancel", { p_id: id });
  if (error || !data) return { ok: false, error: "No se pudo cancelar" };
  const ev = data as Stored;
  const room = (before as { video_room: string | null } | null)?.video_room;
  if (room) await deleteRoom(room);
  let message = "Evento cancelado";
  if (notify && ev.guests.length) {
    try {
      await sendInvite(box, ev, "cancelado", ev.guests);
      message += " y se avisó a los invitados";
    } catch (e) {
      console.error("calendar cancel:", e instanceof Error ? e.message : "");
      message += ", pero no se pudo avisar por mail";
    }
  }
  revalidatePath("/admin/correo", "layout");
  return { ok: true, message };
}

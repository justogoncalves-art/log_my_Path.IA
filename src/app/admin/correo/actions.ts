"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMe } from "@/lib/dal";
import { serviceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  type Addr, composeHtml, escapeHtml, fmtAddr, getMailbox, htmlToText, mailApiKey, isFolder, parseAddrList, sendViaResend, signatureHtml, snippetOf,
} from "@/lib/webmail";

export type MailResult = { ok: true; message?: string; id?: string } | { ok: false; error: string };

async function admin() {
  const me = await getMe();
  return me.isAdmin;
}

// ─────────────────────────────────────────────────────────────
// Casilla y firma
// ─────────────────────────────────────────────────────────────
const sigSchema = z.object({
  name: z.string().trim().max(120).optional(),
  role: z.string().trim().max(120).optional(),
  org: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(160).optional(),
  web: z.string().trim().max(160).optional(),
  linkedin: z.string().trim().max(200).optional(),
  note: z.string().trim().max(1500).optional(),
});

export async function saveMailbox(_prev: MailResult | undefined, form: FormData): Promise<MailResult> {
  if (!(await admin())) return { ok: false, error: "Sin acceso" };
  const id = String(form.get("id") ?? "");
  const address = String(form.get("address") ?? "").trim().toLowerCase();
  const name = String(form.get("display_name") ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address) || !name) return { ok: false, error: "Completá la dirección y el nombre" };
  const sig = sigSchema.safeParse(Object.fromEntries(["name", "role", "org", "phone", "email", "web", "linkedin", "note"].map((k) => [k, String(form.get(`sig_${k}`) ?? "")])));
  if (!sig.success) {
    const labels: Record<string, string> = { name: "Nombre", role: "Cargo", org: "Organización", phone: "Teléfono", email: "Mail", web: "Web", linkedin: "LinkedIn", note: "Nota al pie" };
    const field = String(sig.error.issues[0]?.path[0] ?? "");
    return { ok: false, error: `Revisá el campo «${labels[field] ?? field}» de la firma: es demasiado largo` };
  }
  const signature = Object.fromEntries(Object.entries(sig.data).filter(([, v]) => v));
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_mail_save_mailbox", { p_id: z.uuid().safeParse(id).success ? id : null, p_address: address, p_name: name, p_signature: signature });
  if (error) return { ok: false, error: error.message.includes("duplicate") ? "Esa dirección ya existe" : "No se pudo guardar" };
  revalidatePath("/admin/correo");
  return { ok: true, message: "Guardado" };
}

// ─────────────────────────────────────────────────────────────
// Carpetas, leído y bloqueo
// ─────────────────────────────────────────────────────────────
// Cada mail se mueve y se marca por separado
export async function moveMessage(id: string, to: string): Promise<MailResult> {
  if (!(await admin()) || !z.uuid().safeParse(id).success || !isFolder(to)) return { ok: false, error: "Sin acceso" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_mail_move_message", { p_id: id, p_to: to });
  if (error) return { ok: false, error: "No se pudo mover" };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function markMessage(id: string, read: boolean): Promise<MailResult> {
  if (!(await admin()) || !z.uuid().safeParse(id).success) return { ok: false, error: "Sin acceso" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_mail_mark_message", { p_id: id, p_read: read });
  if (error) return { ok: false, error: "No se pudo marcar" };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Huella de novedades (último mail guardado + no leídos): la pantalla se refresca sola cuando cambia
export async function mailStamp(): Promise<string | null> {
  if (!(await admin())) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_mail_stamp");
  return error ? null : String(data);
}

export async function blockSender(address: string, block: boolean): Promise<MailResult> {
  if (!(await admin())) return { ok: false, error: "Sin acceso" };
  const box = await getMailbox();
  if (!box) return { ok: false, error: "No hay casilla" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_mail_block", { p_mailbox: box.id, p_address: address, p_block: block });
  if (error) return { ok: false, error: "No se pudo bloquear" };
  revalidatePath("/admin", "layout");
  return { ok: true, message: block ? "Remitente bloqueado: lo próximo va a Spam" : "Remitente desbloqueado" };
}

// ─────────────────────────────────────────────────────────────
// Adjuntos: el navegador los sube directo al bucket privado con un permiso firmado
// (así no pasan por el límite de tamaño de las funciones del servidor).
// ─────────────────────────────────────────────────────────────
const MAX_TOTAL = 35 * 1024 * 1024; // Resend acepta 40 MB por mail contando la codificación

export async function prepareUploads(files: { name: string; size: number }[]): Promise<{ ok: true; uploads: { path: string; token: string }[] } | { ok: false; error: string }> {
  if (!(await admin())) return { ok: false, error: "Sin acceso" };
  const box = await getMailbox();
  const db = serviceClient();
  if (!box || !db) return { ok: false, error: "Correo no configurado" };
  if (files.length > 20) return { ok: false, error: "Máximo 20 adjuntos" };
  if (files.reduce((a, f) => a + (Number(f.size) || 0), 0) > MAX_TOTAL) return { ok: false, error: "Los adjuntos superan 35 MB en total" };
  const uploads = [];
  for (const f of files) {
    const safe = String(f.name).normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-120) || "archivo";
    const path = `${box.id}/out/${randomUUID()}/${safe}`;
    const { data, error } = await db.storage.from("mail").createSignedUploadUrl(path);
    if (error || !data) return { ok: false, error: "No se pudo preparar la subida" };
    uploads.push({ path, token: data.token });
  }
  return { ok: true, uploads };
}

// ─────────────────────────────────────────────────────────────
// Enviar (nuevo, responder, responder a todos, reenviar)
// ─────────────────────────────────────────────────────────────
const sendSchema = z.object({
  to: z.string().max(4000),
  cc: z.string().max(4000).default(""),
  subject: z.string().trim().max(400),
  body: z.string().max(200_000),
  replyTo: z.uuid().nullable(),           // mensaje al que se responde o que se reenvía
  mode: z.enum(["nuevo", "responder", "todos", "reenviar"]),
  includeSignature: z.boolean(),
  uploads: z.array(z.object({ path: z.string().max(400), filename: z.string().max(250), size: z.number().int().nonnegative(), type: z.string().max(200) })).max(20),
  forwardAttachments: z.array(z.uuid()).max(30).default([]),
});

export async function sendMail(input: z.input<typeof sendSchema>): Promise<MailResult> {
  if (!(await admin())) return { ok: false, error: "Sin acceso" };
  const parsed = sendSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Revisá los datos del mail" };
  const p = parsed.data;
  const box = await getMailbox();
  const db = serviceClient();
  if (!box || !db) return { ok: false, error: "Correo no configurado" };
  if (!mailApiKey()) return { ok: false, error: "Falta la clave de Resend (RESEND_MAIL_API_KEY)" };

  const to = parseAddrList(p.to);
  const cc = parseAddrList(p.cc);
  if (!to.length) return { ok: false, error: "Agregá al menos un destinatario válido" };
  if (to.length + cc.length > 50) return { ok: false, error: "Máximo 50 destinatarios" };
  if (!p.subject && !p.body.trim()) return { ok: false, error: "El mail está vacío" };

  const supabase = await createClient();
  // Mensaje original (respuesta o reenvío): la conversación, los encabezados y el texto citado
  let threadId: string | null = null;
  let headers: Record<string, string> | undefined;
  let quoted = "";
  let inReplyTo: string | null = null;
  let references: string | null = null;
  if (p.replyTo) {
    const { data: orig } = await supabase.from("mail_messages").select("thread_id, message_id, references_ids, from_addr, from_name, to_addrs, at, subject, html_body, text_body").eq("id", p.replyTo).maybeSingle();
    if (!orig) return { ok: false, error: "No se encontró el mensaje original" };
    const o = orig as { thread_id: string; message_id: string | null; references_ids: string | null; from_addr: string; from_name: string | null; to_addrs: Addr[]; at: string; subject: string; html_body: string | null; text_body: string | null };
    const when = new Intl.DateTimeFormat("es", { dateStyle: "long", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(o.at));
    const who = escapeHtml(fmtAddr({ name: o.from_name, address: o.from_addr }));
    const original = o.html_body ?? `<div>${escapeHtml(o.text_body ?? "").replace(/\n/g, "<br>")}</div>`;
    if (p.mode === "reenviar") {
      quoted = `<br><div style="color:#5b6b70">---------- Mensaje reenviado ----------<br>De: ${who}<br>Fecha: ${escapeHtml(when)}<br>Asunto: ${escapeHtml(o.subject)}<br>Para: ${escapeHtml(o.to_addrs.map(fmtAddr).join(", "))}</div><br>${original}`;
    } else {
      threadId = o.thread_id;
      quoted = `<br><div style="color:#5b6b70">El ${escapeHtml(when)}, ${who} escribió:</div><blockquote style="margin:6px 0 0 4px;padding-left:12px;border-left:3px solid #d9dfe1">${original}</blockquote>`;
      if (o.message_id) {
        inReplyTo = o.message_id;
        references = [o.references_ids, o.message_id].filter(Boolean).join(" ");
        headers = { "In-Reply-To": inReplyTo, References: references };
      }
    }
  }

  // Adjuntos: los subidos ahora (solo de esta casilla) y, al reenviar, los del original
  const attachments: { filename: string; path: string; content_type: string; size: number; storage: string }[] = [];
  for (const u of p.uploads) {
    if (!u.path.startsWith(`${box.id}/out/`) || u.path.includes("..")) return { ok: false, error: "Adjunto inválido" };
    attachments.push({ filename: u.filename, path: "", content_type: u.type || "application/octet-stream", size: u.size, storage: u.path });
  }
  if (p.forwardAttachments.length) {
    const { data: fw } = await supabase.from("mail_attachments").select("filename, content_type, size_bytes, storage_path").in("id", p.forwardAttachments);
    for (const a of (fw ?? []) as { filename: string; content_type: string; size_bytes: number; storage_path: string }[]) {
      attachments.push({ filename: a.filename, path: "", content_type: a.content_type, size: a.size_bytes, storage: a.storage_path });
    }
  }
  if (attachments.reduce((a, x) => a + x.size, 0) > MAX_TOTAL) return { ok: false, error: "Los adjuntos superan 35 MB en total" };
  for (const a of attachments) {
    const { data } = await db.storage.from("mail").createSignedUrl(a.storage, 900);
    if (!data?.signedUrl) return { ok: false, error: `No se encontró el adjunto ${a.filename}` };
    a.path = data.signedUrl;
  }

  const sig = p.includeSignature ? signatureHtml(box.signature) : "";
  const html = composeHtml(p.body, sig, quoted);
  const text = [p.body.trim(), sig ? htmlToText(sig) : ""].filter(Boolean).join("\n\n");
  const from = `${box.display_name.replace(/[<>"]/g, "")} <${box.address}>`;

  let providerId: string;
  try {
    providerId = await sendViaResend({ from, to: to.map(fmtAddr), cc: cc.map(fmtAddr), subject: p.subject || "(sin asunto)", html, text, headers, attachments: attachments.map((a) => ({ filename: a.filename, path: a.path })) });
  } catch (e) {
    const msg = (e instanceof Error ? e.message : "").slice(0, 300);
    console.error("mail send:", msg);
    if (/restricted|not authorized|permission/i.test(msg)) {
      return { ok: false, error: `La clave de Resend no permite enviar desde ${box.address}. Creá una clave con acceso completo y cargala como RESEND_MAIL_API_KEY en Vercel. (Resend: ${msg})` };
    }
    if (/domain/i.test(msg) && /verif/i.test(msg)) return { ok: false, error: `El dominio de ${box.address} todavía no está verificado en Resend. (Resend: ${msg})` };
    return { ok: false, error: `Resend no aceptó el envío: ${msg || "error desconocido"}` };
  }

  const { data: id, error } = await supabase.rpc("admin_mail_record_sent", {
    p: {
      mailbox_id: box.id, thread_id: threadId, provider_id: providerId, in_reply_to: inReplyTo, references_ids: references,
      from_addr: box.address, from_name: box.display_name, to, cc, subject: p.subject || "(sin asunto)", html, text, snippet: snippetOf(p.body),
      attachments: attachments.map((a) => ({ filename: a.filename, content_type: a.content_type, size: a.size, path: a.storage })),
      ...(p.replyTo && p.mode !== "reenviar" ? { reply_to_id: p.replyTo } : {}),
    },
  });
  revalidatePath("/admin", "layout");
  if (error) return { ok: true, message: "Enviado (no se pudo guardar la copia en Enviados)" };
  return { ok: true, message: "Enviado", id: String(id) };
}

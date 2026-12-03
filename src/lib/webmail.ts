import "server-only";
import { randomUUID } from "node:crypto";
import { serviceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Signature } from "@/lib/webmail-format";

export { verifyWebhook } from "@/lib/webhook-signature";
export { composeHtml, escapeHtml, signatureHtml, textToHtml, type Signature } from "@/lib/webmail-format";

// Correo de My Path (admin → Correo). Resend recibe y envía; acá se guarda todo para siempre
// (Resend lo borra a los 30 días). Clave propia RESEND_MAIL_API_KEY (acceso completo: enviar desde la casilla y leer
// lo recibido); si no está, usa RESEND_API_KEY. El secreto del webhook es RESEND_WEBHOOK_SECRET.

export const FOLDERS = ["inbox", "sent", "archive", "spam", "trash"] as const;
export type Folder = (typeof FOLDERS)[number];
export const FOLDER_LABEL: Record<Folder, string> = { inbox: "Recibidos", sent: "Enviados", archive: "Archivados", spam: "Spam", trash: "Papelera" };
export const isFolder = (v: unknown): v is Folder => typeof v === "string" && (FOLDERS as readonly string[]).includes(v);

export type Mailbox = { id: string; address: string; display_name: string; signature: Signature; catch_all: boolean };
export type Addr = { name: string | null; address: string };

export type MailRow = {
  id: string; thread_id: string; folder: Folder; direction: "in" | "out"; message_id: string | null; references_ids: string | null;
  from_addr: string; from_name: string | null; to_addrs: Addr[]; cc_addrs: Addr[]; reply_to: Addr[];
  subject: string; snippet: string; text_body: string | null; html_body: string | null; is_read: boolean; has_attachments: boolean; at: string;
  auth: { spf?: string; dkim?: string; dmarc?: string } | null;
};
export type AttachmentRow = { id: string; message_id: string; filename: string; content_type: string; size_bytes: number; inline: boolean };

const LIST_FIELDS = "id, thread_id, folder, direction, from_addr, from_name, to_addrs, subject, snippet, is_read, has_attachments, at";
export type ListRow = Pick<MailRow, "id" | "thread_id" | "folder" | "direction" | "from_addr" | "from_name" | "to_addrs" | "subject" | "snippet" | "is_read" | "has_attachments" | "at">;
export type ThreadItem = ListRow & { count: number; unread: boolean };

// ─────────────────────────────────────────────────────────────
// Lecturas del admin (RLS: solo el admin de la plataforma)
// ─────────────────────────────────────────────────────────────
export async function getMailbox(): Promise<Mailbox | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("mailboxes").select("id, address, display_name, signature, catch_all").eq("active", true).order("created_at").limit(1).maybeSingle();
  return (data as Mailbox | null) ?? null;
}

export async function unreadCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase.from("mail_messages").select("id", { count: "exact", head: true }).eq("folder", "inbox").eq("is_read", false);
  return count ?? 0;
}

export async function folderCounts(mailboxId: string): Promise<Record<Folder, number>> {
  const supabase = await createClient();
  const out = { inbox: 0, sent: 0, archive: 0, spam: 0, trash: 0 } as Record<Folder, number>;
  // No leídos de Recibidos y Spam (lo que el usuario quiere ver de un vistazo)
  await Promise.all(
    (["inbox", "spam"] as const).map(async (f) => {
      const { count } = await supabase.from("mail_messages").select("id", { count: "exact", head: true }).eq("mailbox_id", mailboxId).eq("folder", f).eq("is_read", false);
      out[f] = count ?? 0;
    }),
  );
  return out;
}

// Conversaciones de una carpeta: el último mensaje de cada una, con cuántos tiene y si hay sin leer
export async function listThreads(mailboxId: string, folder: Folder, q: string): Promise<ThreadItem[]> {
  const supabase = await createClient();
  let query = supabase.from("mail_messages").select(LIST_FIELDS).eq("mailbox_id", mailboxId).eq("folder", folder).order("at", { ascending: false }).limit(400);
  const term = q.replace(/[%_,()*:."\\]/g, " ").trim().slice(0, 80);
  if (term) query = query.or(`subject.ilike.*${term}*,from_addr.ilike.*${term}*,from_name.ilike.*${term}*,snippet.ilike.*${term}*`);
  const { data } = await query;
  const threads = new Map<string, ThreadItem>();
  for (const r of (data ?? []) as ListRow[]) {
    const t = threads.get(r.thread_id);
    if (t) {
      t.count += 1;
      if (!r.is_read && r.direction === "in") t.unread = true;
    } else threads.set(r.thread_id, { ...r, count: 1, unread: !r.is_read && r.direction === "in" });
  }
  return [...threads.values()].slice(0, 150);
}

// Toda la conversación (menos lo que está en la papelera, salvo que se mire la papelera)
export async function getThread(threadId: string, folder: Folder) {
  const supabase = await createClient();
  let query = supabase
    .from("mail_messages")
    .select("id, thread_id, folder, direction, message_id, references_ids, from_addr, from_name, to_addrs, cc_addrs, reply_to, subject, snippet, text_body, is_read, has_attachments, at, auth")
    .eq("thread_id", threadId)
    .order("at");
  if (folder !== "trash") query = query.neq("folder", "trash");
  const { data } = await query;
  const messages = (data ?? []) as Omit<MailRow, "html_body">[];
  const ids = messages.filter((m) => m.has_attachments).map((m) => m.id);
  const { data: atts } = ids.length
    ? await supabase.from("mail_attachments").select("id, message_id, filename, content_type, size_bytes, inline").in("message_id", ids)
    : { data: [] };
  return { messages, attachments: (atts ?? []) as AttachmentRow[] };
}

export async function getMessage(id: string): Promise<MailRow | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("mail_messages").select("*").eq("id", id).maybeSingle();
  return (data as MailRow | null) ?? null;
}

// ─────────────────────────────────────────────────────────────
// Texto, direcciones y firma
// ─────────────────────────────────────────────────────────────
export function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export const snippetOf = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 200);

// "Nombre <a@b.com>" → { name, address }
export function parseAddr(raw: string): Addr | null {
  const m = raw.trim().match(/^(?:"?([^"<]*?)"?\s*)?<([^>]+)>$/);
  const address = (m ? m[2] : raw).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(address)) return null;
  const name = m?.[1]?.trim() || null;
  return { name, address };
}
export function parseAddrList(raw: string): Addr[] {
  return raw
    .split(/[,;\n]/)
    .map((s) => parseAddr(s))
    .filter((a): a is Addr => !!a);
}
export const fmtAddr = (a: Addr) => (a.name ? `${a.name} <${a.address}>` : a.address);

// ─────────────────────────────────────────────────────────────
// Resend
// ─────────────────────────────────────────────────────────────
export const mailApiKey = () => process.env.RESEND_MAIL_API_KEY || process.env.RESEND_API_KEY || "";

async function resend<T>(path: string, init?: RequestInit): Promise<T> {
  const key = mailApiKey();
  if (!key) throw new Error("Falta RESEND_MAIL_API_KEY");
  const res = await fetch(`https://api.resend.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? `Resend ${res.status}`);
  }
  return (await res.json()) as T;
}

export type OutgoingMail = {
  from: string; to: string[]; cc: string[]; subject: string; html: string; text: string;
  headers?: Record<string, string>; attachments: { filename: string; path: string }[];
};
export async function sendViaResend(m: OutgoingMail): Promise<string> {
  const r = await resend<{ id: string }>("/emails", {
    method: "POST",
    headers: { "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      from: m.from, to: m.to, cc: m.cc.length ? m.cc : undefined, subject: m.subject, html: m.html, text: m.text,
      headers: m.headers, attachments: m.attachments.length ? m.attachments : undefined,
    }),
  });
  return r.id;
}

type ReceivedEmail = {
  id: string; from: string; to: string[] | null; cc: string[] | null; reply_to: string[] | null; received_for?: string[] | null;
  subject: string | null; html: string | null; text: string | null; message_id: string | null; created_at: string;
  headers: Record<string, string> | null; authentication?: { spf?: string; dkim?: string; dmarc?: string } | null;
};
type ReceivedAttachment = { id: string; filename: string | null; content_type: string | null; content_id: string | null; content_disposition: string | null; size: number; download_url: string };

const msgIds = (v: string | undefined | null) => (v ?? "").match(/<[^<>\s]+>/g) ?? [];
const normSubject = (s: string) => s.replace(/^\s*((re|rv|fw|fwd|reenv)\s*:\s*)+/i, "").trim().toLowerCase();
const safeName = (s: string) => s.normalize("NFKD").replace(/[^\w.\-]+/g, "_").slice(-120) || "archivo";

// Guarda un mail recibido (lo llama el webhook). Idempotente: si ya está, no hace nada.
export async function storeInbound(emailId: string): Promise<"ok" | "duplicate" | "no-mailbox"> {
  const db = serviceClient();
  if (!db) throw new Error("Falta SUPABASE_SECRET_KEY");
  const { data: dup } = await db.from("mail_messages").select("id").eq("provider_id", emailId).maybeSingle();
  if (dup) return "duplicate";

  const email = await resend<ReceivedEmail>(`/emails/receiving/${encodeURIComponent(emailId)}`);
  const recipients = [...(email.to ?? []), ...(email.cc ?? []), ...(email.received_for ?? [])].map((r) => parseAddr(r)?.address).filter(Boolean) as string[];

  // Casilla: la del destinatario; si no hay, la que recibe todo el dominio
  const { data: boxes } = await db.from("mailboxes").select("id, address, catch_all").eq("active", true);
  const list = (boxes ?? []) as { id: string; address: string; catch_all: boolean }[];
  const box = list.find((b) => recipients.includes(b.address)) ?? list.find((b) => b.catch_all) ?? list[0];
  if (!box) return "no-mailbox";

  const headers = Object.fromEntries(Object.entries(email.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const from = parseAddr(email.from) ?? { name: null, address: email.from.toLowerCase() };
  const inReplyTo = msgIds(headers["in-reply-to"])[0] ?? null;
  const refs = [...new Set([...msgIds(headers["references"]), ...(inReplyTo ? [inReplyTo] : [])])];
  const subject = (email.subject ?? "").slice(0, 500);

  // Conversación: por los ids de mensaje a los que responde; si no, por asunto con el mismo contacto (60 días)
  let threadId: string | null = null;
  if (refs.length) {
    const { data } = await db.from("mail_messages").select("thread_id").eq("mailbox_id", box.id).in("message_id", refs).limit(1);
    threadId = (data?.[0] as { thread_id: string } | undefined)?.thread_id ?? null;
  }
  if (!threadId && normSubject(subject) && /^\s*(re|rv)\s*:/i.test(subject)) {
    const since = new Date(new Date(email.created_at).getTime() - 60 * 86400_000).toISOString();
    const { data } = await db
      .from("mail_messages")
      .select("thread_id, subject, to_addrs, from_addr")
      .eq("mailbox_id", box.id)
      .gte("at", since)
      .order("at", { ascending: false })
      .limit(200);
    const hit = ((data ?? []) as { thread_id: string; subject: string; to_addrs: Addr[]; from_addr: string }[]).find(
      (m) => normSubject(m.subject) === normSubject(subject) && (m.from_addr === from.address || m.to_addrs.some((a) => a.address === from.address)),
    );
    threadId = hit?.thread_id ?? null;
  }

  // Carpeta: spam si el remitente está bloqueado o el mail no pasa los controles de autenticidad
  const { data: blocked } = await db.from("mail_blocked").select("address").eq("mailbox_id", box.id).eq("address", from.address).eq("active", true).maybeSingle();
  const auth = email.authentication ?? null;
  const spammy =
    !!blocked ||
    auth?.dmarc === "fail" ||
    (auth?.spf === "fail" && auth?.dkim === "fail") ||
    /^(fail|failed)$/i.test(headers["x-ses-spam-verdict"] ?? "") ||
    /^(fail|failed)$/i.test(headers["x-ses-virus-verdict"] ?? "");

  // Adjuntos: se copian al bucket privado antes de guardar el mensaje (si algo falla, Resend reintenta)
  const atts: { filename: string; content_type: string; size_bytes: number; storage_path: string; content_id: string | null; inline: boolean }[] = [];
  let after: string | null = null;
  for (let page = 0; page < 5; page++) {
    const qs = new URLSearchParams({ limit: "100", ...(after ? { after } : {}) });
    const res: { data: ReceivedAttachment[]; has_more: boolean } = await resend(`/emails/receiving/${encodeURIComponent(emailId)}/attachments?${qs}`);
    for (const a of res.data) {
      const file = await fetch(a.download_url, { cache: "no-store" });
      if (!file.ok) throw new Error("No se pudo bajar un adjunto");
      const name = a.filename || "adjunto";
      const path = `${box.id}/in/${safeName(emailId)}/${safeName(a.id)}-${safeName(name)}`;
      const { error } = await db.storage.from("mail").upload(path, await file.arrayBuffer(), { contentType: a.content_type ?? "application/octet-stream", upsert: true });
      if (error) throw new Error("No se pudo guardar un adjunto");
      atts.push({ filename: name.slice(0, 250), content_type: a.content_type ?? "application/octet-stream", size_bytes: a.size ?? 0, storage_path: path, content_id: a.content_id, inline: a.content_disposition === "inline" });
    }
    if (!res.has_more || !res.data.length) break;
    after = res.data[res.data.length - 1].id;
  }

  const text = email.text ?? (email.html ? htmlToText(email.html) : "");
  const toList = (email.to ?? []).map((r) => parseAddr(r)).filter(Boolean);
  const ccList = (email.cc ?? []).map((r) => parseAddr(r)).filter(Boolean);
  const replyTo = (email.reply_to ?? []).map((r) => parseAddr(r)).filter(Boolean);
  const { data: msg, error } = await db
    .from("mail_messages")
    .insert({
      mailbox_id: box.id, thread_id: threadId ?? randomUUID(), folder: spammy ? "spam" : "inbox", direction: "in",
      provider_id: emailId, message_id: email.message_id ?? headers["message-id"] ?? null, in_reply_to: inReplyTo, references_ids: refs.join(" ") || null,
      from_addr: from.address, from_name: from.name, to_addrs: toList, cc_addrs: ccList, reply_to: replyTo,
      subject, html_body: email.html, text_body: text, snippet: snippetOf(text), auth,
      has_attachments: atts.some((a) => !a.inline), at: email.created_at,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return "duplicate";
    throw new Error("No se pudo guardar el mail");
  }
  if (atts.length) {
    const { error: e2 } = await db.from("mail_attachments").insert(atts.map((a) => ({ ...a, message_id: (msg as { id: string }).id })));
    if (e2) throw new Error("No se pudieron registrar los adjuntos");
  }
  return "ok";
}

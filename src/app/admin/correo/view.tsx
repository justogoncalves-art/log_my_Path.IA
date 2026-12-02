import Link from "next/link";
import { Icon } from "@/components/icon";
import type { Addr, AttachmentRow, Folder, MailRow, ThreadItem } from "@/lib/webmail";
import { PageHeader } from "../page-header";

// Pantalla del correo (sin lecturas: los datos llegan de page.tsx)
const FOLDERS = ["inbox", "sent", "archive", "spam", "trash"] as const;
const FOLDER_LABEL: Record<Folder, string> = { inbox: "Recibidos", sent: "Enviados", archive: "Archivados", spam: "Spam", trash: "Papelera" };
const FOLDER_ICON: Record<Folder, string> = { inbox: "bandeja", sent: "enviar", archive: "archivar", spam: "alerta", trash: "papelera" };

function when(iso: string, now: number) {
  const d = new Date(iso);
  const sameDay = new Date(now).toDateString() === d.toDateString();
  return new Intl.DateTimeFormat("es", sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" }).format(d);
}
const who = (a: Addr) => a.name || a.address;
const initials = (s: string) =>
  s
    .replace(/[<>"@].*$/, "")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";
const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export type ThreadData = { messages: Omit<MailRow, "html_body">[]; attachments: AttachmentRow[] };

export function MailView({ box, folder, q, threadId, counts, threads, thread, now, actions }: {
  box: { display_name: string; address: string };
  folder: Folder;
  q: string;
  threadId: string | null;
  counts: Record<Folder, number>;
  threads: ThreadItem[];
  thread: ThreadData | null;
  now: number;
  actions: React.ReactNode;
}) {
  const link = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const f = p.f ?? folder;
    if (f !== "inbox") u.set("f", f);
    if (p.q ?? q) u.set("q", p.q ?? q);
    if (p.t) u.set("t", p.t);
    const s = u.toString();
    return `/admin/correo${s ? `?${s}` : ""}`;
  };
  const last = thread?.messages[thread.messages.length - 1];

  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <PageHeader icon="mail" eyebrow="General" title="Correo" lead={`${box.display_name} · ${box.address}`}>
        <Link href="/admin/correo/firma" className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3.5 py-2 font-display text-sm font-medium hover:bg-oat">
          <Icon name="lapiz" size={16} /> Firma y casilla
        </Link>
        <Link href="/admin/correo/redactar" className="inline-flex items-center gap-2 rounded-lg bg-opulent px-4 py-2 font-display text-sm font-semibold text-white shadow-sm hover:bg-opulent/90">
          <Icon name="lapiz" size={16} /> Redactar
        </Link>
      </PageHeader>

      <div className="mt-6 grid gap-4 lg:h-[calc(100vh-11rem)] lg:min-h-[560px] lg:grid-cols-[190px_minmax(300px,380px)_minmax(0,1fr)]">
        {/* Carpetas */}
        <nav aria-label="Carpetas" className={`flex gap-1 overflow-x-auto lg:flex-col ${threadId ? "hidden lg:flex" : ""}`}>
          {FOLDERS.map((f) => (
            <Link
              key={f}
              href={link({ f, q: "" })}
              aria-current={f === folder ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 font-display text-sm transition-colors ${
                f === folder ? "bg-opulent text-white shadow-sm" : "text-ink hover:bg-surface"
              }`}
            >
              <Icon name={FOLDER_ICON[f]} size={17} />
              {FOLDER_LABEL[f]}
              {counts[f] ? (
                <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${f === folder ? "bg-white/20" : "bg-celeste/15 text-opulent"}`}>{counts[f]}</span>
              ) : null}
            </Link>
          ))}
        </nav>

        {/* Lista de conversaciones */}
        <section aria-label={FOLDER_LABEL[folder]} className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface ${threadId ? "hidden lg:flex" : ""}`}>
          <form className="border-b border-line p-3" action="/admin/correo">
            {folder !== "inbox" ? <input type="hidden" name="f" value={folder} /> : null}
            <input
              name="q"
              defaultValue={q}
              placeholder={`Buscar en ${FOLDER_LABEL[folder].toLowerCase()}`}
              aria-label="Buscar"
              className="w-full rounded-lg border border-line bg-oat/60 px-3 py-2 text-sm outline-none focus:border-celeste"
            />
          </form>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {threads.length ? (
              threads.map((t) => {
                const name = t.direction === "out" ? `Para: ${t.to_addrs.map(who).join(", ")}` : t.from_name || t.from_addr;
                const active = t.thread_id === threadId;
                return (
                  <li key={t.thread_id}>
                    <Link
                      href={link({ t: t.thread_id })}
                      className={`flex gap-3 border-b border-line/60 px-4 py-3 transition-colors ${active ? "bg-celeste/10" : "hover:bg-oat/60"}`}
                    >
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${t.unread ? "bg-celeste" : "bg-transparent"}`} aria-label={t.unread ? "Sin leer" : undefined} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm ${t.unread ? "font-bold" : "font-medium"}`}>
                            {name}
                            {t.count > 1 ? <span className="ml-1.5 text-xs font-normal text-muted">{t.count}</span> : null}
                          </span>
                          <span className={`shrink-0 text-xs tabular-nums ${t.unread ? "font-semibold text-opulent" : "text-muted"}`}>{when(t.at, now)}</span>
                        </span>
                        <span className={`mt-0.5 flex items-center gap-1.5 truncate text-sm ${t.unread ? "font-semibold" : ""}`}>
                          {t.has_attachments ? <Icon name="clip" size={13} className="shrink-0 text-muted" /> : null}
                          <span className="truncate">{t.subject || "(sin asunto)"}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted">{t.snippet}</span>
                      </span>
                    </Link>
                  </li>
                );
              })
            ) : (
              <li className="flex flex-col items-center gap-2 px-6 py-16 text-center text-sm text-muted">
                <Icon name={FOLDER_ICON[folder]} size={28} />
                {q ? "No hay mails que coincidan con la búsqueda." : `${FOLDER_LABEL[folder]}: no hay mails.`}
              </li>
            )}
          </ul>
        </section>

        {/* Lectura */}
        <section aria-label="Conversación" className={`min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface ${threadId ? "flex" : "hidden lg:flex"}`}>
          {!thread || !last ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center text-muted">
              <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-oat text-opulent">
                <Icon name="sobre" size={26} />
              </span>
              {threadId ? "No se encontró la conversación." : "Elegí un mail para leerlo."}
            </div>
          ) : (
            <>
              <div className="border-b border-line px-5 py-4">
                <Link href={link({})} className="mb-2 inline-block text-sm text-muted hover:text-ink lg:hidden">
                  ← {FOLDER_LABEL[folder]}
                </Link>
                <h2 className="font-display text-xl font-bold text-balance">{last.subject || "(sin asunto)"}</h2>
                <div className="mt-3">{actions}</div>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-oat/40 p-4 md:p-5">
                {thread.messages.map((m, i) => {
                  const isLast = i === thread.messages.length - 1;
                  const atts = thread.attachments.filter((a) => a.message_id === m.id && !a.inline);
                  const fromName = m.from_name || m.from_addr;
                  const suspicious = m.direction === "in" && (m.auth?.dmarc === "fail" || (m.auth?.spf === "fail" && m.auth?.dkim === "fail"));
                  return (
                    <details key={m.id} open={isLast || !m.is_read} className="group rounded-xl border border-line bg-surface">
                      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3">
                        <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${m.direction === "out" ? "bg-opulent text-white" : "bg-celeste/15 text-opulent"}`}>
                          {initials(fromName)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <span className="truncate text-sm">
                              <span className="font-semibold">{fromName}</span>
                              {m.from_name ? <span className="ml-1.5 text-xs text-muted">{m.from_addr}</span> : null}
                            </span>
                            <span className="text-xs text-muted">{new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(new Date(m.at))}</span>
                          </span>
                          <span className="block truncate text-xs text-muted group-open:hidden">{m.snippet}</span>
                          <span className="hidden text-xs text-muted group-open:block">
                            Para: {m.to_addrs.map(who).join(", ")}
                            {m.cc_addrs.length ? ` · Cc: ${m.cc_addrs.map(who).join(", ")}` : ""}
                          </span>
                        </span>
                      </summary>
                      <div className="border-t border-line/70 px-4 pb-4 pt-3">
                        {suspicious ? (
                          <p className="mb-3 flex items-center gap-2 rounded-lg bg-[#e5487a]/10 px-3 py-2 text-xs text-[#a3204f]">
                            <Icon name="alerta" size={15} /> Este mail no pasó los controles de autenticidad del remitente. Cuidado con links y adjuntos.
                          </p>
                        ) : null}
                        <iframe
                          src={`/api/mail/html/${m.id}`}
                          title={`Mensaje de ${fromName}`}
                          sandbox="allow-popups allow-popups-to-escape-sandbox"
                          loading="lazy"
                          className="h-[55vh] min-h-72 w-full resize-y rounded-lg bg-white"
                        />
                        {atts.length ? (
                          <ul className="mt-3 flex flex-wrap gap-2">
                            {atts.map((a) => (
                              <li key={a.id}>
                                <a
                                  href={`/api/mail/att/${a.id}`}
                                  className="inline-flex max-w-72 items-center gap-2 rounded-lg border border-line bg-oat/60 px-3 py-2 text-sm hover:border-celeste"
                                >
                                  <Icon name="clip" size={15} className="shrink-0 text-muted" />
                                  <span className="truncate">{a.filename}</span>
                                  <span className="shrink-0 text-xs text-muted">{fmtSize(a.size_bytes)}</span>
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    </details>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

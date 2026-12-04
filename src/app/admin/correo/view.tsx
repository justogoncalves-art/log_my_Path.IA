import Link from "next/link";
import { Icon } from "@/components/icon";
import type { Addr, AttachmentRow, Folder, ListRow, MailRow } from "@/lib/webmail";
import { MailBar } from "./mail-tabs";
import { RowActions } from "./row-actions";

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

export type OpenMessage = { message: Omit<MailRow, "html_body">; attachments: AttachmentRow[] };

export function MailView({ box, folder, q, messageId, counts, messages, open, now, actions }: {
  box: { display_name: string; address: string };
  folder: Folder;
  q: string;
  messageId: string | null;
  counts: Record<Folder, number>;
  messages: ListRow[];
  open: OpenMessage | null;
  now: number;
  actions: React.ReactNode;
}) {
  const link = (p: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const f = p.f ?? folder;
    if (f !== "inbox") u.set("f", f);
    if (p.q ?? q) u.set("q", p.q ?? q);
    if (p.m) u.set("m", p.m);
    const s = u.toString();
    return `/admin/correo${s ? `?${s}` : ""}`;
  };
  const m = open?.message;

  return (
    <div className="w-full md:-mx-5 md:-mt-3 md:w-[calc(100%+2.5rem)]">
      <MailBar
        address={box.address}
        section="mail"
        folders={FOLDERS.map((f) => ({ key: f, label: FOLDER_LABEL[f], icon: FOLDER_ICON[f], href: link({ f, q: "" }), count: counts[f], active: f === folder }))}
      />

      <div className="mt-4 grid gap-4 lg:h-[calc(100vh-8.5rem)] lg:min-h-[560px] lg:grid-cols-[minmax(340px,440px)_minmax(0,1fr)]">
        {/* Lista de mails (cada uno por separado) */}
        <section aria-label={FOLDER_LABEL[folder]} className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface ${messageId ? "hidden lg:flex" : ""}`}>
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
            {messages.length ? (
              messages.map((t) => {
                const name = t.direction === "out" ? `Para: ${t.to_addrs.map(who).join(", ")}` : t.from_name || t.from_addr;
                const active = t.id === messageId;
                const unread = t.direction === "in" && !t.is_read;
                return (
                  <li key={t.id} className="relative">
                    <Link
                      href={link({ m: t.id })}
                      className={`flex gap-3 border-b border-line/60 px-4 py-3 transition-colors ${active ? "bg-celeste/10" : "hover:bg-oat/60"}`}
                    >
                      <span className={`mt-1.5 size-2 shrink-0 rounded-full ${unread ? "bg-celeste" : "bg-transparent"}`} aria-label={unread ? "Sin leer" : undefined} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className={`truncate text-sm ${unread ? "font-bold" : "font-medium"}`}>
                            {name}
                          </span>
                          <span className={`shrink-0 text-xs tabular-nums ${unread ? "font-semibold text-opulent" : "text-muted"}`}>{when(t.at, now)}</span>
                        </span>
                        <span className={`mt-0.5 flex items-center gap-1.5 truncate text-sm ${unread ? "font-semibold" : ""}`}>
                          {t.has_attachments ? <Icon name="clip" size={13} className="shrink-0 text-muted" /> : null}
                          <span className="truncate">{t.subject || "(sin asunto)"}</span>
                        </span>
                        <span className="mt-0.5 block truncate pr-16 text-xs text-muted">{t.snippet}</span>
                      </span>
                    </Link>
                    <RowActions id={t.id} canDelete={folder !== "trash"} leaveTo={active ? link({}) : null} />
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
        <section aria-label="Mail" className={`min-h-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface ${messageId ? "flex" : "hidden lg:flex"}`}>
          {!open || !m ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center text-muted">
              <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-oat text-opulent">
                <Icon name="sobre" size={26} />
              </span>
              {messageId ? "No se encontró el mail." : "Elegí un mail para leerlo."}
            </div>
          ) : (
            (() => {
              const atts = open.attachments.filter((a) => !a.inline);
              const fromName = m.from_name || m.from_addr;
              const suspicious = m.direction === "in" && (m.auth?.dmarc === "fail" || (m.auth?.spf === "fail" && m.auth?.dkim === "fail"));
              return (
                <>
                  <div className="border-b border-line px-5 py-4">
                    <Link href={link({})} className="mb-2 inline-block text-sm text-muted hover:text-ink lg:hidden">
                      ← {FOLDER_LABEL[folder]}
                    </Link>
                    <h2 className="font-display text-xl font-bold text-balance">{m.subject || "(sin asunto)"}</h2>
                    <div className="mt-3 flex items-start gap-3">
                      <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${m.direction === "out" ? "bg-opulent text-white" : "bg-celeste/15 text-opulent"}`}>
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
                        <span className="block text-xs text-muted">
                          Para: {m.to_addrs.map(who).join(", ")}
                          {m.cc_addrs.length ? ` · Cc: ${m.cc_addrs.map(who).join(", ")}` : ""}
                        </span>
                      </span>
                    </div>
                    <div className="mt-4">{actions}</div>
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-oat/40 p-4 md:p-5">
                    {suspicious ? (
                      <p className="mb-3 flex items-center gap-2 rounded-lg bg-[#e5487a]/10 px-3 py-2 text-xs text-[#a3204f]">
                        <Icon name="alerta" size={15} /> Este mail no pasó los controles de autenticidad del remitente. Cuidado con links y adjuntos.
                      </p>
                    ) : null}
                    <iframe
                      src={`/api/mail/html/${m.id}`}
                      title={`Mensaje de ${fromName}`}
                      sandbox="allow-popups allow-popups-to-escape-sandbox"
                      className="min-h-96 w-full flex-1 resize-y rounded-lg border border-line bg-white"
                    />
                    {atts.length ? (
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {atts.map((a) => (
                          <li key={a.id}>
                            <a href={`/api/mail/att/${a.id}`} className="inline-flex max-w-72 items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm hover:border-celeste">
                              <Icon name="clip" size={15} className="shrink-0 text-muted" />
                              <span className="truncate">{a.filename}</span>
                              <span className="shrink-0 text-xs text-muted">{fmtSize(a.size_bytes)}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </>
              );
            })()
          )}
        </section>
      </div>
    </div>
  );
}

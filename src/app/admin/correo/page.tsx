import { isUuid } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { type Folder, folderCounts, getMailbox, getMessageView, isFolder, listMessages } from "@/lib/webmail";
import { PageHeader } from "../page-header";
import { MailboxForm } from "./mailbox-form";
import { MessageActions } from "./message-actions";
import { MailView } from "./view";

export const metadata = { title: "Correo · Admin" };

const nowMs = () => Date.now();

// Correo de My Path: carpetas, mails (cada uno por separado) y lectura en tres columnas
export default async function MailPage({ searchParams }: { searchParams: Promise<{ f?: string; m?: string; q?: string }> }) {
  const sp = await searchParams;
  const box = await getMailbox();
  if (!box) {
    return (
      <div className="mx-auto w-full max-w-[1600px]">
        <PageHeader icon="mail" eyebrow="General" title="Correo" lead="Configurá la casilla de My Path para recibir, responder y enviar con firma." />
        <div className="mt-8 max-w-3xl">
          <MailboxForm mailbox={null} />
        </div>
      </div>
    );
  }

  const folder: Folder = isFolder(sp.f) ? sp.f : "inbox";
  const q = (sp.q ?? "").slice(0, 80);
  const messageId = isUuid(sp.m) ? sp.m! : null;

  // Abrir un mail lo marca como leído
  if (messageId) {
    const supabase = await createClient();
    await supabase.rpc("admin_mail_mark_message", { p_id: messageId, p_read: true });
  }
  const [counts, messages, open] = await Promise.all([
    folderCounts(box.id),
    listMessages(box.id, folder, q),
    messageId ? getMessageView(messageId) : Promise.resolve(null),
  ]);
  const m = open?.message;
  const backQs = new URLSearchParams({ ...(folder !== "inbox" ? { f: folder } : {}), ...(q ? { q } : {}) }).toString();
  const backHref = `/admin/correo${backQs ? `?${backQs}` : ""}`;
  return (
    <MailView
      box={box}
      folder={folder}
      q={q}
      messageId={messageId}
      counts={counts}
      messages={messages}
      open={open}
      now={nowMs()}
      actions={m ? <MessageActions id={m.id} folder={folder} incoming={m.direction === "in"} sender={m.direction === "in" ? m.from_addr : null} backHref={backHref} /> : null}
    />
  );
}

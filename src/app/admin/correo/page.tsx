import { isUuid } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { type Folder, folderCounts, getMailbox, getThread, isFolder, listThreads } from "@/lib/webmail";
import { PageHeader } from "../page-header";
import { MailboxForm } from "./mailbox-form";
import { ThreadActions } from "./thread-actions";
import { MailView } from "./view";

export const metadata = { title: "Correo · Admin" };

const nowMs = () => Date.now();

// Correo de My Path: carpetas, conversaciones y lectura en tres columnas
export default async function MailPage({ searchParams }: { searchParams: Promise<{ f?: string; t?: string; q?: string }> }) {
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
  const threadId = isUuid(sp.t) ? sp.t! : null;

  // Abrir una conversación la marca como leída
  if (threadId) {
    const supabase = await createClient();
    await supabase.rpc("admin_mail_mark", { p_thread: threadId, p_read: true });
  }
  const [counts, threads, thread] = await Promise.all([
    folderCounts(box.id),
    listThreads(box.id, folder, q),
    threadId ? getThread(threadId, folder) : Promise.resolve(null),
  ]);
  const lastIn = thread ? [...thread.messages].reverse().find((m) => m.direction === "in") : undefined;
  const last = thread?.messages[thread.messages.length - 1];
  const backQs = new URLSearchParams({ ...(folder !== "inbox" ? { f: folder } : {}), ...(q ? { q } : {}) }).toString();
  const backHref = `/admin/correo${backQs ? `?${backQs}` : ""}`;
  return (
    <MailView
      box={box}
      folder={folder}
      q={q}
      threadId={threadId}
      counts={counts}
      threads={threads}
      thread={thread}
      now={nowMs()}
      actions={
        last ? <ThreadActions threadId={threadId!} folder={folder} lastId={last.id} replyId={(lastIn ?? last).id} sender={lastIn?.from_addr ?? null} backHref={backHref} /> : null
      }
    />
  );
}

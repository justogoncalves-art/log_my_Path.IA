import Link from "next/link";
import { isUuid } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { type Addr, fmtAddr, getMailbox, getMessage, signatureHtml } from "@/lib/webmail";
import { PageHeader } from "../../page-header";
import { Compose } from "../compose";

export const metadata = { title: "Redactar · Correo · Admin" };

type Mode = "nuevo" | "responder" | "todos" | "reenviar";
const prefix = (p: string, s: string) => (new RegExp(`^\\s*${p}\\s*:`, "i").test(s) ? s : `${p}: ${s}`);

export default async function ComposePage({ searchParams }: { searchParams: Promise<{ re?: string; modo?: string; para?: string }> }) {
  const sp = await searchParams;
  const box = await getMailbox();
  if (!box) {
    return (
      <p className="rounded-2xl border border-line bg-surface p-6 text-muted">
        Primero configurá la casilla en <Link href="/admin/correo" className="text-opulent underline">Correo</Link>.
      </p>
    );
  }
  const orig = isUuid(sp.re) ? await getMessage(sp.re!) : null;
  const mode: Mode = orig && (sp.modo === "responder" || sp.modo === "todos" || sp.modo === "reenviar") ? sp.modo : "nuevo";

  const me = box.address;
  const notMe = (a: Addr) => a.address !== me;
  let to: Addr[] = [];
  let cc: Addr[] = [];
  let subject = "";
  let forward: { id: string; filename: string; size: number }[] = [];
  if (orig && mode !== "reenviar") {
    const author: Addr[] = orig.direction === "out" ? orig.to_addrs : orig.reply_to.length ? orig.reply_to : [{ name: orig.from_name, address: orig.from_addr }];
    to = author;
    if (mode === "todos") {
      const seen = new Set(to.map((a) => a.address));
      cc = [...orig.to_addrs, ...orig.cc_addrs].filter((a) => notMe(a) && !seen.has(a.address) && (seen.add(a.address), true));
    }
    subject = prefix("Re", orig.subject);
  } else if (orig && mode === "reenviar") {
    subject = prefix("Fwd", orig.subject);
    const supabase = await createClient();
    const { data } = await supabase.from("mail_attachments").select("id, filename, size_bytes").eq("message_id", orig.id).eq("inline", false);
    forward = ((data ?? []) as { id: string; filename: string; size_bytes: number }[]).map((a) => ({ id: a.id, filename: a.filename, size: a.size_bytes }));
  } else if (sp.para && /^[^@\s]+@[^@\s]+$/.test(sp.para)) {
    to = [{ name: null, address: sp.para.toLowerCase() }];
  }

  const titles: Record<Mode, string> = { nuevo: "Nuevo mail", responder: "Responder", todos: "Responder a todos", reenviar: "Reenviar" };
  const back = orig ? `/admin/correo?f=${orig.folder}&t=${orig.thread_id}` : "/admin/correo";
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Link href={back} className="text-sm text-muted hover:text-ink">
        ← Correo
      </Link>
      <div className="mt-3">
        <PageHeader icon={mode === "reenviar" ? "reenviar" : mode === "nuevo" ? "lapiz" : "responder"} eyebrow="Correo" title={titles[mode]} lead={`Desde ${fmtAddr({ name: box.display_name, address: box.address })}`} />
      </div>
      <div className="mt-6">
        <Compose
          mode={mode}
          replyTo={orig?.id ?? null}
          defaults={{ to: to.map(fmtAddr).join(", "), cc: cc.map(fmtAddr).join(", "), subject }}
          signature={signatureHtml(box.signature)}
          quote={orig ? { who: orig.from_name || orig.from_addr, at: orig.at, text: (orig.text_body ?? "").slice(0, 1500) } : null}
          forward={forward}
          back={back}
        />
      </div>
    </div>
  );
}
